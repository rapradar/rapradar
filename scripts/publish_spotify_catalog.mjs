import { readFileSync, writeFileSync } from "node:fs";

const SNAPSHOT = "data/spotify-catalog-snapshot.json";
const CATALOG = "data/published-spotify-catalog.json";
const snapshot = JSON.parse(readFileSync(SNAPSHOT, "utf8"));
const previous = JSON.parse(readFileSync(CATALOG, "utf8"));
const previousByArtist = new Map((previous.artists || []).map(a => [a.name, a]));

const completeArtists = (snapshot.artists || []).filter(a =>
  a.primaryStatus === "complete" &&
  Array.isArray(a.releases) &&
  a.releases.every(release =>
    release.tracklistStatus === "complete" &&
    Array.isArray(release.tracklist?.tracks) &&
    release.tracklist.tracks.length >= Number(release.total_tracks || release.tracklist.total_tracks || 0)
  )
);

if (completeArtists.length < Number(snapshot.summary?.primaryComplete || 0)) {
  throw new Error("Mindestens eine als vollständig markierte Künstler-Diskografie hat unvollständige Tracklisten; Veröffentlichung abgebrochen.");
}
if (completeArtists.length < 1) throw new Error("Keine vollständigen Künstler zum Veröffentlichen gefunden.");

const normalizeTitle = value => String(value || "")
  .normalize("NFKC").toLocaleLowerCase("de")
  .replace(/[’‘`´]/g, "'").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

const artists = completeArtists.map(row => {
  const old = previousByArtist.get(row.name) || {};
  const oldTracksById = new Map();
  const oldTracksByTitle = new Map();
  for (const release of old.releases || []) {
    for (const track of release.tracklist?.tracks || []) {
      if (track.kworb) {
        oldTracksById.set(String(track.id), track.kworb);
        const key = normalizeTitle(track.name);
        if (!oldTracksByTitle.has(key)) oldTracksByTitle.set(key, []);
        oldTracksByTitle.get(key).push(track.kworb);
      }
    }
  }
  const releases = row.releases.map(release => {
    const tracklist = structuredClone(release.tracklist);
    const usedOldKworb = new Set();
    const tracks = tracklist.tracks.map(track => {
      let kworb = oldTracksById.get(String(track.id));
      if (kworb) usedOldKworb.add(kworb);
      if (!kworb) {
        const candidates = oldTracksByTitle.get(normalizeTitle(track.name)) || [];
        if (candidates.length === 1 && !usedOldKworb.has(candidates[0])) {
          kworb = candidates[0];
          usedOldKworb.add(kworb);
        }
      }
      return kworb ? { ...track, kworb } : track;
    });
    return { ...release, tracklist: { ...tracklist, tracks } };
  });
  return {
    name: row.name,
    spotifyArtistId: row.spotifyArtistId,
    primaryStatus: "complete",
    catalogComplete: true,
    releaseCount: releases.length,
    releases,
    ...(old.kworbSource ? { kworbSource: old.kworbSource } : {}),
    ...(old.kworbCatalog ? { kworbCatalog: old.kworbCatalog } : {}),
    ...(old.kworbFeatureTracks ? { kworbFeatureTracks: old.kworbFeatureTracks } : {}),
    ...(old.kworbStandaloneTracks ? { kworbStandaloneTracks: old.kworbStandaloneTracks } : {})
  };
});

const catalog = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  source: "Complete primary Spotify artist-release catalogues and tracklists; Kworb stream mappings are preserved separately.",
  artists,
  ...(previous.kworbUpdatedAt ? { kworbUpdatedAt: previous.kworbUpdatedAt } : {}),
  ...(previous.kworbMapping ? { kworbMapping: previous.kworbMapping } : {})
};
writeFileSync(CATALOG, JSON.stringify(catalog, null, 2) + "\\n");
console.log("PUBLISHED COMPLETE ARTISTS:", artists.length);
console.log("PUBLISHED RELEASES:", artists.reduce((n, a) => n + a.releases.length, 0));
console.log("PUBLISHED TRACKS:", artists.reduce((n, a) => n + a.releases.reduce((m, r) => m + (r.tracklist?.tracks?.length || 0), 0), 0));
console.log("KWORB PRESERVED:", artists.reduce((n, a) => n + a.releases.reduce((m, r) => m + (r.tracklist?.tracks || []).filter(t => t.kworb?.streams != null).length, 0), 0));
