import { createParolesWeb } from '../packages/server/dist/paroles-web.js';
import { createDailymotion } from '../packages/server/dist/dailymotion.js';
import { RAYONS } from '../packages/games/dist/karaoke/chansons.js';
const p=createParolesWeb(),dm=createDailymotion();let ok=0,n=0,dmok=0;
for(const r of RAYONS)for(const t of r.titres.filter((_,i)=>i%2===0)){n++;const q=`${t.channel} ${t.title}`;let h;try{const s=await dm.search(q);h=s.ok&&s.value[0]}catch{}
 const d=h?{...h,durationSec:null,query:q}:{source:'youtube',videoId:'x'+n,title:`${t.channel} - ${t.title} (Karaoké)`,channel:'Chaîne',durationSec:null,query:q};if(h){dmok++;const v=await dm.video(h.videoId);d.durationSec=v.ok?v.value.durationSec:null}
 try{const t0=Date.now();const v=await p(d);if(v.length)ok++;console.log(v.length?'OK ':'-- ',q,'| vidéo:',h?h.title:'(aucune)',d.durationSec,'| versions',v.length,'lignes',v[0]?.length??0,'début',v[0]?.[0]?.t,'fin',v[0]?.at(-1)?.t,(Date.now()-t0)+'ms')}catch(e){console.log('ERR',q,e.message)}}
console.log('PAROLES',ok,'/',n,'DAILYMOTION',dmok);
