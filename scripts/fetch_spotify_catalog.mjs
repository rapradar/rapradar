import fs from "node:fs/promises";
const API = process.env.RAP_RADAR_API || "https://rap-radar-api.laurinbaldauf4.workers.dev";
const OUT = "data/spotify-catalog-snapshot.json";
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url, label) {
  let last;
  for (let n=0;n<6;n++) {
    try {
      const res=await fetch(url,{signal:AbortSignal.timeout(600000)});
      const raw=await res.text();
      let data; try { data=JSON.parse(raw); } catch { throw new Error(label+": ungültige JSON-Antwort HTTP "+res.status+" "+raw.slice(0,200)); }
      if(res.ok) return data;
      if(res.status!==429 && res.status<500) throw new Error(label+": HTTP "+res.status+" "+(data.error||raw.slice(0,200)));
      const wait=Math.max(Number(res.headers.get("Retry-After")||0)*1000,15000*(n+1));
      console.log("Retry",label,"in",wait,"ms"); await sleep(wait); last=new Error(label+": HTTP "+res.status);
    } catch(e) { last=e; if(n<5) await sleep(5000*(n+1)); }
  }
  throw last||new Error(label+": Abruf fehlgeschlagen");
}
const audit=JSON.parse(await fs.readFile("data/discography-audit.json","utf8"));
const artists=audit.artists.map(a=>({name:a.name,id:a.spotifyArtistId})).filter(a=>a.id);
if(artists.length!==39) throw new Error("Erwartet 39 Profile, erhalten: "+artists.length);
const snap={schemaVersion:1,source:"RAP RADAR Cloudflare Worker / Spotify Web API",scope:"Eigene Alben, EP-/Single-Veröffentlichungen und verifizierte Gastauftritte; Playlists und Compilation-Sammlungen ausgeschlossen.",retrievedAt:new Date().toISOString(),artists:[]};
await fs.writeFile(OUT,JSON.stringify(snap,null,2)+"\n");
const health=await get(API+"/api/health","Worker health");
console.log("Spotify configured:",health.spotifyConfigured);
if(!health.spotifyConfigured) throw new Error("Spotify-Zugangsdaten fehlen im Cloudflare-Worker.");
for(let i=0;i<artists.length;i++){
  const a=artists[i], row={name:a.name,spotifyArtistId:a.id,status:"started",releases:[],features:null,errors:[]};
  console.log("\n["+(i+1)+"/39] "+a.name);
  try{
    const q=new URLSearchParams({artist:a.name,artistId:a.id});
    const disc=await get(API+"/api/artist-releases?"+q,a.name+" releases");
    if(disc.artist?.id!==a.id) throw new Error("Profil-ID stimmt nicht mit der gespeicherten ID überein.");
    row.artist=disc.artist; row.catalogComplete=disc.catalog_complete; row.catalogPages=disc.catalog_pages;
    row.supplementaryTracksChecked=disc.supplementary_tracks_checked; row.supplementaryReleasesAdded=disc.supplementary_releases_added;
    const items=(disc.items||[]).filter(x=>!String(x.rr_type||"").startsWith("Feature")&&x.album_type!=="compilation"&&x.rr_type!=="Compilation");
    for(let j=0;j<items.length;j++){
      const rel={...items[j],tracklist:null,tracklistStatus:"pending"};
      try{
        const details=await get(API+"/api/album?id="+encodeURIComponent(rel.id),a.name+" / "+rel.name);
        rel.tracklist=details;
        rel.tracklistStatus=details.tracks&&details.tracks.length>=Number(details.total_tracks||0)?"complete":"incomplete";
      }catch(e){rel.tracklistStatus="error";rel.tracklistError=e.message;row.errors.push("Tracklist "+rel.name+": "+e.message);}
      row.releases.push(rel);
      if((j+1)%10===0||j===items.length-1) console.log("  Tracklists",j+1,"/",items.length);
      await sleep(120);
    }
    try{
      row.features=await get(API+"/api/artist-features?"+q,a.name+" features");
      row.featuresComplete=row.features.appears_on_complete===true&&Number(row.features.tracklists_incomplete||0)===0;
    }catch(e){row.errors.push("Features: "+e.message);}
    row.status=row.errors.length?"partial":"retrieved";
    console.log("  Ergebnis:",items.length,"Releases;",row.features?.found_tracks??"Features nicht abrufbar","Feature-Tracks;",row.status);
  }catch(e){row.status="error";row.errors.push(e.message);console.log("  FEHLER:",e.message);}
  row.retrievedAt=new Date().toISOString();snap.artists.push(row);snap.updatedAt=new Date().toISOString();
  await fs.writeFile(OUT,JSON.stringify(snap,null,2)+"\n");
}
snap.summary={
  artistsTotal:snap.artists.length,
  artistsRetrieved:snap.artists.filter(x=>x.status==="retrieved").length,
  artistsPartial:snap.artists.filter(x=>x.status==="partial").length,
  artistsFailed:snap.artists.filter(x=>x.status==="error").length,
  ownReleases:snap.artists.reduce((n,x)=>n+x.releases.length,0),
  completeTracklists:snap.artists.reduce((n,x)=>n+x.releases.filter(r=>r.tracklistStatus==="complete").length,0),
  incompleteTracklists:snap.artists.reduce((n,x)=>n+x.releases.filter(r=>r.tracklistStatus!=="complete").length,0),
  verifiedFeatureTracks:snap.artists.reduce((n,x)=>n+Number(x.features?.found_tracks||0),0)
};
await fs.writeFile(OUT,JSON.stringify(snap,null,2)+"\n");
console.log("SUMMARY",JSON.stringify(snap.summary));
if(snap.summary.artistsFailed) process.exitCode=1;
