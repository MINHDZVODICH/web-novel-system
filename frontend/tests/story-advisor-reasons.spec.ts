import {test,expect} from '@playwright/test';
import source from '../data/public/chikari/chikari-novels.json';
import {normalizeAdvisorCatalog} from '../lib/story-advisor-catalog';
import {createAdvisorDecoder,type AdvisorRecord} from '../lib/story-advisor-protocol';
const books=normalizeAdvisorCatalog(source);
for(const genre of ['horror','romance'])test(`${genre} request never falls back to the first Action genre`,()=>{
 const book=books.find(b=>b.genres[0].slug==='action'&&b.genres.some(g=>g.slug===genre))!;expect(book).toBeTruthy();
 const records:AdvisorRecord[]=[];
 const decoder=createAdvisorDecoder([book],r=>records.push(r),'en',{genres:[genre]});
 decoder.push(JSON.stringify({type:'recommendation',bookKey:book.key,evidence:[{field:'genres',value:'Action'}]})+'\n');decoder.flush();
 const result=records[0];expect(result.type).toBe('recommendation');if(result.type==='recommendation'){expect(result.reasons[0]).toBe('Genre: '+book.genres.find(g=>g.slug===genre)!.name);expect(result.reasons).not.toContain('Genre: Action');}
});
