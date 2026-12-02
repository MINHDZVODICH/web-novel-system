'use client';
import {useEffect,useMemo,useRef,useState,type KeyboardEvent} from 'react';
import {ProviderConnection} from './provider-connection';
import {AdminSidebar} from './admin-sidebar';
import {
  automaticPairing,
  fetchActiveModel,
  isOpenCodeLoopbackUrl,
  isVariantSupportedForModel,
  openCodeClient,
  resolveCloudConfigModelUpdate,
  resolveOpenCodeEndpoint,
  stopEngine,
  type OpenCodeModelRef,
} from '@/lib/opencode-client';
import {readOpenCodeSettings,saveOpenCodeSettings,forgetOpenCodeSettings,type OpenCodeSettings} from '@/lib/opencode-settings';
import {sessionClient} from '@/shared/auth/session-client';

type Model={id:string;providerID:string;name:string;enabled:boolean;variants:{id:string}[]};
type IntegrationEntry={id:string;connections?:unknown[]};
const EMPTY_MODEL:OpenCodeModelRef={providerID:'',id:'',variant:''};

function formatModelValue(model:Pick<OpenCodeModelRef,'providerID'|'id'>):string{
  if(!model.providerID||!model.id)return '';
  return `${model.providerID} / ${model.id}`;
}

export function AdminConfigView(){
 const [settings,setSettings]=useState<OpenCodeSettings>({connection:{url:'',password:''},model:{...EMPTY_MODEL},remember:true});
 const [models,setModels]=useState<Model[]>([]),[running,setRunning]=useState(false),[showToken,setShowToken]=useState(false),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [comboOpen,setComboOpen]=useState(false),[comboFilter,setComboFilter]=useState(''),[filtering,setFiltering]=useState(false),[highlightedIdx,setHighlightedIdx]=useState(0);
 const savedModelHintRef=useRef<OpenCodeModelRef>(EMPTY_MODEL);
 const comboRef=useRef<HTMLDivElement|null>(null);
 const optionRefs=useRef<Array<HTMLLIElement|null>>([]);
 const cloudMode = !!settings.connection.url && !isOpenCodeLoopbackUrl(settings.connection.url);

 useEffect(()=>{
  const saved=readOpenCodeSettings();
  savedModelHintRef.current=saved.model;
  const envUrl = process.env.NEXT_PUBLIC_OPENCODE_URL || '';
  const isCloud =
    (!!saved.connection.url && !isOpenCodeLoopbackUrl(saved.connection.url)) ||
    (!!envUrl && !isOpenCodeLoopbackUrl(envUrl));
  let next:OpenCodeSettings;
  if(isCloud){
   const cloudUrl = saved.connection.url && !isOpenCodeLoopbackUrl(saved.connection.url)
    ? saved.connection.url
    : envUrl || '/opencode';
   next={...saved,model:{...EMPTY_MODEL},remember:true,connection:{url:cloudUrl,password:''}};
  }else{
   next={...saved,model:{...EMPTY_MODEL},remember:true,connection:saved.connection.url==='http://127.0.0.1:4096'?saved.connection:{url:'http://127.0.0.1:4096',password:''}};
   if(next.connection!==saved.connection)forgetOpenCodeSettings();
  }
  setSettings(next);
  if(!isCloud && !next.connection.password)return;
  let active=true;setBusy(true);
  void load(next.connection).then(()=>{if(active){if(!isCloud)saveOpenCodeSettings(next);setRunning(true);}}).catch(e=>{if(active)setNotice(e instanceof Error?e.message:'Unable to restore connection.');}).finally(()=>{if(active)setBusy(false);});
  return ()=>{active=false;};
 },[]);

 useEffect(()=>{
  if(!comboOpen)return;
  function handleOutside(event:MouseEvent){
   if(comboRef.current&&!comboRef.current.contains(event.target as Node)){
    setComboOpen(false);
    setFiltering(false);
    setComboFilter('');
   }
  }
  document.addEventListener('mousedown',handleOutside);
  return ()=>document.removeEventListener('mousedown',handleOutside);
 },[comboOpen]);

 const selected=models.find(m=>m.id===settings.model.id&&m.providerID===settings.model.providerID);

 const filteredModels=useMemo(()=>{
  if(!filtering||!comboFilter.trim())return models;
  const terms=comboFilter.trim().toLowerCase().split(/\s+/);
  return models.filter(m=>{
   const haystack=`${m.providerID} ${m.id} ${m.name}`.toLowerCase();
   return terms.every(term=>haystack.includes(term));
  });
 },[models,filtering,comboFilter]);

 useEffect(()=>{
  if(!comboOpen)return;
  const target=optionRefs.current[highlightedIdx];
  if(target&&typeof target.scrollIntoView==='function'){
   target.scrollIntoView({block:'nearest'});
  }
 },[comboOpen,highlightedIdx]);

 async function action(fn:()=>Promise<void>){setBusy(true);setNotice('');try{await fn();}catch(e){setNotice(e instanceof Error?e.message:'Request failed.');}finally{setBusy(false);}}

 async function load(connection=settings.connection){
  const isCloudConn=!!connection.url&&!isOpenCodeLoopbackUrl(connection.url);
  const request=openCodeClient(
   connection,
   isCloudConn
    ? {getBearerToken:async()=>sessionClient.getToken()??(await sessionClient.refresh().catch(()=>null))}
    : undefined,
  );
  await request('/api/info');
  const [catalog,integration]=await Promise.all([
   request('/api/model'),
   request('/api/integration'),
  ]);
  const connectedProviderIDs=new Set<string>(
   (Array.isArray(integration?.data)?integration.data:[])
    .filter((entry:IntegrationEntry)=>Array.isArray(entry?.connections)&&entry.connections.length>0&&typeof entry.id==='string')
    .map((entry:IntegrationEntry)=>entry.id),
  );
  const enabledModels:Model[]=(Array.isArray(catalog?.data)?catalog.data:[])
   .filter((m:Model)=>m.enabled&&connectedProviderIDs.has(m.providerID));
  setModels(enabledModels);
  setComboOpen(false);
  setFiltering(false);
  setComboFilter('');
  if(enabledModels.length===0){
   setSettings(prev=>({...prev,model:{...EMPTY_MODEL}}));
  }else if(connection.url && !isOpenCodeLoopbackUrl(connection.url)){
   const active=await fetchActiveModel(connection);
   setSettings(prev=>{
    const hint=prev.model.id?prev.model:savedModelHintRef.current;
    return {...prev,model:resolveCloudConfigModelUpdate(hint,active,enabledModels)};
   });
  }else{
   setSettings(prev=>{
    const hint=prev.model.id?prev.model:savedModelHintRef.current;
    return {...prev,model:resolveCloudConfigModelUpdate(hint,null,enabledModels)};
   });
  }
  setNotice(enabledModels.length?'Connected. Models loaded.':'Connected. Connect a provider to load available models.');
 }

 function selectModel(model:Model){
  const nextModel:OpenCodeModelRef={providerID:model.providerID,id:model.id,variant:model.variants[0]?.id||''};
  savedModelHintRef.current=nextModel;
  setSettings(prev=>({...prev,model:nextModel}));
  setComboOpen(false);
  setFiltering(false);
  setComboFilter('');
 }

 function handleComboboxKeyDown(e:KeyboardEvent<HTMLInputElement>){
  if(!models.length)return;
  if(e.key==='ArrowDown'){
   e.preventDefault();
   if(!comboOpen){
    const currentIdx=filteredModels.findIndex(m=>m.id===settings.model.id&&m.providerID===settings.model.providerID);
    setComboOpen(true);
    setHighlightedIdx(currentIdx>=0?currentIdx:0);
   }else{
    setHighlightedIdx(prev=>filteredModels.length?Math.min(prev+1,filteredModels.length-1):0);
   }
  }else if(e.key==='ArrowUp'){
   e.preventDefault();
   if(!comboOpen){
    setComboOpen(true);
    setHighlightedIdx(Math.max(0,filteredModels.length-1));
   }else{
    setHighlightedIdx(prev=>Math.max(0,prev-1));
   }
  }else if(e.key==='Enter'){
   if(comboOpen&&filteredModels[highlightedIdx]){
    e.preventDefault();
    selectModel(filteredModels[highlightedIdx]);
   }
  }else if(e.key==='Escape'){
   if(comboOpen){
    e.preventDefault();
    setComboOpen(false);
    setFiltering(false);
    setComboFilter('');
   }
  }else if(e.key==='Tab'){
   setComboOpen(false);
   setFiltering(false);
   setComboFilter('');
  }
 }

 async function save(){
  await action(async()=>{
   if(!settings.model.id||!settings.model.providerID)throw Error('Choose a provider and model.');
   openCodeClient(settings.connection);
   if(!isVariantSupportedForModel(selected,settings.model.variant))throw Error('Choose a supported reasoning variant.');
   if(cloudMode){
    const token=sessionClient.getToken()??(await sessionClient.refresh().catch(()=>null));
    if(!token)throw Error('Admin authorization required. Please sign in again.');
    const response=await fetch(resolveOpenCodeEndpoint(settings.connection.url,'/active-model'),{
     method:'PUT',
     headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},
     body:JSON.stringify(settings.model),
    });
    if(!response.ok){
     const errBody=await response.json().catch(()=>null);
     throw Error(typeof errBody?.error==='string'&&errBody.error?errBody.error:`Failed to save server model (${response.status}).`);
    }
    saveOpenCodeSettings({...settings,remember:true});
    setNotice('Saved server model settings for all readers.');
    return;
   }
   saveOpenCodeSettings({...settings,remember:true});
   setNotice('Saved on this device. The reader will use these settings.');
  });
 }

 const variantOptions = useMemo(()=>{
  if(!selected){
   return [{id:''}];
  }
  const baseVariants = selected.variants.length ? selected.variants : [{id:''}];
  return settings.model.variant === '' && !baseVariants.some(v=>v.id==='')
   ? [{id:''},...baseVariants]
   : baseVariants;
 },[selected,settings.model.variant]);

 const comboboxValue = comboOpen && filtering
  ? comboFilter
  : formatModelValue(settings.model);

 return <main className="main member-layout admin-users" id="main-content" lang="en"><AdminSidebar/><div className="admin-content admin-opencode">
 <div className="admin-breadcrumb">Admin › Config</div><header className="admin-heading"><div><h1>AI Engine Configuration</h1></div></header>
 <p role="status" className="admin-management-notice">{notice}</p>
 <section className="admin-management-panel"><header className="admin-management-toolbar"><h2>AI Engine Connection</h2><span>{cloudMode?'Cloud proxy':'This browser'}</span></header><div className="admin-config-fields">
 <label>Server URL<input type="url" value={settings.connection.url} readOnly/></label>
 {!cloudMode&&<><label htmlFor="engine-token">Server token</label><div className="admin-engine-token"><input id="engine-token" type={showToken?'text':'password'} autoComplete="off" value={settings.connection.password} readOnly/><button type="button" className="button secondary" aria-controls="engine-token" aria-pressed={showToken} onClick={()=>setShowToken(v=>!v)}>{showToken?'Hide':'Show'}</button></div></>}
 <div className="admin-management-actions">{!cloudMode&&<button type="button" className="button secondary" disabled={busy} onClick={()=>action(async()=>{
  setShowToken(false);
  if(running){
   forgetOpenCodeSettings();setSettings({...settings,connection:{url:'http://127.0.0.1:4096',password:''},model:{...EMPTY_MODEL},remember:true});setModels([]);
   await stopEngine();setRunning(false);setNotice('Engine stopped. Connection forgotten.');
  }else{
   const connection=await automaticPairing();const next={...settings,connection,remember:true};setSettings(next);setRunning(true);saveOpenCodeSettings(next);await load(connection);setNotice('Connected. Engine started and connection saved on this device.');
  }
 })}>{busy?(running?'Stopping…':'Starting…'):(running?'Stop engine':'Start engine')}</button>}<button type="button" className="button secondary" disabled={busy||(!cloudMode&&!settings.connection.password)} onClick={()=>action(()=>load())}>Test connection</button></div>
 </div></section>
 <ProviderConnection connection={settings.connection} onConnected={()=>load()}/>
 <section className="admin-management-panel admin-model-panel"><header className="admin-management-toolbar"><h2>Model Selection</h2><span>{models.length?`${models.length} available`:'No models'}</span></header><div className="admin-config-fields">
 <div className="admin-model-field" ref={comboRef}>
  <label htmlFor="admin-model-combobox">Model</label>
  <div className="admin-model-combobox">
   <input
    id="admin-model-combobox"
    type="text"
    role="combobox"
    aria-autocomplete="list"
    aria-expanded={comboOpen}
    aria-controls="admin-model-listbox"
    autoComplete="off"
    disabled={busy||models.length===0}
    placeholder={models.length?'Select or type to search models…':'Connect a provider to load models'}
    value={comboboxValue}
    onFocus={e=>{
     if(!models.length)return;
     const idx=models.findIndex(m=>m.id===settings.model.id&&m.providerID===settings.model.providerID);
     setComboOpen(true);
     setFiltering(false);
     setHighlightedIdx(idx>=0?idx:0);
     e.currentTarget.select();
    }}
    onClick={()=>{
     if(!models.length||comboOpen)return;
     const idx=models.findIndex(m=>m.id===settings.model.id&&m.providerID===settings.model.providerID);
     setComboOpen(true);
     setFiltering(false);
     setHighlightedIdx(idx>=0?idx:0);
    }}
    onChange={e=>{
     setComboFilter(e.target.value);
     setFiltering(true);
     setComboOpen(true);
     setHighlightedIdx(0);
    }}
    onKeyDown={handleComboboxKeyDown}
   />
   <button
    type="button"
    className="admin-combobox-toggle"
    aria-label="Toggle model list"
    aria-expanded={comboOpen}
    disabled={busy||models.length===0}
    onMouseDown={e=>e.preventDefault()}
    onClick={()=>{
     if(!models.length)return;
     setComboOpen(open=>{
      const next=!open;
      if(next){
       setFiltering(false);
       setComboFilter('');
       const idx=models.findIndex(m=>m.id===settings.model.id&&m.providerID===settings.model.providerID);
       setHighlightedIdx(idx>=0?idx:0);
      }
      return next;
     });
    }}
   >▾</button>
   {comboOpen&&(
    <ul id="admin-model-listbox" role="listbox" className="admin-combobox-list">
     {filteredModels.length?(
      filteredModels.map((m,idx)=>{
       const isSelected=m.id===settings.model.id&&m.providerID===settings.model.providerID;
       const isHighlighted=idx===highlightedIdx;
       return (
        <li
         key={`${m.providerID}/${m.id}`}
         ref={el=>{optionRefs.current[idx]=el;}}
         role="option"
         aria-selected={isSelected}
         className={`admin-combobox-option${isSelected?' is-selected':''}${isHighlighted?' is-highlighted':''}`}
         onMouseDown={e=>e.preventDefault()}
         onMouseEnter={()=>setHighlightedIdx(idx)}
         onClick={()=>selectModel(m)}
        >
         <span className="admin-combobox-option-id">{m.providerID} / {m.id}</span>
         {m.name&&m.name!==m.id&&<span className="admin-combobox-option-name">{m.name}</span>}
        </li>
       );
      })
     ):(
      <li className="admin-combobox-empty" role="presentation">No matching connected models.</li>
     )}
    </ul>
   )}
  </div>
 </div>
 <label>Reasoning variant<select disabled={busy||!selected} value={selected?settings.model.variant:''} onChange={e=>setSettings({...settings,model:{...settings.model,variant:e.target.value}})}>{variantOptions.map(v=><option key={v.id} value={v.id}>{v.id||'Default'}</option>)}</select></label>
 <button type="button" className="button primary" disabled={busy||!selected} onClick={save}>Save settings</button>
 </div></section>
 </div></main>;
}
