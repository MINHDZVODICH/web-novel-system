import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../research/public-coverage/',import.meta.url);
const discovery=JSON.parse(await readFile(new URL('route-inventory.json',root),'utf8'));
const old=JSON.parse(await readFile(new URL('bundle-manifest.json',root),'utf8'));
const records=new Map(old.records.map(r=>[r.url,r]));
const home=await readFile(new URL('discovery/initial-home.html',root),'utf8');
const seeds=[discovery.entry_url,...[...home.matchAll(/["'](\/_app\/immutable\/[^"']+\.(?:js|css))["']/g)].map(m=>'https://chikari.moe'+m[1])];
const pending=[...records.keys(),...seeds];const seen=new Set();
while(pending.length){
  const url=pending.shift();if(seen.has(url))continue;seen.add(url);
  let record=records.get(url);let bytes;
  if(record?.sha256)bytes=await readFile(new URL(record.file,root));
  else{
    const parsed=new URL(url);
    record={url,file:'assets/chikari.moe'+parsed.pathname,declared_by:discovery.entry_url,discovery:'initial HTML, entry itself, or inert same-origin dependency references'};
    try{
      const response=await fetch(url,{signal:AbortSignal.timeout(20000)});record.status=response.status;record.content_type=response.headers.get('content-type');
      if(!response.ok)throw new Error('HTTP '+response.status);
      bytes=Buffer.from(await response.arrayBuffer());record.bytes=bytes.length;record.sha256=createHash('sha256').update(bytes).digest('hex');
      await mkdir(new URL(record.file.slice(0,record.file.lastIndexOf('/')+1),root),{recursive:true});await writeFile(new URL(record.file,root),bytes);
    }catch(error){record.error=String(error);}
    records.set(url,record);
  }
  if(!bytes||!new URL(url).pathname.match(/\.(?:js|css)$/))continue;
  const text=bytes.toString('utf8');
  for(const match of text.matchAll(/["'`]((?:\.{1,2}\/|\/_app\/)[^"'`\s]+\.(?:js|css|woff2))["'`]/g)){
    if(match[1].includes('${'))continue;
    const target=new URL(match[1],url);
    if(target.origin==='https://chikari.moe'&&target.pathname.startsWith('/_app/immutable/'))pending.push(target.href);
  }
  for(const match of text.matchAll(/url\(\s*["']?([^\s)'";]+\.woff2)["']?\s*\)/g)){
    const target=new URL(match[1],url);
    if(target.origin==='https://chikari.moe'&&target.pathname.startsWith('/_app/immutable/'))pending.push(target.href);
  }
}
const output={...old,completed_at:new Date().toISOString(),method:'Entry-declared assets plus initial HTML references and transitive literal same-origin JS/CSS/font references, inspected without executing shipped code.',records:[...records.values()].sort((a,b)=>a.url.localeCompare(b.url))};
await writeFile(new URL('bundle-manifest.json',root),JSON.stringify(output,null,2));
console.log(JSON.stringify({total:records.size,saved:[...records.values()].filter(r=>r.sha256).length,failed:[...records.values()].filter(r=>r.error),bytes:[...records.values()].reduce((s,r)=>s+(r.bytes??0),0)}));
