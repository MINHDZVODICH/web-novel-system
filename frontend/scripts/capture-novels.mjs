import {mkdir,writeFile,rename} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const root=new URL('../',import.meta.url);
export function normalizeNovel(d,image,fetchedAt){
 assert(d.medium==='novel'&&typeof d.slug==='string'&&typeof d.title==='string'&&Number.isInteger(d.id),'Invalid novel metadata');
 const book={id:d.id,slug:d.slug,title:d.title,medium:'novel',type:'novel',image,rating:d.rating??0,views:typeof d.views==='number'?(d.views>=1000?(d.views/1000).toFixed(1)+'K':String(d.views)):'—',viewCount:d.views??0,status:d.status??'',chapters:d.chapter_count??null,latestChapter:d.latest_number??null,year:d.year??null,genres:(d.genres??[]).map(g=>g.slug),updated:d.last_chapter_at??''};
 const chapters=[...new Map([...(d.chapters_head??[]),...(d.chapters_tail??[])].map(c=>[c.number,{number:c.number,title:c.title||'',created:c.created_at||''}])).values()].sort((a,b)=>a.number-b.number);
 return {book,detail:{...book,sourceUrl:'https://chikari.moe/novels/'+encodeURIComponent(d.slug),fetchedAt,sourceRating:d.rating??null,isNsfw:d.is_nsfw??false,chapterCount:d.chapter_count??0,storedChapterCount:d.stored_chapter_count??null,banner:'',description:d.description??'',authors:d.authors??[],genres:d.genres??[],tags:d.tags??[],altTitles:d.alt_titles??[],ratingCount:d.rating_count??0,chapters,reviews:[],comments:[]}};
}
async function get(url,json=true){
 for(let attempt=0;attempt<3;attempt++){
  try{const r=await fetch(url,{headers:{Accept:json?'application/json':'image/*'},signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error(`HTTP ${r.status}: ${url}`);return json?await r.json():Buffer.from(await r.arrayBuffer());}
  catch(e){if(attempt===2)throw e;await new Promise(r=>setTimeout(r,750*(attempt+1)));}
 }
}
async function capture(){
 const slugs=new Set(['weapons-of-mass-destruction','lord-of-the-mysteries','shadow-slave']);let total=0,offset=0;
 while(slugs.size<100){const d=await get(`https://chikari.moe/api/series?type=novel&sort=popular&limit=100&offset=${offset}`);assert(Array.isArray(d.items)&&d.items.length,'No more source novels');total=d.total;for(const item of d.items){assert(item.medium==='novel','Source returned comics');if(slugs.size<100)slugs.add(item.slug);}offset+=d.items.length;}
 const fetchedAt=new Date().toISOString(),raw=[],records=[];const queue=[...slugs];
 await mkdir(new URL('../storage/public/assets/chikari-novels/',root),{recursive:true});
 await Promise.all(Array.from({length:4},async()=>{while(queue.length){const slug=queue.shift();const d=await get('https://chikari.moe/api/novels/'+encodeURIComponent(slug));assert(d.slug===slug);let image='';if(d.cover_url){const u=new URL(d.cover_url);assert(u.origin==='https://cdn.chikari.moe','Unexpected cover origin');image=`/assets/chikari-novels/${d.id}.webp`;await writeFile(new URL('../storage/public'+image,root),await get(u.href,false));}raw.push(d);records.push(normalizeNovel(d,image,fetchedAt));if(records.length%10===0)console.log(`Captured ${records.length}/100 novels`);}}));
 records.sort((a,b)=>[...slugs].indexOf(a.book.slug)-[...slugs].indexOf(b.book.slug));assert.equal(records.length,100);assert.equal(new Set(records.map(x=>x.book.slug)).size,100);
 const snapshot={source:'https://chikari.moe',fetchedAt,total,books:records.map(r=>r.book),details:Object.fromEntries(records.map(r=>['novel:'+r.book.slug,r.detail]))};
 await mkdir(new URL('research/chikari-novels/',root),{recursive:true});
 await writeFile(new URL('research/chikari-novels/raw.json',root),JSON.stringify({source:snapshot.source,fetchedAt,novels:raw},null,2));
 await mkdir(new URL('data/public/chikari/',root),{recursive:true});
 const target=new URL('data/public/chikari/chikari-novels.json',root);await writeFile(new URL(target.href+'.tmp'),JSON.stringify(snapshot,null,2));await rename(new URL(target.href+'.tmp'),target);
 console.log(`Saved 100 real novels, full source metadata and local covers (${fetchedAt}).`);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)capture().catch(e=>{console.error(e.message);process.exitCode=1;});
