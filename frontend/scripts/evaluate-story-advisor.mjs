// Run manually: uses the configured local OpenAI engine and incurs inference usage.
import fs from 'node:fs';
import ts from 'typescript';
import {pairOpenCodeContainer} from './opencode-pair-helper.mjs';
const base=new URL('../',import.meta.url), cache=new Map();
function moduleURL(name){
  if(cache.has(name))return cache.get(name);
  const source=fs.readFileSync(new URL('lib/'+name+'.ts',base),'utf8');
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace(/from ['"]\.\/([^'"]+)['"]/g,(_,dep)=>'from '+JSON.stringify(moduleURL(dep)));
  const url='data:text/javascript;base64,'+Buffer.from(js).toString('base64');cache.set(name,url);return url;
}
const {openCodeClient,openCodeEvents,translationModel}=await import(moduleURL('opencode-client'));
const {normalizeAdvisorCatalog}=await import(moduleURL('story-advisor-catalog'));
const {parseAdvisorIntent}=await import(moduleURL('story-advisor-protocol'));
const {resolveAdvisorTurn,buildAdvisorIntentPrompt}=await import(moduleURL('story-advisor-policy'));
const snapshot=JSON.parse(fs.readFileSync(new URL('data/public/chikari/chikari-novels.json',base)));
const books=normalizeAdvisorCatalog(snapshot);
const vocabulary={genres:[...new Map(books.flatMap(b=>b.genres).map(g=>[g.slug,g])).values()],tags:[...new Map(books.flatMap(b=>b.tags).map(t=>[t.id,{id:t.id,name:t.name}])).values()],authors:[...new Set(books.flatMap(b=>b.authors.map(a=>a.name)))],statuses:[...new Set(books.map(b=>b.status))]};
const matrix=JSON.parse(fs.readFileSync(new URL('tests/fixtures/story-advisor-100.json',base)));
const limit=Number(process.argv.find(a=>a.startsWith('--limit='))?.split('=')[1]||90);
if(!Number.isInteger(limit)||limit<1||limit>90)throw Error('limit must be an integer from 1 to 90');
const reportName=process.argv.find(a=>a.startsWith('--report='))?.slice(9)||'report.json';
if(!/^[a-zA-Z0-9_.-]+\.json$/.test(reportName))throw Error('Invalid report filename');
const pairingUrl=await pairOpenCodeContainer();const paired=await(await fetch(pairingUrl,{headers:{Accept:'application/json'}})).json();
const connection={url:'http://127.0.0.1:4096',password:paired.token},request=openCodeClient(connection);
const ids=process.argv.find(a=>a.startsWith('--ids='))?.slice(6).split(',');
const results=[];const queue=matrix.cases.filter(c=>!c.expected.fault&&(!ids||ids.includes(c.id))).slice(0,limit);
const outputDir=new URL('test-results/advisor-evaluation/',base);fs.mkdirSync(outputDir,{recursive:true});
async function evaluate(item){
  const started=Date.now(),controller=new AbortController(),signal=AbortSignal.any([controller.signal,AbortSignal.timeout(90000)]);let session='',events;
  try{
    const created=await request('/api/session',{model:translationModel,location:{directory:'/workspace'},permissions:[{action:'*',resource:'*',effect:'deny'}]},signal);session=created.data.id;
    events=openCodeEvents(connection,signal);while(true){const v=await events.next();if(v.done)throw Error('Stream ended');if(v.value.type==='server.connected')break;}
    const prompt=buildAdvisorIntentPrompt({input:item.question,filters:item.priorFilters,history:[],vocabulary,books:books.map(({key,title})=>({key,title}))});
    await request(`/api/session/${session}/prompt`,{text:prompt},signal);
    while(true){const v=await events.next();if(v.done)throw Error('Stream ended');if(v.value.data?.sessionID!==session)continue;if(v.value.type==='session.execution.succeeded')break;if(v.value.type==='session.execution.failed')throw Error('Execution failed');}
    const messages=await request(`/api/session/${session}/message?type=assistant&order=desc`,undefined,signal);const msg=messages.data.find(m=>m.type==='assistant');
    if(!msg?.time?.completed||msg.finish!=='stop'||msg.model?.providerID!==translationModel.providerID||msg.model?.id!==translationModel.id||msg.model?.variant!==translationModel.variant)throw Error('Incomplete response or unexpected model');
    const raw=JSON.parse(msg.content.filter(p=>p.type==='text').map(p=>p.text).join(''));
    const intent=parseAdvisorIntent(raw,vocabulary);const resolved=resolveAdvisorTurn(item.question,item.priorFilters,intent,books);
    const failures=[];
    if(item.expected.scope==='clarify') {if(!resolved.needsClarification)failures.push('Expected clarification');}
    else {
      if(resolved.scope!==item.expected.scope)failures.push('Incorrect scope');
      const expectedConflict=item.expected.scope==='refine'&&item.expected.set?.maxChapters!==undefined&&item.priorFilters.minChapters>item.expected.set.maxChapters;
      if(!expectedConflict){
        if(resolved.action!==item.expected.action)failures.push('Incorrect action');
        for(const [key,value] of Object.entries(item.expected.set||{})){
          const actual=resolved.filters[key];
          if(Array.isArray(value)){if(!value.every(v=>actual?.includes(v)))failures.push('Missing '+key);}
          else if(key==='author'?String(actual).toLowerCase()!==String(value).toLowerCase():actual!==value)failures.push('Incorrect '+key);
        }
      }else if(!resolved.needsClarification)failures.push('Missed conflicting bounds');
    }
    if(item.expected.referenceKey&&intent.referenceKey!==item.expected.referenceKey)failures.push('Incorrect reference');
    return {id:item.id,question:item.question,passed:failures.length===0,failures,intent:raw,resolved,elapsedMs:Date.now()-started};
  }catch(e){return {id:item.id,question:item.question,passed:false,error:e.message,elapsedMs:Date.now()-started};}
  finally{controller.abort();await events?.return(undefined).catch(()=>{});if(session)await request(`/api/session/${session}`,undefined,undefined,'DELETE').catch(()=>{});}
}
await Promise.all(Array.from({length:2},async()=>{while(queue.length){const item=queue.shift(),result=await evaluate(item);results.push(result);fs.writeFileSync(new URL(reportName,outputDir),JSON.stringify({sourceVersion:snapshot.fetchedAt,model:translationModel,results},null,2));console.log(JSON.stringify({id:item.id,passed:result.passed,failures:result.failures,error:result.error,completed:results.length}));}}));
const failed=results.filter(r=>!r.passed);console.log(JSON.stringify({evaluated:results.length,passed:results.length-failed.length,failed:failed.length,report:'test-results/advisor-evaluation/'+reportName}));
if(failed.length)process.exitCode=1;
