import {test,expect} from '@playwright/test';
import {createParagraphDecoder} from '../lib/reader-translation';
import {streamChapterTranslation} from '../lib/opencode-translation';

test('paragraph decoder waits for complete lines and preserves Unicode',()=>{
 const published:[number,string][]=[];const decoder=createParagraphDecoder(['first','second'],(id,text)=>published.push([id,text]));
 decoder.push('{"id":0,"text":"Xin chào 👋"}');expect(published).toEqual([]);
 decoder.push('\n{"id":1,"text":"日本');expect(published).toEqual([[0,'Xin chào 👋']]);
 decoder.push('語"}');decoder.finish();expect(published).toEqual([[0,'Xin chào 👋'],[1,'日本語']]);
});
test('paragraph decoder rejects duplicate, missing and foreign paragraph IDs',()=>{
 const duplicate=createParagraphDecoder(['one'],()=>{});duplicate.push('{"id":0,"text":"a"}\n');expect(()=>duplicate.push('{"id":0,"text":"b"}\n')).toThrow();
 expect(()=>createParagraphDecoder(['one'],()=>{}).finish()).toThrow();
 expect(()=>createParagraphDecoder(['one'],()=>{}).push('{"id":9,"text":"b"}\n')).toThrow();
});
test('one chapter prompt streams paragraphs before the final transcript is fetched',async()=>{
 const original=globalThis.fetch;const encoder=new TextEncoder();let feed:ReadableStreamDefaultController<Uint8Array>;let prompts=0,sessions=0,transcripts=0;const published:string[]=[];
 const full='{"id":0,"text":"Xin chào 👋"}\n{"id":1,"text":"日本語"}\n';
 function event(type:string,data:unknown){const bytes=encoder.encode('data: '+JSON.stringify({type,data})+'\r\n\r\n');for(let i=0;i<bytes.length;i+=7)feed.enqueue(bytes.slice(i,i+7));}
 globalThis.fetch=async(input,init)=>{
  const path=new URL(String(input)).pathname;
  if(path==='/api/session'&&init?.method==='POST'){
   sessions++;
   const body=JSON.parse(String(init?.body));
   expect(body.location).toEqual({directory:'/workspace'});
   expect(body.permissions).toEqual([{action:'*',resource:'*',effect:'deny'}]);
   return Response.json({data:{id:'ses_stream'}});
  }
  if(path==='/api/event')return new Response(new ReadableStream({start(controller){feed=controller;event('server.connected',{});}}),{headers:{'Content-Type':'text/event-stream'}});
  if(path.endsWith('/prompt')){prompts++;expect(JSON.parse(String(init?.body)).text).toContain('first');expect(JSON.parse(String(init?.body)).text).toContain('second');event('session.text.delta',{sessionID:'ses_other',assistantMessageID:'msg_other',ordinal:0,delta:'ignore this'});event('session.text.delta',{sessionID:'ses_stream',assistantMessageID:'msg_one',ordinal:0,delta:full.slice(0,15)});event('session.text.delta',{sessionID:'ses_stream',assistantMessageID:'msg_one',ordinal:0,delta:full.slice(15)});event('session.text.ended',{sessionID:'ses_stream',assistantMessageID:'msg_one',ordinal:0,text:full});event('session.execution.succeeded',{sessionID:'ses_stream'});return Response.json({data:{id:'msg_user'}});}
  if(path.endsWith('/message')){transcripts++;return Response.json({data:[{type:'assistant',time:{completed:1},finish:'stop',model:{providerID:'openai',id:'gpt-6-luna',variant:'none'},content:[{type:'text',text:full}]}]});}
  return new Response(null,{status:204});
 };
 try{
  const result=await streamChapterTranslation({connection:{url:'http://127.0.0.1:28894',password:'test'},model:{providerID:'openai',id:'gpt-6-luna',variant:'none'},paragraphs:['first','second'],language:'Vietnamese',signal:new AbortController().signal,onParagraph:(id,text)=>{expect(transcripts).toBe(0);published[id]=text;}});
  expect(result).toEqual(['Xin chào 👋','日本語']);expect(published).toEqual(result);expect(prompts).toBe(1);expect(sessions).toBe(1);
 }finally{globalThis.fetch=original;}
});
