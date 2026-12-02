import {test,expect} from '@playwright/test';
import regressions from './fixtures/story-advisor-intent-regressions.json';
import source from '../data/public/chikari/chikari-novels.json';
import {normalizeAdvisorCatalog,type AdvisorFilters} from '../lib/story-advisor-catalog';
import {parseAdvisorIntent} from '../lib/story-advisor-protocol';
import {resolveAdvisorTurn,emptyAdvisorFilters} from '../lib/story-advisor-policy';
const books=normalizeAdvisorCatalog(source);
const vocabulary={genres:books.flatMap(b=>b.genres),tags:books.flatMap(b=>b.tags),authors:books.flatMap(b=>b.authors.map(a=>a.name)),statuses:[...new Set(books.map(b=>b.status))]};
for(const item of regressions)test(`recorded real-model regression ${item.id}`,()=>{
 const expected=item.expected as {scope:string;action:string;set?:Partial<AdvisorFilters>;referenceKey?:string};
 const intent=parseAdvisorIntent(item.intent,vocabulary);
 const result=resolveAdvisorTurn(item.question,item.priorFilters as AdvisorFilters,intent,books);
 expect(result.scope).toBe(expected.scope);
 if(expected.scope==='clarify'){expect(result.needsClarification).toBe(true);return;}
 expect(result.needsClarification).toBe(false);expect(result.action).toBe(expected.action);
 if(expected.referenceKey)expect(result.referenceKey).toBe(expected.referenceKey);
 for(const [key,value] of Object.entries(expected.set||{})){
   const actual=result.filters[key as keyof AdvisorFilters];
   if(key==='author')expect(String(actual).toLowerCase()).toBe(String(value).toLowerCase());
   else expect(actual).toEqual(value);
 }
});

for (const question of [
 'Tìm tiểu thuyết nam chính có harem, mạnh sẵn và tối thiểu 1000 chương',
 'Find novels with harem, a male protagonist strong from the start and at least 1000 chapters',
]) test(`positive harem cannot become a no-harem clarification: ${question}`, () => {
 const mistaken=parseAdvisorIntent({action:'clarify',scope:'clarify',language:'en',filterPatch:{set:{excludedTags:[20]}},unresolved:['no harem'],clarificationQuestion:"The library cannot verify that a story has no harem."},vocabulary);
 const previous={...emptyAdvisorFilters(),excludedTags:[20],unresolved:['no harem']};
 const turn=resolveAdvisorTurn(question,previous,mistaken,books);
 expect(turn.needsClarification).toBe(false);
 expect(turn.action).toBe('search');expect(turn.scope).toBe('new');
 expect(turn.filters.tags).toEqual(expect.arrayContaining([20,58,1822]));
 expect(turn.filters.excludedTags).not.toContain(20);
 expect(turn.filters.minChapters).toBe(1000);
});

test('negative harem still requires clarification and unrelated unresolved criteria are retained', () => {
 const mistaken=parseAdvisorIntent({action:'clarify',scope:'clarify',language:'en',filterPatch:{set:{}},unresolved:['no harem']},vocabulary);
 for(const question of ['Tìm tiểu thuyết không có harem','Tôi không muốn có harem','Tôi không thích harem','Tôi không muốn truyện có harem',"Do not include harem"])expect(resolveAdvisorTurn(question,emptyAdvisorFilters(),mistaken,books).needsClarification).toBe(true);
 const unrelated={...mistaken,unresolved:['no harem','unknown publication year']};
 expect(resolveAdvisorTurn('Tìm tiểu thuyết có harem xuất bản năm không rõ',emptyAdvisorFilters(),unrelated,books).needsClarification).toBe(true);
});
