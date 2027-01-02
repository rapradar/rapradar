import fs from "node:fs";
import assert from "node:assert/strict";

const ledger = JSON.parse(fs.readFileSync("data/discography-audit.json", "utf8"));
assert.equal(ledger.schemaVersion, 1);
assert.equal(ledger.artists.length, 39, "The ledger must cover all 39 configured artists.");
assert.equal(new Set(ledger.artists.map(a => a.name)).size, 39, "Artist names must be unique.");

for (const artist of ledger.artists) {
  assert.ok(["not_started", "partial", "complete"].includes(artist.status), artist.name);
  for (const release of [...artist.albums, ...artist.eps]) {
    assert.ok(release.title && release.releaseDate, artist.name + ": release metadata");
    assert.ok(Array.isArray(release.tracks), artist.name + ": tracks must be an array");
    const positions = release.tracks.map(t => t.position);
    assert.deepEqual(positions, positions.map((_, i) => i + 1), artist.name + " / " + release.title + ": track order");
    for (const track of release.tracks) {
      assert.ok(track.title, artist.name + ": blank track title");
      if (track.kworbStreams !== null) {
        assert.ok(Number.isInteger(track.kworbStreams) && track.kworbStreams >= 0, artist.name + " / " + release.title + ": Kworb streams must be a non-negative integer");
        assert.equal(track.kworbStatus, "matched_exact_title", artist.name + " / " + release.title + ": streamed tracks need an exact-title match");
        assert.ok(track.kworbSourceUrl && track.kworbSnapshotDate, artist.name + " / " + release.title + ": streamed tracks need a source and snapshot date");
      }
      if (track.spotifyTrackId) {
        assert.match(track.spotifyTrackId, /^[A-Za-z0-9]{22}$/, artist.name + " / " + release.title + ": invalid Spotify track ID");
        assert.equal(track.spotifyTrackUrl, "https://open.spotify.com/track/" + track.spotifyTrackId);
        assert.ok(track.spotifyIdStatus, artist.name + " / " + release.title + ": Spotify ID needs verification status");
      }
    }
  }
}

const cave = ledger.artists.find(a => a.name === "CAVE");
assert.equal(cave.albums.find(a => a.title === "DEMO").tracks.length, 15);
const saliou = ledger.artists.find(a => a.name === "Saliou");
assert.equal(saliou.albums.length, 4);
assert.equal(saliou.albums.reduce((n, a) => n + a.tracks.length, 0), 47);
const pashanim = ledger.artists.find(a => a.name === "Pashanim");
assert.equal(pashanim.albums.length, 3);
assert.equal(pashanim.eps.length, 1);

console.log("Discography audit ledger OK: 39 artists; unverified streaming values remain unset.");
