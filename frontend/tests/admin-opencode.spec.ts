import {test,expect} from '@playwright/test';
for(const failure of ['start','stop'])test(`engine ${failure} failure keeps a retryable action`,async({page})=>{
 await page.route('http://127.0.0.1:43127/start',route=>route.fulfill(failure==='start'?{status:503,json:{error:'Engine unavailable.'}}:{json:{pairingUrl:'http://127.0.0.1:4096/auth/connect/test'}}));
 await page.route('http://127.0.0.1:43127/stop',route=>route.fulfill({status:503,json:{error:'Stop failed. Try again.'}}));
 await page.route(/^http:\/\/127\.0\.0\.1:4096\/(api|auth)\//,route=>route.fulfill({json:new URL(route.request().url()).pathname.startsWith('/auth/')?{token:'test-token'}:new URL(route.request().url()).pathname==='/api/model'?{data:[]}: {}}));
 await page.goto('/login?next=%2Fadmin%2Fconfig');await page.getByLabel('Username or email').fill('Admin');await page.getByLabel('Password',{exact:true}).fill('AdminDemo2026!');await page.getByRole('button',{name:'Log in',exact:true}).click();
 await page.getByRole('button',{name:'Start engine',exact:true}).click();
 if(failure==='stop')await page.getByRole('button',{name:'Stop engine',exact:true}).click();
 await expect(page.getByRole('status')).toContainText(failure==='start'?'Engine unavailable.':'Stop failed.');
 await expect(page.getByRole('button',{name:failure==='start'?'Start engine':'Stop engine',exact:true})).toBeEnabled();
 expect(await page.evaluate(()=>localStorage.getItem('chikari-opencode-settings'))).toBeNull();
 await expect(page.getByLabel('Server token',{exact:true})).toHaveValue('');
});
test('Start engine remembers credentials, exposes read-only fields, and Stop forgets them',async({page})=>{
 let stops=0;
 await page.route('http://127.0.0.1:43127/start',route=>route.fulfill({json:{pairingUrl:'http://127.0.0.1:4096/auth/connect/test'}}));
 await page.route('http://127.0.0.1:43127/stop',async route=>{stops++;expect(route.request().headers()['x-opencode-pair']).toBe('1');await route.fulfill({json:{stopped:true}});});
 await page.route(/^http:\/\/127\.0\.0\.1:4096\/(api|auth)\//,route=>{const p=new URL(route.request().url()).pathname;return route.fulfill({json:p.startsWith('/auth/')?{token:'remember-test-token'}:p==='/api/model'?{data:[{id:'gpt-6-luna',providerID:'openai',name:'GPT-6 Luna',enabled:true,variants:[{id:'none'}]}]}:{}});});
 await page.goto('/login?next=%2Fadmin%2Fconfig');await page.getByLabel('Username or email').fill('Admin');await page.getByLabel('Password',{exact:true}).fill('AdminDemo2026!');await page.getByRole('button',{name:'Log in',exact:true}).click();
 await page.getByRole('button',{name:'Start engine',exact:true}).click();
 await expect(page.getByRole('button',{name:'Stop engine',exact:true})).toBeVisible();
 await expect(page.getByLabel('Server URL',{exact:true})).toHaveAttribute('readonly','');
 const token=page.getByLabel('Server token',{exact:true});await expect(token).toHaveAttribute('readonly','');await expect(token).toHaveAttribute('type','password');
 await page.getByRole('button',{name:'Show',exact:true}).click();await expect(token).toHaveAttribute('type','text');await page.getByRole('button',{name:'Hide',exact:true}).click();await expect(token).toHaveAttribute('type','password');
 await expect(page.getByLabel('Remember connection on this device',{exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Forget connection',exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('chikari-opencode-settings')!).remember)).toBe(true);
 await page.reload();await expect(page.getByRole('button',{name:'Stop engine',exact:true})).toBeVisible();await expect(token).toHaveValue('remember-test-token');
 await page.getByRole('button',{name:'Stop engine',exact:true}).click();await expect(page.getByRole('button',{name:'Start engine',exact:true})).toBeVisible();expect(stops).toBe(1);await expect(token).toHaveValue('');
 expect(await page.evaluate(()=>[localStorage.getItem('chikari-opencode-settings'),sessionStorage.getItem('chikari-opencode-settings')])).toEqual([null,null]);
});
test('reader cannot access Config',async({page})=>{
 await page.goto('/login?next=%2Fadmin%2Fconfig');await page.getByLabel('Username or email').fill('DemoReader');await page.getByLabel('Password',{exact:true}).fill('Demo123!');await page.getByRole('button',{name:'Log in',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Access denied',exact:true})).toBeVisible();
 await expect(page.getByLabel('Server token',{exact:true})).toHaveCount(0);
});

test('Start engine uses the local helper and fills connection automatically',async({page})=>{
 let helperCalled=false;
 await page.route('http://127.0.0.1:43127/start',async route=>{helperCalled=true;expect(route.request().headers()['x-opencode-pair']).toBe('1');await route.fulfill({json:{pairingUrl:'http://127.0.0.1:4096/auth/connect/automatic'}});});
 await page.route(/^http:\/\/127\.0\.0\.1:4096\/(api|auth)\//,async route=>{
  const p=new URL(route.request().url()).pathname;
  await route.fulfill({json:p.startsWith('/auth/')?{token:'automatic-token'}:p==='/api/model'?{data:[{id:'gpt-6-luna',providerID:'openai',name:'GPT-6 Luna',enabled:true,variants:[{id:'none'}]}]}:p==='/api/config'?[]:{}});
 });
 await page.goto('/login?next=%2Fadmin%2Fconfig');
 await page.getByLabel('Username or email').fill('Admin');await page.getByLabel('Password',{exact:true}).fill('AdminDemo2026!');await page.getByRole('button',{name:'Log in',exact:true}).click();
 await expect(page.getByRole('heading',{name:'AI Engine Configuration',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Start engine',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Connected.');
 expect(helperCalled).toBe(true);
 await expect(page.getByLabel('Server URL',{exact:true})).toHaveValue('http://127.0.0.1:4096');
 await expect(page.getByLabel('Server token',{exact:true})).toHaveValue('automatic-token');
 await page.reload();
 await expect(page.getByLabel('Server token',{exact:true})).toHaveValue('automatic-token');

 await expect(page.getByRole('status')).toContainText('Connected.');
});

test('Provider Connection precedes Model Selection and connects an API key without storing it',async({page})=>{
 await page.route('http://127.0.0.1:43127/start',route=>route.fulfill({json:{pairingUrl:'http://127.0.0.1:4096/auth/connect/test'}}));
 let connected=false;
 await page.route(/^http:\/\/127\.0\.0\.1:4096\/(api|auth)\//,async route=>{
  const p=new URL(route.request().url()).pathname;
  if(p.endsWith('/connect/key')){expect(route.request().postDataJSON()).toEqual({key:'provider-test-key'});connected=true;await route.fulfill({status:204});return;}
  const json=p.startsWith('/auth/')?{token:'server-test-token'}:p==='/api/integration'?{data:[{id:'openai',name:'OpenAI',methods:[{type:'key'}],connections:connected?[{id:'credential-test'}]:[]}]}:p==='/api/model'?{data:[{id:'gpt-6-luna',providerID:'openai',name:'GPT-6 Luna',enabled:true,variants:[{id:'none'}]}]}:{};
  await route.fulfill({json});
 });
 await page.goto('/login?next=%2Fadmin%2Fconfig');await page.getByLabel('Username or email').fill('Admin');await page.getByLabel('Password',{exact:true}).fill('AdminDemo2026!');await page.getByRole('button',{name:'Log in',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Model Selection',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Server configuration',exact:true})).toHaveCount(0);
 const headings=await page.locator('h2').allTextContents();expect(headings.indexOf('Provider Connection')).toBeLessThan(headings.indexOf('Model Selection'));
await page.getByRole('button',{name:'Start engine',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Connected.');
 await expect(page.getByLabel('Provider',{exact:true})).toHaveValue('openai');
 await page.getByLabel('Provider API key',{exact:true}).fill('provider-test-key');await page.getByRole('button',{name:'Connect provider',exact:true}).click();
 await expect(page.getByText('Provider connected.',{exact:true})).toBeVisible();expect(connected).toBe(true);
 await expect(page.getByLabel('Provider API key',{exact:true})).toHaveValue('');
 expect(await page.evaluate(()=>Object.values(localStorage).join(' '))).not.toContain('provider-test-key');
});

for(const blocked of [false,true])test(`provider OAuth ${blocked?'with blocked popup':'opens sign-in window'} completes and refreshes models`,async({page})=>{
 if(blocked)await page.addInitScript(()=>{window.open=()=>null;});
 await page.route('http://127.0.0.1:43127/start',route=>route.fulfill({json:{pairingUrl:'http://127.0.0.1:4096/auth/connect/test'}}));
 let completed=false;
 await page.route(/^http:\/\/127\.0\.0\.1:4096\/(api|auth)\//,async route=>{
  const p=new URL(route.request().url()).pathname;
  if(p.endsWith('/complete')){expect(route.request().postDataJSON()).toEqual({code:'authorization-test'});completed=true;await route.fulfill({status:204});return;}
  const json=p.startsWith('/auth/')?{token:'server-oauth-token'}:p==='/api/integration'?{data:[{id:'openai',name:'OpenAI',methods:[{id:'oauth-test',type:'oauth',label:'Sign in'}],connections:completed?[{id:'oauth-credential'}]:[]}]}:p.endsWith('/connect/oauth')?{data:{attemptID:'attempt-test',url:'https://auth.example.test/authorize',instructions:'Sign in to continue.',mode:'code'}}:p.endsWith('/attempt-test')?{data:{status:completed?'complete':'pending'}}:p==='/api/model'?{data:[{id:'gpt-6-luna',providerID:'openai',name:'GPT-6 Luna',enabled:true,variants:[{id:'none'}]}]}:{};
  await route.fulfill({json});
 });
 await page.goto('/login?next=%2Fadmin%2Fconfig');await page.getByLabel('Username or email').fill('Admin');await page.getByLabel('Password',{exact:true}).fill('AdminDemo2026!');await page.getByRole('button',{name:'Log in',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Model Selection',exact:true})).toBeVisible();
await page.getByRole('button',{name:'Start engine',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Connected.');await expect(page.getByLabel('Provider',{exact:true})).toHaveValue('openai');
 await page.context().route('https://auth.example.test/authorize',route=>route.fulfill({body:'Provider sign-in'}));
 const popupOpened=blocked?null:page.waitForEvent('popup',{timeout:3000});
 await page.getByRole('button',{name:'Connect provider',exact:true}).click();
 const popup=popupOpened?await popupOpened:null;
 if(popup)await expect(popup).toHaveURL('https://auth.example.test/authorize');
 if(blocked)await expect(page.getByText('The sign-in window was blocked or closed. Select Open provider sign-in to continue.',{exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Open provider sign-in',exact:true})).toHaveAttribute('href','https://auth.example.test/authorize');
 await page.getByLabel('Authorization code',{exact:true}).fill('authorization-test');await page.getByRole('button',{name:'Complete sign-in',exact:true}).click();
 await expect(page.getByText('Provider connected.',{exact:true})).toBeVisible();expect(completed).toBe(true);
});

test('provider OAuth with loopback redirect_uri starts and stops the local callback forwarder',async({page})=>{
 const forwardCalls:Array<{url:string;body:unknown}>=[];
 let completed=false;
 await page.route('http://127.0.0.1:43127/start',route=>route.fulfill({json:{pairingUrl:'http://127.0.0.1:4096/auth/connect/test'}}));
 await page.route('http://127.0.0.1:43127/oauth-callback',async route=>{
  expect(route.request().headers()['x-opencode-pair']).toBe('1');
  forwardCalls.push({url:'/oauth-callback',body:route.request().postDataJSON()});
  await route.fulfill({json:{port:39497,pathname:'/auth/callback'}});
 });
 await page.route('http://127.0.0.1:43127/oauth-callback-stop',async route=>{
  expect(route.request().headers()['x-opencode-pair']).toBe('1');
  forwardCalls.push({url:'/oauth-callback-stop',body:route.request().postDataJSON()});
  await route.fulfill({json:{stopped:true}});
 });
 const authUrl='https://auth.example.test/authorize?redirect_uri='+encodeURIComponent('http://127.0.0.1:39497/auth/callback')+'&state=test';
 await page.route(/^http:\/\/127\.0\.0\.1:4096\/(api|auth)\//,async route=>{
  const p=new URL(route.request().url()).pathname;
  const json=p.startsWith('/auth/')?{token:'server-oauth-token'}:p==='/api/integration'?{data:[{id:'openai',name:'OpenAI',methods:[{id:'chatgpt-token-sharing',type:'oauth',label:'Sign in with ChatGPT'}],connections:completed?[{id:'oauth-credential'}]:[]}]}:p.endsWith('/connect/oauth')?{data:{attemptID:'attempt-loopback',url:authUrl,instructions:'Complete authorization in your browser.',mode:'auto'}}:p.endsWith('/attempt-loopback')?{data:{status:completed?'complete':'pending'}}:p==='/api/model'?{data:[{id:'gpt-6-luna',providerID:'openai',name:'GPT-6 Luna',enabled:true,variants:[{id:'none'}]}]}:{};
  await route.fulfill({json});
 });
 await page.goto('/login?next=%2Fadmin%2Fconfig');await page.getByLabel('Username or email').fill('Admin');await page.getByLabel('Password',{exact:true}).fill('AdminDemo2026!');await page.getByRole('button',{name:'Log in',exact:true}).click();
 await page.getByRole('button',{name:'Start engine',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Connected.');
 await page.context().route('https://auth.example.test/authorize*',route=>route.fulfill({body:'Provider sign-in'}));
 await page.getByRole('button',{name:'Connect provider',exact:true}).click();
 await expect(page.getByRole('link',{name:'Open provider sign-in',exact:true})).toHaveAttribute('href',authUrl);
 expect(forwardCalls[0]).toEqual({url:'/oauth-callback',body:{redirectUri:'http://127.0.0.1:39497/auth/callback'}});
 completed=true;
 await expect(page.getByText('Provider connected.',{exact:true})).toBeVisible();
 await expect.poll(()=>forwardCalls.some(c=>c.url==='/oauth-callback-stop')).toBe(true);
 expect(forwardCalls.find(c=>c.url==='/oauth-callback-stop')).toEqual({url:'/oauth-callback-stop',body:{port:39497}});
});

test('provider OAuth with loopback redirect_uri cancels attempt if helper is outdated',async({page})=>{
 let cancelled=false;
 await page.route('http://127.0.0.1:43127/start',route=>route.fulfill({json:{pairingUrl:'http://127.0.0.1:4096/auth/connect/test'}}));
 await page.route('http://127.0.0.1:43127/oauth-callback',route=>route.fulfill({status:404,json:{error:'Not found.'}}));
 const authUrl='https://auth.example.test/authorize?redirect_uri='+encodeURIComponent('http://127.0.0.1:39497/auth/callback');
 await page.route(/^http:\/\/127\.0\.0\.1:4096\/(api|auth)\//,async route=>{
  const p=new URL(route.request().url()).pathname;
  if(route.request().method()==='DELETE'&&p.endsWith('/attempt-loopback')){cancelled=true;await route.fulfill({status:204});return;}
  const json=p.startsWith('/auth/')?{token:'server-oauth-token'}:p==='/api/integration'?{data:[{id:'openai',name:'OpenAI',methods:[{id:'chatgpt-token-sharing',type:'oauth',label:'Sign in with ChatGPT'}],connections:[]}]}:p.endsWith('/connect/oauth')?{data:{attemptID:'attempt-loopback',url:authUrl,instructions:'Complete authorization in your browser.',mode:'auto'}}:p==='/api/model'?{data:[]}:{};
  await route.fulfill({json});
 });
 await page.goto('/login?next=%2Fadmin%2Fconfig');await page.getByLabel('Username or email').fill('Admin');await page.getByLabel('Password',{exact:true}).fill('AdminDemo2026!');await page.getByRole('button',{name:'Log in',exact:true}).click();
 await page.getByRole('button',{name:'Start engine',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Connected.');
 await page.getByRole('button',{name:'Connect provider',exact:true}).click();
 await expect(page.getByText('Local pairing helper is outdated. Restart the app with npm run dev so OAuth callbacks can reach the AI engine.',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Connect provider',exact:true})).toBeVisible();
 await expect.poll(()=>cancelled).toBe(true);
});

test('connected models populate typeahead combobox only for connected providers and Disconnect clears them',async({page})=>{
 await page.route('http://127.0.0.1:43127/start',route=>route.fulfill({json:{pairingUrl:'http://127.0.0.1:4096/auth/connect/test'}}));
 let openaiConnected=true;
 const deletedCreds:string[]=[];
 await page.route(/^http:\/\/127\.0\.0\.1:4096\/(api|auth)\//,async route=>{
  const reqUrl=new URL(route.request().url());
  const p=reqUrl.pathname;
  if(route.request().method()==='DELETE'&&p.startsWith('/api/credential/')){
   deletedCreds.push(p);
   openaiConnected=false;
   await route.fulfill({status:204});
   return;
  }
  const json=p.startsWith('/auth/')
   ?{token:'server-model-token'}
   :p==='/api/integration'
    ?{data:[
      {id:'openai',name:'OpenAI',methods:[{type:'key'}],connections:openaiConnected?[{type:'credential',id:'cred-openai-1',label:'OpenAI',method:'oauth'}]:[]},
      {id:'amazon-bedrock',name:'Amazon Bedrock',methods:[{type:'key'}],connections:[]},
      {id:'anthropic',name:'Anthropic',methods:[{type:'key'}],connections:[]},
     ]}
    :p==='/api/model'
     ?{data:[
       {id:'gpt-5.4',providerID:'openai',name:'GPT-5.4',enabled:true,variants:[{id:'low'},{id:'high'}]},
       {id:'gpt-4o-mini',providerID:'openai',name:'GPT-4o Mini',enabled:true,variants:[]},
       {id:'claude-bedrock',providerID:'amazon-bedrock',name:'Bedrock Claude',enabled:true,variants:[]},
       {id:'claude-sonnet',providerID:'anthropic',name:'Claude Sonnet',enabled:true,variants:[]},
      ]}
     :{};
  await route.fulfill({json});
 });
 await page.goto('/login?next=%2Fadmin%2Fconfig');
 await page.getByLabel('Username or email').fill('Admin');
 await page.getByLabel('Password',{exact:true}).fill('AdminDemo2026!');
 await page.getByRole('button',{name:'Log in',exact:true}).click();
 await page.getByRole('button',{name:'Start engine',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Connected.');

 const combobox=page.getByRole('combobox',{name:'Model',exact:true});
 await expect(combobox).toHaveValue('openai / gpt-5.4');
 await combobox.click();
 const listbox=page.getByRole('listbox');
 await expect(listbox.getByRole('option')).toHaveCount(2);
 await expect(listbox).not.toContainText('amazon-bedrock');
 await expect(listbox).not.toContainText('anthropic');

 await combobox.fill('mini');
 await expect(listbox.getByRole('option')).toHaveCount(1);
 await listbox.getByRole('option',{name:/gpt-4o-mini/}).click();
 await expect(combobox).toHaveValue('openai / gpt-4o-mini');

 const disconnectBtn=page.getByRole('button',{name:'Disconnect provider',exact:true});
 await expect(disconnectBtn).toBeEnabled();
 await disconnectBtn.click();
 expect(deletedCreds).toEqual(['/api/credential/cred-openai-1']);
 await expect(page.getByText('Provider disconnected.',{exact:true})).toBeVisible();
 await expect(disconnectBtn).toBeDisabled();
 await expect(combobox).toBeDisabled();
 await expect(combobox).toHaveValue('');
});

test('provider OAuth generic redirect URL completion posts to relay and finishes connection',async({page})=>{
 await page.route('http://127.0.0.1:43127/start',route=>route.fulfill({json:{pairingUrl:'http://127.0.0.1:4096/auth/connect/test'}}));
 await page.addInitScript(()=>{window.open=()=>null;});
 let completed=false;
 const relayPayloads:unknown[]=[];
 await page.route(/^http:\/\/127\.0\.0\.1:4096\/(api|auth)\//,async route=>{
  const p=new URL(route.request().url()).pathname;
  if(p==='/api/integration/_oauth-callback-relay'){
   relayPayloads.push(route.request().postDataJSON());
   completed=true;
   await route.fulfill({json:{ok:true,status:200}});
   return;
  }
  const json=p.startsWith('/auth/')
   ?{token:'server-relay-token'}
   :p==='/api/integration'
    ?{data:[{id:'custom-oauth',name:'Custom OAuth',methods:[{id:'browser',type:'oauth',label:'Browser login'}],connections:completed?[{type:'credential',id:'cred-custom-1',method:'oauth'}]:[]}]}
    :p.endsWith('/connect/oauth')
     ?{data:{attemptID:'attempt-relay',url:'https://auth.example.test/oauth/start',instructions:'Complete sign-in in your browser.',mode:'auto'}}
     :p.endsWith('/attempt-relay')
      ?{data:{status:completed?'complete':'pending'}}
      :p==='/api/model'
       ?{data:[{id:'custom-model',providerID:'custom-oauth',name:'Custom Model',enabled:true,variants:[]}]}
       :{};
  await route.fulfill({json});
 });
 await page.goto('/login?next=%2Fadmin%2Fconfig');
 await page.getByLabel('Username or email').fill('Admin');
 await page.getByLabel('Password',{exact:true}).fill('AdminDemo2026!');
 await page.getByRole('button',{name:'Log in',exact:true}).click();
 await page.getByRole('button',{name:'Start engine',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Connected.');
 await page.getByRole('button',{name:'Connect provider',exact:true}).click();
 await expect(page.getByLabel('Redirect URL',{exact:true})).toBeVisible();
 await page.getByLabel('Redirect URL',{exact:true}).fill('http://127.0.0.1:35433/auth/callback?code=test-code&state=s1');
 await page.getByRole('button',{name:'Complete sign-in',exact:true}).click();
 expect(relayPayloads).toEqual([{callbackUrl:'http://127.0.0.1:35433/auth/callback?code=test-code&state=s1'}]);
 await expect(page.getByText('Provider connected.',{exact:true})).toBeVisible();
 await expect(page.getByRole('combobox',{name:'Model',exact:true})).toHaveValue('custom-oauth / custom-model');
});
