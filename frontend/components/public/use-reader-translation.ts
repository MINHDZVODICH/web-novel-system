'use client';
import {useEffect, useRef, useState} from 'react';
import {openCodeClient, resolveDynamicModel, translationModel, type Connection} from '@/lib/opencode-client';
import {languages} from '@/lib/reader-translation';
import {streamChapterTranslation} from '@/lib/opencode-translation';
import {readOpenCodeSettings} from '@/lib/opencode-settings';
const cache = new Map<string,string[]>();
export function useReaderTranslation(identity: string, paragraphs: string[], enabled: boolean) {
 const [connection,setConnection] = useState<Connection>({url: process.env.NEXT_PUBLIC_OPENCODE_URL || 'http://127.0.0.1:4096',password:''});
 const [model,setModel]=useState({...translationModel});
 const [ready,setReady]=useState(false);
 useEffect(()=>{const sync=()=>{const settings=readOpenCodeSettings();setConnection(settings.connection);setModel(settings.model);setRevision(v=>v+1);setReady(true);};sync();window.addEventListener('opencode-settings-changed',sync);return ()=>window.removeEventListener('opencode-settings-changed',sync);},[]);
 const [selection,setSelection] = useState({identity,language:''});
 const language=selection.identity===identity?selection.language:''; const [result,setResult] = useState<{key:string;text:string[]}|null>(null);
 const [status,setStatus] = useState(''); const [error,setError] = useState(''); const [revision,setRevision] = useState(0);
 const control = useRef<AbortController|null>(null);
 const source = JSON.stringify(paragraphs), key = JSON.stringify([identity,source,language,connection.url,model]);
 useEffect(()=>{control.current?.abort();setSelection({identity,language:''});setResult(null);setError('');setStatus('');},[identity]);
 function selectLanguage(value:string) {control.current?.abort(); setError('');setStatus(''); setSelection({identity,language:value});}
 useEffect(() => {
  if (!ready || !enabled || !language || !languages.some(([id])=>id===language)) return;
  const abort = new AbortController(); control.current=abort;
  const active=()=>!abort.signal.aborted;
  setResult(null);setError('');setStatus('Translating…');
  async function run(){
   if(cache.has(key)){setResult({key,text:cache.get(key)!});setStatus('AI translated');return;}
   const resolvedModel=await resolveDynamicModel(connection,model,{signal:abort.signal});
   const output=[...paragraphs];let completed=0;
   const translated=await streamChapterTranslation({connection,model:resolvedModel,paragraphs:JSON.parse(source),language:languages.find(([id])=>id===language)![1],signal:abort.signal,onParagraph:(id,text)=>{
    if(!active())return;output[id]=text;completed++;setResult({key,text:[...output]});setStatus(`Translating… ${completed}/${paragraphs.length}`);
   }});
   if(active()){cache.set(key,translated);if(cache.size>10)cache.delete(cache.keys().next().value!);setResult({key,text:translated});setStatus('AI translated');}
  }
  void run().catch(e=>{if(active()){setError(e instanceof Error?e.message:'Cannot connect to OpenCode.');setStatus('');}});
  return ()=>abort.abort();
 },[key,enabled,revision,ready]);
 return {language,selectLanguage,status,error,displayParagraphs:result?.key===key ? result.text:paragraphs,cancel:()=>selectLanguage(''),retry:()=>setRevision(v=>v+1)};
}
export type Translation = ReturnType<typeof useReaderTranslation>;
