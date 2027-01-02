import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
const API = process.env.RAP_RADAR_API || "https://rap-radar-api.laurinbaldauf4.workers.dev";
const OUT = "data/spotify-catalog-snapshot.json";
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url, label, timeoutMs = 90000, attempts = 3) {
  let last;
  for (let n = 0; n < attempts; n++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      const raw = await res.text();
      let data;
      try { data = JSON.parse(raw); }
      catch { throw new Error(label + ": ungültige JSON-Antwort HTTP " + res.status + " " + raw.slice(0, 200)); }
      if (res.ok) return data;
      if (res.status !== 429 && res.status < 500) throw new Error(label + ": HTTP " + res.status + " " + (data.error || raw.slice(0, 200)));
      const reason = data.reason || data.code || null;
      last = new Error(label + ": HTTP " + res.status + (reason ? " (" + reason + ")" : "") + (data.error ? " – " + data.error : ""));
      last.status = res.status;
      last.code = reason;
      if (reason === "QUOTA_EXCEEDED") {
        console.log("Spotify-App-Kontingent ausgeschöpft; Abruf wird pausiert:", label, data.error || "");
        throw last;
      }
      const retrySeconds = Math.max(Number(res.headers.get("Retry-After") || 0), Number(data.retryAfter || 0));
      const retry = Math.min(900000, Math.max(retrySeconds * 1000, 30000 * (2 ** n)));
      console.log("Rate limit / Serverfehler", label, "HTTP", res.status, reason || "", "Retry", n + 1, "in", retry, "ms");
      if (n + 1 < attempts) await sleep(retry);
    } catch (e) {
      last = e;
      if (e.code === "QUOTA_EXCEEDED") throw e;
      console.log("Request-Fehler", label, "Versuch", n + 1, ":", e.message);
      if (n + 1 < attempts) await sleep(3000 * (n + 1));
    }
  }
  throw last || new Error(label + ": Abruf fehlgeschlagen");
}

const audit = JSON.parse(await fs.readFile("data/discography-audit.json", "utf8"));
const artists = audit.artists.map(a => ({ name: a.name, id: a.spotifyArtistId })).filter(a => a.id);
if (artists.length !== 39) throw new Error("Erwartet 39 Profile, erhalten: " + artists.length);

let previousSnapshot = null;
try { previousSnapshot = JSON.parse(await fs.readFile(OUT, "utf8")); } catch {}
const snap = previousSnapshot && Array.isArray(previousSnapshot.artists) ? previousSnapshot : {
  schemaVersion: 2,
  source: "RAP RADAR Cloudflare Worker / Spotify Web API",
  scope: "Eigene Alben, EP-/Single-Veröffentlichungen, vollständige Tracklisten und Gastauftritte; Playlists und Compilation-Sammlungen ausgeschlossen.",
  retrievedAt: new Date().toISOString(),
  phase: "primary_catalogues",
  artists: []
};
const save = async () => {
  snap.updatedAt = new Date().toISOString();
  await fs.writeFile(OUT, JSON.stringify(snap, null, 2) + "\n");
};
const checkpoint = async (label) => {
  await save();
  execFileSync("git", ["config", "user.name", "github-actions[bot]"]);
  execFileSync("git", ["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"]);
  execFileSync("git", ["add", OUT]);
  let hasChanges = true;
  try { execFileSync("git", ["diff", "--cached", "--quiet"], { stdio: "ignore" }); hasChanges = false; } catch {}
  if (!hasChanges) {
    console.log("No snapshot changes to commit:", label);
    return;
  }
  execFileSync("git", ["commit", "-m", "Checkpoint Spotify catalogue: " + label + " [skip ci]"], { stdio: "inherit" });
  execFileSync("git", ["push", "origin", "HEAD:main"], { stdio: "inherit" });
  console.log("REMOTE CHECKPOINT SAVED:", label);
};
// Quota-related failures from earlier runs are retryable, not artist/catalogue failures.
for (const row of snap.artists) {
  if (row.primaryStatus === "error" && (row.errors || []).some(e => /QUOTA_EXCEEDED|HTTP 429|Kontingent/i.test(e))) {
    row.primaryStatus = "pending";
    row.status = "pending";
    row.pauseReason = "Spotify quota; retry when available";
  }
}
let quotaPaused = false;
await save();

const health = await get(API + "/api/health", "Worker health", 30000, 2);
console.log("Spotify configured:", health.spotifyConfigured);
if (!health.spotifyConfigured) throw new Error("Spotify-Zugangsdaten fehlen im Cloudflare-Worker.");

// Phase 1: retrieve all primary release catalogues and tracklists.
// Checkpoint every artist BEFORE feature scans, so long feature catalogues cannot hide completed work.
for (let i = 0; i < artists.length; i++) {
  const a = artists[i];
  let row = snap.artists.find(x => x.spotifyArtistId === a.id);
  if (row?.primaryStatus === "complete") {
    console.log("[" + (i + 1) + "/39] " + a.name + " bereits gespeichert – übersprungen");
    continue;
  }
  row = row || { name: a.name, spotifyArtistId: a.id, releases: [], features: null, errors: [] };
  row.primaryStatus = "started";
  row.status = "started";
  row.errors = row.errors || [];
  console.log("\n[" + (i + 1) + "/39] " + a.name);
  try {
    const q = new URLSearchParams({ artist: a.name, artistId: a.id });
    const disc = await get(API + "/api/artist-releases?" + q, a.name + " releases");
    if (disc.artist?.id !== a.id) throw new Error("Profil-ID stimmt nicht mit der gespeicherten ID überein.");
    row.artist = disc.artist;
    row.catalogComplete = disc.catalog_complete === true;
    row.catalogPages = disc.catalog_pages;
    row.supplementaryTracksChecked = disc.supplementary_tracks_checked;
    row.supplementaryReleasesAdded = disc.supplementary_releases_added;
    const items = (disc.items || []).filter(x =>
      !String(x.rr_type || "").startsWith("Feature") &&
      x.album_type !== "compilation" && x.rr_type !== "Compilation"
    );
    const previous = new Map((row.releases || []).map(x => [x.id, x]));
    row.releases = items.map(x => previous.has(x.id)
      ? { ...previous.get(x.id), ...x }
      : { ...x, tracklist: null, tracklistStatus: "pending" });
    for (let j = 0; j < row.releases.length; j++) {
      const rel = row.releases[j];
      if (rel.tracklistStatus === "complete" && rel.tracklist?.tracks?.length >= Number(rel.total_tracks || rel.tracklist.total_tracks || 0)) continue;
      try {
        const details = await get(API + "/api/album?id=" + encodeURIComponent(rel.id), a.name + " / " + rel.name, 90000, 3);
        rel.tracklist = details;
        rel.tracklistStatus = details.tracks && details.tracks.length >= Number(details.total_tracks || rel.total_tracks || 0) ? "complete" : "incomplete";
        delete rel.tracklistError;
      } catch (e) {
        if (e.code === "QUOTA_EXCEEDED") {
          quotaPaused = true;
          rel.tracklistStatus = "pending";
          rel.tracklistError = e.message;
          console.log("Kontingentpause bei", a.name, "/", rel.name);
        } else {
          rel.tracklistStatus = "error";
          rel.tracklistError = e.message;
          row.errors.push("Tracklist " + rel.name + ": " + e.message);
        }
      }
      if ((j + 1) % 5 === 0 || j === row.releases.length - 1) {
        const index = snap.artists.findIndex(x => x.spotifyArtistId === a.id);
        if (index >= 0) snap.artists[index] = row; else snap.artists.push(row);
        await save();
        console.log("LOCAL CHECKPOINT:", a.name, j + 1, "/", row.releases.length);
      }
      if (quotaPaused) break;
      console.log("  Tracklists", j + 1, "/", row.releases.length, rel.tracklistStatus);
      await sleep(1200);
    }
    if (quotaPaused) {
      row.primaryStatus = "partial";
      row.status = "paused";
      row.pauseReason = "QUOTA_EXCEEDED";
    } else {
      const allTracksComplete = row.releases.every(r => r.tracklistStatus === "complete");
      row.primaryStatus = row.catalogComplete && allTracksComplete ? "complete" : "partial";
      row.status = row.primaryStatus;
      row.featuresStatus = row.featuresStatus || "pending";
      row.primaryRetrievedAt = new Date().toISOString();
    }
  } catch (e) {
    if (e.code === "QUOTA_EXCEEDED") {
      quotaPaused = true;
      row.primaryStatus = row.releases.length ? "partial" : "pending";
      row.status = "paused";
      row.pauseReason = "QUOTA_EXCEEDED";
      console.log("Spotify-Kontingent erreicht; restliche Künstler bleiben unangetastet.");
    } else {
      row.primaryStatus = "error";
      row.status = "error";
      row.errors.push("Katalog: " + e.message);
    }
  }
  const index = snap.artists.findIndex(x => x.spotifyArtistId === a.id);
  if (index >= 0) snap.artists[index] = row; else snap.artists.push(row);
  await checkpoint(a.name + " primary");
  console.log("  Gespeichert:", row.primaryStatus, row.releases.length, "Releases");
  if (quotaPaused) break;
}

// Phase 2: scan features only after all primary catalogues have been checkpointed.
if (!quotaPaused) {
snap.phase = "features";
await save();
for (let i = 0; i < artists.length; i++) {
  const a = artists[i];
  const row = snap.artists.find(x => x.spotifyArtistId === a.id);
  if (!row || row.primaryStatus !== "complete") continue;
  if (row.featuresStatus === "complete") continue;
  console.log("\n[Features " + (i + 1) + "/39] " + a.name);
  try {
    const q = new URLSearchParams({ artist: a.name, artistId: a.id });
    row.features = await get(API + "/api/artist-features?" + q, a.name + " features", 180000, 2);
    row.featuresStatus = row.features.appears_on_complete === true &&
      Number(row.features.tracklists_incomplete || 0) === 0 ? "complete" : "partial";
  } catch (e) {
    if (e.code === "QUOTA_EXCEEDED") {
      quotaPaused = true;
      row.featuresStatus = "pending";
      row.pauseReason = "QUOTA_EXCEEDED";
      console.log("Feature-Scan pausiert: Spotify-Kontingent ausgeschöpft.");
    } else {
      row.featuresStatus = "error";
      row.errors.push("Features: " + e.message);
    }
  }
  row.status = row.primaryStatus === "complete" && row.featuresStatus === "complete" ? "retrieved" : "partial";
  row.retrievedAt = new Date().toISOString();
  await checkpoint(a.name + " features");
  console.log("  Features:", row.featuresStatus, row.features?.found_tracks ?? "nicht verfügbar");
  if (quotaPaused) break;
}
}

snap.summary = {
  artistsTotal: artists.length,
  primaryComplete: snap.artists.filter(x => x.primaryStatus === "complete").length,
  primaryPartial: snap.artists.filter(x => x.primaryStatus === "partial").length,
  primaryFailed: snap.artists.filter(x => x.primaryStatus === "error").length,
  primaryPaused: snap.artists.filter(x => x.status === "paused" || x.primaryStatus === "pending").length,
  featuresComplete: snap.artists.filter(x => x.featuresStatus === "complete").length,
  featuresPartial: snap.artists.filter(x => x.featuresStatus === "partial").length,
  featuresFailed: snap.artists.filter(x => x.featuresStatus === "error").length,
  ownReleases: snap.artists.reduce((n, x) => n + x.releases.length, 0),
  completeTracklists: snap.artists.reduce((n, x) => n + x.releases.filter(r => r.tracklistStatus === "complete").length, 0),
  incompleteTracklists: snap.artists.reduce((n, x) => n + x.releases.filter(r => r.tracklistStatus !== "complete").length, 0),
  verifiedFeatureTracks: snap.artists.reduce((n, x) => n + Number(x.features?.found_tracks || 0), 0)
};
snap.phase = quotaPaused ? "paused_quota" : "finished";
await save();
console.log("SUMMARY", JSON.stringify(snap.summary));
if (!quotaPaused && (snap.summary.primaryComplete !== 39 || snap.summary.featuresComplete !== 39)) process.exitCode = 1;

// Manual refresh trigger: keep the resumable Spotify catalogue sync runnable after quota rollover.
