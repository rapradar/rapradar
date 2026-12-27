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
  if(!isValidSize(clean.length))throw new Error("Ein Turnier benötigt genau 4, 8, 16, 32 oder 64 unterschiedliche Teilnehmer.");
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
 let stPublishedCatalogPromise=null,stMode="random",stScope="allSingles",stRandomSize=16,stSizeTouched=false,stSelectedArtists=new Set(),stSelectedAlbums=new Set(),stAvailableAlbums=[],stAlbumCatalogIncomplete=false,stArtistSongCounts=new Map(),stArtistCountToken=0,stArtistCountPending=false,stArtistCountFailed=false,stCustomSongs=[],stCustomItems=[],stCustomSlots=[],stCustomActiveSlot=0,stCustomCategory="singles",stCustomSize=16,stCustomSizeTouched=false,stSearchResults=[],stRandomEntries=[],stRandomAlbums=[],stRandomAvailable=0,stRandomPending=false,stRandomFailed=false,stRandomPoolToken=0,stTournament=null,stPickTimer=null,stPickLocked=false,stLoading=false,stSearchTimer=null,stLoadToken=0,stSearchSequence=0;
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
  $("stArtistChooser").hidden=!(stScope==="artistSingles"||stScope==="artistAlbums");
  if($("stAlbumChooser"))$("stAlbumChooser").hidden=true;
  const labels={allSingles:"Singles aus dem gesamten RAP-RADAR-Katalog.",artistSingles:"Singles von 1 bis 7 ausgewählten Artists.",artistAlbums:"Alben und EPs von 1 bis 7 ausgewählten Artists.",artists:"Alle Artists auf RAP RADAR treten gegeneinander an."};
  $("stRandomSourceHint").textContent=labels[stScope]||labels.allSingles;
  stRefreshRandomPool();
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
   stRefreshRandomPool();
  }));
  $("stArtistCount").textContent=stSelectedArtists.size+" "+lang("ausgewählt","selected");
 }
 function stCountForSelectedAlbums(){
  return core.uniqueSongs(stAvailableAlbums.filter(album=>stSelectedAlbums.has(String(album.id))).flatMap(album=>(album.tracks||[]).map(track=>stTrackFromAlbum(track,album)))).length;
 }
 function stRenderSizeAvailability(){
  const available=stRandomAvailable,pending=stRandomPending,failed=stRandomFailed;
  const label=pending?"Verfügbare Teilnehmer werden geprüft …":failed?"Katalogprüfung fehlgeschlagen.":stRandomPoolLabel();
  document.querySelectorAll("[data-st-size]").forEach(button=>{
   const size=Number(button.dataset.stSize),unavailable=!pending&&(failed||available<size);
   button.disabled=pending||unavailable;button.classList.toggle("st-size-unavailable",unavailable);button.classList.toggle("st-size-pending",pending);button.setAttribute("aria-disabled",String(pending||unavailable));
   button.title=unavailable?available+" "+stRandomUnit()+" verfügbar – für "+size+" fehlen "+(size-available)+".":pending?"Teilnehmer werden geladen.":"";
  });
  const note=$("stSizeAvailability");if(note)note.textContent=label;
  if(!pending&&!failed&&available<stRandomSize){const fallback=[64,32,16,8,4].find(size=>size<=available);if(fallback){stRandomSize=fallback;stSizeTouched=false;}}
  stRenderSizes();
 }
 function stRandomUnit(){return stScope==="artistAlbums"?"Alben":stScope==="artists"?"Artists":"Singles";}
 function stRandomPoolLabel(){
  if(stScope==="artistSingles"||stScope==="artistAlbums")return stSelectedArtists.size?stRandomAvailable+" "+stRandomUnit()+" bei "+Array.from(stSelectedArtists).join(", ")+" verfügbar":"Wähle 1 bis 7 Artists aus.";
  return stRandomAvailable+" "+stRandomUnit()+" verfügbar";
 }
 async function stRefreshRandomPool(){
  const token=++stRandomPoolToken;stRandomEntries=[];stRandomAlbums=[];stRandomAvailable=0;stRandomFailed=false;
  const needsArtists=stScope==="artistSingles"||stScope==="artistAlbums";
  if(needsArtists&&!stSelectedArtists.size){stRandomPending=false;stRenderSizeAvailability();stUpdateRandomButton();return;}
  if(stScope==="artists"){
   stRandomEntries=Array.from(new Set(ARTISTS)).map(name=>({id:"artist:"+name.toLowerCase(),name,artist:name,artists:[name],album:"Artist",image:"",kind:"artist"}));
   stRandomAvailable=stRandomEntries.length;stRandomPending=false;stRenderSizeAvailability();stUpdateRandomButton();return;
  }
  stRandomPending=true;stRenderSizeAvailability();stUpdateRandomButton();
  try{
   const names=stScope==="allSingles"?ARTISTS.slice():Array.from(stSelectedArtists);
   const result=await stLoadAlbumsForArtists(names,"stSetupStatus",true);
   if(token!==stRandomPoolToken)return;
   stRandomAlbums=result.albums;
   if(stScope==="artistAlbums"){
    stRandomEntries=Array.from(new Map(result.albums.filter(a=>a.album_type==="album"&&(a.tracks||[]).length>1).map(a=>[String(a.id),{id:String(a.id),name:a.name,artist:a.artist,artists:[a.artist],album:a.name,image:a.image||"",kind:"album"}])).values());
   }else{
    const singles=result.albums.filter(a=>(a.album_type==="single"&&(a.tracks||[]).length===1)||a.album_type==="kworb");
    stRandomEntries=core.uniqueSongs(singles.flatMap(a=>(a.tracks||[]).map(t=>stTrackFromAlbum(t,a)))).map(x=>({...x,kind:"single"}));
   }
   stRandomAvailable=stRandomEntries.length;stRandomFailed=result.failed>0&&stRandomAvailable<stRandomSize;
  }catch(_){if(token===stRandomPoolToken)stRandomFailed=true;}
  if(token!==stRandomPoolToken)return;
  stRandomPending=false;stRenderSizeAvailability();stUpdateRandomButton();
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
  const ready=validCount(stRandomSize)&&!stRandomPending&&!stRandomFailed&&stRandomAvailable>=stRandomSize&&!stLoading;
  button.disabled=!ready;button.classList.toggle("ready",ready);
  $("stRandomSizeLabel").textContent=stRandomSize+" "+stRandomUnit();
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
 async function stGetPublishedArtistCatalog(artist){
  try{
   if(!stPublishedCatalogPromise)stPublishedCatalogPromise=fetch("./data/published-spotify-catalog.json",{cache:"no-store"}).then(response=>{if(!response.ok)throw new Error("Published catalogue unavailable");return response.json();});
   const published=await stPublishedCatalogPromise;
   return (published.artists||[]).find(x=>String(x.name||"").toLowerCase()===String(artist).toLowerCase())||null;
  }catch(_){stPublishedCatalogPromise=null;return null;}
 }
 async function stGetPublishedKworbRows(artist){
  const entry=await stGetPublishedArtistCatalog(artist);
  return Array.isArray(entry?.kworbCatalog)?entry.kworbCatalog:[];
 }
 async function stLoadArtistTournamentCatalog(artist,includeSingles){
  const cacheKey="rr-song-tournament-catalog-v5:"+artist.toLowerCase()+":"+(includeSingles?"full":"albums");
  try{
   const cached=JSON.parse(localStorage.getItem(cacheKey)||"null");
   if(cached?.albums?.length&&cached.complete!==false&&Date.now()-cached.savedAt<3*86400000)return {albums:cached.albums,complete:true};
  }catch(_){}
  // Prefer the complete, persistent Spotify catalogue so games do not depend on
  // a fresh API quota or partially refreshed artist-release responses.
  const publishedEntry=await stGetPublishedArtistCatalog(artist);
  if(publishedEntry?.catalogComplete&&Array.isArray(publishedEntry.releases)&&publishedEntry.releases.length){
   const artistId=String(publishedEntry.spotifyArtistId||"");
   const albums=publishedEntry.releases.filter(release=>{
    const type=String(release.album_type||"").toLowerCase();
    const credits=Array.isArray(release.artists)?release.artists:[];
    const primary=credits.some(a=>(artistId&&String(a.id||"")===artistId)||String(a.name||"").trim().toLowerCase()===artist.toLowerCase());
    const tracks=release.tracklist?.tracks||[];
    const total=Number(release.total_tracks||release.tracklist?.total_tracks||0);
    return primary&&(type==="album"||(includeSingles&&type==="single"))&&release.tracklistStatus==="complete"&&tracks.length>0&&(!total||tracks.length>=total);
   }).map(release=>({
    id:String(release.id),name:release.name,artist,release_date:release.release_date||"",
    image:release.image||"",album_type:release.album_type,rr_type:release.rr_type||"Release",
    tracks:(release.tracklist.tracks||[]).map(track=>({...track,album:release.name,album_image:release.image||"",release_date:release.release_date||""}))
   }));
   if(includeSingles){
    const knownIds=new Set(albums.flatMap(album=>(album.tracks||[]).map(track=>String(track.id))));
    const extras=(publishedEntry.kworbStandaloneTracks||[]).filter(row=>row.spotifyTrackId&&!knownIds.has(String(row.spotifyTrackId)));
    if(extras.length)albums.push({id:"kworb-extra-"+artist,name:"Weitere Kworb-Songs",artist,release_date:"",image:"",album_type:"kworb",rr_type:"Kworb-Trackpool",tracks:extras.map(row=>({id:String(row.spotifyTrackId),name:row.title,artists:[],album:"Weitere Kworb-Songs",kworb:row,isKworb:true}))});
   }
   albums.sort((a,b)=>String(b.release_date).localeCompare(String(a.release_date))||a.name.localeCompare(b.name));
   if(albums.length){
    try{localStorage.setItem(cacheKey,JSON.stringify({savedAt:Date.now(),complete:true,albums}));}catch(_){}
    return {albums,complete:true,source:"published"};
   }
  }
  const artistIdStored=localStorage.getItem("rr-spotify-artist:"+artist.toLowerCase())||"";
  let data;
  try{data=await api("/api/artist-releases?artist="+encodeURIComponent(artist)+(artistIdStored?"&artistId="+encodeURIComponent(artistIdStored):""));}
  catch(error){
   const rows=await stGetPublishedKworbRows(artist);
   if(!rows.length)throw error;
   const fallback=[{id:"kworb-extra-"+artist,name:"Weitere Kworb-Songs",artist,release_date:"",image:"",album_type:"kworb",rr_type:"Kworb-Trackpool",tracks:rows.map(row=>({id:String(row.spotifyTrackId),name:row.title,artists:[],album:"Weitere Kworb-Songs",kworb:row,isKworb:true}))}];
   try{localStorage.setItem(cacheKey,JSON.stringify({savedAt:Date.now(),complete:false,albums:fallback}));}catch(_){}
   return {albums:fallback,complete:false};
  }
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
     albums.push({id:release.id||("feature-"+artist+"-"+release.name),name:release.name||"Feature-Release",artist:artist,release_date:release.release_date||"",image:release.image||"",album_type:release.album_type||"feature",rr_type:"Feature",tracks:tracks.map(track=>({id:track.id,name:track.name,artists:track.artists||[],album:release.name||"Feature-Release"}))});
    });
   }catch(_){featureFailures++;}
  }
  // Merge every exact Spotify track ID from the published Kworb snapshot.
  // Tracks already present in an album or verified feature release stay there;
  // only genuinely unassigned Kworb rows enter this supplementary game bucket.
  const staticKworbRows=await stGetPublishedKworbRows(artist);
  const knownIds=new Set(albums.flatMap(album=>(album.tracks||[]).map(track=>String(track.id))));
  const extras=staticKworbRows.filter(row=>row.spotifyTrackId&&!knownIds.has(String(row.spotifyTrackId)));
  if(extras.length)albums.push({
   id:"kworb-extra-"+artist,
   name:"Weitere Kworb-Songs",
   artist,
   release_date:"",
   image:"",
   album_type:"kworb",
   rr_type:"Kworb-Trackpool",
   tracks:extras.map(row=>({id:String(row.spotifyTrackId),name:row.title,artists:[],album:"Weitere Kworb-Songs",kworb:row,isKworb:true}))
  });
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
  const recentSet=new Set(recentIds);
  const mixReleaseEras=list=>{
   const sorted=core.shuffle(list).sort((a,b)=>String(a.album.release_date||"").localeCompare(String(b.album.release_date||"")));
   const balanced=[];let low=0,high=sorted.length-1;
   while(low<=high){balanced.push(sorted[low++]);if(low<=high)balanced.push(sorted[high--]);}
   return balanced;
  };
  artistMap.forEach((buckets,artist)=>{
   const fresh=buckets.filter(bucket=>!bucket.songs.every(song=>recentSet.has(String(song.id))));
   const recent=buckets.filter(bucket=>bucket.songs.every(song=>recentSet.has(String(song.id))));
   artistMap.set(artist,mixReleaseEras(fresh).concat(mixReleaseEras(recent)));
  });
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
  if(stRandomPending)throw new Error("Der Teilnehmerkatalog wird noch geprüft.");
  if(stRandomFailed)throw new Error("Der Teilnehmerkatalog konnte nicht vollständig geprüft werden.");
  return {albums:stRandomAlbums,pool:stRandomEntries.slice(),sourceLabel:stScope==="allSingles"?"Alle Singles":stScope==="artistSingles"?"Artist-Singles: "+Array.from(stSelectedArtists).join(", "):stScope==="artistAlbums"?"Artist-Alben: "+Array.from(stSelectedArtists).join(", "):"Alle Artists"};
 }
 async function stStartRandom(){
  if(stLoading||$("stStartRandom").disabled)return;
  const token=++stLoadToken,targetSize=stRandomSize;
  stLoading=true;$("stStartRandom").disabled=true;$("stStartRandom").textContent=lang("Turnier wird vorbereitet …","Preparing tournament …");
  stSetStatus("stSetupStatus",lang("Wir stellen deinen Songpool zusammen. Das kann beim ersten Laden kurz dauern.","We are building your song pool. The first load may take a little while."));
  try{
   const result=await stBuildRandomPool();
   if(token!==stLoadToken)return;
   if(result.pool.length<targetSize)throw new Error("Es sind nur "+result.pool.length+" eindeutige Teilnehmer verfügbar.");
   let chosen;
   if(stScope==="allSingles"||stScope==="artistSingles"){
    const singles=result.albums.filter(album=>(album.album_type==="single"&&(album.tracks||[]).length===1)||album.album_type==="kworb");
    chosen=stPickVariedSongs(singles,targetSize,stScope==="allSingles");
    if(chosen.length<targetSize){
     const used=new Set(chosen.map(song=>String(song.id)));
     const fill=core.shuffle(result.pool.filter(song=>!used.has(String(song.id)))).slice(0,targetSize-chosen.length);
     chosen=chosen.concat(fill);
    }
   }else chosen=core.shuffle(result.pool).slice(0,targetSize);
   if(stScope==="artists")chosen=await stMapLimit(chosen,3,async item=>{try{const data=await api("/api/artist-search?artist="+encodeURIComponent(item.name));item.image=(data.matches||[])[0]?.image||"";}catch(_){}return item;});
   if(chosen.length!==targetSize)throw new Error(lang("Es konnten nicht genügend unterschiedliche Songs zusammengestellt werden.","Not enough unique songs could be selected."));
   stStartTournament(chosen,"random",result.sourceLabel);
   if(result.failed||result.incomplete)stSetStatus("stPlayNotice",lang("Hinweis: Einige Artist-Kataloge waren nicht vollständig verfügbar; das Turnier nutzt die geladenen verifizierten Songs.","Note: Some artist catalogs were not fully available; this tournament uses the verified songs that loaded."));
  }catch(error){if(token===stLoadToken)stSetStatus("stSetupStatus",error.message||lang("Das Turnier konnte nicht vorbereitet werden.","The tournament could not be prepared."),true);}
  finally{if(token===stLoadToken){stLoading=false;$("stStartRandom").textContent=lang("Turnier starten","Start tournament");stUpdateRandomButton();}}
 }
 function stRenderCustomSongs(){
  const host=$("stCustomSongList");if(!host)return;
  if(stCustomSlots.length!==stCustomSize)stCustomSlots=Array.from({length:stCustomSize},(_,i)=>stCustomSlots[i]||null);
  stCustomItems=stCustomSlots.filter(Boolean);stCustomSongs=stCustomCategory==="singles"?stCustomItems.slice():[];
  $("stCustomCount").textContent=stCustomItems.length+" / "+stCustomSize;
  host.innerHTML=stCustomSlots.map((item,index)=>'<div class="st-custom-song st-custom-slot'+(index===stCustomActiveSlot?" active":"")+'"><button type="button" class="st-slot-select" data-st-slot="'+index+'"><span class="st-custom-cover">'+(item&&item.image?'<img src="'+escapeText(item.image)+'" alt="">':item?"✓":"＋")+'</span><span class="st-custom-copy"><b>'+(item?escapeText(item.name):((stCustomCategory==="singles"?"Song ":stCustomCategory==="albums"?"Album ":"Artist ")+(index+1)))+'</b><small>'+(item?escapeText(item.artist||""):"Zum Auswählen antippen")+'</small></span></button>'+(item?'<button type="button" class="st-remove-song" data-st-remove="'+index+'" aria-label="Teilnehmer entfernen">×</button>':"")+'</div>').join("");
  host.querySelectorAll("[data-st-slot]").forEach(button=>button.addEventListener("click",()=>{stCustomActiveSlot=Number(button.dataset.stSlot);$("stSongSearch").value="";$("stSearchResults").innerHTML="";stSearchResults=[];stRenderCustomSongs();$("stSongSearch").focus();}));
  host.querySelectorAll("[data-st-remove]").forEach(button=>button.addEventListener("click",()=>{stCustomSlots[Number(button.dataset.stRemove)]=null;stCustomActiveSlot=Number(button.dataset.stRemove);stRenderCustomSongs();}));
  stUpdateCustomStart();
 }
 function stUpdateCustomStart(){
  const count=stCustomSlots.filter(Boolean).length,valid=stCustomSizeTouched&&count===stCustomSize&&validCount(count);
  $("stCustomCount").textContent=count+" / "+stCustomSize;
  $("stCustomHint").textContent=valid?"Perfekt – dein Turnier kann starten.":count+" / "+stCustomSize+" Teilnehmer ausgewählt. Wähle noch "+(stCustomSize-count)+".";
  $("stCustomHint").classList.toggle("st-error",!valid);
  $("stStartCustom").disabled=!valid||stLoading;$("stStartCustom").classList.toggle("ready",valid&&!stLoading);
 }
 function stRenderSearchResults(){
  const host=$("stSearchResults");
  if(!stSearchResults.length){host.innerHTML='<p class="st-empty">Keine passenden Teilnehmer gefunden.</p>';return;}
  host.innerHTML=stSearchResults.slice(0,10).map((item,index)=>'<button type="button" class="st-search-result" data-st-result="'+index+'"><span class="st-result-cover">'+(item.image||item.album_image?'<img src="'+escapeText(item.image||item.album_image)+'" alt="">':"♪")+'</span><span><b>'+escapeText(item.name)+'</b><small>'+escapeText(item.artist||((item.artists||[]).map(a=>a.name).join(", ")))+' · '+escapeText(item.album||"")+'</small></span><strong>+</strong></button>').join("");
  host.querySelectorAll("[data-st-result]").forEach(button=>button.addEventListener("click",()=>{
   const raw=stSearchResults[Number(button.dataset.stResult)];if(!raw)return;if(stCustomActiveSlot<0){stSetStatus("stCustomStatus","Alle Plätze sind belegt. Tippe zuerst auf einen Platz, den du ersetzen möchtest.",true);return;}
   let item;
   if(stCustomCategory==="singles")item={...stTrackFromRaw(raw),kind:"single"};
   else if(stCustomCategory==="albums")item={id:String(raw.id),name:raw.name,artist:(raw.artists||[]).map(a=>a.name).join(", "),artists:(raw.artists||[]).map(a=>a.name),album:raw.name,image:raw.image||"",kind:"album"};
   else item={id:"artist:"+raw.name.toLowerCase(),name:raw.name,artist:raw.name,artists:[raw.name],album:"Artist",image:raw.image||"",kind:"artist"};
   if(!item.id||stCustomSlots.some((x,i)=>x&&x.id===item.id&&i!==stCustomActiveSlot)){stSetStatus("stCustomStatus","Dieser Teilnehmer ist bereits ausgewählt.",true);return;}
   stCustomSlots[stCustomActiveSlot]=item;stCustomItems=stCustomSlots.filter(Boolean);stCustomSongs=stCustomCategory==="singles"?stCustomItems.slice():[];
   const next=stCustomSlots.findIndex((x,i)=>!x&&i>stCustomActiveSlot);stCustomActiveSlot=next>=0?next:stCustomSlots.findIndex(x=>!x);
   $("stSongSearch").value="";stSearchResults=[];host.innerHTML="";stSetStatus("stCustomStatus","");stRenderCustomSongs();
  }));
 }
 async function stSearchSongs(requestToken){
  const token=requestToken||++stSearchSequence,query=$("stSongSearch").value.trim();
  if(query.length<2){stSearchResults=[];$("stSearchResults").innerHTML="";return;}
  stSetStatus("stCustomStatus","Suche Teilnehmer …");
  try{
   if(stCustomCategory==="artists"){
    const matches=ARTISTS.filter(name=>name.toLowerCase().includes(query.toLowerCase())).slice(0,8);
    stSearchResults=await stMapLimit(matches,3,async name=>{try{const data=await api("/api/artist-search?artist="+encodeURIComponent(name));const profile=(data.matches||[])[0];return {id:"artist:"+name.toLowerCase(),name,artist:name,image:profile?.image||""};}catch(_){return {id:"artist:"+name.toLowerCase(),name,artist:name,image:""};}});
   }
   else{
    const data=await api("/api/search?q="+encodeURIComponent(query));
    if(token!==stSearchSequence||query!==$("stSongSearch").value.trim())return;
    stSearchResults=stCustomCategory==="singles"?(data.tracks||[]).filter(t=>t.id&&t.name&&t.album_type==="single"&&Number(t.album_total_tracks)===1).slice(0,10):(data.albums||[]).filter(a=>a.id&&a.name&&a.album_type==="album"&&Number(a.total_tracks)>1).slice(0,10);
   }
   if(token!==stSearchSequence||query!==$("stSongSearch").value.trim())return;
   stRenderSearchResults();stSetStatus("stCustomStatus",stSearchResults.length?"Passenden Teilnehmer auswählen.":"Keine passenden Teilnehmer gefunden.");
  }catch(error){if(token===stSearchSequence)stSetStatus("stCustomStatus",error.message||"Spotify-Suche gerade nicht erreichbar.",true);}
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
  if(!stCustomSizeTouched||stCustomSlots.filter(Boolean).length!==stCustomSize||!validCount(stCustomSize)||stLoading)return;
  stCustomItems=stCustomSlots.filter(Boolean);stStartTournament(stCustomItems.slice(),"custom","Eigene Auswahl · "+(stCustomCategory==="singles"?"Singles":stCustomCategory==="albums"?"Alben":"Artists"));
 }
 function stSongCard(song,side){
  const credits=song.kind==="artist"?[]:(Array.isArray(song.artists)&&song.artists.length?song.artists:[song.artist].filter(Boolean));
  const crowded=credits.length>3,visibleArtists=crowded?credits[0]:credits.join(" · ");
  const more=crowded?'<button type="button" class="st-artist-expand" data-st-expand="'+side+'" aria-expanded="false" aria-label="'+lang("Alle Artists anzeigen","Show all artists")+'">⌄</button><span class="st-artist-full" data-st-full="'+side+'" hidden>'+escapeText(credits.join(" · "))+'</span>':"";
  const detail=song.kind==="album"?"Album · "+(song.artist||""):song.kind==="artist"?"RAP RADAR Artist":song.album||"";
  return '<div class="st-song-card-shell"><button type="button" class="st-song-card" data-st-pick="'+side+'"><span class="st-song-cover">'+(song.image?'<img src="'+escapeText(song.image)+'" alt="">':'<span>♪</span>')+'</span><span class="st-song-info"><b>'+escapeText(song.name)+'</b>'+(visibleArtists?'<span class="st-song-artists">'+escapeText(visibleArtists)+'</span>':"")+'<em>'+escapeText(detail)+'</em></span></button>'+more+'</div>';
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
  $("stChampionTitle").textContent=winner.name;$("stChampionArtist").textContent=winner.kind==="artist"?"Artist Champion":winner.artist||"";
  $("stChampionSource").textContent=stTournament.sourceLabel+" · "+stTournament.size+" "+(stTournament.rounds[0].songs[0]?.kind==="album"?"Alben":stTournament.rounds[0].songs[0]?.kind==="artist"?"Artists":"Singles");
  $("stProgressText").textContent=stTournament.completedDuels+" / "+(stTournament.size-1)+" "+lang("Duellen abgeschlossen","duels completed");
  $("stProgressBar").style.width="100%";
  $("stPlayNotice").textContent=lang("Turnier abgeschlossen – dein Gewinner steht fest!","Tournament complete – your winner is decided!");
  $("stRestartCustom").hidden=stTournament.mode!=="custom";
  $("stChampionContinue").hidden=false;
  document.querySelector(".st-champion-label").textContent=winner.kind==="album"?"ALBUM CHAMPION":winner.kind==="artist"?"ARTIST CHAMPION":"SINGLE CHAMPION";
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
  document.querySelectorAll("[data-st-scope]").forEach(button=>button.addEventListener("click",()=>{if(stLoading)return;stScope=button.dataset.stScope;stSelectedArtists.clear();stRenderArtists();stRenderScope();}));
  document.querySelectorAll("[data-st-custom-category]").forEach(button=>button.addEventListener("click",()=>{if(stLoading)return;stCustomCategory=button.dataset.stCustomCategory;stCustomItems=[];stCustomSongs=[];stCustomSlots=Array.from({length:stCustomSize},()=>null);stCustomActiveSlot=0;stCustomSizeTouched=false;stSearchResults=[];$("stSongSearch").value="";$("stSearchResults").innerHTML="";document.querySelectorAll("[data-st-custom-category]").forEach(x=>x.classList.toggle("active",x===button));document.querySelectorAll("[data-st-custom-size]").forEach(x=>x.classList.remove("active"));$("stSongSearch").placeholder=stCustomCategory==="singles"?"Single suchen …":stCustomCategory==="albums"?"Album suchen …":"Artist suchen …";stRenderCustomSongs();}));
  document.querySelectorAll("[data-st-custom-size]").forEach(button=>button.addEventListener("click",()=>{if(stLoading)return;stCustomSize=Number(button.dataset.stCustomSize);stCustomSizeTouched=true;document.querySelectorAll("[data-st-custom-size]").forEach(x=>x.classList.toggle("active",x===button));stCustomItems=[];stCustomSongs=[];stCustomSlots=Array.from({length:stCustomSize},()=>null);stCustomActiveSlot=0;stRenderCustomSongs();}));
  document.querySelectorAll("[data-st-size]").forEach(button=>button.addEventListener("click",()=>{
   if(stLoading||button.disabled)return;
   stRandomSize=Number(button.dataset.stSize);stSizeTouched=true;stRenderSizes();
  }));
  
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
  $("stRestartCustom").addEventListener("click",()=>stStartTournament(stCustomItems.slice(),"custom","Eigene Auswahl"));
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
