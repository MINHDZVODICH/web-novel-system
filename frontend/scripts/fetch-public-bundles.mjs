import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../research/public-coverage/',import.meta.url);
const discovery=JSON.parse(await readFile(new URL('route-inventory.json',root),'utf8'));
const urls=[...discovery.assets];
const records=[];
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
await Promise.all(Array.from({length:6},async()=>{
  while(urls.length){
    const url=urls.shift();
    const file='assets/chikari.moe'+new URL(url).pathname;
    const record={url,file,declared_by:discovery.entry_url};
    try{
      const response=await fetch(url,{signal:AbortSignal.timeout(30000)});
      record.status=response.status;record.content_type=response.headers.get('content-type');
      if(!response.ok)throw new Error('HTTP '+response.status);
      const bytes=Buffer.from(await response.arrayBuffer());
      record.sha256=hash(bytes);record.bytes=bytes.length;
      await mkdir(new URL(file.slice(0,file.lastIndexOf('/')+1),root),{recursive:true});
      await writeFile(new URL(file,root),bytes);
    }catch(error){record.error=String(error);}
    records.push(record);
  }
}));
records.sort((a,b)=>a.url.localeCompare(b.url));
await writeFile(new URL('bundle-manifest.json',root),JSON.stringify({captured_at:new Date().toISOString(),source:discovery.entry_url,records},null,2));
console.log(JSON.stringify({declared:discovery.assets.length,fetched:records.filter(r=>!r.error).length,failed:records.filter(r=>r.error),bytes:records.reduce((sum,r)=>sum+(r.bytes??0),0)}));
