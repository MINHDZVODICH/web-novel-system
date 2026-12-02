import {test,expect} from '@playwright/test';
import matrix from './fixtures/story-advisor-100.json';
import {resolveAdvisorTurn,advisorErrorMessage} from '../lib/story-advisor-policy';
import type {AdvisorFilters} from '../lib/story-advisor-catalog';
import type {AdvisorIntent} from '../lib/story-advisor-protocol';

test('matrix has exactly 100 unique scenarios and ten categories',()=>{
 expect(matrix.cases).toHaveLength(100);expect(new Set(matrix.cases.map(c=>c.id)).size).toBe(100);expect(new Set(matrix.cases.map(c=>c.category)).size).toBe(10);
});
for(const item of matrix.cases)test(`${item.id} ${item.category}: ${item.question}`,()=>{
 const expected=item.expected as {scope:'new'|'refine'|'clarify';action:AdvisorIntent['action'];set?:Partial<AdvisorFilters>;remove?: (keyof AdvisorFilters)[];referenceKey?:string;fault?:string};
 const previous=structuredClone(item.priorFilters) as AdvisorFilters;
 const before=JSON.stringify(previous);
 if(expected.fault){
   const errors:{[k:string]:string}={'connection':'Cannot connect','timeout':'TimeoutError','invalid-json':'Invalid advisor intent JSON','transcript':'Incomplete advisor transcript','stream':'Stream disconnected','cancel':'aborted','storage':'QuotaExceededError','empty-catalog':'No catalog','duplicate-submit':'already running','engine-forgotten':'Cannot connect'};
   const message=advisorErrorMessage(new Error(errors[expected.fault]));expect(message).toContain('retry');expect(message).not.toContain('OpenCode');return;
 }
 const intent:AdvisorIntent={action:expected.action,scope:expected.scope,language:'en',filterPatch:{set:expected.set,remove:expected.remove},referenceKey:expected.referenceKey,unresolved:[]};
 const result=resolveAdvisorTurn(item.question,previous,intent);
 expect(result.scope).toBe(expected.scope);expect(JSON.stringify(previous)).toBe(before);
 if(expected.scope==='clarify'){expect(result.needsClarification).toBe(true);expect(result.filters).toEqual(previous);return;}
 const conflict=expected.scope==='refine'&&expected.set?.maxChapters!==undefined&&previous.minChapters!==undefined&&previous.minChapters>expected.set.maxChapters;
 if(conflict){expect(result.needsClarification).toBe(true);expect(result.filters).toEqual(previous);return;}
 expect(result.needsClarification).toBe(false);
 for(const [field,value] of Object.entries(expected.set||{})){
   if(field==='genres'&&expected.scope==='refine'&&/add|thêm/i.test(item.question))expect(result.filters.genres).toEqual(expect.arrayContaining([...previous.genres,...value as string[]]));
   else expect(result.filters[field as keyof AdvisorFilters]).toEqual(value);
 }
 if(expected.scope==='new'){if(!expected.set?.status)expect(result.filters.status).toBeUndefined();if(expected.set?.minChapters===undefined)expect(result.filters.minChapters).toBeUndefined();expect(result.filters.tags).toEqual(expected.set?.tags||[]);}
});

test('standalone topic overrides a model that wrongly requests inheritance',()=>{
 const old=matrix.cases[0].priorFilters as AdvisorFilters;
 const result=resolveAdvisorTurn('Romance fantasy?',old,{action:'search',scope:'refine',language:'en',unresolved:[],filterPatch:{set:{genres:['romance','fantasy']}}});
 expect(result.scope).toBe('new');expect(result.filters.status).toBeUndefined();expect(result.filters.minChapters).toBeUndefined();
});
