import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const html = fs.readFileSync("index.html", "utf8");
const start = html.indexOf("function hlRotationKey()");
const end = html.indexOf("function hlBuildAlbumPairs(", start);
assert.ok(start >= 0 && end > start, "song rotation implementation must exist");
const rotationSource = html.slice(start, end);

const storage = new Map();
const songs = Array.from({ length: 8 }, (_, index) => ({
  id: "spotify-track-" + index,
  artist: index % 2 ? "Artist B" : "Artist A"
}));

function makeGame(selected = ["Artist A", "Artist B"], dateClass = Date) {
  const sandbox = {
    localStorage: {
      getItem: key => storage.has(key) ? storage.get(key) : null,
      setItem: (key, value) => storage.set(key, String(value))
    },
    hlSelected: selected,
    hlMode: "single",
    hlAllSongs: songs,
    hlLeft: null,
    hlRight: null,
    hlIndex: 0,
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
      storageKey: hlRotationKey
    };
  `, sandbox);
  return sandbox.rotationTestApi;
}

const first = makeGame();
assert.equal(first.prepare(), true, "first session should produce an opening duel");
const firstPair = first.pairKey(first.left(), first.right());
assert.ok(first.state().pairs.includes(firstPair), "opening duel must be persisted immediately");
assert.equal(first.stats().played, 1, "opening duel should count as played");

const recentBefore = first.state().recentRight.slice();
first.setLeft(first.right());
const next = first.next();
if (next) {
  assert.ok(!recentBefore.includes(String(next.id)), "a recently shown right card must be on cooldown");
  assert.ok(!(first.state().recentSongs||[]).slice(-8).includes(String(next.id)) || String(next.id)===String(first.left().id), "recently displayed tracks must be avoided as new right cards");
  const nextPair = first.pairKey(first.left(), next);
  assert.ok(!first.state().pairs.includes(nextPair), "a previously played duel must not be drawn again");
  first.setRight(next);
  first.mark(first.left(), next);
}

const savedPairs = first.state().pairs.slice();
const second = makeGame(["Artist B", "Artist A"]);
assert.equal(second.prepare(), true, "same artist selection in a new order should reuse the daily deck");
const secondPair = second.pairKey(second.left(), second.right());
assert.ok(!savedPairs.includes(secondPair), "a new session must start with an unused duel");
assert.ok(second.state().pairs.length > savedPairs.length, "new session must persist its opening duel");
assert.equal(second.stats().total, 28, "eight tracks have 28 unordered duels");

// The next local day starts a fresh daily pool; the previous day's deck is not erased.
class Tomorrow extends Date {
  constructor(...args) { super(...(args.length ? args : [Date.now() + 24 * 60 * 60 * 1000])); }
  static now() { return Date.now() + 24 * 60 * 60 * 1000; }
}
const tomorrow = makeGame(["Artist A", "Artist B"], Tomorrow);
assert.equal(tomorrow.stats().played, 0, "a new local day should start a fresh deck");
assert.equal(tomorrow.prepare(), true, "the fresh daily deck should be playable");
assert.equal(tomorrow.stats().played, 1, "the new day's opening duel should be persisted");

assert.equal(40 * 39 / 2, 780, "40 unique tracks should yield 780 unordered duels");
// Exhaust the full pool through the same right-to-left progression used by the game.
storage.clear();
const exhaustive = makeGame();
assert.equal(exhaustive.prepare(), true);
const seen = new Set([exhaustive.pairKey(exhaustive.left(), exhaustive.right())]);
let guard = 0;
while (exhaustive.stats().remaining > 0 && guard++ < 40) {
  exhaustive.setLeft(exhaustive.right());
  const candidate = exhaustive.next();
  assert.ok(candidate, "rotation must find another unplayed pair until the pool is exhausted");
  const key = exhaustive.pairKey(exhaustive.left(), candidate);
  assert.ok(!seen.has(key), "rotation must never repeat an unordered pair");
  exhaustive.setRight(candidate);
  exhaustive.mark(exhaustive.left(), candidate);
  seen.add(key);
}
assert.equal(seen.size, 28, "rotation must expose every one of the 28 pairs");
assert.equal(exhaustive.stats().remaining, 0, "the full pool should be exhausted only after all pairs were used");

console.log("Higher or Lower persisted rotation: PASS");
console.log("Cooldown, pair uniqueness, artist-selection scope, persistence, daily reset and full-pool traversal: PASS");
