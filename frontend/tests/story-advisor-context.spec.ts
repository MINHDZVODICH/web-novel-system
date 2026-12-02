import {test,expect} from '@playwright/test';
import {createMockOpenCodeServer} from './helpers/story-advisor-server';
import source from '../data/public/chikari/chikari-novels.json';
import {normalizeAdvisorCatalog,findAdvisorCandidates} from '../lib/story-advisor-catalog';

test('Romance fantasy starts fresh after a restricted search and exposes clear filters',async({page})=>{
 const server=await createMockOpenCodeServer();
 try{
  await page.addInitScript(url=>localStorage.setItem('chikari-opencode-settings',JSON.stringify({connection:{url,password:'test'},model:{providerID:'openai',id:'gpt-6-luna',variant:'none'},remember:true})),server.url);
  server.configureResponses({intentResponse:{action:'search',scope:'new',language:'en',filterPatch:{set:{genres:['fantasy'],status:'releasing',minChapters:1000}}}});
  await page.goto('/novels');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Find a story',exact:true}).click();
  const panel=page.getByRole('dialog',{name:'Story advisor'});
  await page.getByPlaceholder('Tell me what you like…').fill('Ongoing fantasy over 1000 chapters');await page.getByRole('button',{name:'Send',exact:true}).click();
  await expect(page.getByRole('button',{name:'Stop generating'})).toBeVisible();await expect(page.getByRole('button',{name:'Retry',exact:true})).toBeVisible();
  await expect(page.getByLabel('Active filters')).toContainText('1000');
  const target=findAdvisorCandidates(normalizeAdvisorCatalog(source),{genres:['romance','fantasy'],tags:[],excludedGenres:[],excludedTags:[],keywords:[],unresolved:[]},{allowNsfw:false,excludedGenres:[],excludedTags:[]})[0];
  expect(target).toBeTruthy();
  server.configureResponses({intentResponse:{action:'search',scope:'refine',language:'en',filterPatch:{set:{genres:['romance','fantasy']}}},recommendationNDJSON:JSON.stringify({type:'message',text:'These romance and fantasy novels match your new search.'})+'\n'+JSON.stringify({type:'recommendation',bookKey:target.key,evidence:[{field:'genres',value:'romance'}]})+'\n'});
  await page.getByPlaceholder('Tell me what you like…').fill('Romance fantasy?');await page.getByRole('button',{name:'Send',exact:true}).click();
  await expect(panel.locator('.advisor-message-assistant').last().locator('.advisor-card-title a')).toHaveAttribute('href','/novels/'+target.slug);
  await expect(panel.locator('.advisor-message-assistant').last().locator('a.advisor-card-cover')).toHaveAttribute('href','/novels/'+target.slug);
  await expect(panel.getByText('View story',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Retry',exact:true})).toBeVisible();
  await expect(page.getByLabel('Active filters')).not.toContainText('1000');await expect(page.getByLabel('Active filters')).not.toContainText('releasing');
  await expect(panel.locator('.advisor-message-assistant').last()).toContainText('chapters');
  await page.getByRole('button',{name:'Clear filters'}).click();await expect(page.getByLabel('Active filters')).toHaveCount(0);
  await panel.locator('.advisor-message-assistant').last().locator('.advisor-card-title a').click();
  await expect(page).toHaveURL('/novels/'+target.slug);
 }finally{await page.close();await server.close();}
});

test('invalid reply produces one specific notice and one retry action',async({page})=>{
 const server=await createMockOpenCodeServer();server.configureResponses({invalidIntent:true});
 try{
  await page.addInitScript(url=>localStorage.setItem('chikari-opencode-settings',JSON.stringify({connection:{url,password:'test'},model:{providerID:'openai',id:'gpt-6-luna',variant:'none'},remember:true})),server.url);
  await page.goto('/novels');await page.getByRole('button',{name:'Find a story',exact:true}).click();await page.getByPlaceholder('Tell me what you like…').fill('Fantasy');await page.getByRole('button',{name:'Send',exact:true}).click();
  const panel=page.getByRole('dialog',{name:'Story advisor'});await expect(panel.locator('.advisor-notice')).toHaveCount(1);await expect(panel.locator('.advisor-notice')).toContainText('could not be verified');await expect(panel.getByRole('button',{name:'Retry'})).toHaveCount(1);
 }finally{await page.close();await server.close();}
});

test('duplicate submit in one tick sends one turn and preserves one user message',async({page})=>{
 const server=await createMockOpenCodeServer();
 try{
  await page.addInitScript(url=>localStorage.setItem('chikari-opencode-settings',JSON.stringify({connection:{url,password:'test'},model:{providerID:'openai',id:'gpt-6-luna',variant:'none'},remember:true})),server.url);
  await page.goto('/novels');await page.getByRole('button',{name:'Find a story',exact:true}).click();await page.getByPlaceholder('Tell me what you like…').fill('Fantasy');
  await page.locator('form.advisor-footer').evaluate((form:HTMLFormElement)=>{form.requestSubmit();form.requestSubmit();});
  await expect(page.getByRole('button',{name:'Stop generating'})).toBeVisible();await expect(page.getByRole('button',{name:'Retry',exact:true})).toBeVisible();
  expect(server.counts.sessions).toBe(1);expect(server.counts.prompts).toBe(2);await expect(page.locator('.advisor-message-user')).toHaveCount(1);await expect(page.locator('.advisor-notice.error')).toHaveCount(0);
 }finally{await page.close();await server.close();}
});

test('forgetting the engine during a pending reply leaves one visible interruption notice',async({page})=>{
 const server=await createMockOpenCodeServer();server.configureResponses({hold:true});
 try{
  await page.addInitScript(url=>localStorage.setItem('chikari-opencode-settings',JSON.stringify({connection:{url,password:'test'},model:{providerID:'openai',id:'gpt-6-luna',variant:'none'},remember:true})),server.url);
  await page.goto('/novels');await page.getByRole('button',{name:'Find a story',exact:true}).click();await page.getByPlaceholder('Tell me what you like…').fill('Fantasy');await page.getByRole('button',{name:'Send',exact:true}).click();
  await expect.poll(()=>server.counts.prompts).toBe(1);
  await page.evaluate(()=>{localStorage.removeItem('chikari-opencode-settings');window.dispatchEvent(new StorageEvent('storage',{key:'chikari-opencode-settings'}));});
  await expect(page.locator('.advisor-notice')).toHaveCount(1);await expect(page.locator('.advisor-notice')).toContainText('Reply interrupted.');await expect(page.getByRole('button',{name:'Retry',exact:true})).toBeVisible();expect(server.counts.prompts).toBe(1);
 }finally{await page.close();await server.close();}
});

test('positive harem query reaches verified candidates even when model wrongly asks about no harem',async({page})=>{
 const server=await createMockOpenCodeServer();
 try{
  await page.addInitScript(url=>localStorage.setItem('chikari-opencode-settings',JSON.stringify({connection:{url,password:'test'},model:{providerID:'openai',id:'gpt-6-luna',variant:'none'},remember:true})),server.url);
  const books=normalizeAdvisorCatalog(source);
  const filters={genres:[],tags:[20,58,1822],excludedGenres:[],excludedTags:[],keywords:[],unresolved:[],minChapters:1000};
  const candidates=findAdvisorCandidates(books,filters,{allowNsfw:false,excludedGenres:[],excludedTags:[]});
  expect(candidates.length).toBeGreaterThan(0);
  const target=candidates[0];
  server.configureResponses({intentResponse:{action:'clarify',scope:'clarify',language:'en',filterPatch:{set:{excludedTags:[20]}},unresolved:['no harem'],clarificationQuestion:"The library cannot verify that a story has no harem."},recommendationNDJSON:JSON.stringify({type:'message',text:'This novel has the Harem, Male Lead, and Protagonist Strong from the Start tags and meets your minimum chapter count.'})+'\n'+JSON.stringify({type:'recommendation',bookKey:target.key,evidence:[{field:'tags',value:20},{field:'chapter',value:target.chapterCount}]})+'\n'});
  await page.goto('/novels');await page.getByRole('button',{name:'Find a story',exact:true}).click();
  const panel=page.getByRole('dialog',{name:'Story advisor'});
  await page.getByPlaceholder('Tell me what you like…').fill('Tìm tiểu thuyết nam chính có harem, mạnh sẵn và tối thiểu 1000 chương');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  await expect(panel.locator('.advisor-card-title a')).toHaveText(target.title);
  await expect(panel).not.toContainText('cannot verify that a story has no harem');
  expect(server.counts.prompts).toBe(2);
 }finally{await page.close();await server.close();}
});

test('composer switches Send to Retry without duplicate turns and New chat resets it',async({page})=>{
 const server=await createMockOpenCodeServer();server.configureResponses({invalidIntent:true});
 try{
  await page.addInitScript(url=>localStorage.setItem('chikari-opencode-settings',JSON.stringify({connection:{url,password:'test'},model:{providerID:'openai',id:'gpt-6-luna',variant:'none'},remember:true})),server.url);
  await page.goto('/novels');await page.getByRole('button',{name:'Find a story',exact:true}).click();
  const panel=page.getByRole('dialog',{name:'Story advisor'}),input=page.getByPlaceholder('Tell me what you like…');
  await expect(panel.getByRole('button',{name:'Send',exact:true})).toBeDisabled();
  await input.fill('Fantasy');await panel.getByRole('button',{name:'Send',exact:true}).click();
  await expect(panel.locator('.advisor-footer').getByRole('button',{name:'Retry',exact:true})).toBeEnabled();
  await expect(panel.locator('.advisor-notice button')).toHaveCount(0);
  await input.fill('Another request');await expect(panel.getByRole('button',{name:'Send',exact:true})).toBeEnabled();
  await input.fill('');server.configureResponses({invalidIntent:false});
  await panel.getByRole('button',{name:'Retry',exact:true}).click();
  await expect.poll(()=>server.counts.prompts).toBe(3);
  await expect(panel.getByRole('button',{name:'Retry',exact:true})).toBeEnabled();
  await expect(panel.locator('.advisor-message-user')).toHaveCount(1);
  await expect(panel.locator('.advisor-message-assistant')).toHaveCount(1);
  await expect(panel.locator('.advisor-notice.error')).toHaveCount(0);
  expect(server.prompts[1].text).toContain('Recent history: []');
  await expect(panel.getByRole('button',{name:'New chat',exact:true}).locator('svg')).toHaveClass(/lucide-square-pen/);
  await panel.getByRole('button',{name:'New chat',exact:true}).click();
  await expect(panel.getByRole('button',{name:'Send',exact:true})).toBeDisabled();
  await expect(panel.getByRole('button',{name:'Retry',exact:true})).toHaveCount(0);
 }finally{await page.close();await server.close();}
});
