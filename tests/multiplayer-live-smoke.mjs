const BASE="https://rap-radar-api.laurinbaldauf4.workers.dev";
const playerA="qa_"+crypto.randomUUID().replace(/-/g,"")+"_a";
const playerB="qa_"+crypto.randomUUID().replace(/-/g,"")+"_b";
async function request(path,body,playerId){
  const response=await fetch(BASE+path,{method:body?"POST":"GET",headers:body?{"Content-Type":"application/json"}:{},body:body?JSON.stringify({...body,playerId}):undefined});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(path+" returned "+response.status+": "+(data.error||"no detail"));
  return data;
}
async function create(game,name,id){
  const data=await request("/api/games/rooms",{action:"create",game,name,playerId:id},id);
  if(!/^\d{6}$/.test(data.room?.code||""))throw new Error("Room code is not six digits");
  return data.room.code;
}
async function join(code,name,id,game){return (await request("/api/games/rooms/"+code,{action:"join",name,playerId:id,game},id)).room;}
async function act(code,action,id,extra={}){return (await request("/api/games/rooms/"+code,{action,playerId:id,...extra},id)).room;}
async function state(code,id){return (await request("/api/games/rooms/"+code+"?playerId="+encodeURIComponent(id))).room;}
async function leave(code,id){await act(code,"leave",id);}
const ttt=await create("ttt","QA X",playerA);
try{
  try{await join(ttt,"Wrong game",playerB,"duel");throw new Error("Wrong game unexpectedly joined the Tic Tac Toe room");}catch(error){if(!String(error.message).includes("anderes Multiplayer-Spiel"))throw error;}
  const joined=await join(ttt,"QA O",playerB,"ttt");
  if(joined.status!=="playing"||joined.players.length!==2)throw new Error("Tic Tac Toe room did not become a two-player room");
  await act(ttt,"set-question",playerA,{question:{prompt:"QA: which option is correct?",options:["A","B","C","D"],correctIndex:2}});
  const first=await act(ttt,"answer",playerA,{cell:0,answerIndex:2});
  if(first.board[0]!=="X"||first.turnPlayerId!==playerB)throw new Error("Correct Tic Tac Toe answer did not claim the cell and pass the turn");
  await act(ttt,"set-question",playerB,{question:{prompt:"QA: choose the wrong option.",options:["A","B","C","D"],correctIndex:1}});
  const second=await act(ttt,"answer",playerB,{cell:1,answerIndex:0});
  if(second.board[1]!==null||second.turnPlayerId!==playerA)throw new Error("Incorrect answer should leave the cell free and pass the turn");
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
  const round=await act(duel,"set-round",playerA,{round:{title:"QA Song",artist:"RAP RADAR QA",streams:100000,image:"",spotifyUrl:""}});
  if(round.currentRound?.streams!==undefined)throw new Error("Stream answer leaked before both guesses");
  await act(duel,"guess",playerA,{guess:98000});
  const finished=await act(duel,"guess",playerB,{guess:103000});
  if(finished.roundResult?.actual!==100000||finished.roundResult?.winners?.[0]!==playerA)throw new Error("Stream duel did not calculate the closest guess correctly");
  if(finished.players.find(p=>p.id===playerA)?.score!==1)throw new Error("Stream duel score was not updated");
}finally{
  try{await leave(duel,playerA);}catch{}
  try{await leave(duel,playerB);}catch{}
}
console.log("Live multiplayer smoke test: PASS (room creation, joining, Tic Tac Toe turns, restart, hidden stream answer and duel scoring)");
