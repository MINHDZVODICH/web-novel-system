import {readFile,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const catalog=JSON.parse(await readFile(new URL('data/catalog.json',root),'utf8'));
const sources=JSON.parse(await readFile(new URL('research/asset-sources.json',root),'utf8'));
const periods={};
for(const [title,path] of [['Trending','/api/series?sort=trending'],['Most Bookmarked','/api/home/most-bookmarked?']]) {
  periods[title]={};
  for(const period of ['day','week','month']) {
    const url='https://chikari.moe'+path+'&period='+period+'&limit=12&type=manga&type=manhwa&type=manhua';
    const response=await fetch(url);
    if(!response.ok) throw new Error(`${response.status} ${url}`);
    const body=await response.json();
    await writeFile(new URL(`research/${title.replaceAll(' ','-').toLowerCase()}-${period}.json`,root),JSON.stringify(body,null,2));
    const items=Array.isArray(body)?body:(body.items??body.results);
    if(!Array.isArray(items)) throw new Error('Unexpected period payload '+url);
    periods[title][period]=await Promise.all(items.map(async entry=>{
      const s=entry.series??entry;
      const src=s.cover_url.replace('cover.webp','cover_400.webp');
      const local='/assets/'+new URL(src).pathname.slice(1).replaceAll('/','-');
      sources[src]=local;
      const file=new URL('../storage/public'+local,root);
      if(!existsSync(file)){const image=await fetch(src);if(!image.ok)throw new Error(src);await writeFile(file,Buffer.from(await image.arrayBuffer()));}
      return {slug:s.slug,title:s.title,image:local,type:s.type,rating:s.rating??0,views:s.views>=1000?(s.views/1000).toFixed(1)+'K':String(s.views??0),status:s.status??'',chapters:s.chapter_count??null,latestChapter:s.latest_chapter??null};
    }));
  }
}
await writeFile(new URL('data/periods.json',root),JSON.stringify(periods,null,2));
await writeFile(new URL('research/asset-sources.json',root),JSON.stringify(sources,null,2));
const detailResponse=await fetch('https://chikari.moe/api/series/the-boxer');
if(!detailResponse.ok)throw new Error('Detail request failed');
const detail=await detailResponse.json();
await writeFile(new URL('data/the-boxer.json',root),JSON.stringify(detail,null,2));
const banner=await fetch(detail.banner_url);
if(!banner.ok)throw new Error('Banner request failed');
await writeFile(new URL('../storage/public/assets/the-boxer-banner.webp',root),Buffer.from(await banner.arrayBuffer()));
sources[detail.banner_url]='/assets/the-boxer-banner.webp';
await writeFile(new URL('research/asset-sources.json',root),JSON.stringify(sources,null,2));
const chapters=await fetch('https://chikari.moe/api/series/the-boxer/chapters?limit=200&order=desc');
if(!chapters.ok)throw new Error('Chapters request failed');
await writeFile(new URL('data/the-boxer-chapters.json',root),JSON.stringify(await chapters.json(),null,2));
console.log('Captured day/week/month rankings for both shelves and The Boxer detail.');
