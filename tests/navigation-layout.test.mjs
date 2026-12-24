import assert from "node:assert/strict";
import fs from "node:fs";

const html=fs.readFileSync("index.html","utf8");
const worker=fs.readFileSync("worker/src/index.js","utf8");

assert.match(html,/id="openHigherLower"/);
assert.match(html,/id="openTracklistDetective"/);
assert.doesNotMatch(html,/id="openReleaseOrder"|id="releaseOrderSetup"|id="releaseOrderPlay"/);
assert.match(html,/id="concerts"/);
assert.match(html,/data-open="concerts"/);
assert.match(html,/function rrGoBack\(/);
assert.match(html,/rrBackToGames\(\)\{rrShowNewGame\("gameHome",true\);\}/);
assert.ok(html.includes('// Do not call show("games") here'), "game navigation must avoid recursive show() calls");
assert.ok(!html.includes('  show("games",push);'), "rrShowNewGame must activate the games view directly");
assert.match(html,/\$\("gameBackToList"\)\.onclick=\(\)=>rrBackToGames\(\)/);
assert.ok(html.includes('document.querySelectorAll("[data-newgame-back]").forEach(btn=>btn.onclick=()=>rrBackToGames());'));
assert.match(html,/rrShowNewGame\("higherLowerPlay",true\)/);
assert.match(html,/rrShowNewGame\("tracklistPlay",true\)/);
assert.match(html,/id="gamePlayBackToList"/);
assert.ok(html.includes('$("gamePlayBackToList").onclick=()=>rrBackToGames();'));
assert.ok(html.includes("grid-auto-rows:minmax(184px,auto)"));
assert.match(html,/\.game-instructions,\.game-instructions \*\{color:#20231f!important\}/);
assert.match(html,/@media\(min-width:1100px\)/);
assert.match(html,/\.wrap\{max-width:1320px/);
assert.match(html,/#languageToggle,#refresh\{width:42px;height:38px;min-width:42px/);
assert.match(worker,/Date\.now\(\)-last >= 24\*60\*60\*1000/);
assert.match(worker,/Date\.now\(\)-lastChecked < 24\*60\*60\*1000/);

console.log("Navigation, game scope, contrast, language sizing and laptop layout: PASS");
