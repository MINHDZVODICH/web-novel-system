'use client';
import {useEffect,useRef,useState} from 'react';
import {
  extractLocalOAuthRedirect,
  isLoopbackCallbackUrl,
  isOpenCodeLoopbackUrl,
  openCodeClient,
  startOAuthCallbackForwarder,
  stopOAuthCallbackForwarder,
  type Connection,
} from '@/lib/opencode-client';
import {sessionClient} from '@/shared/auth/session-client';

type Method={type:string;id?:string;label?:string;form?:unknown};
type ConnectionItem={type?:string;id?:string;label?:string;method?:string;name?:string};
type Integration={id:string;name:string;methods:Method[];connections:ConnectionItem[]};
type Attempt={attemptID:string;url:string;instructions:string;mode:'auto'|'code';paste?:boolean};

function getRemovableCredentialIds(connections:ConnectionItem[]|undefined):string[]{
  if(!Array.isArray(connections))return [];
  const ids:string[]=[];
  for(const item of connections){
    if(item&&typeof item.id==='string'&&item.id.trim()&&(item.type===undefined||item.type==='credential')){
      ids.push(item.id);
    }
  }
  return ids;
}

export function ProviderConnection({connection,onConnected}:{connection:Connection;onConnected:()=>Promise<void>}){
  const [providers,setProviders]=useState<Integration[]>([]),[provider,setProvider]=useState('openai'),[method,setMethod]=useState(''),[key,setKey]=useState(''),[code,setCode]=useState(''),[attempt,setAttempt]=useState<Attempt|null>(null),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const signInWindow=useRef<Window|null>(null);
  const pollNowRef=useRef<(()=>void)|null>(null);
  const isCloud = !!connection.url && !isOpenCodeLoopbackUrl(connection.url);
  const canConnect = isCloud || !!connection.password;

  function getClient(){
    return openCodeClient(
      connection,
      isCloud
        ? {getBearerToken:async()=>sessionClient.getToken()??(await sessionClient.refresh().catch(()=>null))}
        : undefined,
    );
  }

  function closeSignIn(){try{signInWindow.current?.close();}catch{}signInWindow.current=null;}
  useEffect(()=>()=>closeSignIn(),[]);

  const selected=providers.find(p=>p.id===provider);
  const methods=selected?.methods.filter(m=>(m.type==='key'||m.type==='oauth')&&!m.form)||[];
  const selectedMethod=methods.find(m=>(m.id||m.type)===method)||methods[0];
  const removableCredentialIds=getRemovableCredentialIds(selected?.connections);
  const isConnected=(selected?.connections?.length??0)>0;
  const hasEnvOnlyConnection=isConnected&&removableCredentialIds.length===0;

  async function refresh(signal?:AbortSignal){
    const data=await getClient()('/api/integration',undefined,signal);
    const list:Integration[]=Array.isArray(data.data)?data.data:[];
    setProviders(list);
    setProvider(previous=>list.some(p=>p.id===previous)?previous:list[0]?.id||'');
  }

  useEffect(()=>{
    closeSignIn();setAttempt(null);setKey('');setCode('');setProviders([]);setNotice('');
    if(!canConnect)return;
    const abort=new AbortController();
    const timer=setTimeout(()=>{
      refresh(abort.signal).catch(()=>{if(!abort.signal.aborted)setNotice('Connect OpenCode, then refresh the provider list.');});
    },400);
    return ()=>{clearTimeout(timer);abort.abort();};
  },[connection.url,connection.password,isCloud]);

  useEffect(()=>{
    if(!attempt){pollNowRef.current=null;return;}
    const abort=new AbortController();const request=getClient();let timer:ReturnType<typeof setTimeout>;const deadline=Date.now()+300000;let completed=false;
    const localRedirect=!isCloud?extractLocalOAuthRedirect(attempt.url):null;const localPort=localRedirect?Number(new URL(localRedirect).port):undefined;
    async function poll(){
      try{
        if(Date.now()>deadline)throw Error('Provider sign-in timed out. Please try again.');
        const response=await request(`/api/integration/${encodeURIComponent(provider)}/connect/oauth/${encodeURIComponent(attempt!.attemptID)}`,undefined,abort.signal);
        if(abort.signal.aborted)return;
        if(response.data.status==='complete'){
          closeSignIn();completed=true;await refresh(abort.signal);await onConnected();
          if(!abort.signal.aborted){setAttempt(null);setCode('');setNotice('Provider connected.');}
          return;
        }
        if(response.data.status!=='pending')throw Error(response.data.message||'Provider sign-in expired or failed.');
        timer=setTimeout(poll,1500);
      }catch(e){
        if(!abort.signal.aborted){closeSignIn();setNotice((e as Error).message);setAttempt(null);}
      }
    }
    pollNowRef.current=()=>{clearTimeout(timer);void poll();};
    void poll();
    return ()=>{
      pollNowRef.current=null;abort.abort();clearTimeout(timer);
      if(localPort)void stopOAuthCallbackForwarder(localPort);
      if(!completed)void request(`/api/integration/${encodeURIComponent(provider)}/connect/oauth/${encodeURIComponent(attempt.attemptID)}`,undefined,undefined,'DELETE').catch(()=>{});
    };
  },[attempt,connection.url,connection.password,provider,isCloud]);

  async function connect(){
    setBusy(true);setNotice('');setCode('');
    if(selectedMethod?.type==='oauth'){try{signInWindow.current=window.open('about:blank','_blank');if(signInWindow.current)signInWindow.current.opener=null;}catch{signInWindow.current=null;}}
    try{
      if(!selectedMethod)throw Error('Choose a supported connection method.');
      const request=getClient();const path=`/api/integration/${encodeURIComponent(provider)}/connect/`;
      if(selectedMethod.type==='key'){
        if(!key.trim())throw Error('Enter an API key.');
        await request(path+'key',{key:key.trim()});
        setKey('');await refresh();await onConnected();setNotice('Provider connected.');
      }else{
        const response=await request(path+'oauth',{methodID:selectedMethod.id});
        const url=new URL(response.data.url);
        if(!['http:','https:'].includes(url.protocol))throw Error('Invalid provider authorization URL.');
        const localRedirect=!isCloud?extractLocalOAuthRedirect(url.href):null;
        if(localRedirect){
          try{await startOAuthCallbackForwarder(localRedirect);}catch(forwardError){void request(`${path}oauth/${encodeURIComponent(response.data.attemptID)}`,undefined,undefined,'DELETE').catch(()=>{});throw forwardError;}
        }
        setAttempt(response.data);
        if(signInWindow.current&&!signInWindow.current.closed){signInWindow.current.location.replace(url.href);}
        else{setNotice('The sign-in window was blocked or closed. Select Open provider sign-in to continue.');}
      }
    }catch(e){closeSignIn();setNotice((e as Error).message);}
    finally{setBusy(false);}
  }

  async function completeOAuth(){
    if(!attempt)return;
    const trimmed=code.trim();
    if(!trimmed)return;
    setBusy(true);
    setNotice('');
    try{
      const request=getClient();
      if(attempt.mode==='code'||attempt.paste){
        await request(`/api/integration/${encodeURIComponent(provider)}/connect/oauth/${encodeURIComponent(attempt.attemptID)}/complete`,{code:trimmed});
      }else{
        if(!isLoopbackCallbackUrl(trimmed)){
          throw Error('Paste the full http://127.0.0.1 or http://localhost callback URL (with port and query parameters) from your browser address bar.');
        }
        await request('/api/integration/_oauth-callback-relay',{callbackUrl:trimmed});
      }
      setCode('');
      setNotice('Authorization received. Finishing sign-in…');
      pollNowRef.current?.();
    }catch(e){
      setNotice((e as Error).message);
    }finally{
      setBusy(false);
    }
  }

  async function disconnect(){
    if(!selected||removableCredentialIds.length===0)return;
    setBusy(true);setNotice('');
    try{
      const request=getClient();
      for(const credId of removableCredentialIds){
        await request(`/api/credential/${encodeURIComponent(credId)}`,undefined,undefined,'DELETE');
      }
      setKey('');
      await refresh();
      await onConnected();
      setNotice('Provider disconnected.');
    }catch(e){
      setNotice((e as Error).message);
    }finally{
      setBusy(false);
    }
  }

  const showCompleteInput = !!attempt && (
    attempt.mode==='code' ||
    Boolean(attempt.paste) ||
    isCloud ||
    !extractLocalOAuthRedirect(attempt.url)
  );
  const needsRedirectUrl = !!attempt && attempt.mode==='auto';

  return <section className="admin-management-panel"><header className="admin-management-toolbar"><h2>Provider Connection</h2><span>{isConnected?'Connected':'Not connected'}</span></header><div className="admin-config-fields">
  <label htmlFor="opencode-provider">Provider</label><select id="opencode-provider" value={provider} disabled={!!attempt} onChange={e=>{setProvider(e.target.value);setMethod('');setKey('');setNotice('');}}><option value="" disabled>Select provider</option>{providers.map(p=><option key={p.id} value={p.id}>{p.name}{p.connections.length?' · Connected':''}</option>)}</select>
  <button type="button" className="button secondary" disabled={busy||!!attempt} onClick={()=>{setBusy(true);refresh().catch(e=>setNotice(e.message)).finally(()=>setBusy(false));}}>Refresh providers</button>
  <label htmlFor="opencode-provider-method">Connection method</label><select id="opencode-provider-method" value={selectedMethod?.id||selectedMethod?.type||''} disabled={!!attempt} onChange={e=>{setMethod(e.target.value);setKey('');}}>{methods.length?methods.map(m=><option key={m.id||m.type} value={m.id||m.type}>{m.label||(m.type==='key'?'API key':'OAuth')}</option>):<option value="">No supported methods available</option>}</select>
  {selectedMethod?.type==='key'&&<label>Provider API key<input type="password" autoComplete="off" value={key} onChange={e=>setKey(e.target.value)}/></label>}
  {!attempt&&<div className="admin-provider-actions"><button type="button" className="button primary" disabled={busy||!selectedMethod||(selectedMethod.type==='key'&&!key.trim())} onClick={connect}>{busy?'Connecting…':'Connect provider'}</button><button type="button" className="button secondary admin-disconnect-button" disabled={busy||removableCredentialIds.length===0} title={hasEnvOnlyConnection?'Connected via server environment variable; remove in server config.':undefined} onClick={disconnect}>{busy&&removableCredentialIds.length>0?'Working…':'Disconnect provider'}</button></div>}
  {attempt&&<><p>{attempt.instructions}</p>{needsRedirectUrl&&showCompleteInput&&<p className="muted">If your browser redirects to a localhost or 127.0.0.1 page that cannot connect, copy the full URL from that tab&apos;s address bar and paste it below (not needed for device codes).</p>}<a className="button primary" href={attempt.url} target="_blank" rel="noopener noreferrer">Open provider sign-in</a>{showCompleteInput&&<><label>{needsRedirectUrl?'Redirect URL':'Authorization code'}<input type={needsRedirectUrl?'url':'text'} autoComplete="off" placeholder={needsRedirectUrl?'http://localhost:.../auth/callback?code=...':'Paste authorization code'} value={code} onChange={e=>setCode(e.target.value)}/></label><button type="button" className="button secondary" disabled={busy||!code.trim()} onClick={completeOAuth}>Complete sign-in</button></>}<button type="button" className="button secondary" onClick={()=>{closeSignIn();setAttempt(null);setCode('');}}>Cancel provider sign-in</button></>}
  <p aria-live="polite">{notice}</p>
  </div></section>;
}
