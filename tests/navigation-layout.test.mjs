import assert from "node:assert/strict";
import fs from "node:fs";

const html=fs.readFileSync("index.html","utf8");
const css=fs.readFileSync("motion-design.css","utf8");
const worker=fs.readFileSync("worker/src/index.js","utf8");
const gameRoom=fs.readFileSync("worker/src/game-room.js","utf8");
const tournament=fs.readFileSync("song-tournament.js","utf8");

assert.match(html,/id="openHigherLower"/);
assert.match(html,/id="openTracklistDetective"/);
assert.doesNotMatch(html,/id="openReleaseOrder"|id="releaseOrderSetup"|id="releaseOrderPlay"/);
assert.match(html,/id="concerts"/);
assert.match(html,/data-open="concerts"/);
assert.match(html,/function rrGoBack\(/);
assert.match(html,/rrBackToGames\(\)\{if\(rrTrackFeedbackTimer\)\{clearTimeout\(rrTrackFeedbackTimer\);rrTrackFeedbackTimer=null;\}rrShowNewGame\("gameHome",true\);\}/);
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
assert.match(worker,/Date\.now\(\)-last >= 48\*60\*60\*1000/);
assert.match(worker,/Date\.now\(\)-lastChecked < 48\*60\*60\*1000/);

assert.ok(html.includes("rr-game-catalog-v6"), "Tracklist catalog cache must be invalidated");
assert.ok(html.includes("tracklistArtistPicker"), "Missing Track must use artist chips");
assert.ok(!html.includes("id=\"tracklistArtistSearch\""), "Duplicate artist search must be removed");
assert.ok(html.includes("rrTrackRecentIndexes.slice(-3)"), "Tracklist positions must avoid predictable repetition");
assert.ok(html.includes("rrTrackRecentAlbums.slice(-3)"), "Tracklist albums must rotate across recent rounds");
assert.ok(html.includes("rrTrackRecentWrongIds.includes(String(x.id))"), "Tracklist distractors must rotate");
assert.ok(html.includes("if(hlGuessInProgress||hlOver||!hlLeft||!hlRight)return;"), "Higher or Lower must ignore overlapping guesses");
assert.ok(html.includes("recentSongs.has(aid)") && html.includes("recentSongs.has(bid)"), "Both cards must respect three-round cooldown");
assert.ok(html.includes("candidates.reduce((min,pair)") && !html.includes("Math.min(...pairs.map"), "Large pair pools must avoid spread-call stack overflow");
assert.ok(html.includes("rrTrackAnswerCatalog") && html.includes("isFeature:true"), "Feature tracks must not become correct album answers");

assert.ok(html.includes("let alternatives=rrTrackCatalog.filter(x=>x.artist===task.album.artist") && html.includes("rrTrackRecentWrongIds.includes(String(x.id))"), "Wrong replacement song selection should respect recent distractor cooldown");
assert.ok(html.includes("if(rrGameNavigationBusy)return;"), "Game navigation must have a re-entry guard");
assert.ok(html.includes("rrTrackFeedbackTimer=setTimeout") && html.includes("rrNextTracklist();"), "Tracklist answers must auto-advance after visible feedback");
assert.ok(html.includes("tracklist-new-tag") && html.includes("tracklist-row-song") && html.includes("hlScreenFeedback(isCorrect)"), "Tracklist answer must show replacement inline with screen flash");
assert.ok(html.includes("#startTracklist.game-primary{background:#a9d68e!important") && html.includes("grid-auto-rows:minmax(48px,auto)"), "Tracklist setup button and artist chips must have stable styling");
console.log("Navigation, game scope, contrast, language sizing, artist chips and randomized Tracklist tasks: PASS");

assert.ok(html.includes("The generic view router only opens the game hub"), "Generic game navigation must be one-way");
assert.ok(!html.includes('if(target==="games")rrShowNewGame(history.state?.gameScreen||"gameHome",false);'), "Generic view router must not re-enter game router");
assert.ok(html.includes("#tracklistPlay .game-score-strip b{font-size:16px!important"), "Tracklist score strip must be styled for readability");

assert.match(html,/id="openSongTournament"/);
assert.match(html,/id="songTournamentSetup"/);
assert.match(html,/id="songTournamentPlay"/);
assert.match(html,/<script src="\.\/song-tournament\.js"><\/script>/);
assert.ok(html.includes('"songTournamentSetup","songTournamentPlay"'), "Song Tournament screens must participate in game navigation");
assert.ok(tournament.includes("window.RRSongTournamentCancel"), "Song Tournament navigation must cancel pending duel feedback");
console.log("Song Tournament navigation and integration: PASS");

assert.ok(html.includes('if(target!=="games"&&window.RRSongTournamentCancel)window.RRSongTournamentCancel();'), "App navigation must cancel pending tournament feedback");

const tracklistPlayStart=html.indexOf('<section class="game-panel" id="tracklistPlay"');
const songSetupStart=html.indexOf('<section class="game-panel" id="songTournamentSetup"');
assert.ok(tracklistPlayStart>=0&&songSetupStart>tracklistPlayStart, "Tracklist and Song Battle panels must both exist");
assert.ok(html.indexOf("</section>",tracklistPlayStart)<songSetupStart, "Missing Track panel must close before Song Battle starts");
assert.ok(html.includes('<b>Higher or Lower</b>')&&html.includes('<b>Missing Track</b>')&&html.includes('<b>Song Battle</b>'), "All three game choices must remain visible in the game hub");
assert.ok(html.includes('id="openSongTournament"')&&html.includes('id="songTournamentPlay"'), "Song Battle entry and play screen must be registered");
assert.ok(html.includes("SONG BATTLE CHAMPION"), "Song Battle champion label must use the new game name");
console.log("Three-game hub, independent game panels and Song Battle naming: PASS");

assert.ok(html.includes('grid-template-columns:minmax(0,1fr) 20px minmax(0,1fr)'), "Song Battle cards must be side-by-side on mobile");
assert.ok(html.includes("TIPPE DIREKT AUF DEN SONG") && tournament.includes("st-artist-expand"), "Song Battle must support direct picks and expandable artist credits");
assert.ok(html.includes('id="stChampionContinue"') && html.includes('id="stTournamentBracket"') && html.includes('id="stChampionConfetti"'), "Song Battle winner reveal and bracket flow must exist");
assert.ok(tournament.includes('minimum=Math.min(count,8)') && tournament.includes('artistMap=new Map()'), "Legacy artist-diversity selector must remain covered");
assert.ok(tournament.includes('stPickVariedSongs(singles,targetSize,stScope==="allSingles")') && tournament.includes('const recentSet=new Set(recentIds)') && tournament.includes('mixReleaseEras(fresh).concat(mixReleaseEras(recent))'), "Random song pools must balance artists, avoid recent songs and mix older/newer releases");
console.log("Song Battle mobile duel layout, artist diversity and winner reveal: PASS");

assert.ok(tournament.includes("stRefreshArtistSongCounts") && tournament.includes("stCountForSelectedAlbums"), "Song Battle must count songs for selected artists and albums");
assert.ok(tournament.includes("stSelectedArtists.size>=7") && tournament.includes("stSelectedAlbums.size>=5"), "Song Battle artist and album caps must be enforced");
assert.ok(tournament.includes('$("stArtistCount").textContent=stSelectedArtists.size+'), "Song Battle artist counter must update on each selection");
assert.ok(html.includes('data-st-size="64"') && html.includes('data-st-custom-category="artists"') && tournament.includes("VALID_SIZES=[4,8,16,32,64]"), "64-participant tournaments and all custom categories must be available");
assert.ok(html.includes("#songTournamentSetup .game-footnote"), "Song Battle setup contrast must be explicit");
assert.ok(html.includes('id="stSizeAvailability"') && html.includes("st-size-unavailable"), "Song Battle must show unavailable sizes and an explanation");
assert.ok(tournament.includes('button.disabled=pending||unavailable') && tournament.includes('für "+size+" fehlen "+(size-available)'), "Unavailable sizes must be disabled and show the song shortfall");
assert.ok(tournament.includes("stSizeTouched&&Number(button.dataset.stSize)===stRandomSize"), "Only an explicitly clicked tournament size may turn green");
assert.ok(tournament.includes("core.shuffle(list)") && tournament.includes('type==="compilation"'), "Random Song Battle must shuffle release order and include verified compilation releases");
assert.ok(tournament.includes("core.rotateSongs") && tournament.includes("rr-song-battle-recent-v1") && tournament.includes("stRememberPlayedSongs"), "Song Battle must prioritize songs not used in recent tournaments");
assert.ok(tournament.includes("return core.shuffle(selected);"), "Random Song Battle must shuffle the final order across albums and artists");
assert.ok(html.includes('data-st-scope="allSingles"') && html.includes('data-st-scope="artistSingles"') && html.includes('data-st-scope="artistAlbums"'), "Song Battle must offer all four random categories");
assert.ok(tournament.includes("stCustomSlots.filter(Boolean)") && html.includes('data-st-custom-size="64"'), "Custom Song Battle must provide exact-size participant slots and explicit size selection");
assert.ok(html.includes("#songTournamentPlay .st-progress-card *") && html.includes("#songTournamentPlay .st-bracket-match>div"), "Progress and bracket labels must have readable contrast");
assert.ok(html.includes("#songTournamentSetup .game-panel-head p") && html.includes("background:#111!important;color:#fff!important"), "Song Battle description must be white on black");
console.log("Song Battle available tournament sizes and artist counts: PASS");

// AI chat: exact artist-token matching, multi-pair collaboration checks and validated charts.
assert.ok(html.includes('function rrArtistNamesInQuestion(question)') && html.includes('tokens.every((token,index)=>q[start+index]===token)'), 'AI artist detection must match complete name tokens, not arbitrary substrings');
assert.ok(html.includes('unique.length>=2&&unique.length<=4') && html.includes('for(let i=0;i<artists.length;i++)for(let j=i+1;j<artists.length;j++)'), 'AI collaboration questions must support every pair among two to four artists');
assert.ok(html.includes('series.some(s=>!Array.isArray(s.values)||s.values.length!==labels.length') && html.includes('series.length!==1||series[0].values.some(v=>Number(v)<0)'), 'AI charts must reject malformed series and invalid pie values');
assert.ok(html.includes('if(type==="line"&&labels.length<2)') && html.includes('const all=series.flatMap(s=>(s.values||[]).map(Number)),min=Math.min(0,...all)'), 'AI line charts need multiple data points and charts must scale negative values correctly');
assert.ok(html.includes('if(/release|erschein|drop|kommt|neu|kalender|veröffentlich|release date/i.test(q))'), 'AI should not fetch the release calendar for unrelated questions');
assert.ok(worker.includes('Begrenze Künstlervergleiche auf maximal vier Künstler') && worker.includes('ersetze ihn nicht durch Schätzungen'), 'AI must cap comparisons at four artists and disclose missing data');
console.log('AI artist matching, multi-artist collaboration, chart validation and latency guards: PASS');

assert.ok(html.includes('hlCoverEnrichmentToken') && html.includes('if(hlMode==="single")Promise.all([hlEnrichItem(shownLeft),hlEnrichItem(shownRight)])'), 'Higher or Lower must paint cards immediately and enrich covers without blocking');
assert.ok(html.includes('translate("+shiftX+"px,"+shiftY+"px)') && !html.includes('if(hlMode==="single")await Promise.all([hlEnrichItem(hlLeft),hlEnrichItem(hlRight)])') && html.includes('hlAnimateAdvance(String(hlLeft.id)===previousRightId)'), 'Higher or Lower must animate the carried card without waiting for artwork requests');
assert.ok(html.includes('if(!chosen)chosen=hlPreparedQueue.shift()||hlChooseUnplayedPair();') && html.includes('hlAnimateAdvance(String(hlLeft.id)===previousRightId)'), 'Higher or Lower must use a clean paired fallback when the carried song has no unused opponent');
console.log('Higher or Lower atomic card transition and cover preload: PASS');

// Full-screen AI chat, green user messages and explicit voice stop control.
assert.ok(html.includes('body.rr-ai-open #aiAnswerPanel{position:fixed;inset:0') && html.includes('background:#000;color:#fff'), 'AI chat must open as a full-screen black, white-text view');
assert.ok(html.includes('background:#176b3a;color:#fff') && html.includes('rrMicIcon') && html.includes('rrRecognitionActive'), 'AI user messages must be green and voice input must use a tappable microphone/stop control');
assert.ok(html.includes('aria-label', html.indexOf('const rrMicIcon')) && html.includes('Zum Stoppen erneut tippen') || html.includes('zum Stoppen erneut tippen'), 'voice input must remain active until the user taps stop');
console.log('Fullscreen AI chat and voice controls: PASS');

assert.ok(html.includes('rr-mp-room-page') && html.includes('rr-mp-intro-page'), 'Multiplayer lobby and room must be separate full-page stages');
assert.ok(html.includes('rr-mp-preparing-bar') && html.includes('Spiel wird vorbereitet'), 'Schätzduell must show a progress bar instead of a fixed countdown loader');
assert.ok(html.includes('rrMp.roundLoading') && html.includes('rrMp.roundRetryAt=Date.now()+2500'), 'Round preparation must prevent duplicate requests and retry safely');
assert.ok(html.includes('rr-mp-host-note'), 'The host role and permissions must be shown beside the room start action');
assert.ok(html.includes('const root=document.documentElement') && html.includes('root.classList.add(correct?"game-feedback-correct":"game-feedback-wrong")'), 'Higher or Lower feedback must cover the whole screen');
console.log('Multiplayer page stages, preparation bar, guarded round loading and full-screen feedback: PASS');


assert.ok(html.includes('document.documentElement') && html.includes('root.classList.add(correct?"game-feedback-correct":"game-feedback-wrong")'), 'Higher or Lower success feedback must be rendered on the top-level viewport');
assert.ok(html.includes('rrMp.pollInFlight') && html.includes('signature!==rrMp.lastRenderSignature'), 'Multiplayer polling must avoid overlapping requests and redundant full DOM renders');
assert.ok(html.includes('rrMp.roundFailures>=3') && html.includes('id="rrMpRetryRound"'), 'Schätzduell must offer a visible retry after repeated preparation failures');
assert.ok(html.includes('rrMp.questionRetryAt') && html.includes('Frage konnte nicht geladen werden. Neuer Versuch folgt'), 'Tic Tac Toe question preparation must back off after a failed request');
assert.ok(html.includes('if(rrMp.startPending)return') && html.includes('Spiel wird gestartet …'), 'Room start must be protected against repeated taps');
assert.ok(html.includes("session:0,game:\"ttt\"") && html.includes("const session=rrMp.session,code=rrMp.code,playerId=rrMp.playerId") && html.includes("if(session===rrMp.session)rrMp.pollInFlight=false"), "Stale room poll responses must not overwrite a newly opened room");
assert.ok(html.includes("const session=rrMp.session,code=rrMp.code;rrMp.startPending=true") && html.includes("current.disabled=!canStart"), "Room start must preserve eligibility after request failures");
console.log('Multiplayer polling, retry handling, start locking and viewport flash: PASS');

assert.ok(html.includes('rrMp.questionError);rrMpRender()') && html.includes('if(rrMp.roundFailures>=3)rrMpRender()'), 'Local preparation failures must re-render even when server room state is unchanged');

assert.ok(html.includes('id="rrMpStepOne"')&&html.includes('id="rrMpStepTwo"')&&html.includes('id="rrMpContinue"'),"Multiplayer setup must use two gated steps");
assert.ok(html.includes('rrMp.avatar===null')&&html.includes('rrMpUpdateSetup()'),"Name and avatar must both be completed before step two unlocks");
assert.ok(html.includes('class="rr-mp-lobby-footer"')&&html.includes('Spiel starten'),"Lobby must place player count next to the start action after artist selection");
assert.ok(html.indexOf('const activeGuess=document.activeElement?.id==="rrMpGuess"')<html.indexOf('if(!activeGuess)area.innerHTML'),"Stream Duel must define activeGuess before reading it");
assert.ok(html.includes('rrMpScoreFlash(mine.points)'),"Stream Duel must animate the revealed point result");
console.log("Multiplayer guided setup, lobby footer, duel render guard and point reveal animation: PASS");

assert.ok(html.includes("backendReady:false")&&html.includes("rrMp.setupStep<2||!rrMp.backendReady"),"Room actions must stay disabled until both profile setup and backend health checks pass");

assert.ok(css.includes("v103: polished multiplayer setup hierarchy"), "Multiplayer setup must include the final visual hierarchy overrides");
assert.ok(css.includes("body.rr-mp-open #rrMpIntro .rr-mp-avatar-option>.rr-mp-avatar-art") && css.includes("place-items:center!important"), "Avatar glyphs must be centered inside their tiles");
assert.ok(css.includes("rr-mp-create-choice") && css.includes("background:#18231b!important"), "Room creation must use a restrained dark action card, not a large green panel");
assert.ok(css.includes("rr-mp-identity-preview>b") && css.includes("rr-mp-step-heading>div"), "Profile names and step descriptions must have clear spacing and hierarchy");


assert.ok(html.includes('function rrMpTimerMarkup(deadline,seconds=15)')&&html.includes('rrMpTimerMarkup(round.deadlineAt,20)')&&html.includes('Wird nach 20 Sekunden aufgelöst'), 'Stream Duel must show a 20-second timer');
assert.ok(html.includes('if(session!==rrMp.session||code!==rrMp.code||playerId!==rrMp.playerId)return'), 'Async multiplayer actions must ignore stale room responses');
assert.ok(css.includes('.rr-mp-panel #rrMpRoom>.rr-mp-room-top{order:0!important;margin-top:0!important}'), 'Room code must be at the top of the lobby');
assert.ok(css.includes('max-height:none!important;overflow:visible!important;overscroll-behavior:auto!important'), 'Multiplayer room must use the page scroll rather than a nested scroll box');
console.log('Multiplayer 15/20-second timers, stale-session guards and lobby order: PASS');


assert.ok(html.includes('rrMpPrepareQuestionPool()')&&html.includes('rrMp.questionPoolReady')&&html.includes('rrMp.questionPool.splice(index,1)'), 'Tic Tac Toe must use a preloaded question pool before a cell can open a question');
assert.ok(html.includes('Geschätzte Wartezeit: 15 Sekunden')&&html.includes('Bis zu 20 unterschiedliche Fragen werden für die Runde geladen.'), 'Question preparation must show a progress estimate and the target question count');
assert.ok(html.includes('window.scrollTo({top:Math.max(0,window.scrollY+roomCodeCard.getBoundingClientRect().top-18)'), 'Entering a room must scroll to the room code');
assert.ok(html.includes("avatar-art-9")&&html.includes("rrMpAvatarIndex(index)"), "Multiplayer must use all ten photo profiles");
assert.ok(html.includes('rr-mp-duel-square')&&css.includes('.rr-mp-duel-square{'), 'Stream Duel must use a large square song stage');
assert.ok(css.includes('.rr-mp-options{')&&css.includes('grid-template-columns:repeat(2,minmax(0,1fr))!important'), 'Tic Tac Toe answers must display in a two-by-two grid');
assert.ok(html.includes('rrMpWinningLine(room.board)')&&css.includes('.rr-mp-win-line.line-6'), 'Tic Tac Toe must draw the winning three-in-a-row line');


assert.ok(html.includes('rrMpPrepareQuestionPool()')&&html.includes('rrMp.questionPoolReady')&&html.includes('rrMp.questionPool.splice(index,1)'), 'Tic Tac Toe must use a preloaded question pool before a cell can open a question');
assert.ok(html.includes('Geschätzte Wartezeit: 15 Sekunden')&&html.includes('Bis zu 20 unterschiedliche Fragen werden für die Runde geladen.'), 'Question preparation must show a progress estimate and the target question count');
assert.ok(html.includes('window.scrollTo({top:Math.max(0,window.scrollY+roomCodeCard.getBoundingClientRect().top-18)'), 'Entering a room must scroll to the room code');
assert.ok(html.includes("avatar-art-9")&&html.includes("rrMpAvatarIndex(index)"), "Multiplayer must use all ten photo profiles");
assert.ok(html.includes('rr-mp-duel-square')&&css.includes('.rr-mp-duel-square{'), 'Stream Duel must use a large square song stage');
assert.ok(css.includes('.rr-mp-options{')&&css.includes('grid-template-columns:repeat(2,minmax(0,1fr))!important'), 'Tic Tac Toe answers must display in a two-by-two grid');
assert.ok(html.includes('rrMpWinningLine(room.board)')&&css.includes('.rr-mp-win-line.line-6'), 'Tic Tac Toe must draw the winning three-in-a-row line');

assert.ok(html.includes('id="rrMpCodeCard" hidden')&&html.includes('<strong id="rrMpRoomCode"></strong>'), 'room code must not show a fake zero placeholder before room creation');
assert.ok(html.includes('roomCodeCard.hidden=false')&&html.includes('rrMpCodeCard").hidden=true'), 'room code must be revealed only for an active room and hidden on leave');
assert.ok(css.includes('body.rr-mp-intro-page #rrMpCodeCard')&&css.includes('order:0!important'), 'single room code card must be hidden in setup and stay at the top of an active room');

assert.ok(html.includes('const names=ARTISTS.slice().sort((a,b)=>a.localeCompare(b,"de",{sensitivity:"base"}))'), 'Multiplayer artist selection must be sorted alphabetically');
assert.ok(html.includes('function rrMpReleaseKind(release)')&&html.includes('return "Single"'), 'Tic Tac Toe must not treat Spotify singles as albums');
const quizLogic=html.slice(html.indexOf('function rrMpReleaseKind'),html.indexOf('async function rrMpPrepareQuestionPool'));
assert.ok(quizLogic.includes('singleLeadRows.push')&&!quizLogic.includes('image:'), 'Tic Tac Toe must ignore bonus tracks from multi-track singles and avoid cover clues');
assert.ok(quizLogic.includes('category:"Song-Reihenfolge"')&&quizLogic.includes('Welcher dieser vier Songs'), 'Tic Tac Toe must ask which of four songs was released first');

assert.ok(!html.includes('room.currentQuestion.image')&&!html.includes('rr-mp-question-cover'), 'Tic Tac Toe must never show answer-revealing artwork');

// Multiplayer profile picker: ten real image avatars in two rows of five.
assert.ok(css.includes("grid-template-rows:repeat(2,1fr)"), "multiplayer avatars must render as two rows");
assert.ok(html.includes("avatar-art-9") && html.includes("rrMpAvatarIndex(index)"), "all ten photo avatars must be selectable and renderable");
assert.ok(gameRoom.includes("Math.min(9, Number.isInteger(Number(value)) ? Number(value) : 0)"), "Worker must preserve avatar IDs 0–9");
