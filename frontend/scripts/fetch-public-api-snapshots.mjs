import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../research/public-coverage/',import.meta.url);
const captures=JSON.parse(await readFile(new URL('capture-index.json',root),'utf8')).captures;
await mkdir(new URL('api/observed/',root),{recursive:true});
const unique=new Map();
for(const capture of captures)for(const request of capture.requests??[]){
  if(request.method!=='GET'||request.status<200||request.status>=300||!request.url)continue;
  const url=new URL(request.url);
  if(url.origin!=='https://chikari.moe'||!url.pathname.startsWith('/api/'))continue;
  if(/^\/api\/(?:me|auth|csrf)(?:\/|$)/.test(url.pathname))continue;
  const record=unique.get(url.href)??{url:url.href,observed_in:[]};
  if(!record.observed_in.includes(capture.id))record.observed_in.push(capture.id);
  unique.set(url.href,record);
}
const pending=[...unique.values()],records=[];
await Promise.all(Array.from({length:4},async()=>{
  while(pending.length){
    const record=pending.shift();
    try{
      const response=await fetch(record.url,{signal:AbortSignal.timeout(20000)});
      record.status=response.status;record.fetched_at=new Date().toISOString();record.content_type=response.headers.get('content-type');
      if(!response.ok)throw new Error('HTTP '+response.status);
      if(!record.content_type?.includes('json')){
        record.excluded=record.content_type?.includes('text/event-stream')?'live-event-stream':'non-json';
        await response.body?.cancel();records.push(record);continue;
      }
      const bytes=Buffer.from(await response.arrayBuffer());
      JSON.parse(bytes.toString('utf8'));
      record.sha256=createHash('sha256').update(bytes).digest('hex');record.bytes=bytes.length;
      record.file='api/observed/'+createHash('sha256').update(record.url).digest('hex').slice(0,20)+'.json';
      await writeFile(new URL(record.file,root),bytes);
    }catch(error){record.error=String(error);}
    records.push(record);
  }
}));
records.sort((a,b)=>a.url.localeCompare(b.url));
const manifest={method:'Separate read-only GET refetches of successful public same-origin JSON URLs observed in REA network metadata. These bodies are not claimed to be the exact response bytes from the earlier browser capture. Account and authentication endpoints are excluded.',records};
await writeFile(new URL('api-manifest.json',root),JSON.stringify(manifest,null,2));
console.log(JSON.stringify({observed_public_gets:records.length,saved:records.filter(r=>r.file).length,excluded:records.filter(r=>r.excluded).map(r=>({url:r.url,reason:r.excluded})),failed:records.filter(r=>r.error).map(r=>({url:r.url,error:r.error})),bytes:records.reduce((s,r)=>s+(r.bytes??0),0)}));
