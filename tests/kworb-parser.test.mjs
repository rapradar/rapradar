import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const worker = fs.readFileSync("worker/src/index.js", "utf8");
const start = worker.indexOf("function decodeKworbText(");
const end = worker.indexOf("function parseKworbAlbumPage(", start);
assert.ok(start >= 0 && end > start, "Kworb parser functions must exist");

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(worker.slice(start, end) + `
  globalThis.parse = parseKworbPage;
`, sandbox);

const fixture = `
  <div>Last updated: 2026/11/30</div>
  <table>
    <tr><td>Streams</td><td>132,359,000</td><td>95,701,725</td><td>63,027,317</td><td>36,657,275</td></tr>
    <tr><td>Daily</td><td>104,404</td><td>94,838</td><td>68,726</td><td>9,566</td></tr>
    <tr><td>Tracks</td><td>35</td><td>30</td><td>22</td><td>5</td></tr>
    <tr><td><a href="https://open.spotify.com/track/0123456789012345678901">Daily</a></td><td>1,936,196</td><td>1,511</td></tr>
  </table>`;
const parsed = sandbox.parse(fixture);
assert.equal(parsed.daily, 104404, "artist daily streams must come from the summary row");
assert.equal(parsed.songs.length, 1, "the song titled Daily must remain in the song list");
assert.equal(parsed.songs[0].title, "Daily");
assert.equal(parsed.songs[0].streams, 1936196, "song lifetime streams must remain intact");
assert.equal(parsed.songs[0].daily, 1511, "song daily streams must remain intact");

console.log("Kworb summary/song-title collision regression: PASS");
