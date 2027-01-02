const ROOM_TTL_SECONDS = 60 * 60 * 6;
const JOIN_WINDOW_MS = 10 * 60 * 1000;
const TTT_TURN_MS = 15 * 1000;
const DUEL_TURN_MS = 20 * 1000;
const cleanName = value => String(value || "").trim().replace(/[<>]/g, "").slice(0, 18);
const cleanAvatar = value => Math.max(0, Math.min(3, Number.isInteger(Number(value)) ? Number(value) : 0));
const validPlayerId = value => /^[a-zA-Z0-9_-]{8,80}$/.test(String(value || ""));
const json = (data, status=200) => new Response(JSON.stringify(data), {status, headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
const wins = board => [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]].find(line=>line.every(i=>board[i]&&board[i]===board[line[0]]));
const scoreForDistance = (distance, actual) => Math.max(-40, Math.min(100, Math.round(100 - 60 * Math.log10(1 + 9 * (distance / Math.max(1, actual))))));
function scoreDuel(room) {
  const actual=Number(room.currentRound.streams);
  const distances=room.players.map(p=>{
    const guess=room.drafts?.[p.id];
    const submitted=Number.isSafeInteger(guess);
    const effectiveGuess=submitted?guess:0;
    const distance=Math.abs(effectiveGuess-actual);
    return {id:p.id,guess:effectiveGuess,distance:submitted?distance:null,points:submitted?scoreForDistance(distance,actual):0,submitted};
  });
  const eligible=distances.filter(x=>x.submitted);
  const best=eligible.length?Math.min(...eligible.map(x=>x.distance)):null;
  const winners=best===null?[]:eligible.filter(x=>x.distance===best).map(x=>x.id);
  const players=room.players.map(p=>({...p,score:Math.round(p.score+(distances.find(d=>d.id===p.id)?.points||0))}));
  return {...room,players,guesses:Object.fromEntries(distances.filter(x=>x.submitted).map(x=>[x.id,x.guess])),roundResult:{actual,kworbUpdated:room.currentRound.kworbUpdated,winners,distances,revealedAt:Date.now()},drafts:{}};
}
function advance(room) {
  if(!room)return room;
  const now=Date.now();
  if(room.game==="duel"&&room.status==="playing"&&room.currentRound&&!room.roundResult&&now>=Number(room.currentRound.deadlineAt||0)) return scoreDuel(room);
  if(room.game==="ttt"&&room.status==="playing"&&room.currentQuestion&&now>=Number(room.currentQuestion.deadlineAt||0)){
    const player=room.players.find(p=>p.id===room.turnPlayerId),nextPlayer=room.players.find(p=>p.id!==room.turnPlayerId);
    return {...room,currentQuestion:null,turnPlayerId:nextPlayer?.id||room.turnPlayerId,lastQuestionCategory:room.currentQuestion.category,lastMove:{playerId:player?.id||null,playerName:player?.name||"Spieler",correct:false,timeout:true,cell:room.currentQuestion.cell,correctAnswer:room.currentQuestion.options[room.currentQuestion.correctIndex],category:room.currentQuestion.category},};
  }
  return room;
}
export class GameRoom {
  constructor(state, env) { this.state=state; this.env=env; }
  async read() {
    return await this.mutate(async room=>({room:advance(room)})).then(x=>x.room||null);
  }
  async mutate(fn) {
    return await this.state.storage.transaction(async tx => {
      let room=advance(await tx.get("room")||null);
      if(room&&Date.now()-Number(room.createdAt||0)>ROOM_TTL_SECONDS*1000){await tx.delete("room");room=null;}
      const result=await fn(room,tx);
      const next=Object.prototype.hasOwnProperty.call(result||{},"room")?result.room:room;
      if(next)await tx.put("room",next);else await tx.delete("room");
      return {...result,room:next};
    });
  }
  publicRoom(room,viewerId) {
    if(!room)return null;
    const copy=structuredClone(room);
    if(copy.currentQuestion)delete copy.currentQuestion.correctIndex;
    if(copy.currentRound&&!copy.roundResult)delete copy.currentRound.streams;
    if(copy.drafts)copy.drafts=Object.fromEntries(copy.players.map(p=>[p.id,{hasDraft:Number.isSafeInteger(room.drafts?.[p.id]),own:p.id===viewerId?room.drafts?.[p.id]??null:undefined}]));
    return copy;
  }
  async verifiedKworbTrack(artistId,trackId) {
    if(!/^[A-Za-z0-9]{22}$/.test(String(artistId||""))||!this.env.KWORB_KV)return null;
    const data=await this.env.KWORB_KV.get("artist:"+artistId,"json");
    if(!data||!Array.isArray(data.songs))return null;
    const row=data.songs.find(x=>String(x.url||"").match(/track\/([A-Za-z0-9]+)/)?.[1]===trackId);
    const streams=Number(row?.streams),updated=String(data.updated||"");
    if(!row||!Number.isSafeInteger(streams)||streams<=0||!/^\d{2}\.\d{2}\.\d{4}$/.test(updated))return null;
    const m=updated.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    return {streams,updated:m[3]+"/"+m[2]+"/"+m[1]};
  }
  async fetch(request) {
    const url=new URL(request.url);
    try {
      if(request.method==="GET"){
        const room=await this.read();
        if(!room)return json({error:"Diesen Raum gibt es nicht mehr."},404);
        const playerId=url.searchParams.get("playerId")||"";
        if(!room.players.some(p=>p.id===playerId))return json({error:"Du bist nicht Mitglied dieses Raums."},403);
        return json({room:this.publicRoom(room,playerId)});
      }
      if(request.method!=="POST")return json({error:"Methode nicht erlaubt."},405);
      const body=await request.json(),action=String(body.action||"");
      if(action==="create"){
        const name=cleanName(body.name),playerId=String(body.playerId||"");
        if(!name||!validPlayerId(playerId))return json({error:"Bitte gib einen Namen ein."},400);
        if(!["ttt","duel"].includes(body.game))return json({error:"Unbekanntes Spiel."},400);
        return await this.mutate(async room=>{
          if(room)return {response:json({error:"Der Raumcode ist bereits vergeben."},409)};
          const createdAt=Date.now(),maxPlayers=body.game==="duel"?4:2;
          const next={code:String(body.code||""),game:body.game,status:"waiting",createdAt,joinExpiresAt:createdAt+JOIN_WINDOW_MS,hostPlayerId:playerId,maxPlayers,players:[{id:playerId,name,avatar:cleanAvatar(body.avatar),symbol:body.game==="ttt"?"X":"1",score:0}],board:Array(9).fill(null),turnPlayerId:playerId,winner:null,round:1,selectedArtists:[],currentQuestion:null,lastQuestionCategory:null,usedQuestionKeys:[],currentRound:null,usedTrackIds:[],guesses:{},drafts:{},roundResult:null,lastMove:null};
          return {room:next,response:json({room:this.publicRoom(next,playerId)})};
        }).then(x=>x.response);
      }
      if(action==="join"){
        const name=cleanName(body.name),playerId=String(body.playerId||"");
        if(!name||!validPlayerId(playerId))return json({error:"Bitte gib einen Namen ein."},400);
        return await this.mutate(async room=>{
          if(!room)return {response:json({error:"Raum nicht gefunden. Prüfe den sechsstelligen Code."},404)};
          if(body.game&&body.game!==room.game)return {response:json({error:"Dieser Code gehört zum anderen Multiplayer-Spiel."},409)};
          if(room.players.some(p=>p.id===playerId))return {room,response:json({room:this.publicRoom(room,playerId)})};
          if(room.status!=="waiting")return {response:json({error:"Diese Runde läuft bereits."},409)};
          if(Date.now()>Number(room.joinExpiresAt||0))return {response:json({error:"Der Raumcode ist abgelaufen. Der Ersteller muss einen neuen Code erstellen."},410)};
          if(room.players.length>=room.maxPlayers)return {response:json({error:"Dieser Raum ist bereits voll."},409)};
          const symbol=room.game==="ttt"?(room.players.length===0?"X":"O"):String(room.players.length+1);
          const next={...room,players:[...room.players,{id:playerId,name,avatar:cleanAvatar(body.avatar),symbol,score:0}]};
          return {room:next,response:json({room:this.publicRoom(next,playerId)})};
        }).then(x=>x.response);
      }
      const playerId=String(body.playerId||"");
      return await this.mutate(async(room,tx)=>{
        if(!room)return {response:json({error:"Diesen Raum gibt es nicht mehr."},404)};
        const player=room.players.find(p=>p.id===playerId);
        if(!player)return {response:json({error:"Du bist nicht Mitglied dieses Raums."},403)};
        if(action==="leave"){
          const remaining=room.players.filter(p=>p.id!==playerId);
          if(!remaining.length){await tx.delete("room");return {room:null,response:json({ok:true})};}
          const players=remaining.map((p,i)=>({...p,symbol:room.game==="ttt"?(i===0?"X":"O"):String(i+1),score:0}));
          const next={...room,players,hostPlayerId:remaining[0].id,status:"waiting",round:1,selectedArtists:[],board:Array(9).fill(null),turnPlayerId:remaining[0].id,winner:null,currentQuestion:null,lastQuestionCategory:null,usedQuestionKeys:[],currentRound:null,usedTrackIds:[],guesses:{},drafts:{},roundResult:null,lastMove:null};
          return {room:next,response:json({room:this.publicRoom(next,remaining[0].id)})};
        }
        if(action==="renew-code"){
          if(room.status!=="waiting"||room.hostPlayerId!==playerId)return {response:json({error:"Nur der Spielleiter kann den Raumcode verlängern."},403)};
          const next={...room,joinExpiresAt:Date.now()+JOIN_WINDOW_MS};
          return {room:next,response:json({room:this.publicRoom(next,playerId)})};
        }
        if(action==="abort"){
          if(room.hostPlayerId!==playerId)return {response:json({error:"Nur der Spielleiter kann die Partie abbrechen."},403)};
          const next={...room,status:"finished",winner:"aborted",currentQuestion:null,currentRound:null,roundResult:null};
          return {room:next,response:json({room:this.publicRoom(next,playerId)})};
        }
        if(action==="set-artists"){
          if(room.status!=="waiting"||room.hostPlayerId!==playerId)return {response:json({error:"Nur der Admin kann den Künstler-Pool vor Spielbeginn ändern."},403)};
          const artists=Array.isArray(body.artists)?[...new Set(body.artists.map(x=>String(x).trim()).filter(Boolean))]:[];
          if(artists.length>5||artists.some(x=>x.length>80))return {response:json({error:"Es können maximal fünf Künstler ausgewählt werden."},400)};
          const next={...room,selectedArtists:artists};
          return {room:next,response:json({room:this.publicRoom(next,playerId)})};
        }
        if(action==="start"){
          if(room.status!=="waiting"||room.hostPlayerId!==playerId)return {response:json({error:"Nur der Ersteller kann das Spiel starten."},409)};
          if(!Array.isArray(room.selectedArtists)||room.selectedArtists.length<1||room.selectedArtists.length>5)return {response:json({error:"Der Admin muss zuerst ein bis fünf Künstler auswählen."},409)};
          if(room.players.length<2)return {response:json({error:"Mindestens zwei Spieler werden benötigt."},409)};
          if(room.game==="ttt"&&room.players.length!==2)return {response:json({error:"Rap Tic Tac Toe ist für genau zwei Spieler."},409)};
          const next={...room,status:"playing",turnPlayerId:room.players[0].id,round:1};
          return {room:next,response:json({room:this.publicRoom(next,playerId)})};
        }
        if(action==="reset-ttt"){
          if(room.game!=="ttt"||room.hostPlayerId!==playerId||room.players.length!==2||room.status!=="finished")return {response:json({error:"Nur der Spielleiter kann diese Partie neu starten."},409)};
          const next={...room,status:"playing",board:Array(9).fill(null),turnPlayerId:room.players[0].id,winner:null,currentQuestion:null,lastQuestionCategory:null,usedQuestionKeys:[],lastMove:null};
          return {room:next,response:json({room:this.publicRoom(next,playerId)})};
        }
        if(action==="set-question"){
          if(room.game!=="ttt"||room.status!=="playing"||room.turnPlayerId!==playerId||room.currentQuestion)return {response:json({error:"Gerade kann keine neue Frage gestartet werden."},409)};
          const q=body.question,cell=Number(body.cell),categories=["Song erkennen","Albumwissen","Features","Release-Reihenfolge","Release-Jahr","Song-Reihenfolge"];
          const questionKey=String(q?.category||"")+"|"+String(q?.prompt||"").trim().toLowerCase();
          if(!Number.isInteger(cell)||cell<0||cell>8||room.board[cell]||!q||!Array.isArray(q.options)||q.options.length!==4||new Set(q.options.map(x=>String(x).trim().toLowerCase())).size!==4||!Number.isInteger(q.correctIndex)||q.correctIndex<0||q.correctIndex>3||!q.prompt||!categories.includes(q.category)||q.category===room.lastQuestionCategory||(room.usedQuestionKeys||[]).includes(questionKey))return {response:json({error:"Die Frage ist ungültig oder wurde bereits gestellt."},409)};
          const next={...room,usedQuestionKeys:[...(room.usedQuestionKeys||[]),questionKey],currentQuestion:{prompt:String(q.prompt).slice(0,240),category:q.category,options:q.options.map(x=>String(x).slice(0,100)),correctIndex:q.correctIndex,image:String(q.image||"").slice(0,500),cell,deadlineAt:Date.now()+TTT_TURN_MS}};
          return {room:next,response:json({room:this.publicRoom(next,playerId)})};
        }
        if(action==="answer"){
          if(room.game!=="ttt"||room.status!=="playing"||room.turnPlayerId!==playerId||!room.currentQuestion)return {response:json({error:"Du bist gerade nicht am Zug."},409)};
          const cell=Number(body.cell),answerIndex=Number(body.answerIndex);
          if(Date.now()>room.currentQuestion.deadlineAt)return {response:json({error:"Die 15 Sekunden sind abgelaufen."},409)};
          if(cell!==room.currentQuestion.cell||!Number.isInteger(answerIndex)||answerIndex<0||answerIndex>3)return {response:json({error:"Bitte beantworte die angezeigte Frage."},400)};
          const correct=answerIndex===room.currentQuestion.correctIndex,correctAnswer=room.currentQuestion.options[room.currentQuestion.correctIndex],category=room.currentQuestion.category,board=room.board.slice();
          if(correct)board[cell]=player.symbol;
          const line=wins(board),draw=!line&&!board.includes(null),nextPlayer=room.players.find(p=>p.id!==playerId);
          const next={...room,board,turnPlayerId:line||draw?playerId:nextPlayer.id,currentQuestion:null,lastQuestionCategory:category,lastMove:{playerId,playerName:player.name,correct,cell,correctAnswer,selectedAnswer:room.currentQuestion.options[answerIndex],category},status:line||draw?"finished":"playing",winner:line?playerId:draw?"draw":null};
          return {room:next,response:json({room:this.publicRoom(next,playerId),correct,correctAnswer})};
        }
        if(action==="set-round"){
          if(room.game!=="duel"||room.status!=="playing"||room.currentRound||room.roundResult)return {response:json({error:"Die nächste Schätzrunde ist noch nicht bereit."},409)};
          const r=body.round,trackId=String(r?.trackId||""),artistId=String(r?.artistId||"");
          if(!r||!trackId||room.usedTrackIds.includes(trackId)||!r.title||!r.artist)return {response:json({error:"Songdaten sind ungültig oder wurden schon gespielt."},400)};
          const verified=await this.verifiedKworbTrack(artistId,trackId);
          if(!verified)return {response:json({error:"Für diesen Song liegt kein überprüfbarer Kworb-Datensatz vor."},409)};
          const next={...room,currentRound:{trackId,artistId,title:String(r.title).slice(0,120),artist:String(r.artist).slice(0,100),image:String(r.image||"").slice(0,500),spotifyUrl:String(r.spotifyUrl||"").slice(0,300),streams:verified.streams,kworbUpdated:verified.updated,deadlineAt:Date.now()+DUEL_TURN_MS},usedTrackIds:[...room.usedTrackIds,trackId],guesses:{},drafts:{},roundResult:null};
          return {room:next,response:json({room:this.publicRoom(next,playerId)})};
        }
        if(action==="draft"){
          if(room.game!=="duel"||room.status!=="playing"||!room.currentRound||room.roundResult||Date.now()>room.currentRound.deadlineAt)return {response:json({error:"Die Schätzzeit ist abgelaufen."},409)};
          const raw=String(body.guess??"").trim();
          if(raw!==""&&!/^[0-9]{1,10}$/.test(raw))return {response:json({error:"Bitte gib eine gültige ganze Streamzahl ein."},400)};
          const guess=raw===""?null:Number(raw);
          if(guess!==null&&(!Number.isSafeInteger(guess)||guess>5000000000))return {response:json({error:"Die Streamzahl ist zu groß."},400)};
          const drafts={...room.drafts};if(guess===null)delete drafts[playerId];else drafts[playerId]=guess;
          const next={...room,drafts};
          return {room:next,response:json({ok:true,hasDraft:guess!==null})};
        }
        if(action==="next-round"){
          if(room.game!=="duel"||room.hostPlayerId!==playerId||!room.roundResult)return {response:json({error:"Nur der Spielleiter kann nach der Auflösung fortfahren."},409)};
          if(room.round>=10){const top=Math.max(...room.players.map(p=>p.score)),winner=room.players.filter(p=>p.score===top).map(p=>p.id),next={...room,status:"finished",winner:winner.length===1?winner[0]:"draw",currentRound:null};return {room:next,response:json({room:this.publicRoom(next,playerId)})};}
          const next={...room,round:room.round+1,currentRound:null,guesses:{},drafts:{},roundResult:null};
          return {room:next,response:json({room:this.publicRoom(next,playerId)})};
        }
        return {response:json({error:"Unbekannte Spielaktion."},400)};
      }).then(x=>x.response);
    }catch(error){return json({error:error?.message||"Raumfehler."},500);}
  }
}