const H={'User-Agent':'PartyHub/1.0 (https://github.com/matosman40/Partyhub)'};
const go=async(u)=>{const r=await fetch(u,{headers:H});const t=await r.text();console.log('>>',r.status,u.slice(27,130),[...r.headers].filter(([k])=>/rate|retry/i.test(k)).map(x=>x.join('=')).join(' '));return [r.status,t]};
for(const [g,q,x] of [['images','llama',''],['images','camel face',''],['images','strange food',''],['images','goat portrait',''],['audio','snoring','&length=shortest'],['audio','snoring',''],['audio','burp',''],['audio','creaky door','']]){
 const [s,t]=await go(`https://api.openverse.org/v1/${g}/?q=${encodeURIComponent(q)}&license=cc0,pdm&page_size=20&mature=false${x}`);
 try{const d=JSON.parse(t);console.log('   n',d.result_count,d.detail??'',(d.results??[]).slice(0,4).map(r=>[r.duration,r.source,(r.thumbnail||r.url||'').slice(0,90)].join(' ')).join(' | '));
  const r=d.results?.[0];if(r){const f=await fetch(g==='images'?r.thumbnail:r.url,{headers:H});console.log('   fichier',f.status,f.headers.get('content-type'),f.headers.get('content-length'))}}catch(e){console.log('   ',t.slice(0,200))}
 await new Promise(r=>setTimeout(r,7000))}
