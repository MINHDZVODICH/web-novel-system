import {chromium} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true});
const output={};
try{
  const context=await browser.newContext({javaScriptEnabled:false});
  await context.route(/^https?:\/\//,route=>route.abort());
  const page=await context.newPage();
  for(const name of ['rules','privacy']){
    await page.goto(pathToFileURL(process.cwd()+`/research/public-coverage/pages/${name}.html`).href,{waitUntil:'domcontentloaded'});
    output[name]=await page.locator('h1').first().evaluate(heading=>{
      let container=heading.parentElement;
      while(container.parentElement&&container.tagName!=='BODY'&&!container.querySelector('h2'))container=container.parentElement;
      return [...container.querySelectorAll('h1,h2,h3,p,li')].filter(e=>!e.closest('header,footer,nav,dialog')&&!(e.tagName==='P'&&e.closest('li'))).map(e=>({tag:e.tagName.toLowerCase(),text:e.textContent.trim()})).filter(e=>e.text);
    });
    assert(output[name].length>5,`${name} should contain the recorded policy sections`);
  }
}finally{await browser.close();}
await writeFile('data/public/reference/info-pages.json',JSON.stringify(output,null,2));
console.log(Object.fromEntries(Object.entries(output).map(([k,v])=>[k,v.length])));
