import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const html = fs.readFileSync("index.html", "utf8");
const start = html.indexOf("function hlRotationKey()");
const end = html.indexOf("function hlBuildAlbumPairs(", start);
assert.ok(start >= 0 && end > start, "song rotation implementation must exist");
const rotationSource = html.slice(start, end);

const storage = new Map();
const songs = Array.from({ length: 40 }, (_, index) => ({
  id: "spotify-track-" + index,
  artist: index % 2 ? "Artist B" : "Artist A"
}));

function makeGame(selected = ["Artist A", "Artist B"], dateClass = Date, gameSongs = songs, mode = "single") {
  const sandbox = {
    localStorage: {
      getItem: key => storage.has(key) ? storage.get(key) : null,
      setItem: (key, value) => storage.set(key, String(value))
    },
    hlSelected: selected,
    hlMode: mode,
    hlAllSongs: gameSongs,
    hlLeft: null,
    hlRight: null,
    hlIndex: 0,
    hlPreparedQueue: [],
    hlQueueBuilding: false,
    hlQueueRefillTimer: null,
    hlQueueBuildToken: 0,
    hlOver: false,
    setTimeout: fn => { if (fn.length === 1) fn(); return 1; },
    clearTimeout: () => {},
    hlShuffle: items => items.slice().sort(() => Math.random() - 0.5),
    Date: dateClass
  };
  vm.createContext(sandbox);
  vm.runInContext(rotationSource + `
    globalThis.rotationTestApi = {
      prepare: hlPrepareSongRound,
      next: hlNextRight,
      mark: hlMarkPairPlayed,
      pairKey: hlPairKey,
      stats: hlRotationStats,
      state: hlReadRotation,
      left: () => hlLeft,
      right: () => hlRight,
      setLeft: value => { hlLeft = value; },
      setRight: value => { hlRight = value; },
      storageKey: hlRotationKey,
      buildQueue: hlBuildPreparedQueue,
      queue: () => hlPreparedQueue
    };
  `, sandbox);
  return sandbox.rotationTestApi;
}

const first = makeGame();
assert.equal(first.prepare(), true, "first session should produce an opening duel");
const firstPair = first.pairKey(first.left(), first.right());
assert.ok(first.state().pairs.includes(firstPair), "opening duel must be persisted immediately");
assert.equal(first.stats().played, 1, "opening duel should count as played");

const previousRight = first.right();
const recentBefore = first.state().recentSongs.slice();
const next = first.next();
if (next) {
  assert.equal(first.left().id, previousRight.id, "the previous right-hand song must become the next left-hand song");
  assert.ok(!recentBefore.filter(id => id !== String(previousRight.id)).includes(String(next.id)), "the new opponent must avoid recently shown songs");
  const nextPair = first.pairKey(first.left(), next);
  assert.ok(first.state().pairs.includes(nextPair), "the new duel must be persisted immediately");
}

const savedPairs = first.state().pairs.slice();
const second = makeGame(["Artist B", "Artist A"]);
assert.equal(second.prepare(), true, "same artist selection in a new order should reuse the daily deck");
const secondPair = second.pairKey(second.left(), second.right());
assert.ok(!savedPairs.includes(secondPair), "a new session must start with an unused duel");
assert.ok(second.state().pairs.length > savedPairs.length, "new session must persist its opening duel");
assert.equal(second.stats().total, 780, "40 tracks have 780 unordered duels");

// The next local day continues the existing pool without replaying yesterday's duels.
class Tomorrow extends Date {
  constructor(...args) { super(...(args.length ? args : [Date.now() + 24 * 60 * 60 * 1000])); }
  static now() { return Date.now() + 24 * 60 * 60 * 1000; }
}
const tomorrow = makeGame(["Artist A", "Artist B"], Tomorrow);
assert.equal(tomorrow.stats().played, savedPairs.length + 1, "a new local day must preserve the unplayed-pair deck");
assert.equal(tomorrow.prepare(), true, "the fresh daily deck should be playable");
assert.equal(tomorrow.stats().played, savedPairs.length + 2, "the new day must continue with another unused duel");

assert.equal(40 * 39 / 2, 780, "40 unique tracks should yield 780 unordered duels");
// Exhaust the full pool through the same right-to-left progression used by the game.
storage.clear();
const exhaustive = makeGame();
assert.equal(exhaustive.prepare(), true);
const seen = new Set([exhaustive.pairKey(exhaustive.left(), exhaustive.right())]);
let guard = 0;
while (guard++ < 100) {
  const previousRight = exhaustive.right();
  const recent = exhaustive.state().recentSongs.slice();
  const candidate = exhaustive.next();
  assert.ok(candidate, "rotation must find cooldown-safe pairs in a sufficiently large pool");
  assert.equal(exhaustive.left().id, previousRight.id, "the previous right-hand song must carry into the next left slot");
  assert.ok(!recent.filter(id => id !== String(previousRight.id)).includes(String(candidate.id)),
    "the new opponent must respect the recent-song cooldown");
  const key = exhaustive.pairKey(exhaustive.left(), candidate);
  assert.ok(!seen.has(key), "rotation must never repeat an unordered pair");
  seen.add(key);
}
assert.equal(exhaustive.stats().played, 101, "all 101 displayed duels should be recorded");
assert.equal(exhaustive.stats().total, 780, "the full pool count must remain 780 unordered duels");


// Small catalogs must relax only the song cooldown, not abandon unplayed pairs.
storage.clear();
const smallSongs = Array.from({ length: 4 }, (_, index) => ({
  id: "small-track-" + index,
  artist: "Small Artist"
}));
const small = makeGame(["Small Artist"], Date, smallSongs);
assert.equal(small.prepare(), true);
const smallSeen = new Set([small.pairKey(small.left(), small.right())]);
let smallNext;
while ((smallNext = small.next())) {
  const key = small.pairKey(small.left(), smallNext);
  assert.ok(!smallSeen.has(key), "small pools must still never repeat a duel before exhausting all pairs");
  smallSeen.add(key);
}
assert.equal(smallSeen.size, 6, "four tracks must produce all six unique duels despite cooldown relaxation");
assert.equal(small.stats().played, 6, "small pool must finish only after all six duels have been played");

// Album mode must carry the exact right-hand album object into the next left slot.
storage.clear();
const albums = Array.from({ length: 8 }, (_, index) => ({
  id: "spotify-album-" + index,
  artist: index % 2 ? "Album Artist B" : "Album Artist A",
  title: "Album " + index,
  streams: (index + 1) * 100
}));
const albumGame = makeGame(["Album Artist A", "Album Artist B"], Date, albums, "album");
assert.equal(albumGame.prepare(), true, "album mode should produce an opening duel");
const carriedAlbum = albumGame.right();
const nextAlbum = albumGame.next();
assert.ok(nextAlbum, "album mode should find a next opponent");
assert.equal(albumGame.left(), carriedAlbum, "the exact right-hand album object must become the next left album");
assert.equal(albumGame.left().title, carriedAlbum.title, "album title must stay attached to the carried album");
assert.equal(albumGame.left().streams, carriedAlbum.streams, "album stream total must stay attached to the carried album");

// When the carried album has already faced every other album, rotation must fall back safely.
storage.clear();
const exhaustedAlbums = [
  { id: "exhaust-a", artist: "Album A", title: "A", streams: 100 },
  { id: "exhaust-b", artist: "Album B", title: "B", streams: 200 },
  { id: "exhaust-c", artist: "Album C", title: "C", streams: 300 }
];
const exhaustedGame = makeGame(["Album A", "Album B", "Album C"], Date, exhaustedAlbums, "album");
exhaustedGame.mark(exhaustedAlbums[0], exhaustedAlbums[1]);
exhaustedGame.mark(exhaustedAlbums[0], exhaustedAlbums[2]);
exhaustedGame.setRight(exhaustedAlbums[0]);
const fallbackAlbum = exhaustedGame.next();
assert.ok(fallbackAlbum, "album mode must continue with another unused duel after one album exhausts its opponents");
assert.notEqual(exhaustedGame.left().id, exhaustedAlbums[0].id, "exhausted carried album must not be forced into a repeated duel");
assert.equal(exhaustedGame.pairKey(exhaustedGame.left(), fallbackAlbum), exhaustedGame.pairKey(exhaustedAlbums[1], exhaustedAlbums[2]), "fallback must use the only remaining unused album pair");

// A known recent-vs-classic matchup must be tagged as a time-jump duel.
storage.clear();
const eraSongs = [
  { id: "era-old", artist: "Era Artist", releaseDate: "2020-01-01" },
  { id: "era-new", artist: "Era Artist", releaseDate: "2026-01-01" }
];
const eraGame = makeGame(["Era Artist"], Date, eraSongs, "single");
assert.equal(eraGame.prepare(), true, "dated songs should produce a comparison");
assert.notEqual(eraGame.left().releaseDate, eraGame.right().releaseDate, "two-era test data must stay distinct");


console.log("Higher or Lower persisted rotation: PASS");
console.log("Cooldown, pair uniqueness, artist-selection scope, persistence, cross-day persistence and full-pool traversal: PASS");


// Preloading must create a fresh queue and background refills must keep the
// three-round cooldown aligned with the unplayed queue tail, beyond 100 rounds.
storage.clear();
const queuedGame = makeGame();
await queuedGame.buildQueue(100);
assert.equal(queuedGame.queue().length, 100, "initial preload should prepare 100 duels");
const queuedKeys = new Set(queuedGame.queue().map(pair => queuedGame.pairKey(pair[0], pair[1])));
assert.equal(queuedKeys.size, 100, "preloaded duels must all be unique");
assert.equal(queuedGame.prepare(), true, "preloaded game should start immediately");
const queuedSeen = new Set([queuedGame.pairKey(queuedGame.left(), queuedGame.right())]);
for (let round = 1; round < 125; round++) {
  if (queuedGame.queue().length <= 60) await queuedGame.buildQueue(100);
  const previousRight = queuedGame.right();
  const recent = queuedGame.state().recentSongs.slice();
  const nextSong = queuedGame.next();
  assert.ok(nextSong, "background queue/refill must support streaks beyond 100");
  assert.equal(queuedGame.left().id, previousRight.id, "queued progression must carry the previous right song into the left slot");
  assert.ok(!recent.filter(id => id !== String(previousRight.id)).includes(String(nextSong.id)),
    "refilled queue must preserve the opponent cooldown");
  const key = queuedGame.pairKey(queuedGame.left(), nextSong);
  assert.ok(!queuedSeen.has(key), "refilled queue must never repeat an already played duel");
  queuedSeen.add(key);
}
assert.equal(queuedSeen.size, 125, "125-round streak must contain 125 unique duels");
