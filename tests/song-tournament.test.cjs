const assert = require("node:assert/strict");
const core = require("../song-tournament.js");

assert.deepEqual(core.VALID_SIZES, [4, 8, 16, 32, 64]);
for (const size of core.VALID_SIZES) {
  const songs = Array.from({ length: size }, (_, index) => ({
    id: "spotify-" + index,
    name: "Song " + (index + 1),
    artist: "Artist",
    album: "Album"
  }));
  const state = core.createTournament(songs, size===64 ? "random" : "custom", "Test", () => 0.37);
  assert.equal(state.size, size);
  assert.equal(state.rounds[0].duels.length, size / 2);
  assert.equal(state.rounds[0].songs.length, size);
  assert.equal(state.roundNames.length, Math.log2(size));

  let safety = 0;
  while (!state.champion) {
    const round = state.rounds[state.roundIndex];
    const duelIndex = state.duelIndex;
    const duel = round.duels[duelIndex];
    assert.ok(duel, "current duel must exist");
    const result = core.chooseWinner(state, duelIndex, safety % 2 === 0 ? "a" : "b");
    assert.ok(result, "valid winner selection must be accepted");
    assert.equal(result.winner.id, safety % 2 === 0 ? duel.a.id : duel.b.id);
    assert.equal(core.chooseWinner(state, duelIndex, "a"), null, "a duel cannot be decided twice");
    safety++;
    assert.ok(safety <= size - 1, "tournament must finish within exactly N-1 duels");
  }

  assert.equal(state.completedDuels, size - 1);
  assert.equal(state.champion.id.length > 0, true);
  assert.equal(state.rounds.length, Math.log2(size));
  assert.equal(state.rounds.at(-1).duels.length, 1);
  assert.equal(state.rounds.at(-1).duels[0].winner.id, state.champion.id);

  for (const round of state.rounds) {
    const participants = round.duels.flatMap(duel => [duel.a.id, duel.b.id]);
    assert.equal(new Set(participants).size, participants.length, "each song appears only once per round");
    assert.ok(round.duels.every(duel => duel.winner), "every completed duel has exactly one winner");
  }
}

for (const invalid of [0, 1, 2, 3, 5, 6, 7, 9, 12, 20, 31, 33, 65]) {
  assert.equal(core.isValidSize(invalid), false);
  assert.throws(() => core.createTournament(
    Array.from({ length: invalid }, (_, i) => ({ id: "x" + i, name: "X" + i })),
    "custom",
    "Invalid"
  ));
}

const duplicated = [
  { id: "same", name: "First" },
  { id: "same", name: "Duplicate" },
  { id: "other", name: "Other" },
  { name: "Missing ID" }
];
assert.deepEqual(core.uniqueSongs(duplicated).map(song => song.id), ["same", "other"]);
assert.equal(core.isValidSize(4), true);
assert.equal(core.isValidSize("16"), true);
assert.equal(core.isValidSize(6), false);

const rotationSongs = ["fresh-a", "fresh-b", "recent-a", "fresh-c", "recent-b", "fresh-d"].map(id => ({ id, name: id }));
const rotatedSongs = core.rotateSongs(rotationSongs, ["recent-a", "recent-b"], () => 0.37);
assert.deepEqual(rotatedSongs.slice(0, 4).map(song => song.id).sort(), ["fresh-a", "fresh-b", "fresh-c", "fresh-d"], "songs from recent battles must be postponed while fresh songs remain");
assert.deepEqual(rotatedSongs.slice(4).map(song => song.id).sort(), ["recent-a", "recent-b"], "recent songs must remain eligible as a fallback");

const locked = core.createTournament(
  Array.from({ length: 4 }, (_, i) => ({ id: "lock-" + i, name: "Lock " + i })),
  "random",
  "Lock test",
  () => 0.5
);
assert.equal(core.chooseWinner(locked, 1, "a"), null, "cannot skip ahead to another duel");
assert.ok(core.chooseWinner(locked, 0, "a"));
assert.equal(core.chooseWinner(locked, 0, "b"), null, "cannot overwrite an existing result");

console.log("Song Tournament bracket sizes, validation, deduplication and winner progression: PASS");
