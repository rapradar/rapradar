import assert from "node:assert/strict";
import { GameRoom } from "../worker/src/game-room.js";

let now=Date.now();
const realNow=Date.now;
Date.now=()=>now;
const trackId="0123456789012345678901";
const artistId="1234567890123456789012";
const kvData={
  ["artist:"+artistId]:{
    updated:"01.01.2027",
    songs:[
      {url:"https://kworb.net/spotify/track/"+trackId+".html",streams:68000000},
      {url:"https://kworb.net/spotify/track/1123456789012345678901.html",streams:1200000},
      {url:"https://kworb.net/spotify/track/2123456789012345678901.html",streams:700000}
    ]
  }
};
class Storage {
  constructor(){this.value=null;this.storage={get:async()=>this.value,put:async(k,v)=>{this.value=v;},delete:async()=>{this.value=null;},transaction:async fn=>fn({get:async()=>this.value,put:async(k,v)=>{this.value=v;},delete:async()=>{this.value=null;}})};}
}
const makeRoom=()=>new GameRoom({storage:new Storage().storage},{KWORB_KV:{get:async key=>kvData[key]||null}});
async function post(room,action,playerId,extra={}){
  const response=await room.fetch(new Request("https://room/action",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,playerId,...extra})}));
  const data=await response.json();
  return {status:response.status,data};
}
async function get(room,playerId){
  const response=await room.fetch(new Request("https://room/state?playerId="+encodeURIComponent(playerId)));
  const data=await response.json();
  return {status:response.status,data};
}
const A="qa_player_A",B="qa_player_B",C="qa_player_C",D="qa_player_D";
try{
  // Room lifecycle, player avatars, host permissions and two-player Tic Tac Toe.
  const ttt=makeRoom();
  let r=await post(ttt,"create",A,{code:"123456",game:"ttt",name:"QA X",avatar:3});
  assert.equal(r.status,200);assert.equal(r.data.room.players[0].avatar,3);
  r=await post(ttt,"join",B,{game:"duel",name:"Wrong game"});
  assert.equal(r.status,409);
  r=await post(ttt,"join",B,{game:"ttt",name:"QA O",avatar:2});
  assert.equal(r.status,200);assert.equal(r.data.room.players[1].avatar,2);
  r=await post(ttt,"set-artists",B,{artists:["Dorian"]});assert.equal(r.status,403,"Only the host may set the artist pool");
  r=await post(ttt,"set-artists",A,{artists:["Jazeek","Reezy"]});assert.equal(r.status,200);assert.deepEqual(r.data.room.selectedArtists,["Jazeek","Reezy"]);
  r=await post(ttt,"set-artists",A,{artists:["A","B","C","D","E","F"]});assert.equal(r.status,400,"Artist pool is capped at five");
  r=await post(ttt,"start",B);assert.equal(r.status,409,"Only host may start");
  r=await post(ttt,"start",A);assert.equal(r.status,200);
  const categories=["Albumwissen","Features","Release-Jahr","Song erkennen","Song-Reihenfolge"];
  const cells=[0,1,3,4,6],answers=[0,0,0,1,0];
  for(let i=0;i<cells.length;i++){
    const player=i%2===0?A:B;
    r=await post(ttt,"set-question",player,{cell:cells[i],question:{category:categories[i],prompt:"QA question",options:["A","B","C","D"],correctIndex:i===1?1:0}});
    assert.equal(r.status,200);
    const visible=await get(ttt,B);
    assert.equal(visible.data.room.currentQuestion.correctIndex,undefined,"Correct answer must remain hidden");
    r=await post(ttt,"answer",player,{cell:cells[i],answerIndex:answers[i]});
    assert.equal(r.status,200);
    if(i===0)assert.equal(r.data.room.board[0],"X");
    if(i===1){assert.equal(r.data.room.board[1],null);const duplicate=await post(ttt,"set-question",A,{cell:2,question:{category:"Albumwissen",prompt:"QA question",options:["A","B","C","D"],correctIndex:0}});assert.equal(duplicate.status,409,"Previously used question must be rejected");}
  }
  assert.equal(r.data.room.status,"finished");assert.equal(r.data.room.winner,A,"Three correct X fields should win");
  r=await post(ttt,"reset-ttt",B);assert.equal(r.status,409,"Only host may restart");
  r=await post(ttt,"reset-ttt",A);assert.equal(r.status,200);assert.equal(r.data.room.board.every(x=>x===null),true);

  // The fifteen-second server deadline expires a Tic Tac Toe question and passes the turn.
  r=await post(ttt,"set-question",A,{cell:0,question:{category:"Albumwissen",prompt:"Timeout QA",options:["A","B","C","D"],correctIndex:0}});
  assert.equal(r.status,200);now+=15001;
  r=await get(ttt,A);assert.equal(r.status,200);assert.equal(r.data.room.currentQuestion,null);
  assert.equal(r.data.room.turnPlayerId,B);assert.equal(r.data.room.lastMove.timeout,true);

  // Four-player Stream Duel: server-verifies Kworb data, keeps guesses secret and scores at the deadline.
  const duel=makeRoom();
  r=await post(duel,"create",A,{code:"654321",game:"duel",name:"QA A"});
  assert.equal(r.status,200);
  await post(duel,"join",B,{game:"duel",name:"QA B"});
  await post(duel,"join",C,{game:"duel",name:"QA C"});
  await post(duel,"join",D,{game:"duel",name:"QA D"});
  r=await post(duel,"set-artists",A,{artists:["Jazeek"]});assert.equal(r.status,200);assert.deepEqual(r.data.room.selectedArtists,["Jazeek"]);
  r=await post(duel,"start",A);assert.equal(r.status,200);assert.equal(r.data.room.players.length,4);
  r=await post(duel,"set-round",A,{round:{trackId,artistId,title:"Verified QA Song",artist:"QA Artist",streams:999,image:"",kworbUpdated:"2020/01/01"}});
  assert.equal(r.status,200);assert.equal(r.data.room.currentRound.streams,undefined,"Real stream count must stay hidden");
  assert.equal(r.data.room.currentRound.kworbUpdated,"2027/01/01","Date must come from the server Kworb snapshot");
  await post(duel,"draft",A,{guess:"55000000"});
  await post(duel,"draft",B,{guess:"23000000"});
  await post(duel,"draft",C,{guess:""});
  const before=await get(duel,D);
  assert.equal(before.data.room.roundResult,null,"All guesses stay hidden until the shared deadline");
  assert.equal(before.data.room.drafts[A].own,undefined,"Other players cannot read a private guess");
  assert.equal(before.data.room.drafts[A].hasDraft,true);
  now+=20001;
  r=await get(duel,A);
  assert.equal(r.status,200);
  const result=r.data.room.roundResult;
  assert.equal(result.actual,68000000);
  const pA=result.distances.find(x=>x.id===A).points,pB=result.distances.find(x=>x.id===B).points,pC=result.distances.find(x=>x.id===C).points;
  assert.ok(pA>pB&&pB>pC,"Closer estimates receive more points");
  assert.ok(pA>0,"A reasonable estimate stays positive even when another estimate is closer");
  assert.equal(pC,0,"An empty guess must not be scored as an explicit zero");
  assert.equal(result.distances.find(x=>x.id===D).points,0,"A player who did not submit must receive no points");
  r=await post(duel,"draft",D,{guess:"100"});assert.equal(r.status,409,"Drafts are locked after the deadline");
  r=await post(duel,"next-round",B);assert.equal(r.status,409,"Only host may advance the game");
  r=await post(duel,"next-round",A);assert.equal(r.status,200);assert.equal(r.data.room.round,2);
  // Duplicate tracks and unverified client-provided stream counts are rejected.
  r=await post(duel,"set-round",A,{round:{trackId,artistId,title:"Duplicate",artist:"QA",streams:123,kworbUpdated:"2027/01/01"}});
  assert.equal(r.status,400);
  r=await post(duel,"set-round",A,{round:{trackId:"2123456789012345678901",artistId,title:"Small Stream QA",artist:"QA Artist",streams:999,image:"",kworbUpdated:"2020/01/01"}});
  assert.equal(r.status,200);await post(duel,"draft",A,{guess:"0"});await post(duel,"draft",B,{guess:"8000000"});
  now+=20001;r=await get(duel,A);assert.equal(r.status,200);
  const small=r.data.room.roundResult;assert.equal(small.actual,700000);
  const zeroPoints=small.distances.find(x=>x.id===A).points,hugePoints=small.distances.find(x=>x.id===B).points;
  assert.ok(zeroPoints>hugePoints,"A zero estimate must score better than an 8-million estimate for a 700-thousand-stream song");
  assert.equal(zeroPoints,40,"Zero is one hundred percent off and should receive the defined +40 score");
  assert.equal(hugePoints,-19,"An 8-million estimate for 700 thousand streams should receive -19, not a harsher score than zero");
  assert.ok(zeroPoints>=0&&hugePoints>=-40,"The scoring curve must remain bounded and distinguish extreme overestimates");

  console.log("Multiplayer room simulation: PASS (2–4 players, host permissions, avatars, 15-second Tic Tac Toe and 20-second Stream Duel deadlines, private auto-locked guesses, server-verified Kworb values, scoring, win/reset and duplicate protection).");
}finally{
  Date.now=realNow;
}