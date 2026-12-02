import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../research/public-coverage/',import.meta.url);
const hash=value=>createHash('sha256').update(value).digest('hex');
await mkdir(new URL('pages/',root),{recursive:true});
const files=(await readdir(new URL('captures/',root))).filter(f=>f.endsWith('.evidence.json'));
const output=[];
for(const name of files){
  const evidence=JSON.parse(await readFile(new URL('captures/'+name,root),'utf8'));
  if(!evidence.evidence_id){output.push({id:name.replace('.evidence.json',''),error:'No Evidence ID'});continue;}
  const n=evidence.normalized_result;
  const steps=n.steps??[];
  const last=[...steps].reverse().find(s=>s.artifacts?.dom?.state==='captured');
  if(!last){output.push({id:name.replace('.evidence.json',''),evidence_id:evidence.evidence_id,error:'No captured DOM'});continue;}
  const id=name.replace('.evidence.json','');
  const artifacts=last.artifacts;
  const html=artifacts.dom.value.text;
  const ax=artifacts.accessibility.value.text;
  const shot=artifacts.screenshot.value;
  if(hash(Buffer.from(html))!==artifacts.dom.value.sha256)throw new Error('DOM digest mismatch '+id);
  if(hash(Buffer.from(ax))!==artifacts.accessibility.value.sha256)throw new Error('AX digest mismatch '+id);
  const bytes=Buffer.from(shot.data_base64,'base64');
  if(hash(bytes)!==shot.sha256)throw new Error('Screenshot digest mismatch '+id);
  await writeFile(new URL('pages/'+id+'.html',root),html);
  await writeFile(new URL('pages/'+id+'.accessibility.txt',root),ax);
  await writeFile(new URL('pages/'+id+'.png',root),bytes);
  const links=[...new Set([...html.matchAll(/\bhref\s*=\s*["']([^"']+)["']/g)].map(m=>m[1].replaceAll('&amp;','&')))];
  const events=n.events?.items??[];
  const requests=events.filter(e=>e.kind==='response').map(e=>({url:e.url?.url,status:e.status,method:e.method,resource_type:e.resource_type}));
  const record={id,evidence_id:evidence.evidence_id,requested_url:evidence.parameters?.start_url?.url,final_url:artifacts.url?.value?.url,viewport:evidence.parameters?.environment?.viewport,scenario_complete:n.completeness?.status,steps:steps.map(s=>({id:s.step_id,status:s.status,error:s.error})),html:'pages/'+id+'.html',accessibility:'pages/'+id+'.accessibility.txt',screenshot:'pages/'+id+'.png',digests:{html:artifacts.dom.value.sha256,accessibility:artifacts.accessibility.value.sha256,screenshot:shot.sha256},headings:[...ax.matchAll(/heading "([^"]+)" \[level=(\d+)\]/g)].map(m=>({text:m[1],level:Number(m[2])})),links,requests,page_errors:events.filter(e=>e.kind==='page-error'),limitations:evidence.limitations};
  await writeFile(new URL('pages/'+id+'.json',root),JSON.stringify(record,null,2));
  output.push(record);
}
await writeFile(new URL('capture-index.json',root),JSON.stringify({generated_at:new Date().toISOString(),captures:output},null,2));
console.log(JSON.stringify({captures:output.length,verified:output.filter(r=>r.digests).length,errors:output.filter(r=>r.error)}));
