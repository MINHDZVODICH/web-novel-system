import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeNovel } from './capture-novels.mjs';
test('uses each novel metadata and deduplicates source chapter previews',()=>{
 const result=normalizeNovel({id:7,slug:'real',title:'Real',medium:'novel',description:'Actual synopsis',rating:8.9,rating_count:25,chapter_count:909,latest_number:911,views:76651,status:'releasing',genres:[{slug:'fantasy',name:'Fantasy'}],tags:[{id:1,name:'Magic'}],authors:[{slug:'writer',name:'Writer',role:'author'}],chapters_head:[{number:1,title:'Opening'}],chapters_tail:[{number:1,title:'Opening'}]},'/assets/chikari-novels/7.webp','2026-11-09');
 assert.equal(result.detail.description,'Actual synopsis');assert.equal(result.book.chapters,909);assert.equal(result.book.latestChapter,911);assert.equal(result.detail.ratingCount,25);assert.equal(result.detail.chapters.length,1);assert.equal(result.detail.tags[0].name,'Magic');assert.equal(result.detail.authors[0].name,'Writer');
});
test('rejects comics and preserves missing ratings as missing',()=>{
 assert.throws(()=>normalizeNovel({id:1,slug:'comic',title:'Comic',medium:'comic'},'','now'));
 const {book,detail}=normalizeNovel({id:2,slug:'novel',title:'Novel',medium:'novel'},'','now');assert.equal(detail.sourceRating,null);assert.equal(book.chapters,null);
});
