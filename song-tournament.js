(function(root,factory){
 const core=factory();
 if(typeof module!=="undefined"&&module.exports)module.exports=core;
 root.RRSongTournamentCore=core;
 if(typeof document!=="undefined")initSongTournament(core);
})(typeof window!=="undefined"?window:globalThis,function(){
 const VALID_SIZES=[4,8,16,32,64];
 function isValidSize(value){return VALID_SIZES.includes(Number(value));}
 function uniqueSongs(songs){
  const seen=new Set();
  return (songs||[]).filter(song=>{
   const id=String(song&&song.id||"").trim();
   if(!id||seen.has(id))return false;
   seen.add(id);return true;
  });
 }
 function shuffle(items,random){
  const out=items.slice(),rng=typeof random==="function"?random:Math.random;
  for(let i=out.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
  return out;
 }
 function rotateSongs(items,recentIds,random){
  const recent=new Set((recentIds||[]).map(String)),fresh=[],played=[];
  (items||[]).forEach(item=>(recent.has(String(item&&item.id||""))?played:fresh).push(item));
  return shuffle(fresh,random).concat(shuffle(played,random));
 }
 function roundNames(size){
  if(size===64)return ["Runde der letzten 64","Runde der letzten 32","Achtelfinale","Viertelfinale","Halbfinale","Finale"];
  if(size===32)return ["Runde der letzten 32","Achtelfinale","Viertelfinale","Halbfinale","Finale"];
  if(size===16)return ["Achtelfinale","Viertelfinale","Halbfinale","Finale"];
  if(size===8)return ["Viertelfinale","Halbfinale","Finale"];
  if(size===4)return ["Halbfinale","Finale"];
  return [];
 }
 function makeRound(songs,name){
  const duels=[];
  for(let i=0;i<songs.length;i+=2)duels.push({a:songs[i],b:songs[i+1],winner:null});
  return {name:name,songs:songs.slice(),duels:duels};
 }
 function createTournament(songs,mode,sourceLabel,random){
  const clean=uniqueSongs(songs);
  if(!isValidSize(clean.length))throw new Error("Ein Turnier benötigt genau 4, 8, 16 oder 32 unterschiedliche Songs.");
  const shuffled=shuffle(clean,random);
  const names=roundNames(shuffled.length);
  return {size:shuffled.length,mode:mode||"random",sourceLabel:sourceLabel||"",roundNames:names,roundIndex:0,duelIndex:0,rounds:[makeRound(shuffled,names[0])],completedDuels:0,champion:null};
 }
 function chooseWinner(state,duelIndex,side){
  if(!state||state.champion||duelIndex!==state.duelIndex)return null;
  const round=state.rounds[state.roundIndex],duel=round&&round.duels[duelIndex];
  if(!duel||duel.winner||(side!=="a"&&side!=="b"))return null;
  duel.winner=side==="a"?duel.a:duel.b;
  state.completedDuels++;
  state.duelIndex++;
  const roundComplete=state.duelIndex===round.duels.length;
  if(roundComplete){
   const winners=round.duels.map(item=>item.winner);
   if(winners.length===1)state.champion=winners[0];
   else{
    state.roundIndex++;
    state.duelIndex=0;
    state.rounds.push(makeRound(winners,state.roundNames[state.roundIndex]));
   }
  }
  return {winner:duel.winner,roundComplete:roundComplete,champion:state.champion};
 }
 return {VALID_SIZES:VALID_SIZES,isValidSize:isValidSize,uniqueSongs:uniqueSongs,shuffle:shuffle,rotateSongs:rotateSongs,roundNames:roundNames,createTournament:createTournament,chooseWinner:chooseWinner};
});
function initSongTournament(core){
 const $=id=>document.getElementById(id);
 if(!$("songTournamentSetup")||typeof api!=="function"||typeof rrShowNewGame!=="function")return;
 let stMode="random",stScope="all",stRandomSize=16,stSizeTouched=false,stSelectedArtists=new Set(),stSelectedAlbums=new Set(),stAvailableAlbums=[],stAlbumCatalogIncomplete=false,stArtistSongCounts=new Map(),stArtistCountToken=0,stArtistCountPending=false,stArtistCountFailed=false,stCustomSongs=[],stSearchResults=[],stTournament=null,stPickTimer=null,stPickLocked=false,stLoading=false,stSearchTimer=null,stLoadToken=0,stSearchSequence=0;
 const validCount=n=>core.isValidSize(n);
 const lang=(de,en)=>typeof rrGameLang==="function"?rrGameLang(de,en):de;
 const escapeText=value=>typeof esc==="function"?esc(value):String(value??"");
 function stTrackFromRaw(track){
  const artists=Array.isArray(track.artists)?track.artists.map(a=>typeof a==="string"?a:a.name).filter(Boolean):[];
  return {id:String(track.id||""),name:String(track.name||"Unbekannter Song"),artist:artists.join(", ")||track.artist||"Artist unbekannt",artists:artists,album:typeof track.album==="string"?track.album:(track.album?.name||"Release unbekannt"),image:track.album_image||track.image||track.album?.image||"",releaseDate:track.release_date||""};
 }
 function stTrackFromAlbum(track,album){
  const artists=Array.isArray(track.artists)?track.artists.map(a=>typeof a==="string"?a:a.name).filter(Boolean):[];
  return {id:String(track.id||""),name:String(track.name||""),artist:artists.join(", ")||album.artist,artists:artists,album:album.name,image:album.image||"",releaseDate:album.release_date||""};
 }
 function stSetStatus(id,message,isError){
  const el=$(id);if(!el)return;
  el.textContent=message||"";el.classList.toggle("st-error",Boolean(isError));
 }
 function stRenderMode(){
  document.querySelectorAll("[data-st-mode]").forEach(button=>button.classList.toggle("active",button.dataset.stMode===stMode));
  $("stRandomSetup").hidden=stMode!=="random";$("stCustomSetup").hidden=stMode!=="custom";
  stSetStatus("stSetupStatus","");
 }
 function stRenderScope(){
  document.querySelectorAll("[data-st-scope]").forEach(button=>button.classList.toggle("active",button.dataset.stScope===stScope));
  $("stArtistChooser").hidden=stScope==="all";
  $("stAlbumChooser").hidden=stScope!=="albums";
  $("stRandomSourceHint").textContent=stScope==="all"?lang("Songs aus dem verfügbaren RAP-RADAR-Katalog.","Songs from the available RAP RADAR catalog."):stScope==="artists"?lang("Wähle einen oder mehrere Artists aus.","Choose one or more artists."):lang("Wähle Artists aus und lade anschließend deren Alben.","Choose artists, then load their albums.");
  stRenderSizeAvailability();
  stUpdateRandomButton();
 }
 function stRenderArtists(){
  const host=$("stArtistPicker");if(!host)return;
  host.innerHTML=ARTISTS.slice().sort((a,b)=>a.localeCompare(b,"de",{sensitivity:"base"})).map(name=>'<button type="button" class="st-artist-chip'+(stSelectedArtists.has(name)?" selected":"")+'" data-st-artist="'+escapeText(name)+'" aria-pressed="'+(stSelectedArtists.has(name)?"true":"false")+'">'+escapeText(name)+'</button>').join("");
  host.querySelectorAll("[data-st-artist]").forEach(button=>button.addEventListener("click",()=>{
   if(stLoading)return;
   const name=button.dataset.stArtist;
   if(stSelectedArtists.has(name)){stSelectedArtists.delete(name);stArtistCountToken++;stArtistCountPending=false;stArtistCountFailed=false;}else if(stSelectedArtists.size>=7){stSetStatus("stSetupStatus",lang("Maximal 7 Artists auswählen.","You can select up to 7 artists."),true);return;}else stSelectedArtists.add(name);
   $("stArtistCount").textContent=stSelectedArtists.size+" "+lang("ausgewählt · max. 7","selected · max. 7");
   stArtistCountFailed=false;
   button.classList.toggle("selected",stSelectedArtists.has(name));button.setAttribute("aria-pressed",stSelectedArtists.has(name)?"true":"false");
   if(stScope==="albums"){stAvailableAlbums=[];stAlbumCatalogIncomplete=false;stSelectedAlbums.clear();$("stAlbumList").innerHTML="";$("stLoadAlbums").disabled=stSelectedArtists.size===0;stRenderSizeAvailability();}
   if(stScope==="artists")stRefreshArtistSongCounts();
   stUpdateRandomButton();
  }));
  $("stArtistCount").textContent=stSelectedArtists.size+" "+lang("ausgewählt","selected");
 }
 function stCountForSelectedAlbums(){
  return core.uniqueSongs(stAvailableAlbums.filter(album=>stSelectedAlbums.has(String(album.id))).flatMap(album=>(album.tracks||[]).map(track=>stTrackFromAlbum(track,album)))).length;
 }
 function stRenderSizeAvailability(){
  const artistScope=stScope==="artists"&&stSelectedArtists.size>0,albumScope=stScope==="albums"&&stSelectedAlbums.size>0;
  let available=null,label="";
  if(artistScope){
   if(stArtistCountPending)label=lang("Songanzahl wird geprüft …","Checking available songs …");
   else if(stArtistSongCounts.size===stSelectedArtists.size){
    available=core.uniqueSongs(Array.from(stArtistSongCounts.values()).flatMap(item=>item.songs)).length;
    const incomplete=Array.from(stArtistSongCounts.values()).some(item=>!item.complete);
    label=lang((incomplete?"Mindestens ":"")+available+" Songs bei "+Array.from(stSelectedArtists).join(", ")+(incomplete?" (Katalog teilweise unvollständig)":" verfügbar"),(incomplete?"At least ":"")+available+" songs for "+Array.from(stSelectedArtists).join(", ")+(incomplete?" (catalog partially incomplete)":" available"));
   }
  }else if(albumScope){available=stCountForSelectedAlbums();label=lang("Ausgewählte Alben: "+available+" unterschiedliche Songs","Selected albums: "+available+" unique songs");}
  else if(stScope==="artists"&&!stSelectedArtists.size)label=lang("Wähle einen Artist, um die Songanzahl zu prüfen.","Choose an artist to check the song count.");
  else if(stScope==="albums"&&!stSelectedAlbums.size)label=lang("Wähle Alben aus, um die Songanzahl zu prüfen.","Select albums to check the song count.");
  document.querySelectorAll("[data-st-size]").forEach(button=>{
   const size=Number(button.dataset.stSize),notAllowed=stScope!=="all"&&size===64,impossible=available!==null&&size>available,failed=artistScope&&stArtistCountFailed,pending=artistScope&&stArtistCountPending;
   const unavailable=Boolean(notAllowed||impossible||failed);
   button.disabled=Boolean(unavailable||pending);button.classList.toggle("st-size-unavailable",unavailable);button.classList.toggle("st-size-pending",Boolean(pending));
   button.setAttribute("aria-disabled",String(Boolean(unavailable||pending)));
   button.title=notAllowed?lang("64 Songs sind nur im gesamten Katalog verfügbar.","64 songs are only available for the full catalog."):impossible?lang(available+" Songs verfügbar – "+(size-available)+" fehlen.","Only "+available+" songs available – "+(size-available)+" missing."):failed?lang("Songanzahl konnte nicht geprüft werden.","Song count could not be verified."):pending?lang("Songanzahl wird geladen.","Checking song count."):"";
  });
  if(artistScope&&stArtistCountFailed)label=lang("Songanzahl konnte nicht vollständig geprüft werden. Bitte erneut auswählen oder später versuchen.","Could not verify the song count. Please reselect or try again later.");
  const note=$("stSizeAvailability");if(note)note.textContent=label;
  if(stScope!=="all"&&stRandomSize===64){stRandomSize=32;stSizeTouched=false;}
  if(available!==null&&stRandomSize>available){const fallback=[32,16,8,4].find(size=>size<=available);if(fallback){stRandomSize=fallback;stSizeTouched=false;}}
  stRenderSizes();
 }
 async function stRefreshArtistSongCounts(){
  const token=++stArtistCountToken,artists=Array.from(stSelectedArtists);stArtistSongCounts.clear();stArtistCountFailed=false;
  if(!artists.length){stArtistCountPending=false;stRenderSizeAvailability();return;}
  stArtistCountPending=true;stRenderSizeAvailability();
  const results=await stMapLimit(artists,2,artist=>stLoadArtistTournamentCatalog(artist,true));
  if(token!==stArtistCountToken)return;
  results.forEach((result,index)=>{if(result&&Array.isArray(result.albums)){const songs=core.uniqueSongs(result.albums.flatMap(album=>(album.tracks||[]).map(track=>stTrackFromAlbum(track,album))));stArtistSongCounts.set(artists[index],{songs:songs,complete:result.complete!==false});}});
  stArtistCountPending=false;stArtistCountFailed=stArtistSongCounts.size!==artists.length;stRenderSizeAvailability();
  if(stArtistCountFailed)stSetStatus("stSetupStatus",lang("Die Songanzahl konnte nicht für alle ausgewählten Artists geprüft werden. Bitte erneut auswählen oder später versuchen.","Could not verify song counts for all selected artists. Please reselect or try again later."),true);
 }
 function stUpdateRandomButton(){
  const button=$("stStartRandom");if(!button)return;
  const ready=validCount(stRandomSize)&&!(stScope!=="all"&&stRandomSize===64)&&(stScope==="all"||(stScope==="artists"&&stSelectedArtists.size>0&&!stArtistCountPending&&!stArtistCountFailed&&stArtistSongCounts.size===stSelectedArtists.size)||(stScope==="albums"&&stSelectedAlbums.size>0&&stSelectedAlbums.size<=5&&stCountForSelectedAlbums()>=stRandomSize))&&!stLoading;
  button.disabled=!ready;button.classList.toggle("ready",ready);
  $("stRandomSizeLabel").textContent=stRandomSize+" "+lang("Songs","songs");
 }
 function stRenderSizes(){
  document.querySelectorAll("[data-st-size]").forEach(button=>button.classList.toggle("active",stSizeTouched&&Number(button.dataset.stSize)===stRandomSize));
  stUpdateRandomButton();
 }
 function stRenderAlbums(){
  const host=$("stAlbumList");if(!host)return;
  if(!stAvailableAlbums.length){host.innerHTML='<p class="st-empty">'+lang("Noch keine Alben geladen.","No albums loaded yet.")+'</p>';return;}
  host.innerHTML=stAvailableAlbums.map((album,index)=>'<button type="button" class="st-album-choice'+(stSelectedAlbums.has(String(album.id))?" selected":"")+'" data-st-album-index="'+index+'"><span class="st-album-art">'+(album.image?'<img src="'+escapeText(album.image)+'" alt="">':'♪')+'</span><span class="st-album-copy"><b>'+escapeText(album.name)+'</b><small>'+escapeText(album.artist)+' · '+album.tracks.length+' '+lang("Songs","songs")+'</small></span><span class="st-album-check">'+(stSelectedAlbums.has(String(album.id))?"✓":"+ ")+'</span></button>').join("");
  host.querySelectorAll("[data-st-album-index]").forEach(button=>button.addEventListener("click",()=>{
   if(stLoading)return;
   const album=stAvailableAlbums[Number(button.dataset.stAlbumIndex)],id=String(album.id);
   if(stSelectedAlbums.has(id))stSelectedAlbums.delete(id);else if(stSelectedAlbums.size>=5){stSetStatus("stSetupStatus",lang("Maximal 5 Alben auswählen.","You can select up to 5 albums."),true);return;}else stSelectedAlbums.add(id);
   stRenderAlbums();stRenderSizeAvailability();stUpdateRandomButton();
  }));
 }
 async function stMapLimit(items,limit,fn,onProgress){
  const output=new Array(items.length);let next=0,done=0;
  const workers=Array.from({length:Math.min(limit,items.length)},async()=>{
   while(true){const index=next++;if(index>=items.length)return;
    try{output[index]=await fn(items[index],index);}catch(error){output[index]={__error:error};}
    done++;if(onProgress)onProgress(done,items.length);
   }
  });
  await Promise.all(workers);return output;
 }
 async function stLoadArtistTournamentCatalog(artist,includeSingles){
  const cacheKey="rr-song-tournament-catalog-v2:"+artist.toLowerCase()+":"+(includeSingles?"full":"albums");
  try{
   const cached=JSON.parse(localStorage.getItem(cacheKey)||"null");
   if(cached?.albums?.length&&cached.complete!==false&&Date.now()-cached.savedAt<3*86400000)return {albums:cached.albums,complete:true};
  }catch(_){}
  const artistIdStored=localStorage.getItem("rr-spotify-artist:"+artist.toLowerCase())||"";
  const data=await api("/api/artist-releases?artist="+encodeURIComponent(artist)+(artistIdStored?"&artistId="+encodeURIComponent(artistIdStored):""));
  const artistId=String(data.artist?.id||artistIdStored||"");
  const eligible=(data.items||[]).filter(item=>{
   const type=String(item.album_type||"").toLowerCase(),credit=String(item.rr_type||"").toLowerCase();
   const credits=Array.isArray(item.artists)?item.artists:[];
   const primary=credits.length?credits.some(a=>(artistId&&String(a.id||"")===artistId)||String(a.name||"").trim().toLowerCase()===artist.toLowerCase()):!credit.startsWith("feature");
   return Boolean(item.id&&primary&&!credit.startsWith("feature")&&(type==="album"||type==="compilation"||(includeSingles&&type==="single")));
  });
  const albums=[];let releaseFailures=0;
  for(let i=0;i<eligible.length;i+=3){
   const batch=await Promise.all(eligible.slice(i,i+3).map(async item=>{
    try{
     const album=await api("/api/album?id="+encodeURIComponent(item.id));
     const credits=Array.isArray(album.artists)?album.artists:[];
     const isPrimary=credits.some(a=>(artistId&&String(a.id||"")===artistId)||String(a.name||"").trim().toLowerCase()===artist.toLowerCase());
     if(!isPrimary)return null;
     const tracks=(album.tracks||[]).filter(track=>track.id&&track.name);
     if(!tracks.length||tracks.length!==Number(album.total_tracks||tracks.length))return null;
     return {id:item.id,name:item.name,artist:artist,release_date:item.release_date||album.release_date||"",image:item.image||album.image||"",album_type:item.album_type,rr_type:item.rr_type||album.rr_type||"Release",tracks:tracks.map(track=>({id:track.id,name:track.name,artists:track.artists||credits,album:item.name}))};
    }catch(_){releaseFailures++;return null;}
   }));
   albums.push(...batch.filter(Boolean));
  }
  let featureFailures=0;
  if(includeSingles){
   try{
    const features=await api("/api/artist-features?artist="+encodeURIComponent(artist)+(artistId?"&artistId="+encodeURIComponent(artistId):""));
    (features.albums||[]).forEach(release=>{
     const tracks=(release.tracks||[]).filter(track=>track.id&&track.name);
     if(!tracks.length)return;
     albums.push({id:release.id||("feature-"+artist+"-"+release.name),name:release.name||"Feature-Release",artist:artist,release_date:release.release_date||"",image:release.image||"",album_type:"feature",rr_type:"Feature",tracks:tracks.map(track=>({id:track.id,name:track.name,artists:track.artists||[],album:release.name||"Feature-Release"}))});
    });
   }catch(_){featureFailures++;}
  }
  albums.sort((a,b)=>String(b.release_date).localeCompare(String(a.release_date))||a.name.localeCompare(b.name));
  const complete=data.catalog_complete!==false&&releaseFailures===0&&featureFailures===0;
  try{localStorage.setItem(cacheKey,JSON.stringify({savedAt:Date.now(),complete:complete,albums:albums}));}catch(_){}
  return {albums:albums,complete:complete};
 }
 async function stLoadAlbumsForArtists(artists,statusId,includeSingles){
  const results=await stMapLimit(artists,2,artist=>stLoadArtistTournamentCatalog(artist,includeSingles),(done,total)=>stSetStatus(statusId,lang("Lade Artist-Kataloge … ","Loading artist catalogs … ")+done+"/"+total));
  const failed=results.filter(item=>item&&item.__error);
  const usable=results.filter(item=>item&&Array.isArray(item.albums));
  const albums=usable.flatMap(item=>item.albums);
  const uniqueAlbums=Array.from(new Map(albums.map(album=>[String(album.id||album.artist+":"+album.name),album])).values());
  const incomplete=usable.filter(item=>item.complete===false).length;
  return {albums:uniqueAlbums,failed:failed.length,incomplete:incomplete};
 }
 async function stLoadAlbumChoices(){
  if(!stSelectedArtists.size){stSetStatus("stSetupStatus",lang("Bitte wähle zuerst mindestens einen Artist aus.","Choose at least one artist first."),true);return;}
  if(stLoading)return;
  const token=++stLoadToken;
  stLoading=true;$("stLoadAlbums").disabled=true;stUpdateRandomButton();stSetStatus("stSetupStatus",lang("Lade verifizierte Alben …","Loading verified albums …"));
  try{
   const result=await stLoadAlbumsForArtists(Array.from(stSelectedArtists),"stSetupStatus",false);
   if(token!==stLoadToken)return;
   stAvailableAlbums=result.albums;stAlbumCatalogIncomplete=Boolean(result.failed||result.incomplete);stSelectedAlbums.clear();
   stRenderAlbums();stRenderSizeAvailability();
   if(!stAvailableAlbums.length)throw new Error(lang("Für die ausgewählten Artists wurden keine verifizierten Alben gefunden.","No verified albums were found for the selected artists."));
   stSetStatus("stSetupStatus",result.failed||result.incomplete?lang("Einige Artist-Kataloge waren nicht vollständig verfügbar. Die geladenen Alben werden angezeigt.","Some artist catalogs were not fully available. Loaded albums are shown."):lang("Alben geladen. Du kannst mehrere Releases auswählen.","Albums loaded. You can select multiple releases."));
  }catch(error){if(token===stLoadToken)stSetStatus("stSetupStatus",error.message||lang("Alben konnten nicht geladen werden.","Albums could not be loaded."),true);}
  finally{if(token===stLoadToken){stLoading=false;$("stLoadAlbums").disabled=stSelectedArtists.size===0;stUpdateRandomButton();}}
 }
 function stRecentSongIds(){
  try{const saved=JSON.parse(localStorage.getItem("rr-song-battle-recent-v1")||"[]");return Array.isArray(saved)?saved.map(String):[];}catch(_){return [];}
 }
 function stRememberPlayedSongs(songs){
  try{const history=stRecentSongIds(),next=history.concat((songs||[]).map(song=>String(song.id||"")).filter(Boolean));localStorage.setItem("rr-song-battle-recent-v1",JSON.stringify(Array.from(new Set(next)).slice(-256)));}catch(_){}
 }
 function stPickVariedSongs(albums,count,requireArtistDiversity){
  const artistMap=new Map(),seen=new Set(),recentIds=stRecentSongIds();
  albums.forEach(album=>{
   const artist=String(album.artist||((album.artists||[])[0]?.name)||"Unbekannt").trim();
   if(!artistMap.has(artist))artistMap.set(artist,[]);
   const songs=core.rotateSongs((album.tracks||[]).map(track=>stTrackFromAlbum(track,album)).filter(track=>track.id&&track.name&&!seen.has(track.id)),recentIds);
   songs.forEach(song=>seen.add(song.id));
   if(songs.length)artistMap.get(artist).push({album:album,songs:songs});
  });
  artistMap.forEach((buckets,artist)=>artistMap.set(artist,core.shuffle(buckets)));
  const artistNames=core.shuffle(Array.from(artistMap.keys()).filter(name=>artistMap.get(name).some(bucket=>bucket.songs.length)));
  if(requireArtistDiversity){
   const minimum=Math.min(count,8);
   if(artistNames.length<minimum)throw new Error(lang("Der Gesamtkatalog liefert gerade nur "+artistNames.length+" verschiedene Artists. Für eine faire Mischung werden mindestens "+minimum+" benötigt. Bitte später erneut versuchen – es wird kein einseitiges Turnier gestartet.","The full catalog currently provides only "+artistNames.length+" different artists. At least "+minimum+" are required for a balanced mix. Please try again later; a one-artist tournament will not be started."));
  }
  const selected=[],albumCursor=new Map();
  while(selected.length<count){
   let added=false;
   for(const artist of artistNames){
    if(selected.length>=count)break;
    const buckets=artistMap.get(artist).filter(bucket=>bucket.songs.length);
    if(!buckets.length)continue;
    const index=(albumCursor.get(artist)||0)%buckets.length;
    selected.push(buckets[index].songs.shift());
    albumCursor.set(artist,(index+1)%Math.max(1,buckets.length));
    added=true;
   }
   if(!added)break;
  }
  return core.shuffle(selected);
 }
 async function stBuildRandomPool(){
  let albums=[],failed=0,incomplete=0,sourceLabel="";
  if(stScope==="albums"){
   albums=stAvailableAlbums.filter(album=>stSelectedAlbums.has(String(album.id)));incomplete=stAlbumCatalogIncomplete?1:0;
   sourceLabel=albums.length===1?albums[0].name:albums.length+" "+lang("Alben","albums");
  }else{
   const artists=stScope==="all"?ARTISTS.slice():Array.from(stSelectedArtists);
   const result=await stLoadAlbumsForArtists(artists,"stSetupStatus",true);albums=result.albums;failed=result.failed;incomplete=result.incomplete;
   sourceLabel=stScope==="all"?lang("Gesamter RAP-RADAR-Katalog","Entire RAP RADAR catalog"):artists.join(", ");
  }
  const pool=core.uniqueSongs(albums.flatMap(album=>(album.tracks||[]).map(track=>stTrackFromAlbum(track,album))).filter(song=>song.name));
  return {albums:albums,pool:pool,failed:failed,incomplete:incomplete,sourceLabel:sourceLabel};
 }
 async function stStartRandom(){
  if(stLoading||$("stStartRandom").disabled)return;
  const token=++stLoadToken,targetSize=stRandomSize;
  stLoading=true;$("stStartRandom").disabled=true;$("stStartRandom").textContent=lang("Turnier wird vorbereitet …","Preparing tournament …");
  stSetStatus("stSetupStatus",lang("Wir stellen deinen Songpool zusammen. Das kann beim ersten Laden kurz dauern.","We are building your song pool. The first load may take a little while."));
  try{
   const result=await stBuildRandomPool();
   if(token!==stLoadToken)return;
   if(result.pool.length<targetSize)throw new Error(lang("Es sind nur ","Only ")+result.pool.length+lang(" unterschiedliche Songs verfügbar. Wähle eine kleinere Turniergröße oder einen größeren Songpool."," unique songs are available. Choose a smaller tournament size or a larger song pool."));
   const chosen=stPickVariedSongs(result.albums,targetSize,stScope==="all");
   if(chosen.length!==targetSize)throw new Error(lang("Es konnten nicht genügend unterschiedliche Songs zusammengestellt werden.","Not enough unique songs could be selected."));
   stStartTournament(chosen,"random",result.sourceLabel);
   if(result.failed||result.incomplete)stSetStatus("stPlayNotice",lang("Hinweis: Einige Artist-Kataloge waren nicht vollständig verfügbar; das Turnier nutzt die geladenen verifizierten Songs.","Note: Some artist catalogs were not fully available; this tournament uses the verified songs that loaded."));
  }catch(error){if(token===stLoadToken)stSetStatus("stSetupStatus",error.message||lang("Das Turnier konnte nicht vorbereitet werden.","The tournament could not be prepared."),true);}
  finally{if(token===stLoadToken){stLoading=false;$("stStartRandom").textContent=lang("Turnier starten","Start tournament");stUpdateRandomButton();}}
 }
 function stRenderCustomSongs(){
  const host=$("stCustomSongList");if(!host)return;
  $("stCustomCount").textContent=stCustomSongs.length+" / 32";
  host.innerHTML=stCustomSongs.map((song,index)=>'<div class="st-custom-song"><span class="st-custom-cover">'+(song.image?'<img src="'+escapeText(song.image)+'" alt="">':'♪')+'</span><span class="st-custom-copy"><b>'+escapeText(song.name)+'</b><small>'+escapeText(song.artist)+' · '+escapeText(song.album)+'</small></span><button type="button" class="st-remove-song" data-st-remove="'+index+'" aria-label="'+lang("Song entfernen","Remove song")+'">×</button></div>').join("");
  host.querySelectorAll("[data-st-remove]").forEach(button=>button.addEventListener("click",()=>{
   stCustomSongs.splice(Number(button.dataset.stRemove),1);stRenderCustomSongs();stUpdateCustomStart();
  }));
  stUpdateCustomStart();
 }
 function stUpdateCustomStart(){
  const count=stCustomSongs.length,valid=validCount(count);
  $("stCustomHint").textContent=valid?lang("Perfekt – dein Turnier kann starten.","Perfect – your tournament is ready to start."):"Es müssen 4, 8, 16 oder 32 Songs angegeben werden.";
  $("stCustomHint").classList.toggle("st-error",!valid);
  $("stStartCustom").disabled=!valid||stLoading;$("stStartCustom").classList.toggle("ready",valid&&!stLoading);
 }
 function stRenderSearchResults(){
  const host=$("stSearchResults");
  if(!stSearchResults.length){host.innerHTML='<p class="st-empty">'+lang("Keine passenden Songs gefunden.","No matching songs found.")+'</p>';return;}
  host.innerHTML=stSearchResults.slice(0,8).map((song,index)=>'<button type="button" class="st-search-result" data-st-result="'+index+'"><span class="st-result-cover">'+(song.album_image?'<img src="'+escapeText(song.album_image)+'" alt="">':'♪')+'</span><span><b>'+escapeText(song.name)+'</b><small>'+escapeText((song.artists||[]).map(a=>a.name).join(", "))+' · '+escapeText(song.album||"")+'</small></span><strong>+</strong></button>').join("");
  host.querySelectorAll("[data-st-result]").forEach(button=>button.addEventListener("click",()=>{
   if(stCustomSongs.length>=32)return;
   const song=stTrackFromRaw(stSearchResults[Number(button.dataset.stResult)]);
   if(!song.id||stCustomSongs.some(item=>item.id===song.id)){stSetStatus("stCustomStatus",lang("Dieser Song ist bereits in deiner Auswahl.","This song is already in your selection."),true);return;}
   stCustomSongs.push(song);$("stSongSearch").value="";stSearchResults=[];host.innerHTML="";stSetStatus("stCustomStatus","");stRenderCustomSongs();
  }));
 }
 async function stSearchSongs(requestToken){
  const token=requestToken||++stSearchSequence;
  const query=$("stSongSearch").value.trim();
  if(query.length<2){stSearchResults=[];$("stSearchResults").innerHTML="";return;}
  stSetStatus("stCustomStatus",lang("Suche Songs …","Searching songs …"));
  try{
   const data=await api("/api/search?q="+encodeURIComponent(query));
   if(token!==stSearchSequence||query!==$("stSongSearch").value.trim())return;
   stSearchResults=(data.tracks||[]).filter(track=>track.id&&track.name).slice(0,8);
   stRenderSearchResults();stSetStatus("stCustomStatus",stSearchResults.length?lang("Song auswählen, um ihn hinzuzufügen.","Select a song to add it."):lang("Keine passenden Songs gefunden.","No matching songs found."));
  }catch(error){if(token===stSearchSequence)stSetStatus("stCustomStatus",error.message||lang("Die Spotify-Suche ist gerade nicht erreichbar.","Spotify search is currently unavailable."),true);}
 }
 function stStartTournament(songs,mode,sourceLabel){
  if(stPickTimer){clearTimeout(stPickTimer);stPickTimer=null;}
  stPickLocked=false;
  try{stTournament=core.createTournament(songs,mode,sourceLabel);}
  catch(error){stSetStatus(mode==="custom"?"stCustomStatus":"stSetupStatus",error.message,true);return;}
  stRememberPlayedSongs(songs);
  $("stPlayNotice").textContent="";
  rrShowNewGame("songTournamentPlay",true);
  stRenderDuel();
 }
 function stStartCustom(){
  if(!validCount(stCustomSongs.length)||stLoading)return;
  stStartTournament(stCustomSongs.slice(),"custom",lang("Eigene Songauswahl","Custom song selection"));
 }
 function stSongCard(song,side){
  const credits=Array.isArray(song.artists)&&song.artists.length?song.artists:[song.artist].filter(Boolean);
  const crowded=credits.length>3,visibleArtists=crowded?credits[0]:credits.join(" · ");
  const more=crowded?'<button type="button" class="st-artist-expand" data-st-expand="'+side+'" aria-expanded="false" aria-label="'+lang("Alle Artists anzeigen","Show all artists")+'">⌄</button><span class="st-artist-full" data-st-full="'+side+'" hidden>'+escapeText(credits.join(" · "))+'</span>':"";
  return '<div class="st-song-card-shell"><button type="button" class="st-song-card" data-st-pick="'+side+'"><span class="st-song-cover">'+(song.image?'<img src="'+escapeText(song.image)+'" alt="">':'<span>♪</span>')+'</span><span class="st-song-info"><b>'+escapeText(song.name)+'</b><span class="st-song-artists">'+escapeText(visibleArtists)+'</span><em>'+escapeText(song.album)+'</em></span></button>'+more+'</div>';
 }
 function stRenderDuel(){
  if(!stTournament||stTournament.champion)return;
  const round=stTournament.rounds[stTournament.roundIndex],duel=round.duels[stTournament.duelIndex];
  if(!duel)return;
  $("stDuelPanel").hidden=false;$("stChampionPanel").hidden=true;$("stTournamentBracket").hidden=true;
  $("stRoundTitle").textContent=round.name;
  $("stRoundMeta").textContent=lang("Runde ","Round ")+(stTournament.roundIndex+1)+" / "+stTournament.roundNames.length;
  $("stDuelNumber").textContent=lang("Duell ","Duel ")+(stTournament.duelIndex+1)+" / "+round.duels.length;
  $("stSongsRemaining").textContent=round.songs.length-stTournament.duelIndex*2;
  $("stProgressText").textContent=stTournament.completedDuels+" / "+(stTournament.size-1)+" "+lang("Duellen abgeschlossen","duels completed");
  $("stProgressBar").style.width=(stTournament.completedDuels/(stTournament.size-1)*100)+"%";
  $("stDuelCards").innerHTML=stSongCard(duel.a,"a")+'<div class="st-versus">VS</div>'+stSongCard(duel.b,"b");
  $("stDuelCards").querySelectorAll("[data-st-pick]").forEach(button=>button.addEventListener("click",()=>stPickSong(button.dataset.stPick)));
  $("stDuelCards").querySelectorAll("[data-st-expand]").forEach(button=>button.addEventListener("click",event=>{event.stopPropagation();const full=$("stDuelCards").querySelector('[data-st-full="'+button.dataset.stExpand+'"]');if(!full)return;full.hidden=!full.hidden;button.setAttribute("aria-expanded",full.hidden?"false":"true");button.textContent=full.hidden?"⌄":"⌃";}));
  $("stRoundHistory").innerHTML="";
 }
 function stPickSong(side){
  if(stPickLocked||!stTournament||stTournament.champion)return;
  const duel=stTournament.rounds[stTournament.roundIndex].duels[stTournament.duelIndex];
  if(!duel||duel.winner)return;
  stPickLocked=true;
  const cards=$("stDuelCards");
  $("songTournamentPlay").classList.remove("st-feedback-flash");void $("songTournamentPlay").offsetWidth;$("songTournamentPlay").classList.add("st-feedback-flash");
  cards.querySelectorAll("[data-st-pick]").forEach(button=>{
   const chosen=button.dataset.stPick===side;
   button.disabled=true;button.classList.add(chosen?"chosen":"eliminated");
  });
  stPickTimer=setTimeout(()=>{
   stPickTimer=null;
   const result=core.chooseWinner(stTournament,stTournament.duelIndex,side);
   stPickLocked=false;
   if(!result){stRenderDuel();return;}
   if(stTournament.champion)stRenderChampion();else stRenderDuel();
  },420);
 }
 function stRenderBracket(){
  const host=$("stRoundHistory");
  host.innerHTML='<div class="st-bracket-scroll"><div class="st-bracket">'+stTournament.rounds.map(round=>'<section class="st-bracket-round"><h4>'+escapeText(round.name)+'</h4><div class="st-bracket-matches">'+round.duels.map(duel=>'<article class="st-bracket-match"><div class="'+(duel.winner?.id===duel.a.id?"winner":"")+'">'+escapeText(duel.a.name)+'</div><div class="'+(duel.winner?.id===duel.b.id?"winner":"")+'">'+escapeText(duel.b.name)+'</div><small>Weiter: '+escapeText(duel.winner?.name||"–")+'</small></article>').join("")+'</div></section>').join("")+'</div></div>';
 }
 function stRenderChampion(){
  const winner=stTournament.champion;
  $("stDuelPanel").hidden=true;$("stChampionPanel").hidden=false;$("stTournamentBracket").hidden=true;
  $("stChampionCover").innerHTML=winner.image?'<img src="'+escapeText(winner.image)+'" alt="">':'♪';
  $("stChampionTitle").textContent=winner.name;$("stChampionArtist").textContent=winner.artist;
  $("stChampionSource").textContent=stTournament.sourceLabel+" · "+stTournament.size+" "+lang("Songs","songs");
  $("stProgressText").textContent=stTournament.completedDuels+" / "+(stTournament.size-1)+" "+lang("Duellen abgeschlossen","duels completed");
  $("stProgressBar").style.width="100%";
  $("stPlayNotice").textContent=lang("Turnier abgeschlossen – dein Gewinner steht fest!","Tournament complete – your winner is decided!");
  $("stRestartCustom").hidden=stTournament.mode!=="custom";
  $("stChampionContinue").hidden=false;
  const confetti=$("stChampionConfetti");confetti.innerHTML=Array.from({length:42},(_,i)=>'<i style="--i:'+i+'"></i>').join("");confetti.hidden=false;
  stRenderBracket();
 }
 function stResetSetup(){
  if(stPickTimer){clearTimeout(stPickTimer);stPickTimer=null;}stPickLocked=false;stTournament=null;
  $("stDuelPanel").hidden=false;$("stChampionPanel").hidden=true;
  rrShowNewGame("songTournamentSetup",true);
 }
 function stInit(){
  document.querySelectorAll("[data-st-mode]").forEach(button=>button.addEventListener("click",()=>{
   if(stLoading)return;
   stMode=button.dataset.stMode;stRenderMode();
  }));
  document.querySelectorAll("[data-st-scope]").forEach(button=>button.addEventListener("click",()=>{
   if(stLoading)return;
   stScope=button.dataset.stScope;stArtistCountToken++;stArtistCountPending=false;stArtistCountFailed=false;stRenderScope();
  }));
  document.querySelectorAll("[data-st-size]").forEach(button=>button.addEventListener("click",()=>{
   if(stLoading||button.disabled)return;
   stRandomSize=Number(button.dataset.stSize);stSizeTouched=true;stRenderSizes();
  }));
  $("stLoadAlbums").addEventListener("click",stLoadAlbumChoices);
  $("stStartRandom").addEventListener("click",stStartRandom);
  $("stStartCustom").addEventListener("click",stStartCustom);
  $("stSongSearch").addEventListener("input",()=>{
   const token=++stSearchSequence;
   if(stSearchTimer)clearTimeout(stSearchTimer);
   stSearchTimer=setTimeout(()=>stSearchSongs(token),260);
  });
  $("stSongSearch").addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();if(stSearchTimer)clearTimeout(stSearchTimer);stSearchSongs(++stSearchSequence);}});
  $("stBackToGames").addEventListener("click",()=>{if(stPickTimer){clearTimeout(stPickTimer);stPickTimer=null;}stPickLocked=false;rrBackToGames();});
  document.querySelectorAll("[data-st-back]").forEach(button=>button.addEventListener("click",()=>{if(stPickTimer){clearTimeout(stPickTimer);stPickTimer=null;}stPickLocked=false;rrBackToGames();}));
  $("stNewTournament").addEventListener("click",stResetSetup);
  $("stChampionContinue").addEventListener("click",()=>{$("stChampionContinue").hidden=true;$("stChampionConfetti").hidden=true;$("stTournamentBracket").hidden=false;$("stTournamentBracket").scrollIntoView({behavior:"smooth",block:"start"});});
  $("stRestartCustom").addEventListener("click",()=>stStartTournament(stCustomSongs.slice(),"custom",lang("Eigene Songauswahl","Custom song selection")));
  $("openSongTournament").addEventListener("click",()=>{stRenderMode();stRenderScope();stRenderArtists();stRenderSizeAvailability();stRenderSizes();stRenderCustomSongs();rrShowNewGame("songTournamentSetup",true);});
  stRenderMode();stRenderScope();stRenderArtists();stRenderSizes();stRenderCustomSongs();
 }
 window.RRSongTournamentCancel=function(){
  stLoadToken++;stSearchSequence++;
  if(stSearchTimer){clearTimeout(stSearchTimer);stSearchTimer=null;}
  if(stPickTimer){clearTimeout(stPickTimer);stPickTimer=null;}
  stLoading=false;stPickLocked=false;
  if($("stStartRandom")){$("stStartRandom").textContent=lang("Turnier starten","Start tournament");stUpdateRandomButton();}
  if($("stLoadAlbums"))$("stLoadAlbums").disabled=stSelectedArtists.size===0;
  if(stTournament&&!stTournament.champion)stRenderDuel();
 };
 stInit();
}
