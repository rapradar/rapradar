const ROOM_TTL_SECONDS = 60 * 60 * 6;
const JOIN_WINDOW_MS = 10 * 60 * 1000;
const cleanName = value => String(value || "").trim().replace(/[<>]/g, "").slice(0, 18);
const validPlayerId = value => /^[a-zA-Z0-9_-]{8,80}$/.test(String(value || ""));
const json = (data, status=200) => new Response(JSON.stringify(data), {status, headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
const wins = board => [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]].find(line=>line.every(i=>board[i]&&board[i]===board[line[0]]));
const scoreForDistance = (distance, actual) => Math.max(-100, Math.min(100, Math.round((100 - distance / Math.max(1, actual * 0.0001)) * 1000) / 1000));
export class GameRoom {
  constructor(state, env) { this.state=state; this.env=env; }
  async read() {
    const room=await this.state.storage.get("room") || null;
    if(room&&Date.now()-Number(room.createdAt||0)>ROOM_TTL_SECONDS*1000){await this.state.storage.delete("room");return null;}
    return room;
  }
  async mutate(fn) {
    return await this.state.storage.transaction(async tx => {
      let room=await tx.get("room");
      if(room&&Date.now()-Number(room.createdAt||0)>ROOM_TTL_SECONDS*1000){await tx.delete("room");room=null;}
      const result=await fn(room,tx);
      if(result?.room) await tx.put("room",result.room);
      return result;
    });
  }
  publicRoom(room) {
    if(!room) return null;
    const copy=structuredClone(room);
    if(copy.currentQuestion) delete copy.currentQuestion.correctIndex;
    if(copy.currentRound && !copy.roundResult) delete copy.currentRound.streams;
    return copy;
  }
  async fetch(request) {
    const url=new URL(request.url);
    try {
      if(request.method==="GET") {
        const room=await this.read();
        if(!room) return json({error:"Diesen Raum gibt es nicht mehr."},404);
        const playerId=url.searchParams.get("playerId")||"";
        if(!room.players.some(p=>p.id===playerId)) return json({error:"Du bist nicht Mitglied dieses Raums."},403);
        return json({room:this.publicRoom(room)});
      }
      if(request.method!=="POST") return json({error:"Methode nicht erlaubt."},405);
      const body=await request.json();
      const action=String(body.action||"");
      if(action==="create") {
        const name=cleanName(body.name),playerId=String(body.playerId||"");
        if(!name||!validPlayerId(playerId)) return json({error:"Bitte gib einen Namen ein."},400);
        if(!["ttt","duel"].includes(body.game)) return json({error:"Unbekanntes Spiel."},400);
        return await this.mutate(async room=>{
          if(room) return {response:json({error:"Der Raumcode ist bereits vergeben."},409)};
          const createdAt=Date.now();
          const maxPlayers=body.game==="duel"?4:2;
          const next={code:String(body.code||""),game:body.game,status:"waiting",createdAt,joinExpiresAt:createdAt+JOIN_WINDOW_MS,hostPlayerId:playerId,maxPlayers,players:[{id:playerId,name,symbol:body.game==="ttt"?"X":"1",score:0}],board:Array(9).fill(null),turnPlayerId:playerId,winner:null,round:1,currentQuestion:null,lastQuestionCategory:null,currentRound:null,usedTrackIds:[],guesses:{},roundResult:null,lastMove:null};
          return {room:next,response:json({room:this.publicRoom(next)})};
        }).then(x=>x.response);
      }
      if(action==="join") {
        const name=cleanName(body.name),playerId=String(body.playerId||"");
        if(!name||!validPlayerId(playerId)) return json({error:"Bitte gib einen Namen ein."},400);
        return await this.mutate(async room=>{
          if(!room) return {response:json({error:"Raum nicht gefunden. Prüfe den sechsstelligen Code."},404)};
          if(body.game&&body.game!==room.game) return {response:json({error:"Dieser Code gehört zum anderen Multiplayer-Spiel."},409)};
          if(room.players.some(p=>p.id===playerId)) return {response:json({room:this.publicRoom(room)})};
          if(room.status!=="waiting") return {response:json({error:"Diese Runde läuft bereits."},409)};
          if(Date.now()>Number(room.joinExpiresAt||0)) return {response:json({error:"Der Raumcode ist abgelaufen. Der Ersteller muss einen neuen Code erstellen."},410)};
          if(room.players.length>=room.maxPlayers) return {response:json({error:"Dieser Raum ist bereits voll."},409)};
          const symbol=room.game==="ttt"?(room.players.length===0?"X":"O"):String(room.players.length+1);
          const next={...room,players:[...room.players,{id:playerId,name,symbol,score:0}]};
          return {room:next,response:json({room:this.publicRoom(next)})};
        }).then(x=>x.response);
      }
      const playerId=String(body.playerId||"");
      return await this.mutate(async room=>{
        if(!room) return {response:json({error:"Diesen Raum gibt es nicht mehr."},404)};
        const player=room.players.find(p=>p.id===playerId);
        if(!player) return {response:json({error:"Du bist nicht Mitglied dieses Raums."},403)};
        if(action==="leave") {
          const remaining=room.players.filter(p=>p.id!==playerId);
          if(!remaining.length){await tx.delete("room");return {response:json({ok:true})};}
          const players=remaining.map((p,i)=>({...p,symbol:room.game==="ttt"?(i===0?"X":"O"):String(i+1),score:0}));
          const next={...room,players,hostPlayerId:remaining[0].id,status:"waiting",round:1,board:Array(9).fill(null),turnPlayerId:remaining[0].id,winner:null,currentQuestion:null,lastQuestionCategory:null,currentRound:null,usedTrackIds:[],guesses:{},roundResult:null,lastMove:null};
          return {room:next,response:json({room:this.publicRoom(next)})};
        }
        if(action==="start") {
          if(room.status!=="waiting"||room.hostPlayerId!==playerId) return {response:json({error:"Nur der Ersteller kann das Spiel starten."},409)};
          if(room.players.length<2) return {response:json({error:"Mindestens zwei Spieler werden benötigt."},409)};
          if(room.game==="ttt"&&room.players.length!==2) return {response:json({error:"Rap Tic Tac Toe ist für genau zwei Spieler."},409)};
          const next={...room,status:"playing",turnPlayerId:room.players[0].id,round:1};
          return {room:next,response:json({room:this.publicRoom(next)})};
        }
        if(action==="reset-ttt") {
          if(room.game!=="ttt"||room.players.length!==2||room.status!=="finished") return {response:json({error:"Diese Partie kann gerade nicht neu gestartet werden."},409)};
          const next={...room,status:"playing",board:Array(9).fill(null),turnPlayerId:room.players[0].id,winner:null,currentQuestion:null,lastQuestionCategory:null,lastMove:null};
          return {room:next,response:json({room:this.publicRoom(next)})};
        }
        if(action==="set-question") {
          if(room.game!=="ttt"||room.status!=="playing"||room.turnPlayerId!==playerId||room.currentQuestion) return {response:json({error:"Gerade kann keine neue Frage gestartet werden."},409)};
          const q=body.question;
          const categories=["Song erkennen","Albumwissen","Features","Release-Reihenfolge","Release-Jahr"];
          if(!q||!Array.isArray(q.options)||q.options.length!==4||!Number.isInteger(q.correctIndex)||q.correctIndex<0||q.correctIndex>3||!q.prompt||!categories.includes(q.category)||q.category===room.lastQuestionCategory) return {response:json({error:"Die Rap-Frage ist ungültig oder die Kategorie kam gerade erst dran."},400)};
          const next={...room,currentQuestion:{prompt:String(q.prompt).slice(0,240),category:q.category,options:q.options.map(x=>String(x).slice(0,100)),correctIndex:q.correctIndex}};
          return {room:next,response:json({room:this.publicRoom(next)})};
        }
        if(action==="answer") {
          if(room.game!=="ttt"||room.status!=="playing"||room.turnPlayerId!==playerId||!room.currentQuestion) return {response:json({error:"Du bist gerade nicht am Zug."},409)};
          const cell=Number(body.cell),answerIndex=Number(body.answerIndex);
          if(!Number.isInteger(cell)||cell<0||cell>8||room.board[cell]||!Number.isInteger(answerIndex)||answerIndex<0||answerIndex>3) return {response:json({error:"Bitte wähle ein freies Feld und eine Antwort."},400)};
          const correct=answerIndex===room.currentQuestion.correctIndex;
          const correctAnswer=room.currentQuestion.options[room.currentQuestion.correctIndex];
          const category=room.currentQuestion.category;
          const board=room.board.slice();
          if(correct) board[cell]=player.symbol;
          const line=wins(board),draw=!line&&!board.includes(null);
          const nextPlayer=room.players.find(p=>p.id!==playerId);
          const next={...room,board,turnPlayerId:line||draw?playerId:nextPlayer.id,currentQuestion:null,lastQuestionCategory:category,lastMove:{playerId,playerName:player.name,correct,cell,correctAnswer,category},status:line||draw?"finished":"playing",winner:line?playerId:draw?"draw":null};
          return {room:next,response:json({room:this.publicRoom(next),correct,correctAnswer})};
        }
        if(action==="set-round") {
          if(room.game!=="duel"||room.status!=="playing"||room.currentRound||room.roundResult) return {response:json({error:"Die nächste Schätzrunde ist noch nicht bereit."},409)};
          const r=body.round;
          const trackId=String(r?.trackId||"");
          if(!r||!trackId||room.usedTrackIds.includes(trackId)||!r.title||!r.artist||!Number.isFinite(Number(r.streams))||Number(r.streams)<0||!/^\d{4}[/-]\d{2}[/-]\d{2}$/.test(String(r.kworbUpdated||""))) return {response:json({error:"Songdaten sind ungültig oder wurden schon gespielt."},400)};
          const next={...room,currentRound:{trackId,title:String(r.title).slice(0,120),artist:String(r.artist).slice(0,100),image:String(r.image||"").slice(0,500),spotifyUrl:String(r.spotifyUrl||"").slice(0,300),streams:Number(r.streams),kworbUpdated:String(r.kworbUpdated)},usedTrackIds:[...room.usedTrackIds,trackId],guesses:{},roundResult:null};
          return {room:next,response:json({room:this.publicRoom(next)})};
        }
        if(action==="guess") {
          if(room.game!=="duel"||room.status!=="playing"||!room.currentRound||room.roundResult) return {response:json({error:"Gerade läuft keine Schätzrunde."},409)};
          if(Object.prototype.hasOwnProperty.call(room.guesses,playerId)) return {response:json({error:"Dein Tipp wurde bereits abgegeben."},409)};
          const guess=Number(body.guess);
          if(!Number.isSafeInteger(guess)||guess<0||guess>5000000000) return {response:json({error:"Bitte gib eine gültige Streamzahl ein."},400)};
          const guesses={...room.guesses,[playerId]:guess};
          let next={...room,guesses};
          if(room.players.every(p=>Number.isSafeInteger(guesses[p.id]))) {
            const distances=room.players.map(p=>({id:p.id,guess:guesses[p.id],distance:Math.abs(guesses[p.id]-room.currentRound.streams),points:scoreForDistance(Math.abs(guesses[p.id]-room.currentRound.streams),room.currentRound.streams)}));
            const best=Math.min(...distances.map(x=>x.distance));
            const winners=distances.filter(x=>x.distance===best).map(x=>x.id);
            const players=room.players.map(p=>({...p,score:Math.round((p.score+(distances.find(d=>d.id===p.id)?.points||0))*1000)/1000}));
            next={...next,players,roundResult:{actual:room.currentRound.streams,kworbUpdated:room.currentRound.kworbUpdated,winners,distances}};
          }
          return {room:next,response:json({room:this.publicRoom(next)})};
        }
        if(action==="next-round") {
          if(room.game!=="duel"||!room.roundResult) return {response:json({error:"Die Runde ist noch nicht ausgewertet."},409)};
          if(room.round>=10) {
            const top=Math.max(...room.players.map(p=>p.score));
            const winner=room.players.filter(p=>p.score===top).map(p=>p.id);
            const next={...room,status:"finished",winner:winner.length===1?winner[0]:"draw",currentRound:null};
            return {room:next,response:json({room:this.publicRoom(next)})};
          }
          const next={...room,round:room.round+1,currentRound:null,guesses:{},roundResult:null};
          return {room:next,response:json({room:this.publicRoom(next)})};
        }
        return {response:json({error:"Unbekannte Spielaktion."},400)};
      }).then(x=>x.response);
    } catch(error) { return json({error:error?.message||"Raumfehler."},500); }
  }
}
