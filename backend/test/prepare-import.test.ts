import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareImport } from '../scripts/prepare-import';
test('offline preparation excludes credentials, preserves sources and is repeatable',async()=>{
 const temp=await mkdtemp(join(tmpdir(),'novelverse-import-'));
 try {
  const source=join(temp,'source'),out=join(temp,'out');await mkdir(source);
  await writeFile(join(source,'catalog.json'),JSON.stringify({series:[]}));
  await writeFile(join(source,'demo-admin.json'),JSON.stringify({passwordDigest:'secret'}));
  const first=await prepareImport(source,out);const second=await prepareImport(source,out);
  assert.deepEqual(first,second);assert.equal(first.files.length,1);
  assert.equal(await readFile(join(out,'sources/catalog.json'),'utf8'),await readFile(join(source,'catalog.json'),'utf8'));
  await writeFile(join(source,'catalog.json'),'{broken');
  await assert.rejects(prepareImport(source,out));
  assert.equal(await readFile(join(out,'sources/catalog.json'),'utf8'),'{"series":[]}');
 } finally {await rm(temp,{recursive:true,force:true});}
});
