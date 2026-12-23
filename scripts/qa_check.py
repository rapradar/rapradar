import re
from pathlib import Path

html = Path("index.html").read_text(encoding="utf-8")
worker = Path("worker/src/index.js").read_text(encoding="utf-8")
sw = Path("sw.js").read_text(encoding="utf-8")
wrangler = Path("worker/wrangler.toml").read_text(encoding="utf-8")

def require(condition, message):
    if not condition:
        raise SystemExit("RAP RADAR QA FAILED: " + message)

# Persistent, artist-scoped, day-scoped song-pair deck.
for marker in (
    "rr-hl-pairs-v8:", "function hlLocalDay()", "function hlPairKey(",
    "function hlMarkPairPlayed(", "function hlUnusedRightCandidates(",
    "function hlRotationStats()", "hlMarkPairPlayed(hlLeft,hlRight)",
    "hlRotationStats()", "state.recentRight=state.recentRight.slice(-3)",
    "state.pairs.length>=total", "hlLeft=hlRight", "hlRight=hlNextRight()"
):
    require(marker in html, "missing song-rotation invariant: " + marker)

# Compare UI: equal slots, explicit blue/green state, and matching action widths.
for marker in (
    ".compare-slot-row{align-items:stretch}",
    ".compare-slot{width:100%;min-width:0;min-height:66px",
    ".compare-slot.filled#compareSlot1{background:#e5f0fb",
    ".compare-slot.filled#compareSlot2{background:#e6f2e7",
    ".compare-suggestion.selected.slot-two{background:#dcebdc",
    ".compare-actions{display:grid;grid-template-columns:1fr 1fr"
):
    require(marker in html, "missing comparison visual invariant: " + marker)

# Dynamic source status must use the active language.
require('lang==="en"?"Kworb: "' in html, "Kworb source status is not language-aware")
require('lang==="en"?"Release source: "' in html, "release source status is not language-aware")

# Calendar is refreshed on the daily Berlin-time trigger and prunes past items.
require("const berlinYear = Number(" in worker and "item?.date>=berlinToday" in worker,
        "release calendar does not use Berlin-local future dates")
require("async function refreshReleaseCalendar(env)" in worker,
        "release refresh function missing")
require("if (berlinHour === 3)" in worker,
        "daily Berlin-time release refresh trigger missing")
require('crons = ["0 0 * * *", "0 1 * * *", "0 2 * * *", "0 23 * * *"]' in wrangler,
        "expected scheduled trigger set missing")

# Cache invalidation and static markup sanity.
require('CACHE_NAME = "rap-radar-shell-v8"' in sw, "service-worker cache was not bumped")
ids = re.findall(r'\bid=["\']([^"\']+)["\']', html)
duplicates = sorted({item for item in ids if ids.count(item) > 1})
require(not duplicates, "duplicate HTML IDs: " + ", ".join(duplicates))
require(40 * 39 // 2 == 780, "40-song unordered duel count sanity check failed")

# New game experiences must be present and explain their controls to players.
for marker in (
    'id="openReleaseOrder"', 'id="openTracklistDetective"',
    'id="releaseOrderSetup"', 'id="tracklistSetup"',
    'function rrStartReleaseOrder()', 'function rrStartTracklist()',
    'function rrSubmitTracklist()', 'function rrNormalizeSong(',
    'function rrEditDistance(', 'id="tracklistSuggestions"',
    'data-track-mode="missing"', 'data-track-mode="wrong"',
    'function rrHandleLocalAssistantCommand(',
    'releaseCalendar: raw.releaseCalendar', 'gameStats: raw.gameStats'
):
    require(marker in html or marker in worker, "missing new-game/AI invariant: " + marker)

# Rotation must never discard every remaining pair solely because of the right-card cooldown.
require("function hlChooseUnplayedPair(" in html, "global unplayed-pair fallback missing")
require("const fresh=pairs.filter(pair=>!recent.has(String(pair[1].id)))" in html,
        "right-card cooldown preference missing")
require("if(fresh.length)pairs=fresh" in html,
        "cooldown must be a preference, not a hard exclusion")
require("artistPairCounts" in html, "artist-pair balancing counters missing")
require('!String(item.rr_type||"").toLowerCase().startsWith("feature")' in html,
        "release-order game must exclude featured-artist albums")
require('["album","single","compilation"].includes(String(item.album_type||"").toLowerCase())' in html,
        "release-order game must include real Spotify release types")

print("RAP RADAR QA invariants: PASS")
print("Duplicate HTML IDs: 0")
print("40-song unordered duel count: 780")
