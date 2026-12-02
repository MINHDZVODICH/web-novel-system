import {test,expect} from '@playwright/test';
import snapshot from '../data/public/chikari/chikari-novels.json';

test('real novel detail renders its own source metadata and local cover',async({page})=>{
 for(const slug of ['weapons-of-mass-destruction','shadow-slave','lord-of-the-mysteries']){
  const detail=snapshot.details[('novel:'+slug) as keyof typeof snapshot.details];
  await page.goto('/novels/'+slug);
  await expect(page.getByRole('heading',{name:detail.title,exact:true})).toBeVisible();
  await expect(page.locator('.synopsis')).toHaveText(detail.description);
  for(const author of detail.authors)await expect(page.locator('.detail-metadata').getByRole('link',{name:author.name,exact:true})).toBeVisible();
  for(const tag of detail.tags)await expect(page.locator('.tag-chips').getByText(tag.name,{exact:true})).toBeVisible();
  await expect(page.locator('.detail-stats')).toContainText(String(detail.chapterCount));
  await expect(page.locator('.detail-cover')).toHaveAttribute('src',detail.image);
  expect(await page.locator('.detail-cover').evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});

test('novel home displays the captured collection and credited author links work',async({page})=>{
 await page.goto('/novels');
 const first=[...snapshot.books].sort((a,b)=>b.viewCount-a.viewCount)[0];
 await expect(page.getByRole('link',{name:new RegExp(first.title.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))}).first()).toBeVisible();
 await page.goto('/novels/weapons-of-mass-destruction');
 const author=snapshot.details['novel:weapons-of-mass-destruction'].authors[0];
 await page.locator('.detail-metadata').getByRole('link',{name:author.name,exact:true}).click();
 await expect(page.getByRole('heading',{name:'Works by '+author.name,exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:/Weapons of Mass Destruction/}).first()).toBeVisible();
});
