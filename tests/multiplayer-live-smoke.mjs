const BASE="https://rap-radar-api.laurinbaldauf4.workers.dev";
const playerA="qa_"+crypto.randomUUID().replace(/-/g,"")+"_a";
const playerB="qa_"+crypto.randomUUID().replace(/-/g,"")+"_b";
const playerC="qa_"+crypto.randomUUID().replace(/-/g,"")+"_c";
const playerD="qa_"+crypto.randomUUID().replace(/-/g,"")+"_d";
async function request(path,body,playerId){
  const response=await fetch(BASE+path,{method:body?"POST":"GET",headers:body?{"Content-Type":"application/json"}:{},body:body?JSON.stringify({...body,playerId}):undefined});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(path+" returned "+response.status+": "+(data.error||"no detail"));
  return data;
}
async function create(game,name,id){
  const data=await request("/api/games/rooms",{action:"create",game,name,playerId:id},id);
  if(!/^\d{6}$/.test(data.room?.code||""))throw new Error("Room code is not six digits");
  if(data.room.maxPlayers!==(game==="duel"?4:2)||data.room.joinExpiresAt-data.room.createdAt!==600000)throw new Error("Room capacity or ten-minute join expiry is incorrect");
  return data.room.code;
}
async function join(code,name,id,game){return (await request("/api/games/rooms/"+code,{action:"join",name,playerId:id,game},id)).room;}
async function act(code,action,id,extra={}){return (await request("/api/games/rooms/"+code,{action,playerId:id,...extra},id)).room;}
async function state(code,id){return (await request("/api/games/rooms/"+code+"?playerId="+encodeURIComponent(id))).room;}
async function leave(code,id){await act(code,"leave",id);}
const ttt=await create("ttt","QA X",playerA);
try{
  try{await join(ttt,"Wrong game",playerB,"duel");throw new Error("Wrong game unexpectedly joined the Tic Tac Toe room");}catch(error){if(!String(error.message).includes("anderen Multiplayer-Spiel"))throw error;}
  const joined=await join(ttt,"QA O",playerB,"ttt");
  if(joined.status!=="waiting"||joined.players.length!==2)throw new Error("Tic Tac Toe room did not wait for host start");
  await act(ttt,"start",playerA);
  if((await state(ttt,playerB)).status!=="playing")throw new Error("Tic Tac Toe host start failed");
  await act(ttt,"set-question",playerA,{question:{category:"Albumwissen",prompt:"QA: which option is correct?",options:["A","B","C","D"],correctIndex:2}});
  const first=await act(ttt,"answer",playerA,{cell:0,answerIndex:2});
  if(first.board[0]!=="X"||first.turnPlayerId!==playerB)throw new Error("Correct answer did not claim a Tic Tac Toe cell");
  await act(ttt,"set-question",playerB,{question:{category:"Features",prompt:"QA: choose the wrong option.",options:["A","B","C","D"],correctIndex:1}});
  const second=await act(ttt,"answer",playerB,{cell:1,answerIndex:0});
  if(second.board[1]!==null||second.turnPlayerId!==playerA||second.lastMove.correct)throw new Error("Wrong answer should leave the cell free and pass the turn");
  await act(ttt,"set-question",playerA,{question:{category:"Release-Jahr",prompt:"QA: third question.",options:["A","B","C","D"],correctIndex:0}});
  const third=await act(ttt,"answer",playerA,{cell:3,answerIndex:0});
  if(third.board[3]!=="X"||third.turnPlayerId!==playerB)throw new Error("Second correct Tic Tac Toe answer failed");
  await act(ttt,"set-question",playerB,{question:{category:"Song erkennen",prompt:"QA: fourth question.",options:["A","B","C","D"],correctIndex:0}});
  const fourth=await act(ttt,"answer",playerB,{cell:4,answerIndex:1});
  if(fourth.board[4]!==null||fourth.turnPlayerId!==playerA)throw new Error("Second wrong answer should keep the cell free");
  await act(ttt,"set-question",playerA,{question:{category:"Release-Reihenfolge",prompt:"QA: winning question.",options:["A","B","C","D"],correctIndex:0}});
  const won=await act(ttt,"answer",playerA,{cell:6,answerIndex:0});
  if(won.winner!==playerA||won.status!=="finished")throw new Error("Tic Tac Toe win detection failed");
  await act(ttt,"reset-ttt",playerA);
  const reset=await state(ttt,playerB);
  if(reset.board.some(Boolean)||reset.status!=="playing")throw new Error("Tic Tac Toe reset failed");
}finally{
  try{await leave(ttt,playerA);}catch{}
  try{await leave(ttt,playerB);}catch{}
}
const duel=await create("duel","QA X",playerA);
try{
  await join(duel,"QA O",playerB,"duel");
  await join(duel,"QA C",playerC,"duel");
  const waiting=await join(duel,"QA D",playerD,"duel");
  if(waiting.players.length!==4||waiting.status!=="waiting")throw new Error("Stream Duel did not accept four players before start");
  await act(duel,"start",playerA);
  if((await state(duel,playerD)).status!=="playing")throw new Error("Four-player Stream Duel did not start");
  const round=await act(duel,"set-round",playerA,{round:{trackId:"qa-track-unique",title:"QA Song",artist:"RAP RADAR QA",streams:100000,image:"",spotifyUrl:"",kworbUpdated:"2026/12/24"}});
  if(round.currentRound?.streams!==undefined)throw new Error("Stream answer leaked before all guesses");
  await act(duel,"guess",playerA,{guess:99990});
  await act(duel,"guess",playerB,{guess:99989});
  await act(duel,"guess",playerC,{guess:99900});
  const finished=await act(duel,"guess",playerD,{guess:200000});
  if(finished.roundResult?.actual!==100000||finished.roundResult?.kworbUpdated!=="2026/12/24")throw new Error("Stream reveal did not include exact Kworb value and date");
  const points=finished.roundResult.distances;
  const pA=points.find(p=>p.id===playerA)?.points,pB=points.find(p=>p.id===playerB)?.points,pC=points.find(p=>p.id===playerC)?.points,pD=points.find(p=>p.id===playerD)?.points;
  if(!(pA>pB&&pB>pC&&pC>pD&&pD<0))throw new Error("Plus/minus scoring did not rank guesses by distance");
  if(Math.abs((pA-pB)-0.01)>0.0001)throw new Error("A one-stream difference should change the award by 0.01 points at this test scale");
  if(finished.players.length!==4||finished.players.find(p=>p.id===playerD)?.score>=0)throw new Error("Negative score was not applied");
}finally{
  for(const id of [playerA,playerB,playerC,playerD]){try{await leave(duel,id);}catch{}}
}
console.log("Live multiplayer smoke test: PASS (10-minute codes, two-player Tic Tac Toe, four-player Stream Duel, plus/minus scoring and Kworb snapshot date)");
