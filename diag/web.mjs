const H={'User-Agent':'PartyHub/1.0 (https://github.com/matosman40/Partyhub)'};
const A='https://commons.wikimedia.org/w/api.php?';
const T={bitmap:['grumpy cat','people dancing costume','camel face','vintage office worker','old woman portrait 1900','strange food','exercise machine 1900','llama head','magician poster','sleeping on bench','mascot costume','wedding 1900','goat head','dog hat','hairstyle 18th century','monkey face'],
audio:['snoring','toilet flush','door creak','growl','slime','burp','fart','chainsaw','duck quack','goat bleat','balloon','dentist drill','modem','pig','walrus','zipper','slurp','rubber','plunger','cat hiss','spring','turkey gobble','evil laugh','blender']};
for(const [k,L] of Object.entries(T))for(const q of L){
 const u=A+new URLSearchParams({action:'query',format:'json',generator:'search',gsrsearch:`filetype:${k} ${q}`,gsrnamespace:'6',gsrlimit:'20',prop:k==='bitmap'?'imageinfo':'videoinfo',...(k==='bitmap'?{iiprop:'url|extmetadata|size',iiurlwidth:'960',iiextmetadatafilter:'Artist|LicenseShortName'}:{viprop:'url|size|derivatives|extmetadata',viextmetadatafilter:'Artist|LicenseShortName'})});
 const r=await fetch(u,{headers:H});const t=await r.text();let P=[];try{P=Object.values(JSON.parse(t).query?.pages??{})}catch{console.log(r.status,t.slice(0,100))}
 console.log(k,q,r.status,P.length,P.slice(0,4).map(p=>{const i=(p.imageinfo??p.videoinfo)?.[0]??{};return [p.title.slice(5,55),i.duration?.toFixed?.(1)??'',(i.derivatives??[]).map(d=>d.type?.slice(0,12)).join(','),i.extmetadata?.LicenseShortName?.value].join('~')}).join(' | '));
 await new Promise(r=>setTimeout(r,1200))}
