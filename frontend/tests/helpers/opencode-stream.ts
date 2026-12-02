import {createServer,type ServerResponse} from 'node:http';
import type {Page} from '@playwright/test';
const model={providerID:'openai',id:'gpt-6-luna',variant:'none'};
export async function mockOpenCodeStream(page:Page,options:{hold?:boolean;holdAfterFirst?:boolean;disconnectAfterFirst?:boolean;unavailable?:boolean;truncate?:boolean;providerAuthFailure?:boolean}={}){
 const clients=new Set<ServerResponse>();const queued:(()=>void)[]=[];
 const state={sessions:0,prompts:0,interrupts:0,inputs:[] as {id:number;text:string}[][],requests:[] as string[]};
 const transcripts=new Map<string,string>();
 function emit(type:string,data:unknown){const frame='data: '+JSON.stringify({type,data})+'\n\n';for(const client of clients)client.write(frame);}
 const server=createServer(async(req,res)=>{
  res.setHeader('Access-Control-Allow-Origin',req.headers.origin||'*');res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');res.setHeader('Access-Control-Allow-Methods','GET, POST, DELETE, OPTIONS');
  if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
  const path=new URL(req.url!,'http://localhost').pathname;state.requests.push(req.method+' '+path);
  const json=(body:unknown)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body));};
  if(path==='/api/model')return json({data:options.unavailable?[]:[{...model,enabled:true,variants:[{id:'none'}]}]});
  if(path==='/api/event'){
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});clients.add(res);res.write('data: {"type":"server.connected"}\n\n');res.on('close',()=>clients.delete(res));return;
  }
  if(path==='/api/session'&&req.method==='POST'){state.sessions++;return json({data:{id:'ses_mock_'+state.sessions}});}
  const sid=path.split('/')[3];
  if(path.endsWith('/prompt')){
   let raw='';for await(const chunk of req)raw+=chunk;
   const text=JSON.parse(raw).text;const input:{id:number;text:string}[]=JSON.parse(text.slice(text.indexOf('Input: ')+7));state.prompts++;state.inputs.push(input);
   const records=input.map(p=>JSON.stringify({id:p.id,text:'Translated paragraph '+p.id}));const full=records.join('\n')+'\n';transcripts.set(sid,full);
   json({data:{id:'msg_prompt'}});
   if(options.providerAuthFailure){
    emit('session.execution.failed',{sessionID:sid,error:{type:'provider.auth',status:401,message:'Encountered invalidated oauth token for user, failing request'}});
    return;
   }
   if(options.hold)return;
   const eventBase={sessionID:sid,assistantMessageID:'msg_assistant',ordinal:0};
   // Foreign-session events must never be rendered.
   emit('session.text.delta',{...eventBase,sessionID:'ses_other',delta:'not the reader session'});
   if(records[0]){const first=records[0]+'\n';emit('session.text.delta',{...eventBase,delta:first.slice(0,10)});emit('session.text.delta',{...eventBase,delta:first.slice(10)});}
   if(options.disconnectAfterFirst){for(const client of clients)client.end();return;}
   const finish=()=>{
    for(const record of records.slice(1))emit('session.text.delta',{...eventBase,delta:record+'\n'});
    emit('session.text.ended',{...eventBase,text:full});emit(options.truncate?'session.execution.failed':'session.execution.succeeded',{sessionID:sid});
   };
   if(options.holdAfterFirst)queued.push(finish);else finish();return;
  }
  if(path.endsWith('/message'))return json({data:[{type:'assistant',time:{completed:1},finish:'stop',model,content:[{type:'text',text:transcripts.get(sid)||''}]}]});
  if(path.endsWith('/interrupt')){state.interrupts++;return json({interrupted:true});}
  res.writeHead(204);res.end();
 });
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 const address=server.address() as {port:number};const url='http://127.0.0.1:'+address.port;
 await page.addInitScript(({url,model})=>{sessionStorage.setItem('chikari-opencode-settings',JSON.stringify({connection:{url,password:'test-token'},model,remember:false}));},{url,model});
 return {state,release(){for(const finish of queued.splice(0))finish();},async close(){server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}};
}
