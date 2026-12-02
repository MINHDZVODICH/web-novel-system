import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';

const root=new URL('../',import.meta.url),research=new URL('research/public-coverage/',root);
const manifest=JSON.parse(await readFile(new URL('api-manifest.json',research),'utf8'));
const inputs=[];
for(const r of manifest.records)if(r.file)inputs.push({url:new URL(r.url),data:JSON.parse(await readFile(new URL(r.file,research),'utf8'))});
const get=(path,test=()=>true)=>inputs.find(r=>r.url.pathname===path&&test(r.url.searchParams))?.data;
const assets=new Map(),series=new Map(),people=new Map(),lists=new Map();
function image(url,cover=false){
  if(typeof url!=='string'||!url.startsWith('https://cdn.chikari.moe/'))return '';
  if(cover)url=url.replace(/cover(?:_\d+)?\.webp$/,'cover_400.webp');
  const path='/assets/public/'+new URL(url).pathname.replaceAll('/','-').replace(/^-/,'');
  assets.set(url,path);return path;
}
function user(u){
  if(!u?.username)return null;
  const previous=people.get(u.username);
  const result={username:u.username,avatar:image(u.avatar_url)||previous?.avatar||'',color:u.name_style?.color||u.username_color||previous?.color||'#d5deeb',colors:u.name_style?.colors??previous?.colors??[],angle:u.name_style?.angle??previous?.angle??90,font:u.name_style?.font_css||previous?.font||'',reputation:u.reputation??previous?.reputation??0,followers:u.follower_count??null,following:u.following_count??null,secondsRead:u.seconds_read??previous?.secondsRead??null,badges:(u.badges??[]).map(b=>({label:b.label,group:b.group,icon:b.icon}))};
  people.set(result.username,previous?{...previous,...result,followers:result.followers??previous.followers,following:result.following??previous.following,badges:result.badges.length?result.badges:previous.badges}:result);
  return result;
}
function book(s,medium){
  if(!s?.slug||!s.title)return null;
  const type=s.type||((medium==='novel')?'novel':'manhwa'),kind=type==='novel'?'novel':'comic';
  const result={id:s.id??0,slug:s.slug,title:s.title,medium:kind,image:image(s.cover_url,true),type,rating:Number(s.rating??0),views:typeof s.views==='number'?(s.views>=1000?(s.views/1000).toFixed(1)+'K':String(s.views)):'0',viewCount:s.views??0,status:s.status||'',chapters:s.chapter_count??null,latestChapter:s.latest_chapter??s.latest_number??null,year:s.year??null,genres:(s.genres??[]).map(g=>typeof g==='string'?g:g.slug),updated:s.last_chapter_at||''};
  const key=kind+':'+s.slug;series.set(key,{...series.get(key),...result});return result;
}
function rich(node){
  if(!node||typeof node!=='object')return null;
  const result={type:node.type||'text'};
  if(typeof node.text==='string')result.text=node.text;
  if(Array.isArray(node.content))result.content=node.content.map(rich).filter(Boolean);
  if(Array.isArray(node.marks))result.marks=node.marks.filter(m=>['bold','italic','strike','code','link','spoiler'].includes(m.type)).map(m=>({type:m.type,...(m.type==='link'?{attrs:{href:typeof m.attrs?.href==='string'?m.attrs.href:''}}:{})}));
  if(node.attrs){result.attrs={};for(const k of ['label','id','level','alt','src','href'])if(node.attrs[k]!=null)result.attrs[k]=node.attrs[k];if(result.attrs.src)result.attrs.src=image(result.attrs.src);}
  return result;
}
function comment(c){
  return {id:c.id,author:user(c.author),body:c.body||'',doc:rich(c.body_json),title:c.title||'',score:c.score??0,replyCount:c.reply_count??0,commentCount:c.comment_count??0,rating:c.rating??c.review_rating??null,created:c.created_at||'',kind:c.kind||'',board:c.board_slug||'',boardName:c.board_name||'',seriesTitle:c.series_title||'',image:image(c.image_url),replies:(c.replies??[]).map(comment)};
}
function list(l){
  if(!l?.id)return null;
  const previous=lists.get(l.id);
  const item={id:l.id,slug:l.slug||String(l.id),href:'/lists/'+l.id+(l.slug?'-'+l.slug:''),title:l.title||'Reading list',description:l.description||previous?.description||'',creator:l.owner?.username||l.username||'',owner:user(l.owner),images:(l.cover_urls??[]).slice(0,4).map(url=>image(url,true)),views:l.view_count??previous?.views??0,likes:l.like_count??previous?.likes??0,saves:l.save_count??previous?.saves??0,count:l.item_count??0,comments:l.comment_count??previous?.comments??0,created:l.created_at||previous?.created||'',genres:(l.genres??[]).map(g=>({name:g.name,slug:g.slug,count:g.count??0})),items:(l.items??[]).map(s=>book(s,s.type==='novel'?'novel':'comic')).filter(Boolean)};
  const old=lists.get(item.id);lists.set(item.id,{...old,...item,items:item.items.length?item.items:(old?.items??[]),genres:item.genres.length?item.genres:(old?.genres??[])});return item;
}
const sorts={},novelSorts={};
for(const row of inputs){
  const p=row.url.pathname,d=row.data;
  if(p==='/api/series'&&Array.isArray(d.items)){d.items.forEach(s=>book(s));if(!row.url.searchParams.has('q'))sorts[row.url.searchParams.get('sort')||'popular']=d.items.map(s=>s.slug);}
  if(p==='/api/novels'&&Array.isArray(d.items)){d.items.forEach(s=>book(s,'novel'));novelSorts[row.url.searchParams.get('sort')||'popular']=d.items.map(s=>s.slug);}
  if(p==='/api/home'||p==='/api/novels/home')for(const r of d.rows??[])for(const s of r.items??[])book(s,p.includes('novels')?'novel':'comic');
  if(p.includes('/most-bookmarked')&&Array.isArray(d))d.forEach(s=>book(s,p.includes('novels')?'novel':'comic'));
  if(p==='/api/lists' || p.includes('/saved-lists'))(d.items??[]).forEach(list);
  if(p==='/api/lists/home')for(const group of Object.values(d))if(Array.isArray(group))group.forEach(list);
  if(/^\/api\/lists\/\d+$/.test(p))list(d);
  if(p==='/api/leaderboard'&&Array.isArray(d))d.forEach(user);
  if(/^\/api\/users\/.+\/(followers|following|friends)$/.test(p))(d.items??[]).forEach(user);
  if(p==='/api/authors/ji-hun-jeong')(d.items??[]).forEach(s=>book(s));
}
function review(row){const full=get('/api/reviews/'+row.id);if(!full)return comment(row);return {...comment(full),comments:(get('/api/reviews/'+row.id+'/comments')?.comments??[]).map(comment)};}
const details={};
for(const [medium,slug] of [['comic','the-boxer'],['novel','lord-of-the-mysteries']]){
  const base=medium==='novel'?'/api/novels/':'/api/series/',d=get(base+slug);
  if(!d)continue;
  const item=book(d,medium),chapters=(medium==='comic'?JSON.parse(await readFile(new URL('data/the-boxer-chapters.json',root),'utf8')).items:[...(d.chapters_head??[]),...(d.chapters_tail??[])]);
  details[medium+':'+slug]={...item,chapterCount:d.chapter_count??0,banner:image(d.banner_url),description:d.description||'',year:d.year,authors:d.authors??[],tags:(d.tags??[]).slice(0,60),genres:d.genres??[],altTitles:d.alt_titles??[],ratingCount:d.rating_count??0,chapters:[...new Map(chapters.map(c=>[c.number,{number:c.number,title:c.title||'Chapter '+c.number,created:c.created_at||''}])).values()].sort((a,b)=>b.number-a.number),reviews:(get(base+slug+'/reviews')?.reviews??[]).map(review),comments:(get(base+slug+'/comments')?.comments??[]).map(comment)};
}
const leaderboard={};
for(const metric of ['rep','followers','time'])leaderboard[metric]=(get('/api/leaderboard',p=>p.get('metric')===metric)??[]).map(user);
const p=get('/api/users/SEVEN'),profile=p?{...user(p),banner:image(p.banner_url),bio:p.bio||'',bioDoc:rich(p.bio_json),joined:p.date_joined,followers:p.follower_count,following:p.following_count,views:p.view_count,stats:get('/api/users/SEVEN/stats'),history:get('/api/users/SEVEN/rep-history')??[]}:null;
const connections={};
for(const kind of ['followers','following','friends'])connections[kind]=(get('/api/users/SEVEN/'+kind)?.items??[]).map(user);
const userListIds=(get('/api/lists',p=>p.get('owner')==='SEVEN')?.items??[]).map(l=>l.id);
const userSavedIds=(get('/api/users/SEVEN/saved-lists')?.items??[]).map(l=>l.id);
const listOrders={};
for(const sort of ['popular','latest'])listOrders[sort]=(get('/api/lists',p=>p.get('sort')===sort&&!p.has('owner'))?.items??[]).map(l=>l.id);
const readers={};
const previewText=[
  'The room was quiet when he opened the notebook. A few lines of ink, a folded map, and the light from the window were all he had to guide him.',
  'The quiet room slowly took shape around him. Outside the window, the last light of evening rested on the rooftops, and the city was beginning to settle into its familiar rhythm.',
  'He paused at the desk and listened. Somewhere beyond the closed door, a clock marked the passing seconds. The sound was ordinary, but it gave him something steady to hold on to.',
  'There was a notebook on the table. He turned a page, ran his fingers along its edge, and tried to decide what to do next. The answer would have to wait until morning.',
  'For now, there was only the room, the fading light, and the sense that a new story was about to begin.',
  'Beyond the glass, a narrow street curved away between the old houses. Lamps appeared one by one along its edges. He watched their reflections move across the window and wondered how far the road would take him.',
  'He had spent the afternoon looking for a familiar name. Now, with the notebook open before him, the question seemed less urgent. There would be time to ask the right people, to study the map, and to make a careful choice.',
  'A soft knock sounded at the door. He closed the cover and stood up, leaving the map where the morning light would find it. Whatever waited outside, he would meet it with a clearer mind.',
  'The hallway was cooler than the room. He followed the sound of voices toward the stairs, counting each step without thinking. At the landing, someone had placed a small pot of flowers beside the railing.',
  'For a moment he stopped to look at them. Their ordinary shape and color made the unfamiliar house feel a little more welcoming. He took a breath, turned the corner, and continued downstairs.',
];
for(const chapter of [1,2]){
  const c=get('/api/series/the-boxer/chapters/'+chapter);
  if(c)readers['comic:the-boxer:'+chapter]={medium:'comic',slug:'the-boxer',seriesTitle:c.series_title,title:c.title,number:c.number,prev:c.prev_number,next:chapter===1?2:null,latest:c.latest_number,pages:(c.pages??[]).slice(0,12).map(url=>image(url)),pageCount:c.pages?.length??0,preview:true,comments:(get('/api/series/the-boxer/chapters/1/comments')?.comments??[]).map(comment)};
  const n=get('/api/novels/lord-of-the-mysteries/chapters/'+chapter+'/read');
  if(n)readers['novel:lord-of-the-mysteries:'+chapter]={medium:'novel',slug:n.novel_slug,seriesTitle:n.novel_title,title:n.title,number:n.number,prev:n.prev_number,next:chapter===1?2:null,latest:n.latest_number,pages:[],pageCount:0,preview:true,paragraphs:previewText,comments:(get('/api/novels/lord-of-the-mysteries/chapters/1/comments')?.comments??[]).map(comment)};
}
await mkdir(new URL('data/public/reference/',root),{recursive:true});await mkdir(new URL('../storage/public/assets/public/',root),{recursive:true});
const output={
  catalog:{series:[...series.values()],sorts,novelSorts,genres:get('/api/genres')??[],novelGenres:get('/api/novels/genres')??[],tags:(get('/api/tags')??[]).slice(0,300),novelHome:get('/api/novels/home')?.rows.map(r=>({slug:r.slug,items:r.items.map(s=>s.slug)}))??[],author:get('/api/authors/ji-hun-jeong')?{slug:'ji-hun-jeong',name:'Ji-Hun Jeong',items:get('/api/authors/ji-hun-jeong').items.map(s=>s.slug)}:null},
  details,
  lists:{items:[...lists.values()],orders:listOrders,userListIds,userSavedIds},
  people:{users:[...people.values()],leaderboard,profile,connections},readers,
};
for(const [name,value]of Object.entries(output))await writeFile(new URL('data/public/reference/'+name+'.json',root),JSON.stringify(value,null,2));
assert(series.size>100);assert(Object.keys(readers).length===4);
const queue=[...assets],failures=[];
await Promise.all(Array.from({length:8},async()=>{while(queue.length){const [url,path]=queue.shift(),dest=new URL('../storage/public'+path,root);if(existsSync(dest))continue;try{const response=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!response.ok)throw new Error('HTTP '+response.status);const bytes=Buffer.from(await response.arrayBuffer());await writeFile(dest,bytes);}catch(error){failures.push({url,path,error:String(error)});}}}));
await writeFile(new URL('research/public-ui-asset-sources.json',root),JSON.stringify({generated_at:new Date().toISOString(),assets:Object.fromEntries(assets),failures},null,2));
console.log(JSON.stringify({series:series.size,users:people.size,lists:lists.size,readerSamples:Object.keys(readers).length,assets:assets.size,failed:failures.length}));
if(failures.length)console.log(JSON.stringify(failures));
