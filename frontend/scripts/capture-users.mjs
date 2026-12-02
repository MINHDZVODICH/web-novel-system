import {mkdir,writeFile,rename} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root=new URL('../',import.meta.url);
async function get(path){
 for(let attempt=0;attempt<3;attempt++)try{const r=await fetch('https://chikari.moe'+path,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error(`HTTP ${r.status}: ${path}`);return await r.json();}catch(e){if(attempt===2)throw e;await new Promise(r=>setTimeout(r,750*(attempt+1)));}
}
const list=await get('/api/leaderboard?metric=rep&limit=100');
assert(Array.isArray(list));
const usernames=[...new Set(list.map(u=>u.username))].slice(0,100);assert.equal(usernames.length,100);
// Public profile fields only; never retain credentials or private account fields.
const fields=['username','avatar_url','banner_url','username_color','name_style','avatar_style','reputation','follower_count','following_count','seconds_read','badges','bio','bio_json','date_joined','view_count'];
const users=[];const queue=[...usernames];
await Promise.all(Array.from({length:4},async()=>{while(queue.length){const username=queue.shift();const profile=await get('/api/users/'+encodeURIComponent(username));assert.equal(profile.username,username);const merged={...list.find(u=>u.username===username),...profile};users.push({...Object.fromEntries(fields.filter(k=>k in merged).map(k=>[k,merged[k]])),sourceUrl:'https://chikari.moe/u/'+encodeURIComponent(username)});if(users.length%20===0)console.log(`Captured ${users.length}/100 users`);}}));
users.sort((a,b)=>usernames.indexOf(a.username)-usernames.indexOf(b.username));assert.equal(users.length,100);
const snapshot={source:'https://chikari.moe',selection:'100 public users from reputation leaderboard (not a random sample)',sourceEndpoint:'/api/leaderboard?metric=rep&limit=100',fetchedAt:new Date().toISOString(),count:users.length,users};
await mkdir(new URL('data/public/chikari/',root),{recursive:true});
const target=new URL('data/public/chikari/chikari-users.json',root);await writeFile(new URL(target.href+'.tmp'),JSON.stringify(snapshot,null,2));await rename(new URL(target.href+'.tmp'),target);
console.log('Saved data/public/chikari/chikari-users.json');
