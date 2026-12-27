import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const CATALOG = "data/published-spotify-catalog.json";
const SNAPSHOT = "data/kworb-catalog-snapshot.json";
const artists = [
  ["CAVE", "2LAMcjEMXfL8mWohcAkCF9"],
  ["Ché Salah", "6WOkXoxrbPnZXLHVcNqJCT"],
  ["Dorian", "3Wxidvy1joh0HaRNyvpIdb"],
  ["Jamin", "742hF8NzfLAfwg7pwSh1x9"],
  ["Jazeek", "1E8mXBWN7AXZCOPYbOky4J"],
  ["Kane", "7g8mQetiw4nzFyy0i9RTvf"],
  ["Milano", "4Jd9XCHzRXTB7ZPPVzJoUm"],
  ["Saliou", "0IVTMmy722V3uUa9dqIHnY"],
  ["Shindy", "5j21TGkrNEAJe3gG9VlS34"],
  ["Kalim", "2NJWI8byqTSqDaJRnqJY2z"],
  ["Lolito", "76LT1zhDz5oUDEwc8RQmBm"],
  ["Sean OK", "1bsrTaW6CckCpXMVCVRD2y"],
  ["Pashanim", "34LetYSjEuG2fBb4Z8PwPg"],
  ["Noe Jr", "0hCPrQ4xXYlfnTMfOkzgXk"],
  ["Sosa La M", "6bM6rpwjhvxuKSQ2OJ2eQC"],
  ["YC", "2F0M1eZ2BZFNFPCq3eKCtA"],
  ["Thizzy52", "1dVKBw8iMPpS1almxwIVI3"],
  ["Luciano", "3CJKkU0XuElRT1z8rEtIYg"],
  ["Reezy", "1ul8iLt2WnFe2UIyovjg7q"],
  ["PaulK", "721tVsXwxU1C96H1BQM5P6"],
  ["Amo", "3F2BUPEkX9IDaRYAeJN0Gh"],
  ["Aymen", "28TqrmNSPiKo5w3WVb3A3N"],
  ["Nimo", "3ZuBEj9ppJe8GSdKaMTfMN"],
  ["Boondawg", "46RrxZVxLkgEbraenPAmbz"],
  ["Benno!", "1EZIni3W4CmC2bTy75Q053"],
  ["Pajel", "1bpI6QDUqmfKmV0Tlhj0Jm"],
  ["Pepino", "0lE1by0S3JE5W2BrEopkUh"],
  ["Marlo", "6ioU7VVUMpOhlsD1b9A4xP"],
  ["Idolinjo", "7slJ8mgbVwvyPEzQMJ5qYO"],
  ["Billa Joe", "72y6W9pGy97xTM44dwy3F6"],
  ["Faroon", "39KEQQAG9JhIt71g9NEVhh"],
  ["Summer Cem", "697ZbUKLJSEWWhtayAGxBY"],
  ["Sampagne", "3drqpTL4sQOckmAfF9i1wg"],
  ["Dardan", "3pjq2pDV9RR6VY55wBjVnp"],
  ["Azet", "7vohy1W7YNLxHynG44UFjS"],
  ["Drake", "3TVXtAsR1Inumwj472S9r4"],
  ["Don Toliver", "4Gso3d4CscCijv0lmajZWs"],
  ["PARTYNEXTDOOR", "2HPaUgqeutzr3jx5a9WyDV"],
  ["Chris Brown", "7bXgB6jMjp9ATFy66eO08Z"]
];

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const decode = s => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"')
  .replace(/&#0*39;/g, "'").replace(/&#x0*27;/gi, "'")
  .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const textOf = html => decode(html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());

function parseKworb(html, artist, artistId) {
  const updated = html.match(/Last updated:\s*(\d{4}\/\d{2}\/\d{2})/i)?.[1] || null;
  const rows = new Map();
  const trMatches = html.match(/<tr\b[\s\S]*?<\/tr>/gi) || [];
  for (const tr of trMatches) {
    const spotifyId = tr.match(/open\.spotify\.com\/track\/([A-Za-z0-9]+)/i)?.[1];
    if (!spotifyId) continue;
    const cells = [...tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m => m[1]);
    const rawTitle = textOf(cells[0] || "");
    const feature = /^\s*\*/.test(rawTitle);
    const title = rawTitle.replace(/^\s*\*\s*/, "");
    const numeric = cells.slice(1).map(textOf).map(x => x.replace(/,/g, "").trim())
      .filter(x => /^\d+$/.test(x)).map(Number);
    if (!numeric.length) continue;
    rows.set(spotifyId, {
      streams: numeric[0],
      daily: numeric.length > 1 ? numeric[1] : null,
      title,
      feature,
      updated,
      source: `https://kworb.net/spotify/artist/${artistId}_songs.html`
    });
  }
  return { artist, artistId, updated, source: `https://kworb.net/spotify/artist/${artistId}_songs.html`, rows };
}

const catalog = JSON.parse(readFileSync(CATALOG, "utf8"));
let kworbSnapshot = { schemaVersion: 1, source: "Kworb public Spotify artist song pages", updatedAt: null, artists: {} };
try { kworbSnapshot = JSON.parse(readFileSync(SNAPSHOT, "utf8")); } catch {}
kworbSnapshot.artists ||= {};
let totalTracks = 0, matchedTracks = 0, uniqueMatched = 0, publishedArtists = 0;
for (const [name, id] of artists) {
  const url = `https://kworb.net/spotify/artist/${id}_songs.html`;
  const artist = catalog.artists.find(x => x.name === name) || null;
  let parsed = null, lastError = null;
  for (const host of ["https://www.kworb.net", "https://kworb.net"]) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const pageUrl = `${host}/spotify/artist/${id}_songs.html`;
        const response = await fetch(pageUrl, { headers: {
          "user-agent": "Mozilla/5.0 (compatible; RAP-RADAR/1.0; +https://rap-radar.github.io/rapradar/)",
          "accept": "text/html,application/xhtml+xml"
        } });
        const html = await response.text();
        if (!response.ok) throw new Error(`HTTP ${response.status}; ${html.slice(0, 180).replace(/\\s+/g," ")}`);
        if (!html.includes("Spotify Top Songs")) throw new Error(`unexpected page (${html.length} chars): ${html.slice(0,180).replace(/\\s+/g," ")}`);
        const candidate = parseKworb(html, name, id);
        if (!candidate.rows.size) throw new Error(`page parsed but no linked Spotify track rows found (${html.length} chars)`);
        parsed = candidate;
        break;
      } catch (error) {
        lastError = error;
        await sleep(1200 * attempt);
      }
    }
    if (parsed) break;
  }
  if (!parsed) {
    kworbSnapshot.artists[name] = { status: "fetch_or_parse_error", artistId: id, url, checkedAt: new Date().toISOString(), error: String(lastError) };
    if (artist) artist.kworbSource = { status: "fetch_or_parse_error", url, error: String(lastError) };
    console.error(`${name}: Kworb-Seite nicht abrufbar/parsebar: ${String(lastError)}`);
    writeFileSync(SNAPSHOT, JSON.stringify(kworbSnapshot, null, 2) + "\\n");
    writeFileSync(CATALOG, JSON.stringify(catalog, null, 2) + "\\n");
    await sleep(900);
    continue;
  }
  const seen = new Set();
  const catalogTrackIds = new Set();
  const trackOccurrences = [];
  let matched = 0, matchedById = 0, matchedByTitle = 0;
  const normalizeTitle = value => String(value || "")
    .normalize("NFKC").toLocaleLowerCase("de")
    .normalize("NFD").replace(/[\\u0300-\\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
  for (const release of artist?.releases || []) {
    for (const track of release.tracklist?.tracks || []) {
      totalTracks++;
      catalogTrackIds.add(String(track.id));
      trackOccurrences.push(track);
      const value = parsed.rows.get(String(track.id));
      if (!value) continue;
      track.kworb = { ...value, artist: name, status: "matched_by_spotify_track_id" };
      matched++; matchedById++; seen.add(String(track.id));
    }
  }
  // Conservative fallback: map by artist + exact normalized title only when both
  // the Kworb row and the unmatched catalogue occurrence are unique.
  const kworbByTitle = new Map();
  for (const [spotifyTrackId, value] of parsed.rows.entries()) {
    const key = normalizeTitle(value.title);
    if (!key) continue;
    if (!kworbByTitle.has(key)) kworbByTitle.set(key, []);
    kworbByTitle.get(key).push({ spotifyTrackId, value });
  }
  const catalogByTitle = new Map();
  for (const track of trackOccurrences) {
    if (parsed.rows.has(String(track.id))) continue;
    const key = normalizeTitle(track.name);
    if (!key) continue;
    if (!catalogByTitle.has(key)) catalogByTitle.set(key, []);
    catalogByTitle.get(key).push(track);
  }
  const usedKworbIds = new Set(seen);
  for (const [key, tracks] of catalogByTitle.entries()) {
    const candidates = kworbByTitle.get(key) || [];
    if (tracks.length !== 1 || candidates.length !== 1) continue;
    const candidate = candidates[0];
    if (usedKworbIds.has(candidate.spotifyTrackId)) continue;
    tracks[0].kworb = {
      ...candidate.value, artist: name, matchedSpotifyTrackId: candidate.spotifyTrackId,
      status: "matched_by_artist_and_title"
    };
    matched++; matchedByTitle++; usedKworbIds.add(candidate.spotifyTrackId);
  }
  const kworbCatalog = [...parsed.rows.entries()].map(([spotifyTrackId, value]) => ({
    ...value,
    spotifyTrackId,
    spotify_url: `https://open.spotify.com/track/${spotifyTrackId}`,
    artist: name,
    status: "kworb_track_id_verified"
  }));
  kworbSnapshot.artists[name] = {
    status: "fetched", artistId: id, updated: parsed.updated, source: parsed.source,
    checkedAt: new Date().toISOString(), rows: kworbCatalog
  };
  if (!artist) {
    console.log(`${name}: ${kworbCatalog.length} Kworb-Tracks gesichert; Diskografie noch nicht im veröffentlichten Katalog.`);
    writeFileSync(SNAPSHOT, JSON.stringify(kworbSnapshot, null, 2) + "\\n");
    await sleep(900);
    continue;
  }
  publishedArtists++;
  artist.kworbCatalog = kworbCatalog;
  artist.kworbFeatureTracks = kworbCatalog.filter(row => row.feature);
  artist.kworbStandaloneTracks = kworbCatalog.filter(row => !row.feature && !catalogTrackIds.has(String(row.spotifyTrackId)));
  artist.kworbSource = {
    status: "fetched", updated: parsed.updated, url: parsed.source, rows: parsed.rows.size,
    matchedTrackOccurrences: matched, matchedBySpotifyTrackId: matchedById, matchedByUniqueTitle: matchedByTitle, matchedUniqueTrackIds: seen.size + matchedByTitle,
    featureRows: artist.kworbFeatureTracks.length,
    unmatchedLeadRows: artist.kworbStandaloneTracks.length
  };
  matchedTracks += matched;
  uniqueMatched += seen.size;
  console.log(`${name}: ${matched} Tracklist-Einträge gemappt / ${seen.size} eindeutige IDs; Kworb-Stand ${parsed.updated || "unbekannt"}; ${parsed.rows.size} Kworb-Tracks`);
  writeFileSync(CATALOG, JSON.stringify(catalog, null, 2) + "\\n");
  await sleep(900);
}
catalog.kworbUpdatedAt = new Date().toISOString();
kworbSnapshot.updatedAt = catalog.kworbUpdatedAt;
catalog.kworbMapping = {
  method: "exact_spotify_track_id_then_unique_artist_title",
  artists: artists.length,
  artistsWithPublishedCatalog: publishedArtists,
  trackOccurrences: totalTracks,
  matchedTrackOccurrences: matchedTracks,
  matchedUniqueTrackIdsSummed: uniqueMatched,
  kworbRows: catalog.artists.filter(x => artists.some(a => a[0] === x.name)).reduce((n, x) => n + (x.kworbCatalog?.length || 0), 0),
  featureRows: catalog.artists.filter(x => artists.some(a => a[0] === x.name)).reduce((n, x) => n + (x.kworbFeatureTracks?.length || 0), 0),
  unmatchedLeadRows: catalog.artists.filter(x => artists.some(a => a[0] === x.name)).reduce((n, x) => n + (x.kworbStandaloneTracks?.length || 0), 0)
};
writeFileSync(CATALOG, JSON.stringify(catalog, null, 2) + "\n");
execFileSync("git", ["config", "user.name", "github-actions[bot]"]);
execFileSync("git", ["config", "user.email", "41898282+users.noreply.github.com"]);
execFileSync("git", ["add", CATALOG, SNAPSHOT]);
try {
  execFileSync("git", ["diff", "--cached", "--quiet"], { stdio: "ignore" });
  console.log("No new Kworb values to save.");
} catch {
  execFileSync("git", ["commit", "-m", "Add exact Kworb stream mappings for published artists"]);
  execFileSync("git", ["fetch", "origin", "main"]);
  execFileSync("git", ["rebase", "origin/main"]);
  execFileSync("git", ["push", "origin", "HEAD:main"]);
}
console.log(`TOTAL: ${matchedTracks}/${totalTracks} tracklist entries mapped across ${publishedArtists} published artists; Kworb checked for ${artists.length} artists.`);
