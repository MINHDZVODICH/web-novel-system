import {test,expect} from '@playwright/test';
import {mockOpenCodeStream} from './helpers/opencode-stream';

test('one chapter prompt streams its paragraphs and raw is restored on reload/navigation',async({page})=>{
 const mock=await mockOpenCodeStream(page);
 try{
  await page.goto('/novels/lord-of-the-mysteries/1');const original=await page.locator('.novel-text > p').allTextContents();
  await page.getByRole('button',{name:'Settings',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Reader settings',exact:true});
  await dialog.getByLabel('Language',{exact:true}).selectOption('vi');
  await expect(dialog.getByRole('button',{name:'Show original',exact:true})).toBeVisible();
  await expect(page.locator('.novel-text > p').first()).toHaveText('Translated paragraph 0');
  expect(mock.state.prompts).toBe(1);expect(mock.state.sessions).toBe(1);expect(mock.state.inputs[0].map(p=>p.text)).toEqual(original);
  await expect(page.getByText('Chapter translated.',{exact:true})).toHaveCount(0);
  await dialog.getByRole('button',{name:'Show original',exact:true}).click();await expect(page.locator('.novel-text > p')).toHaveText(original);
  await dialog.getByLabel('Language',{exact:true}).selectOption('vi');await expect(page.locator('.novel-text > p').first()).toHaveText('Translated paragraph 0');expect(mock.state.prompts).toBe(1);
  await page.reload();await page.getByRole('button',{name:'Settings',exact:true}).click();
  const restored=page.getByRole('dialog',{name:'Reader settings',exact:true});await expect(restored.getByLabel('Language',{exact:true})).toHaveValue('');await expect(page.locator('.novel-text > p')).toHaveText(original);expect(mock.state.prompts).toBe(1);
  await restored.getByLabel('Language',{exact:true}).selectOption('vi');await expect(restored.getByRole('button',{name:'Show original',exact:true})).toBeVisible();
  const beforeNext=mock.state.prompts;await restored.getByRole('button',{name:'Close settings',exact:true}).click();await page.locator('.novel-chapter-heading').getByRole('link',{name:'Next',exact:true}).click();await expect(page).toHaveURL(/\/2$/);await expect(page.locator('.novel-text > p')).toHaveText(original);expect(mock.state.prompts).toBe(beforeNext);
 }finally{await mock.close();}
});

test('SSE displays a completed paragraph while the rest of the same request is pending',async({page})=>{
 const mock=await mockOpenCodeStream(page,{holdAfterFirst:true});
 try{
  await page.goto('/novels/lord-of-the-mysteries/1');const original=await page.locator('.novel-text > p').allTextContents();await page.getByRole('button',{name:'Settings',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Reader settings',exact:true});await dialog.getByLabel('Language',{exact:true}).selectOption('ja');
  await expect(page.locator('.novel-text > p').first()).toHaveText('Translated paragraph 0');await expect(page.locator('.novel-text > p').nth(1)).toHaveText(original[1]);await expect(dialog.getByRole('status')).toHaveText('Translating chapter…');expect(mock.state.prompts).toBe(1);expect(mock.state.sessions).toBe(1);
  mock.release();await expect(dialog.getByRole('button',{name:'Show original',exact:true})).toBeVisible();await expect(page.locator('.novel-text > p').nth(1)).toHaveText('Translated paragraph 1');expect(mock.state.prompts).toBe(1);
 }finally{mock.release();await mock.close();}
});

test('Cancel aborts the SSE request and interrupts only its active session',async({page})=>{
 const mock=await mockOpenCodeStream(page,{hold:true});try{
  await page.goto('/novels/lord-of-the-mysteries/1');const original=await page.locator('.novel-text > p').allTextContents();await page.getByRole('button',{name:'Settings',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Reader settings',exact:true});await dialog.getByLabel('Language',{exact:true}).selectOption('vi');await expect.poll(()=>mock.state.prompts).toBe(1);await dialog.getByRole('button',{name:'Cancel',exact:true}).click();await expect.poll(()=>mock.state.interrupts).toBe(1);await expect(page.locator('.novel-text > p')).toHaveText(original);
 }finally{await mock.close();}
});

test('a disconnected stream preserves completed paragraphs and never retries the model automatically',async({page})=>{
 const mock=await mockOpenCodeStream(page,{disconnectAfterFirst:true});try{
  await page.goto('/novels/lord-of-the-mysteries/1');const original=await page.locator('.novel-text > p').allTextContents();await page.getByRole('button',{name:'Settings',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Reader settings',exact:true});await dialog.getByLabel('Language',{exact:true}).selectOption('vi');await expect(dialog.getByRole('status')).toContainText('Unable to translate');await expect(page.locator('.novel-text > p').first()).toHaveText('Translated paragraph 0');await expect(page.locator('.novel-text > p').nth(1)).toHaveText(original[1]);expect(mock.state.prompts).toBe(1);await expect(dialog.getByRole('button',{name:'Retry',exact:true})).toBeVisible();
 }finally{await mock.close();}
});

test('unavailable models keep raw and do not submit a chapter',async({page})=>{
 const mock=await mockOpenCodeStream(page,{unavailable:true});try{
  await page.goto('/novels/lord-of-the-mysteries/1');const original=await page.locator('.novel-text > p').allTextContents();await page.getByRole('button',{name:'Settings',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Reader settings',exact:true});await dialog.getByLabel('Language',{exact:true}).selectOption('vi');await expect(dialog.getByRole('status')).toContainText('Unable to translate');await expect(page.locator('.novel-text > p')).toHaveText(original);expect(mock.state.prompts).toBe(0);
 }finally{await mock.close();}
});

test('rejected provider credentials tell the reader where to reconnect', async ({page}) => {
 const mock = await mockOpenCodeStream(page, {providerAuthFailure:true});
 try {
  await page.goto('/novels/lord-of-the-mysteries/1');
  const paragraphs = page.locator('.novel-text > p');
  const original = await paragraphs.allTextContents();
  await page.getByRole('button', {name:'Settings', exact:true}).click();
  const dialog = page.getByRole('dialog', {name:'Reader settings', exact:true});
  await dialog.getByLabel('Language', {exact:true}).selectOption('vi');
  await expect(dialog.getByRole('status')).toContainText(/reconnect.*Admin/i);
  await expect(paragraphs).toHaveText(original);
  expect(mock.state.prompts).toBe(1);
 } finally {
  await mock.close();
 }
});

test('opening a chapter ignores legacy language preferences and sends no translation requests',async({page})=>{
 const mock=await mockOpenCodeStream(page);try{
  await page.addInitScript(()=>sessionStorage.setItem('chikari-translation-language','vi'));await page.goto('/novels/lord-of-the-mysteries/1');await page.getByRole('button',{name:'Settings',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Reader settings',exact:true});await expect(dialog.getByLabel('Language',{exact:true})).toHaveValue('');expect(mock.state.requests).toEqual([]);await expect(dialog.getByLabel('Pairing link',{exact:true})).toHaveCount(0);await expect(dialog.getByLabel('Server token',{exact:true})).toHaveCount(0);
 }finally{await mock.close();}
});

test('OpenCode uses Basic authentication and redeems pairing links',async()=>{
 const {openCodeClient,redeemPairingLink}=await import('../lib/opencode-client');const original=globalThis.fetch;let authorization='';
 globalThis.fetch=async(_input,init)=>{authorization=(init?.headers as Record<string,string>)?.Authorization||'';return Response.json(authorization?{data:[]}:{token:'test-token'});};
 try{const connection=await redeemPairingLink('http://127.0.0.1:28894/auth/connect/test-code');await openCodeClient(connection)('/api/model');expect(authorization).toBe('Basic '+btoa('opencode:test-token'));}finally{globalThis.fetch=original;}
});
