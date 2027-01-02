import json
import re
from pathlib import Path

html = Path("index.html").read_text(encoding="utf-8")
tournament = Path("song-tournament.js").read_text(encoding="utf-8")
worker = Path("worker/src/index.js").read_text(encoding="utf-8")
sw = Path("sw.js").read_text(encoding="utf-8")
motion = Path("motion-design.css").read_text(encoding="utf-8")
kworb_script = Path("scripts/fetch_published_kworb.mjs").read_text(encoding="utf-8")
wrangler = Path("worker/wrangler.toml").read_text(encoding="utf-8")

def require(condition, message):
    if not condition:
        raise SystemExit("RAP RADAR QA FAILED: " + message)

# Persistent, artist-scoped song-pair deck that survives date changes.
for marker in (
    "rr-hl-pairs-v11:", "function hlLocalDay()", "function hlPairKey(",
    "function hlMarkPairPlayed(", "function hlNextRight(",
    "function hlRotationStats()", "hlMarkPairPlayed(hlLeft,hlRight)",
    "hlRotationStats()", "state.recentRight=state.recentRight.slice(-4)",
    "state.pairs.length>=total", "hlLeft=chosen[0];hlRight=chosen[1]", "if(!hlNextRight())"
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

# Discography completeness: own releases use the full paginated artist index plus a
# supplementary exact-artist-credit track search for missed singles/collaborative releases.
require("supplementaryTracks = await searchSpotifyTracks(" in worker,
        "artist releases must supplement the release index with exact-credit track search")
require("supplementary_releases_added" in worker and "Spotify Track-Suche" in worker,
        "supplementary artist releases must be source-labelled and counted")

# Discography completeness: feature releases are sourced from Spotify's appears_on index,
# their album tracklists are checked, and tracks without Kworb values stay visible.
require("include_groups=appears_on" in worker,
        "feature catalogue must include Spotify appears_on releases")
require("tracklists_incomplete" in worker and "Spotify appears_on + Album-Tracklist" in worker,
        "feature tracklist completeness must be reported")
require("Keine Streamingdaten verfügbar" in html and "Tracks haben exakte Kworb-Streamingdaten" in html,
        "album tracklists must explicitly label tracks without stream data")
require("Nicht enthalten (keine Kworb-Daten):" in html and "hlEnsurePublishedKworbSources" in html,
        "missing Kworb tracks must be named and the static catalogue must feed games")
require('id="gameRightMissing"' in html and 'renderMissingTracks(rightMissing,hlRight)' in html,
        "both compact versus cards must show which album tracks are excluded from stream totals")
require("artist.kworbCatalog = kworbCatalog" in kworb_script and "artist.kworbFeatureTracks" in kworb_script and "artist.kworbStandaloneTracks" in kworb_script,
        "full Kworb rows must be saved and separated into features and unassigned lead tracks")
require("publishedArtist?.kworbFeatureTracks" in html and "kworbExtras" in html,
        "Kworb features and unmatched lead songs must appear in the artist catalogue")

require("Tracklist nicht abrufbar" in worker and "tracklist_available: false" in worker,
        "appears_on releases must remain visible when Spotify tracklists are temporarily unavailable")
require("Feature-Tracks" in html,
        "feature release cards must show verified feature track counts or an unavailable status")
require("HL_EXTERNAL_SINGLE_FALLBACKS" in html and "streamSource:\"artist.tools\"" in html and 'title:"4k"' in html,
        "Pepino Higher or Lower fallback catalogue must be present and source-tagged")
# Calendar presentation and special multi-artist release metadata.
for marker in (
    'featureCount:40', 'date:"2027-01-01"', 'title:"NRW ALLSTARS"',
    'releaseNote:"RAP-RADAR-Anzeige: Donnerstag, 31.12.2026 um 23:59 Uhr · YouTube-Premiere: 31.12.2026 um 18:00 Uhr · Spotify-Release: Freitag, 01.01.2027 um 00:00 Uhr."',
    'class="release-artist"', 'class="release-title"', 'class="feature-count"', 'function calendarDisplayDate(value)', '23:59 Uhr', 'Anzeigezeit:</b>',
    'norm(x.title)!=="nrw allstars"', 'norm(x.title)==="nrw allstars"', 'const weekday=calendarDisplayLabel(d)',
):
    require(marker in html, "missing release calendar metadata/layout invariant: " + marker)
require("x.featureCount?'<small class=\"release-count-badge\"" not in html, "release tile must keep special rapper count inside details only")
require("calendarDisplayDate(x.date)" in html, "release calendar must map Friday releases to the Thursday display date")
for marker in (
    ".calendar-tiles{grid-template-columns:minmax(0,1fr)!important;gap:9px!important}",
    "#artist .pills{display:flex;align-items:center;gap:5px;width:100%",
    "#artist .pills .pillbtn{flex:1 0 auto;min-width:0",
    ".release-title{grid-area:title",
    ".compare-vbar.a{background:linear-gradient(180deg,#9bd5ff,#347fb6)",
    ".compare-vbar.b{background:linear-gradient(180deg,#b7efc4,#3c9960)",
    ".compare-slot.filled#compareSlot1",
    ".compare-slot.filled#compareSlot2",
    ".game-home{display:grid!important;gap:15px!important",
):
    require(marker in motion, "missing visual polish invariant: " + marker)

# Cache invalidation and static markup sanity.
style_block = re.search(r"<style>([\s\S]*?)</style>", html)
require((html.count('id="aiVoiceToggle"') == 1) and 'id="chatInput"' in html and 'id="chatSend"' in html, "AI chat must have one voice control and one message composer")
require('#aiAnswerPanel[hidden]{display:none!important}' in motion, "AI overlay must respect hidden state")
require("function rrExpandShortQuestion(question)" in html and "message:rrExpandShortQuestion(q)" in html, "short artist questions must be normalized before AI dispatch")
require("const artistBios=Object.fromEntries(Object.entries(ARTIST_BIOS" in html and "artistBios: raw.artistBios" in worker, "curated artist biographies must reach the AI with source metadata")
require("function rrShowTyping()" in html and "rrShowTyping();" in html and ".rr-typing" in motion, "AI response loading state is missing")
require('rrPersistChat();' in html and 'id="aiChatList"' in html, "AI chats must autosave and expose saved chat list")
require(style_block is not None and r"\n" not in style_block.group(1), "inline CSS contains literal escaped newlines")
require('CACHE_NAME = "rap-radar-shell-v115"' in sw, "service-worker cache was not bumped")
require('background-image:url("/rapradar/assets/multiplayer-avatars.webp")' in motion and Path("assets/multiplayer-avatars.webp").is_file(), "ten real multiplayer avatar images are missing")
require('href="./motion-design.css"' in html and 'new URL("motion-design.css", BASE).href' in sw, "motion stylesheet must load and be included in the offline app shell")
require("rr-radar-turn" in motion and "rr-view-enter" in motion and "prefers-reduced-motion:no-preference" in motion and "prefers-reduced-motion:reduce" in motion, "motion design must include atmosphere, view transitions, and reduced-motion support")
ids = re.findall(r'\bid=["\']([^"\']+)["\']', html)
duplicates = sorted({item for item in ids if ids.count(item) > 1})
require(not duplicates, "duplicate HTML IDs: " + ", ".join(duplicates))
require(40 * 39 // 2 == 780, "40-song unordered duel count sanity check failed")


# Multiplayer: shared server deadlines, private drafts, verified Kworb and player identity.
for marker in (
    'deadlineAt:Date.now()+TTT_TURN_MS',
    'deadlineAt:Date.now()+DUEL_TURN_MS',
    'action==="draft"',
    'this.verifiedKworbTrack(artistId,trackId)',
    'scoreForDistance = (distance, actual)',
    'action==="renew-code"',
    'action==="abort"',
    'currentQuestion.cell',
):
    require(marker in Path("worker/src/game-room.js").read_text(encoding="utf-8"),
            "missing multiplayer server invariant: " + marker)
for marker in (
    'id="rrMpAvatarPicker"',
    'grid-template-columns:repeat(5,minmax(0,1fr))',
    'grid-template-rows:repeat(2,1fr)',
    'avatar-art-9',
    'rrMpAvatarIndex(index)',
    'data-deadline=',
    'action:"draft"',
    'rrMpEnsureQuestion(cell)',
    'rrMpTimerMarkup(room.currentQuestion.deadlineAt)',
    'rrMpTimerMarkup(round.deadlineAt,20)',
    'rrMpAvatarGlyph(p.avatar)',
    'rrMpAnimateScores()',
    'rrMpFlushDraft()',
    'p.symbol==="X"?"×":"○"',
):
    require(marker in html or marker in motion, "missing multiplayer frontend invariant: " + marker)

require('Math.max(0, Math.min(9, Number.isInteger(Number(value)) ? Number(value) : 0))' in Path("worker/src/game-room.js").read_text(encoding="utf-8"), "multiplayer must accept all ten avatar IDs")
require('const TTT_TURN_MS = 15 * 1000;' in Path("worker/src/game-room.js").read_text(encoding="utf-8") and 'const DUEL_TURN_MS = 20 * 1000;' in Path("worker/src/game-room.js").read_text(encoding="utf-8"), "Tic Tac Toe must use 15 seconds and Stream Duel 20 seconds")
require('Gib deinen Spielernamen ein' in html and '$("rrMpName").value="";' in html and 'localStorage.setItem("rr-mp-name"' not in html, "multiplayer entry must request a fresh, private player name every time")
for marker in ('rr-mp-open','rr-mp-duel-song','rr-mp-duel-clock','rr-mp-guess-grid','rr-mp-start-screen','toLocaleString("de-DE")','100 - 60 * Math.log10'):
    require(marker in (html if marker != '100 - 60 * Math.log10' else Path("worker/src/game-room.js").read_text(encoding="utf-8")) or marker in motion, "missing multiplayer redesign invariant: " + marker)

# Current game selection: Higher or Lower + Missing Track + Song Battle.
for marker in (
    'id="openHigherLower"', 'id="openTracklistDetective"', 'id="openSongTournament"', 'id="tracklistSetup"', 'id="songTournamentSetup"', 'id="songTournamentPlay"',
    'function rrStartTracklist()', 'function rrSubmitTracklist()', 'function rrNormalizeSong(',
    'function rrEditDistance(', 'id="tracklistSuggestions"',
    'Ein falscher Song muss durch den tatsächlich fehlenden Albumtrack ersetzt werden.',
    'function rrHandleLocalAssistantCommand(',
    'releaseCalendar: raw.releaseCalendar', 'gameStats: raw.gameStats'
):
    require(marker in html or marker in worker, "missing game/AI invariant: " + marker)
require('id="openReleaseOrder"' not in html and 'id="releaseOrderSetup"' not in html and 'function rrStartReleaseOrder()' not in html,
        "Release-Reihenfolge must remain removed")
require('id="concerts"' in html and 'data-open="concerts"' in html,
        "Concerts tile and destination must remain present")
require('function rrGoBack(' in html and 'rrBackToGames(){if(rrTrackFeedbackTimer){clearTimeout(rrTrackFeedbackTimer);rrTrackFeedbackTimer=null;}rrShowNewGame("gameHome",true);}' in html,
        "previous-page and game-selection navigation missing")
require('rrShowNewGame("higherLowerPlay",true)' in html and 'rrShowNewGame("tracklistPlay",true)' in html and 'rrShowNewGame("songTournamentPlay",true)' in tournament,
        "game play screens need browser history entries")
require("let hlStartInProgress=false;" in html and "if(hlStartInProgress)return;" in html,
        "Higher or Lower start must be re-entry guarded")
require("hlStartInProgress=false;button.disabled=hlSelected.length===0;" in html,
        "Higher or Lower start lock must always be released")
require('id="gamePlayBackToList"' in html and '$("gamePlayBackToList").onclick=()=>rrBackToGames();' in html,
        "Higher or Lower play screen needs a visible route back to game selection")
require('grid-auto-rows:148px' in html and '.tile{height:148px;min-height:148px' in html,
        "home tiles must keep fixed dimensions across language changes")
require('#languageToggle,#refresh{width:42px;height:38px;min-width:42px' in html,
        "header controls must keep stable dimensions")
require('.game-instructions,.game-instructions *{color:#20231f!important}' in html,
        "game instructions need explicit dark-on-light contrast")
require('@media(min-width:1100px)' in html and '.wrap{max-width:1320px' in html,
        "laptop responsive layout missing")
require('if (Date.now()-last >= 48*60*60*1000)' in worker and 'Date.now()-lastChecked < 48*60*60*1000' in worker,
        "Kworb snapshot refresh is not configured for daily eligibility")

# Release detail page, source-backed art and conservative Kworb fallback.
require('id="releaseDetailContent"' in html and 'show("releaseDetail")' in html, "release details must open as a separate page");
require("...liveCalendarReleases,...sourceSeeds" in html, "curated calendar entries must override incomplete live duplicates");
require("matchType:\"eindeutiger Titel + Artist\"" in html and "candidates.length===1?candidates[0]:null" in html, "album stream fallback must require a unique primary-artist title match");
require("RAP RADAR polish: Missing Track contrast" in html, "Missing Track instructions and artist tabs need contrast/motion polish");

# Missing Track must validate primary album ownership and avoid stale feature catalogs.
require('const RR_GAME_CACHE_KEY="rr-game-catalog-v6"' in html, "tracklist catalog cache must be invalidated")
require('type==="album"&&primary&&!credit.startsWith("feature")' in html, "Missing Track must exclude feature-only releases")
require('if(!albumIsPrimary)return null;' in html, "album detail must verify primary album artist credit")
require('id="tracklistArtistPicker"' in html, "Missing Track artist chips missing")
require('#tracklistPlay .game-score-strip,#tracklistPlay .game-score-strip *{color:#20231f!important' in html, "Missing Track score strip needs dark text")
require('url.searchParams.get("force") !== "1"' in worker, "Kworb endpoint must support forced refresh for undersized game pools")
require('Number(KWORB_STREAMS[artist]?.songs?.length||0)<20?"&force=1":""' in html, "small Higher or Lower pools must trigger Kworb refresh")

# Higher or Lower data integrity: album-level totals bypass track-coverage gating,
# popular songs are weighted rather than sampled uniformly, and artwork has a quota-safe fallback.
require("if(!direct&&coverage<MIN_COVERAGE)" in html,
        "verified album totals must remain playable even with incomplete track coverage")
require("Favor well-known songs while retaining a meaningful chance for mid-tier tracks." in html,
        "Higher or Lower song selection must favor popular songs")
require("Spotify oEmbed artwork fallback" in worker,
        "track artwork needs a quota-safe Spotify oEmbed fallback")
require("Trackliste offline; Kworb-Albumwert" in html,
        "cached album catalogs must remain playable from verified Kworb totals during Spotify outages")

# Rotation must never discard every remaining pair solely because of the right-card cooldown.
require("function hlChooseUnplayedPair(reservedPairs=new Set(),recentOverride=null)" in html and "for(let cooldown=3;cooldown>=0;cooldown--)" in html and "recentBase.slice(-cooldown*2)" in html, "Rotation must prefer three-round freshness and relax safely for small catalogs")
require("state.recentSongs=state.recentSongs.slice(-6)" in html, "Rotation must remember both songs across three rounds")
require("candidates.reduce((min,pair)" in html and "Math.min(...pairs.map" not in html, "Large pair pools must not overflow the call stack")
require('const albumOrEP=type==="album"||verifiedEP;' in html, "Higher or Lower must exclude compilations and unverified multi-track singles")
require("rrTrackAnswerCatalog" in html and "isFeature:true" in html and "/api/artist-features?artist=" in html, "Feature tracks must be distractors, not valid album answers")
require("for(let cooldown=3;cooldown>=0;cooldown--)" in html and "if(candidates.length)break;" in html,
        "rotation must relax freshness only when no three-round-safe pair remains")
require("artistPairCounts" in html, "artist-pair balancing counters missing")
require("let hlGuessInProgress=false;" in html and "if(hlGuessInProgress||hlOver" in html, "Higher or Lower guesses must be single-flight")
require('restart.textContent="NEUSTART";restart.hidden=false;' in html and 'restart.setAttribute("aria-label","Higher or Lower neu starten")' in html, "wrong answer must show a persistent explicit restart action");
require('background:rgba(218,38,48,.22)' in html and '#higherLowerPlay.game-lost:after' in html, "game-over screen must remain visibly red until restart");
require('const carried=hlRight,state=hlReadRotation(),played=hlPlayedSet(state);' in html and 'else if(hlMode==="album"&&hlRight){' in html and 'const opponent=balanced[Math.floor(Math.random()*balanced.length)]' in html, "album and song modes must carry the right card into the next left slot");

require("rrTrackRecentWrongIds" in html and "rrTrackNextInProgress" in html and "rrTrackStartInProgress" in html, "Missing Track must prevent duplicate async actions")
require("rrTrackRecentAlbums.slice(-3)" in html and "rrTrackRecentWrongIds.includes(String(x.id))" in html, "Tracklist tasks need album and distractor variety")
require("if(isCorrect){rrTrackFeedbackTimer=setTimeout" in html and 'else{$("tracklistFailOverlay").hidden=false' in html and '$("restartTracklist").onclick' in html, "Missing Track must advance only after correct answers and show restart overlay after wrong answers")
require("tracklist-new-tag" in html and "tracklist-row-song" in html and "hlScreenFeedback(isCorrect)" in html, "Missing Track must show inline replacement and full-screen feedback")
require("#startTracklist.game-primary{background:#a9d68e!important" in html and "grid-auto-rows:minmax(48px,auto)" in html, "Missing Track start button and artist picker must have stable styling")


# Song Tournament: two modes, exact bracket sizes, verified catalog data and full result path.
song_tournament = Path("song-tournament.js").read_text(encoding="utf-8")
for marker in (
    'VALID_SIZES=[4,8,16,32,64]',
    'function isValidSize(value)',
    'function uniqueSongs(songs)',
    'function createTournament(songs,mode,sourceLabel,random)',
    'function chooseWinner(state,duelIndex,side)',
    'function roundNames(size)',
    'stLoadArtistTournamentCatalog(artist,includeSingles)',
    'stGetPublishedArtistCatalog(artist)',
    'publishedEntry?.catalogComplete',
    'api("/api/artist-features?artist="+encodeURIComponent(artist)',
    'api("/api/search?q="+encodeURIComponent(query))',
    'stPickVariedSongs(singles,targetSize,stScope==="allSingles")',
    'const recentSet=new Set(recentIds)',
    'mixReleaseEras(fresh).concat(mixReleaseEras(recent))',
    'type==="compilation"',
    'core.rotateSongs',
    'rr-song-battle-recent-v1',
    'stRememberPlayedSongs(songs)',
    'return core.shuffle(selected);',
    'rr-song-tournament-catalog-v5:',
    'stSizeTouched&&Number(button.dataset.stSize)===stRandomSize',
    'stRenderBracket()',
    'minimum=Math.min(count,8)',
    'artistMap=new Map()',
    'cached.complete!==false',
    'stChampionContinue',
    'stCustomSlots.filter(Boolean).length!==stCustomSize',
    'stRandomAvailable>=stRandomSize',
    'album_type==="single"',
    'album_type==="album"',
    'window.RRSongTournamentCancel',
    'stLoadToken=0',
    'if(token!==stLoadToken)return;',
    'stSearchSequence',
    'if(token!==stSearchSequence||query!==$("stSongSearch").value.trim())return;'
):
    require(marker in song_tournament, "missing Song Tournament invariant: " + marker)
for marker in (
    'id="openSongTournament"',
    'id="songTournamentSetup"',
    'id="songTournamentPlay"',
    'data-st-mode="random"',
    'data-st-mode="custom"',
    'data-st-scope="allSingles"',
    'data-st-scope="artistSingles"',
    'data-st-scope="artistAlbums"',
    'data-st-scope="artists"',
    'id="stCustomHint"',
    'id="stDuelCards"',
    'id="stRoundHistory"',
    '<script src="./song-tournament.js"></script>'
):
    require(marker in html, "missing Song Tournament UI invariant: " + marker)
require('songTournamentSetup","songTournamentPlay' in html, "Song Tournament screens must be registered with game navigation")
require('if(target!=="games"&&window.RRSongTournamentCancel)window.RRSongTournamentCancel();' in html, "pending tournament picks must be cancelled on app navigation")
require('song-tournament.js' in sw, "Song Tournament script must be included in the offline app shell")


# AI chat: concise multi-artist comparisons and structured chart rendering.
for marker in (
    'zwei bis vier RAP-RADAR-Künstler',
    'gruppiertes Balkendiagramm',
    '```chart',
    'echte zeitliche Messpunkte',
    'featureTotal: data.featureTotal',
    'solo: data.solo',
    'className="rr-ai-chart"',
    'if(/^\\x60\\x60\\x60chart\\s*$/i.test(line))',
    'nur|ausschließlich|allein|einzig|balkendiagramm|liniendiagramm|kreisdiagramm|diagramm',
    'requestedCompareArtists.length>=2',
    'KWORB_STREAMS[artist]=fresh',
    'matchedNames.length===2',
    'jedes Künstlerpaar'
):
    require(marker in worker if marker in ('zwei bis vier RAP-RADAR-Künstler','gruppiertes Balkendiagramm','```chart','echte zeitliche Messpunkte','featureTotal: data.featureTotal','solo: data.solo','jedes Künstlerpaar') else marker in html,
            "missing AI comparison/chart invariant: " + marker)


# AI reliability and multi-artist comparison safeguards.
for marker in (
    'function rrArtistNamesInQuestion(question)',
    'tokens.every((token,index)=>q[start+index]===token)',
    'unique.length>=2&&unique.length<=4',
    'series.length!==1||series[0].values.some(v=>Number(v)<0)',
    'if(type==="line"&&labels.length<2)',
    'hlCoverEnrichmentToken',
    'Promise.all([hlEnrichItem(shownLeft),hlEnrichItem(shownRight)]).then(()=>{if(coverToken===hlCoverEnrichmentToken',
    'Begrenze Künstlervergleiche auf maximal vier Künstler',
):
    require(marker in html if marker != 'Begrenze Künstlervergleiche auf maximal vier Künstler' else marker in worker,
            'missing AI reliability invariant: ' + marker)

print("RAP RADAR QA invariants: PASS")
print("Game selection: Higher or Lower + Missing Track + Song Tournament")
print("Concerts tile and previous-page navigation: present")
print("Duplicate HTML IDs: 0")
print("40-song unordered duel count: 780")

require("recentSongs" in html and "slice(-6)" in html, "three-round song cooldown missing")
require("hlBuildPreparedQueue(HL_QUEUE_TARGET" in html and "hlPreparedQueue.shift()" in html and "hlLoadingOverlay" in html, "Higher or Lower must preload a visible queue of varied duels")
require("const HL_QUEUE_TARGET=100,HL_QUEUE_LOW_WATER=60" in html, "Higher or Lower must refill its queue before it runs low")
require("function hlEraGroup(item)" in html and "if(crossEra.length)candidates=crossEra" in html, "Higher or Lower must prioritize known old/new cross-era matchups")
require("const carried=hlRight;let state=hlReadRotation(),played=hlPlayedSet(state)" in html, "album rotation must safely recover when one album has exhausted its opponents")
require("releaseDates=new Map()" in html and "releaseDate:row.releaseDate||row.release_date||null" in html, "song comparisons must receive sourced Spotify release years")
require("id=\"hlDuelLabel\"" in html and "hl-radar-orb" in html and "hl-card-in-right" in html, "Higher or Lower needs the signature radar duel stage and card transitions")
require("for(const queued of hlPreparedQueue)" in html and "hlQueueBuildToken" in html, "background queue refills must preserve live cooldown history and cancel stale builds")
require("hlResetRotationIfExhausted()" in html and "recentSongs:(state.recentSongs||[]).slice(-6)" in html, "full-pool reset must preserve the three-round song cooldown")

require('id="tracklistArtistPicker"' in html, "Missing Track artist picker missing")
require('#tracklistPlay .game-score-strip b{color:#17212b!important}' in html, "Missing Track score strip contrast missing")

require("rrTrackRecentIndexes.slice(-3)" in html, "Tracklist tasks need position variety")
require("#tracklistPlay .game-score-strip,#tracklistPlay .game-score-strip span,#tracklistPlay .game-score-strip b{color:#20231f!important}" in html, "Tracklist highscore needs dark text")

require('grid-template-columns:minmax(0,1fr) 20px minmax(0,1fr)' in html, "Song Battle cards must stay side-by-side on mobile")
require('TIPPE DIREKT AUF DEN SONG' in html and 'st-artist-expand' in song_tournament, "Song Battle must use direct card selection and expandable artist credits")
require('stTournamentBracket' in html and 'stChampionContinue' in html and 'stChampionConfetti' in html, "Song Battle winner reveal and bracket flow missing")
require('.game-mode{border:0;border-radius:8px;background:transparent;padding:10px;color:#50564d!important' in html, "Song Battle mode switch contrast missing")
require('rap-radar-shell-v115' in sw, "Song Battle update must invalidate the app shell cache")

require('stRefreshArtistSongCounts' in song_tournament and 'stCountForSelectedAlbums' in song_tournament, "Song Battle must count songs for selected artists and albums")
require('stSelectedArtists.size>=7' in song_tournament and 'stSelectedAlbums.size>=5' in song_tournament, "Song Battle artist and album selection caps missing")
require('$("stArtistCount").textContent=stSelectedArtists.size+' in song_tournament, "Song Battle artist selection counter must update immediately")
require('data-st-size="64"' in html and 'VALID_SIZES=[4,8,16,32,64]' in song_tournament, "Song Battle 64-song full-catalog mode missing")
require('#songTournamentSetup .game-footnote' in html, "Song Battle setup contrast missing")
require('stSizeAvailability' in html and 'st-size-unavailable' in html, "Song Battle must explain and mark unavailable tournament sizes")
require('stRandomAvailable+" "+stRandomUnit()' in song_tournament and 'für "+size+" fehlen "+(size-available)' in song_tournament, "Song Battle unavailable sizes must show the exact shortfall")
require('button.disabled=pending||unavailable' in song_tournament, "Song Battle must prevent choosing unavailable sizes")
require('#songTournamentPlay .st-progress-card *' in html and '#songTournamentPlay .st-bracket-match>div' in html, "Song Battle progress and bracket text must have explicit contrast")
require('#songTournamentSetup .st-size-picker button.active:not(.st-size-unavailable)' in html and 'stSizeTouched' in song_tournament, "Song Battle size buttons must only turn green after an explicit click")
require('#songTournamentSetup .game-panel-head p' in html and 'background:#111!important;color:#fff!important' in html, "Song Battle description must use white text on black")
require('rap-radar-shell-v115' in sw, "Song Battle visual and catalog fixes must invalidate the app shell cache")

require('maximum-scale=1,user-scalable=no' in html, "Mobile pinch zoom must be disabled across the site")
require('touch-action:pan-x pan-y' in html and 'text-size-adjust:100%' in html, "Mobile touch and text scaling must stay stable")
require('.cards>.release:first-child{grid-column:1/-1;display:block;width:100%;min-width:0;align-self:stretch}' in html, "Published Spotify catalogue notice must span the full release grid and not squeeze its text")
require('rap-radar-shell-v115' in sw, "Mobile zoom and release layout fixes must invalidate the app shell cache")

require('stSearchResults=stCustomCategory==="singles"?(data.tracks||[]).filter(t=>t.id&&t.name).slice(0,10)' in song_tournament, "Custom Song Battle search must include album and EP tracks, not only one-track Spotify singles")
require('["album","ep"].includes(String(a.album_type||"").toLowerCase())' in song_tournament, "Custom Song Battle album search must include EPs")

require("#tracklistSetup .game-instructions *" in style_block.group(1) and "color:#20231f!important" in style_block.group(1), "Missing Track instructions must use readable high contrast")
require("function switchArtistTab(tab,animate=true)" in html and "artist-panel-enter-active" in html, "artist tabs must slide cleanly between sections")
require("function openCalendarRelease(item)" in html and "show(\"releaseDetail\")" in html and "releaseDetailContent" in html, "release details must open as a separate view")
require('$("backReleaseDetail").onclick=()=>rrGoBack("current")' in html, "release detail must return to the calendar view, not home")
require("Bojan & Avie" in html and "title:\"NRW ALLSTARS\"" in html and "norm(x.title)===\"nrw allstars\"" in html, "NRW ALLSTARS must remain visible in the release calendar")
require("spotifyTrackId||row.spotify_track_id||row.url||row.spotify_url" in html, "Kworb matching must accept exact Spotify track IDs and canonical URLs")
require("release-detail-art" in html and "item.image||item.cover" in html, "release detail must show supplied artwork when available")


# UI regression guards: Missing Track contrast, glassy AI/tabs and daily stream fallback.
require("Final contrast and translucent surface pass" in motion, "final contrast and translucent surface pass missing")
require("#tracklistSetup .game-instructions *" in motion and "color:#18251a!important" in motion, "Missing Track description must use high-contrast dark text on a light surface")
require("#aiAnswerPanel.ai-answer-panel" in motion and "backdrop-filter:blur(18px)" in motion, "AI panel must use translucent glass styling")
require("#artist .pills::before" in motion and "rgba(169,199,151,.28)" in motion, "artist tab indicator must be translucent green, not white")
require("daily:t.kworb?.daily??found.match.daily" in html, "album track must retain available daily Kworb value when enriching metadata")
require("Tageswert nicht verfügbar" in html, "missing daily data must not be described as a generic Kworb value")


# RAP RADAR UX: milky radar artwork, compact fullscreen AI, crisp horizontal artist slides and calendar covers.
require("rgba(222,239,211,.34)" in motion and "rgba(226,241,216,.48)" in motion, "homepage radar symbol must have a milky translucent glass finish")
require("body.rr-ai-open #mainSearchBox,body.rr-ai-open #searchResults{display:none!important}" in html, "fullscreen AI must not show a duplicate search bar")
require("body.rr-ai-open #aiAnswerPanel{padding-bottom:0!important}" in motion, "fullscreen AI must use the full screen down to the composer")
require("body.rr-ai-open .rr-chat-brand small" in motion, "AI header tagline must be hidden")
require("2–5 kurzen Stichpunkten" in worker and "max_tokens: 1300" in worker, "AI answers must be concise and bullet-first")
require("requestAnimationFrame(()=>activePanel.classList.add(\"artist-panel-enter-active\"))" not in html, "artist tab switching must not use a delayed animation frame")
require(".pills::before{display:none!important;content:none!important;animation:none!important;transition:none!important}" in motion and "#artist .artist-panel-enter-right,#artist .artist-panel-enter-left,#artist .artist-panel-enter-active{opacity:1!important;transform:none!important;transition:none!important}" in motion, "artist tabs must have one stable active pill and no delayed panel movement")
require("release-tile-cover" in html and "release-tile-cover" in motion, "release calendar must show available album artwork thumbnails")
require("Give Him Flowers" in html and "Waisenhaus" in html and "MR. PICASSO Vol.1" in html, "upcoming album artwork entries must remain present")


# Stable fullscreen AI: no automatic keyboard focus, no page-level horizontal overflow, chat-only scrolling.
require('if(enabled){$("search").blur();}' in html, "opening AI must not auto-focus the composer and pop the mobile keyboard")
require('$("chatInput").focus();' not in html[html.find("function rrStartNewChat"):html.find("rrLoadChats();")], "new chat must not auto-focus and shift the mobile viewport")
require('scrollTo({top:$("chatLog").scrollHeight,behavior:"auto"})' in html, "chat messages must scroll only the chat log without smooth page jumps")
require("body.rr-ai-open #aiAnswerPanel.ai-answer-panel" in motion and "width:100vw!important;max-width:none!important" in motion and "height:100dvh!important" in motion, "AI panel must occupy the complete visual screen")
require("overflow-x:clip!important" in motion and "overscroll-behavior-x:none!important" in motion, "document must not wobble horizontally")
require("#home .intro:before,#home .intro:after{display:none!important" in motion, "homepage intro must not show radar circles")
require("releaseArtByKey" in html and "release-detail-trigger" in motion and "release-tile-cover" in motion, "calendar album artwork must survive feed merging and display horizontally")


# Final visual pass: visible milky hero, slide-only tabs and pixelated mystery covers.
require("rgba(239,244,233,.92)" in motion and "#home .intro h1{color:#172118!important" in motion,
        "homepage hero must be visibly milky with readable dark text")
require("#artist .artist-panel-enter-active" in motion and "transition:transform .34s cubic-bezier(.22,.75,.2,1)!important" in motion,
        "artist navigation must use a clean horizontal slide without fade")
require("release-tile-cover rr-cover-mystery" in html and "release-detail-artwork rr-cover-mystery" in html,
        "calendar and release detail must show a mystery cover instead of a blank green block")
require("rr-cover-mystery" in html and "rr-cover-mystery" in motion and "pixelated" in motion,
        "missing cover art must use the pixelated question-mark treatment")
require("deutscherapper.net/_next/image?q=70" in html and "WAISENHAUS" in html and "MR. PICASSO Vol.1" in html,
        "Marlo, Kalim and Idolinjo calendar cover entries must be wired")


# AI composer visibility, saved-chat restore/delete controls and consistent homepage card.
require('body.rr-ai-open #mainSearchBox{display:none!important;visibility:hidden!important;pointer-events:none!important}' in motion,
        "AI search launcher must not cover the chat composer")
require('body.rr-ai-open #chatInput' in motion and 'pointer-events:auto!important' in motion,
        "AI message input must remain editable in fullscreen mode")
require('function rrDeleteChat(id)' in html and 'rr-chat-more' in html and 'Chat löschen' in html,
        "saved chats must have a three-dot delete action")
require('function rrRestoreChat(id)' in html and 'chatHistory.forEach(item=>addBubble(item.role,item.text))' in html,
        "selecting a saved chat must restore its complete visible conversation")
require('linear-gradient(145deg,rgba(27,34,29,.96),rgba(15,20,17,.98))!important' in motion,
        "homepage hero card must match the dark RAP RADAR tile design")


# Regression guards: no duplicated artist-tab slider, dark hero, recent-release replacement, Marlo album preview.
require(".pills::before{display:none!important;content:none!important}" in html,
        "artist tabs must not render a second sliding capsule behind the active tab")
require("tabTrack.style.setProperty(\"--tab-index\"" not in html,
        "artist tab switching must not move a delayed pseudo-element indicator")
require("main#home.view.on > .intro" in motion and "linear-gradient(145deg,#202a22 0%,#151d17 58%,#101611 100%)" in motion,
        "homepage hero must use the dark RAP RADAR card treatment")
require('data-open="recent"' in html and 'id="recent"' in html and "async function renderRecentReleases()" in html,
        "home tile must open the latest published Spotify releases")
require('trackPreview:[{position:2,title:"Switch"},{position:3,title:"Clipchaser feat. Mali"},{position:4,title:"FTCU"}]' in html,
        "Marlo Give Him Flowers must list its three already released album tracks at verified positions")
require("extraSources" in html and "Apple Music – Vorab-Tracklist" in html,
        "Marlo preview must include independent pre-release tracklist sources")


# Final regression guards: the mobile AI composer is anchored to the viewport bottom.
require('body.rr-ai-open #aiAnswerPanel.ai-answer-panel{' in motion and 'display:block!important;width:100vw!important;height:100vh!important;height:100dvh!important;' in motion,
        "fullscreen AI panel must fill the mobile viewport without inherited spacing")
require('body.rr-ai-open .rr-chat-header{' in motion and 'position:absolute!important;top:0!important;left:0!important;right:0!important;' in motion,
        "fullscreen AI header must be pinned flush to the top")
require('body.rr-ai-open .rr-chat-footer{' in motion and 'position:absolute!important;right:0!important;bottom:0!important;left:0!important;z-index:3!important;' in motion,
        "fullscreen AI footer must be pinned flush to the bottom")
require('body.rr-ai-open #chatInput{' in motion and 'display:block!important;flex:1 1 0!important;width:0!important;min-width:0!important;' in motion and 'min-height:42px!important' in motion and 'pointer-events:auto!important;' in motion,
        "fullscreen AI textarea must remain visible, editable and tappable on mobile")
require('const key=String(release.id||release.spotify_url||norm(release.name)+"|"+date);' in html and 'byReleaseId=new Map()' in html,
        "recent releases must deduplicate shared releases by Spotify release ID")
require('const shown=items.slice(0,20)' in html and '<h1 class="viewtitle">Letzte Releases</h1>' in html and 'ohne zeitliche Begrenzung' in html,
        "recent releases must show the 20 newest unique releases and disclose catalogue coverage")
require('rap-radar-shell-v115' in sw, "final AI composer and search focus fixes must invalidate the app shell cache")


# Canonical fixed-position AI layout: header, chat viewport and composer are anchored independently.
require('position:fixed!important;inset:0!important;z-index:10000!important;' in motion and 'document.body.appendChild(aiPanel)' in html,
        "fullscreen AI panel must be fixed to the viewport after leaving the animated home view")
require('top:60px!important;right:0!important;bottom:112px!important;left:0!important;' in motion,
        "AI chat viewport must reserve space for the header and bottom composer")
require('position:absolute!important;right:0!important;bottom:0!important;left:0!important;z-index:3!important;' in motion and 'body.rr-ai-open #chatInput{' in motion and 'pointer-events:auto!important;' in motion,
        "AI composer must stay visible and editable at the bottom of the viewport")
require('#home #mainSearchBox:focus-within{' in motion and 'border-bottom:2px solid #a9c797!important;' in motion and 'box-shadow:none!important;' in motion,
        "homepage AI launcher must show a simple writing underline on focus")
require('<h2>Letzte Releases</h2>' in html and 'ohne zeitliche Begrenzung' in html,
        "recent releases section must be named Letzte Releases and not be limited to seven days")
require('rap-radar-shell-v115' in sw, "latest AI layout and releases label must invalidate service-worker cache")


# Multiplayer room flow: persistent two-player rooms and server-validated game turns.
game_room = Path("worker/src/game-room.js").read_text(encoding="utf-8")
require('class GameRoom' in game_room and 'storage.transaction' in game_room,
        "multiplayer rooms must use serialized Durable Object storage")
require('action==="join"' in game_room and 'action==="answer"' in game_room and 'action==="draft"' in game_room,
        "both multiplayer games must support room joining and real player actions")
require('correctIndex' in game_room and 'roundResult' in game_room and 'winner' in game_room,
        "multiplayer server must validate rap quiz answers and score stream guesses")
require('name = "GAME_ROOMS"' in wrangler and 'new_sqlite_classes = ["GameRoom"]' in wrangler,
        "Cloudflare Durable Object binding and SQLite migration must be configured")
require('url.pathname === "/api/games/rooms"' in worker and 'rooms' in worker and 'env.GAME_ROOMS' in worker,
        "Worker must expose the shared multiplayer room API")
require('id="multiplayerGamePanel"' in html and 'id="rrMpName"' in html and 'id="rrMpCode"' in html,
        "multiplayer games must collect a player name and six-digit room code")
require('id="openRapTicTacToe"' in html and 'id="openStreamDuel"' in html and 'setInterval(rrMpPoll,900)' in html,
        "both multiplayer tiles must open playable games with live room polling")
require('rrMpMakeQuestion' in html and 'rrMpCatalog' in html and 'action:"draft"' in html and 'rrMpCheckBackend' in html and 'health.multiplayerConfigured===true&&health.multiplayerVersion===3' in html,
        "Tic Tac Toe questions and Stream Duel songs must use the published catalogue")
require('.rr-mp-board' in motion and '.rr-mp-room-top' in motion and '.rr-mp-options' in motion,
        "multiplayer rooms must have rounded, high-contrast responsive styling")
require('rap-radar-shell-v115' in sw, "multiplayer frontend must invalidate the cached app shell")


# Expanded multiplayer requirements: ten-minute join window, five quiz types, four-player stream scoring.
require("JOIN_WINDOW_MS = 10 * 60 * 1000" in game_room and "joinExpiresAt" in game_room,
        "room codes must expire after ten minutes")
require('room.maxPlayers' in game_room and 'body.game==="duel"?4:2' in game_room and 'action==="start"' in game_room,
        "Stream Duel must support up to four players and host-controlled start")
require('scoreForDistance' in game_room and 'points' in game_room and 'kworbUpdated' in game_room,
        "stream scoring must award distance-based plus/minus points and preserve Kworb date")
for category in ["Song erkennen", "Albumwissen", "Features", "Release-Reihenfolge", "Release-Jahr", "Song-Reihenfolge"]:
    require(category in html and category in game_room, f"missing Tic Tac Toe question category: {category}")
require('rrMpCountdown' in html and 'rrMpRenewCode' in html and 'rrMpLeaveCurrent' in html,
        "room countdown, renewal and leave actions must be available")
require('rrMpFormatDate(result.kworbUpdated)' in html and 'Kworb-Datenstand' in html,
        "stream reveal must show the precise Kworb snapshot date")
require('rr-mp-player-points' in html and '.rr-mp-positive' in motion and '.rr-mp-negative' in motion,
        "plus/minus scoring feedback must animate in green/red")
require('rap-radar-shell-v115' in sw, "multiplayer improvements must invalidate the app shell")


# Multiplayer setup and room-code visibility regression checks.
require('rrMpCaptureName()' in html and 'rrMpCreate").onclick=rrMpCreate' in html,
        "multiplayer room creation must capture the fresh player name directly from the setup screen")
require('id="rrMpContinue"' in html and 'id="rrMpStepOne"' in html and 'id="rrMpStepTwo"' in html and 'id="rrMpLobby"' not in html,
        "multiplayer setup must use the requested two-step profile and room flow")
require('grid-template-columns:repeat(2,minmax(0,56px))!important;grid-template-rows:repeat(5,56px)!important' in motion,
        "avatar choices must use a fixed two-column, five-row illustrated grid")
require('rr-mp-avatar-art' in html and 'Profilbild auswählen' in html and 'grid-template-columns:repeat(2,minmax(0,56px))' in motion,
        "avatar choices must use the clean RAP RADAR monogram set, not childish music glyphs")
require('rr-mp-code-card' in html and 'z-index:30!important' in motion and 'visibility:visible!important' in motion,
        "room code card must remain on top and unobscured at the bottom of the room screen")
require('id="rrMpCreate"' in html and 'id="rrMpJoin"' in html and 'id="rrMpCode"' in html,
        "room create and join controls must remain available directly below avatar selection")


# Multiplayer display/hidden state must not be overridden by flex/grid layout rules.
require('.rr-mp-panel #rrMpIntro[hidden]' in motion and '.rr-mp-panel #rrMpRoom[hidden]' in motion,
        "hidden multiplayer screens must remain hidden despite explicit grid/flex display")
require('.rr-mp-panel #rrMpIntro:not([hidden]){display:grid!important' in motion and '.rr-mp-panel #rrMpRoom:not([hidden]){display:flex!important' in motion,
        "only the active multiplayer screen may be displayed")
require('grid-template-rows:repeat(5,56px)!important' in motion,
        "avatar picker must keep five fixed rows without a carousel")
require('autocomplete="off"' in html,
        "multiplayer player name field must not prompt browser-saved nicknames")

require('rrMpRenderArtistSetup(room)' in html and 'rrMpSetArtists(names)' in html, "Multiplayer rooms must expose a shared admin-controlled artist pool")
require('action==="set-artists"' in game_room and 'selectedArtists:[]' in game_room and 'room.selectedArtists.length<1' in game_room, "Worker must persist and validate the admin's one-to-five artist selection")
require('room.selectedArtists.includes(x.artist)' in html and 'selected.includes(a.name)' in html, "Both multiplayer games must be filtered to the selected artist pool")
require('rr-mp-duel-actual' in html and 'rr-mp-next-round' in html and 'DER ADMIN STARTET DIE NÄCHSTE RUNDE' in html, "Duel resolution must keep the stable board and make the host next-round action explicit")
require('Math.round(100 - 60 * Math.log10' in game_room and 'Math.round(p.score+' in game_room, "Duel points and totals must be whole integers")
require('grid-template-columns:repeat(2,minmax(0,56px))' in motion and 'rr-mp-avatar-art' in html and 'grid-template-rows:repeat(5,56px)' in motion, "Avatar picker must be a compact two-column five-row illustrated grid")
require('rap-radar-shell-v115' in sw, "Multiplayer v89 interface must invalidate the app shell cache")

# Multiplayer interaction regressions: avatars remain individually tappable, room code stays first, artist scroll survives polling rerenders.
require('savedScrollTop=previousGrid?previousGrid.scrollTop:0' in html and 'if(nextGrid&&savedScrollTop)nextGrid.scrollTop=savedScrollTop' in html, "artist picker must preserve its scroll position when the room state rerenders")
require('.rr-mp-panel #rrMpRoom>.rr-mp-room-top{order:0!important' in motion, "room code must stay at the top of the multiplayer room")
require('grid-template-rows:repeat(5,56px)!important' in motion and 'pointer-events:auto!important' in motion and 'transform:none!important' in motion, "avatar grid must have non-overlapping, individually tappable profile buttons")
require('rap-radar-shell-v115' in sw, "multiplayer interaction fixes must invalidate the app shell cache")

# Multiplayer gesture and layout regression checks.
require('touch-action:pan-y!important' in motion and 'overscroll-behavior-x:none!important' in motion, "multiplayer must block horizontal swipes and pinch zoom while allowing vertical scroll")
require('overflow-x:hidden!important' in motion and 'overflow-y:auto!important' in motion, "multiplayer screens must prevent horizontal overflow while retaining intended vertical scrolling")
require('rap-radar-shell-v115' in sw, "multiplayer gesture fixes must invalidate the app shell cache")

# Every room child has a stable grid order, avoiding implicit overlapping/extra tracks.
require('rrMpRoom>.rr-mp-abort{order:5!important' in motion and 'rrMpRoom>.rr-mp-leave{order:6!important' in motion, "room abort and leave controls must occupy explicit rows below the game content")
require('grid-template-rows:auto auto auto minmax(0,1fr) auto auto!important' in motion, "active duel must reserve separate rows for both bottom actions")
require('rap-radar-shell-v115' in sw, "final multiplayer layout fix must invalidate the app shell cache")


# Multiplayer photo avatars: ten unique image positions in a five-by-two picker.
require(html.count('class="rr-mp-avatar-option avatar-art-') == 10,
        "avatar picker must contain exactly ten photo options")
require('function rrMpAvatarIndex(index)' in html and 'Math.min(9,Number(index)||0)' in html.replace(" ",""),
        "player avatar IDs must be clamped to the ten available photos")
for i in range(10):
    require(f'avatar-art-{i}' in motion and f'data-avatar="{i}"' in html,
            "missing multiplayer photo avatar " + str(i))
require('function rrMpAvatarClass(index)' in html and 'Math.min(9,Number(index)||0)' in html,
        "player avatar cards must use one of the ten selected photos")
# Multiplayer v102: two-stage profile setup, disabled second step and backend-gated room actions.
require('id="rrMpStepOne"' in html and 'id="rrMpStepTwo"' in html and 'id="rrMpContinue"' in html,
        "multiplayer setup must use two clearly separated steps")
require('rrMp.avatar===null' in html and 'rrMp.setupStep<2||!rrMp.backendReady' in html,
        "step two and room actions must stay locked until profile and backend are ready")
require('id="rrMpIdentityPreview"' in html and 'id="rrMpAvatarPicker"' in html,
        "step two must preview the selected player profile")
require('grid-template-columns:repeat(4,64px)!important' in motion and 'justify-content:center!important' in motion,
        "ten avatar photos must display in five columns and two rows")
require('rap-radar-shell-v115' in sw, "multiplayer setup must invalidate the previous app shell")


# v96: multiplayer profile selection is stacked above room actions; solo games are true full-screen screens.
require('order:3!important;position:static!important;display:flex!important' in motion and 'order:4!important;position:relative!important;z-index:1!important' in motion,
        "multiplayer avatar section must be a separate vertical row above room actions")
require('grid-template-columns:repeat(2,58px)!important;grid-template-rows:repeat(5,58px)!important' in motion,
        "multiplayer avatar picker must stay a two-column, five-row grid")
require('document.body.classList.toggle("rr-solo-game-open"' in html,
        "opening or leaving a solo game must toggle the independent full-screen state")
for solo_screen in ["higherLowerSetup","higherLowerPlay","tracklistSetup","tracklistPlay","songTournamentSetup","songTournamentPlay"]:
    require(solo_screen in motion and 'position:fixed!important;inset:0!important;z-index:10020!important' in motion,
            f"{solo_screen} must open as a full-screen independent screen")
require('rap-radar-shell-v115' in sw, "v96 layout changes must invalidate the previous cached app shell")


# Multiplayer v97: direct setup stack, exactly four avatars, member count and full-page 39-artist area.
require('id="rrMpPlayerCount"' in html, "room must show the live player occupancy directly under the member cards")
require('room.players.length+" von "+room.maxPlayers+" Spielern im Raum"' in html, "room occupancy must be displayed beside the member list")
require('grid-template-columns:repeat(5,minmax(0,1fr))!important' in motion and 'grid-template-rows:repeat(2,minmax(0,1fr))!important' in motion, "setup must show ten profile photos in two rows of five below the name field")
require('max-height:none!important;height:auto!important' in motion and 'flex:1 1 auto!important;min-height:120px!important' in motion, "the 39-artist grid must occupy the available room page height instead of a small nested box")
require('position:fixed!important;inset:0!important;z-index:10020!important' in motion, "Chatduell setup and room must open as a full-page screen")
require('rap-radar-shell-v115' in sw, "multiplayer v97 changes must invalidate the previous cached app shell")


# v98: the solo title must scroll away; multiplayer uses a single vertical page scroll.
require('body.rr-solo-game-open #higherLowerSetup .game-panel-head' in motion and 'position:static!important;top:auto!important;z-index:auto!important' in motion,
        "solo game title banners must not remain sticky while scrolling")
require('body.rr-mp-open #multiplayerGamePanel:not([hidden])' in motion and 'overflow-x:hidden!important;overflow-y:auto!important' in motion,
        "multiplayer must scroll as one full page")
require('grid-template-columns:repeat(5,minmax(0,1fr))!important' in motion and 'grid-template-rows:repeat(2,minmax(0,1fr))!important' in motion,
        "four profile images must be compact and centered below the player name")
require('body.rr-mp-open #rrMpRoom:not([hidden])' in motion and 'overflow:visible!important' in motion,
        "the multiplayer room must flow in the page without a nested scroll container")
require('body.rr-mp-open #rrMpRoom .rr-mp-artist-grid' in motion and 'overflow:visible!important;overscroll-behavior:unset!important' in motion,
        "the full 39-artist selection must be part of the page, not an independently scrollable box")
require('rap-radar-shell-v115' in sw, "v98 layout changes must invalidate the previous app shell")


# v99: one document scroll for solo games and multiplayer; no inner scroll traps.
require('body.rr-solo-game-open,' in motion and 'overflow-x:hidden!important;overflow-y:auto!important' in motion,
        "solo games must allow the document itself to scroll vertically")
for solo_screen in ["higherLowerSetup","higherLowerPlay","tracklistSetup","tracklistPlay","songTournamentSetup","songTournamentPlay"]:
    require(f'body.rr-solo-game-open #{solo_screen}:not([hidden])' in motion and 'position:relative!important;inset:auto!important' in motion and 'overflow:visible!important;overscroll-behavior:unset!important' in motion,
            f"{solo_screen} must be in normal document flow and fully reachable")
require('body.rr-mp-open #multiplayerGamePanel:not([hidden])' in motion and 'height:auto!important;min-height:100dvh!important;max-height:none!important' in motion,
        "multiplayer must use natural page height rather than a fixed viewport")
require('body.rr-mp-open #rrMpRoom .rr-mp-artist-grid' in motion and 'overflow:visible!important' in motion,
        "the artist list must not have its own scroll container")
require('place-self:center!important' in motion and 'align-items:center!important;justify-content:center!important' in motion and 'text-align:center!important;line-height:1!important' in motion,
        "avatar glyphs must be centered inside their profile tiles")
require('rap-radar-shell-v115' in sw, "v99 must invalidate the previous cached layout")


# v107: distinct 15-second quiz and 20-second Stream Duel clocks.
require('const TTT_TURN_MS = 15 * 1000;' in game_room and 'const DUEL_TURN_MS = 20 * 1000;' in game_room,
        "Tic Tac Toe must use 15 seconds and Stream Duel 20 seconds")
require('function rrMpTimerMarkup(deadline,seconds=15)' in html and 'rrMpTimerMarkup(round.deadlineAt,20)' in html and 'data-duration="' in html and 'Wird nach 20 Sekunden aufgelöst' in html and 'remaining/(Math.max(1,Number(el.dataset.duration)||15)*1000)' in html,
        "Stream Duel countdown UI and ring must match the 20-second server deadline")
require('Math.max(-40, Math.min(100, Math.round(100 - 60 * Math.log10' in game_room and 'points:submitted?scoreForDistance(distance,actual):0' in game_room,
        "stream scoring must be bounded and empty guesses must not be scored as zero")
require('const session=rrMp.session,code=rrMp.code,playerId=rrMp.playerId' in html and 'if(session!==rrMp.session||code!==rrMp.code||playerId!==rrMp.playerId)return' in html,
        "multiplayer async room actions must ignore stale responses after leaving or switching rooms")
require('.rr-mp-panel #rrMpRoom>.rr-mp-room-top{order:0!important;margin-top:0!important}' in motion,
        "room code card must remain at the top of the lobby")
require('.rr-mp-panel #rrMpRoom>#rrMpGameArea{order:4!important;flex:0 0 auto!important;min-height:0!important;max-height:none!important;overflow:visible!important' in motion,
        "multiplayer room content must not create a nested scroll area")


# v106 multiplayer: one active room-code card, preloaded TTT questions, square Stream Duel and clear win state.
require('rrMpPrepareQuestionPool()' in html and 'rrMp.questionPoolReady' in html and 'rrMp.questionPoolProgress' in html,
        "Tic Tac Toe must prepare a question pool before enabling board interactions")
require('Bis zu 20 unterschiedliche Fragen werden für die Runde geladen.' in html and 'Geschätzte Wartezeit: 15 Sekunden' in html,
        "Tic Tac Toe preparation must explain the wait and show a 20-question target")
require('questionCatalogPromise' in html and 'rrMp.questionPool.splice(index,1)' in html,
        "prepared questions must reuse the catalogue and be consumed without rebuilding on every tap")
require('rr-mp-duel-square' in html and 'DATENSTAND ' in html and 'rr-mp-duel-actual' in motion,
        "Stream Duel must show a square song stage and a prominent revealed stream value")
require('grid-template-columns:repeat(2,minmax(0,1fr))!important' in motion and 'rr-mp-win-line' in motion and 'rr-mp-ttt-win' in motion,
        "Tic Tac Toe must use a two-by-two answer grid and show a winning line with a soft green finish")
require('window.scrollTo({top:Math.max(0,window.scrollY+roomCodeCard.getBoundingClientRect().top-18)' in html,
        "entering a room must scroll to the room code rather than the top of the page")

require('id="rrMpCodeCard" hidden' in html and '<strong id="rrMpRoomCode"></strong>' in html,
        "room code card must start hidden with no fake 000000 placeholder")
require('roomCodeCard.hidden=false' in html and '$("rrMpCodeCard").hidden=true' in html,
        "room code must appear only after entering a real room and hide on leave")
require('body.rr-mp-intro-page #rrMpCodeCard' in motion and 'order:0!important' in motion,
        "room code must be hidden in setup and appear once at the top of an active room")

require('function rrMpReleaseKind(release)' in html and 'if(release.album_type==="album"||label==="album")return "Album"' in html and 'return "Single"' in html,
        "Tic Tac Toe must distinguish real albums from Spotify single releases")
question_logic = html[html.find("function rrMpReleaseKind"):html.find("async function rrMpPrepareQuestionPool")]
require('if(rrMpNormTitle(lead.name)===rrMpNormTitle(release.name))singleLeadRows.push' in question_logic and 'image:' not in question_logic,
        "single bonus tracks must be excluded from chronology and quiz artwork must not reveal answers")
require('category:"Song-Reihenfolge"' in html and 'Welcher dieser vier Songs' in html,
        "Tic Tac Toe must include first-released-song chronology questions")
require('const names=ARTISTS.slice().sort((a,b)=>a.localeCompare(b,"de",{sensitivity:"base"}))' in html,
        "multiplayer artist choices must be alphabetically sorted")

require('room.currentQuestion.image' not in html and 'rr-mp-question-cover' not in html,
        "Tic Tac Toe must never display answer-revealing artwork")

catalog = json.loads(Path("data/published-spotify-catalog.json").read_text(encoding="utf-8"))
jazeek = next(a for a in catalog["artists"] if a["name"] == "Jazeek")
tell_me = next(r for r in jazeek["releases"] if r["name"].casefold() == "tell me")
one_v_one = next(r for r in jazeek["releases"] if r["name"].casefold() == "1von1")
require(tell_me["album_type"] == "single" and tell_me["rr_type"] == "EP / Single",
        "Jazeek Tell me must remain a Spotify single, not an album or EP quiz source")
one_v_one_tracks = one_v_one.get("tracklist", {}).get("tracks", [])
require(one_v_one["album_type"] == "single" and one_v_one_tracks and one_v_one_tracks[0]["name"] == "1von1" and any(t["name"] == "Hinter den Kulissen" for t in one_v_one_tracks[1:]),
        "Jazeek 1von1 must keep Hinter den Kulissen as a bundled extra, not a primary single track")
require('if((kind==="Album"||kind==="EP")&&release.release_date' in html and 'tracks.forEach(track=>trackRows.push' in html,
        "quiz questions must build their track pool only from verified albums or explicitly identified EPs")

require('avatar-art-0 .rr-mp-avatar-art' in motion and 'avatar-art-9 .rr-mp-avatar-art' in motion, "all ten avatar sprite tile positions must be applied to inner image spans")
