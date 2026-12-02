import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const root = new URL('../research/public-coverage/', import.meta.url);
await mkdir(new URL('discovery/', root), {recursive:true});
const sha = value => createHash('sha256').update(value).digest('hex');
const observations=[];
async function download(path,name) {
  const response=await fetch(new URL(path,'https://chikari.moe/'),{redirect:'follow',signal:AbortSignal.timeout(30000)});
  const bytes=Buffer.from(await response.arrayBuffer());
  const record={requested_url:new URL(path,'https://chikari.moe/').href,final_url:response.url,status:response.status,content_type:response.headers.get('content-type'),sha256:sha(bytes),bytes:bytes.length,file:'discovery/'+name};
  await writeFile(new URL(record.file,root),bytes);
  observations.push(record);
  return bytes.toString('utf8');
}
const home=await download('/','initial-home.html');
for(const [path,file] of [['/robots.txt','robots.txt'],['/sitemap.xml','sitemap.xml']]) {
  try {await download(path,file);} catch(error) {observations.push({requested_url:'https://chikari.moe'+path,error:String(error)});}
}
const appPath=home.match(/(?:href|src)=["']([^"']*\/_app\/immutable\/entry\/app\.[^"']+\.js)["']/)?.[1];
if(!appPath) throw new Error('No app entry found in the observed HTML');
const appUrl=new URL(appPath,'https://chikari.moe/');
const app=await download(appUrl.href,'app-entry.js');
const routeMatch=app.match(/\b\w+=(\{"\/":\[\d+\].*?\}),\w+=/s);
if(!routeMatch) throw new Error('Route dictionary is not in the supported literal shape');
const dictionary=JSON.parse(routeMatch[1]);
const nodePaths=[...app.matchAll(/import\(`(\.\.\/nodes\/[^`]+\.js)`\)/g)].map(m=>new URL(m[1],appUrl).href);
const assets=[...new Set([...app.matchAll(/["'](\/_app\/immutable\/[^"']+\.(?:js|css))["']/g)].map(m=>new URL(m[1],appUrl).href))];
const routes=Object.entries(dictionary).map(([template,nodes])=>{
  let classification='public-candidate',reason='Non-account route published in the client route dictionary';
  if(/^\/profile(?:\/|$)|^\/messages(?:\/|$)|^\/moderation(?:\/|$)/.test(template)){classification='account-or-staff';reason='Dedicated account or staff namespace; authentication boundary will be probed separately';}
  if(template.includes('[key]')){classification='token-bound';reason='Requires an operator-supplied verification/reset token; no tokens invented or requested';}
  return {template,node_index:nodes[0],node_url:nodePaths[nodes[0]]??null,classification,reason};
});
const discovery={captured_at:new Date().toISOString(),origin:'https://chikari.moe',method:'Literal router dictionary from the currently fetched app entry, parsed as data without executing shipped code',entry_url:appUrl.href,observations,routes,assets,counts:routes.reduce((a,r)=>(a[r.classification]=(a[r.classification]??0)+1,a),{})};
await writeFile(new URL('route-inventory.json',root),JSON.stringify(discovery,null,2));
console.log(JSON.stringify({entry:appUrl.href,routes:routes.length,counts:discovery.counts,assets:assets.length,public:routes.filter(r=>r.classification==='public-candidate').map(r=>r.template)},null,2));
