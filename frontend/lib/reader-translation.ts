export const languages = [['vi','Vietnamese'],['en','English'],['zh-CN','Chinese (Simplified)'],['ja','Japanese'],['ko','Korean']] as const;

/** Decode complete NDJSON records, never exposing an unfinished paragraph. */
export function createParagraphDecoder(source: string[], onParagraph: (id:number,text:string)=>void) {
 let buffer='';const translated=new Map<number,string>();
 function line(value:string){
  if(!value.trim() || /^\s*```(?:json|jsonl|ndjson)?\s*$/.test(value))return;
  const record:unknown=JSON.parse(value);
  if(!record || typeof record!=='object')throw Error('Invalid translation record.');
  const {id,text}=record as {id:unknown;text:unknown};
  if(typeof id!=='number'||!Number.isInteger(id)||id<0||id>=source.length||typeof text!=='string'||(!text.trim()&&source[id].trim()))throw Error('Invalid translation paragraph.');
  if(translated.has(id))throw Error('Duplicate translation paragraph.');
  translated.set(id,text);onParagraph(id,text);
 }
 return {
  push(delta:string){buffer+=delta;let newline;while((newline=buffer.indexOf('\n'))>=0){const complete=buffer.slice(0,newline);buffer=buffer.slice(newline+1);line(complete);}},
  endBlock(){if(buffer.trim())line(buffer);buffer='';},
  finish(){this.endBlock();if(translated.size!==source.length)throw Error('Incomplete chapter translation.');return source.map((_,id)=>translated.get(id)!);},
 };
}
