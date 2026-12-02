import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import { Pool } from 'pg';

async function main() {
const root = resolve(__dirname, '../../storage/import/sources');
const dryRun = process.argv.includes('--dry-run');
async function files(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(entries.map(e => e.isDirectory() ? files(resolve(dir,e.name)) : Promise.resolve(e.name.endsWith('.json') ? [resolve(dir,e.name)] : [])));
  return nested.flat();
}
const sources = [];
for (const file of await files(root)) {
  if (/demo-(account|admin)\.json$/.test(file)) continue;
  const raw = await readFile(file,'utf8');
  sources.push({ name: relative(root,file).replaceAll('\\','/'), checksum: createHash('sha256').update(raw).digest('hex'), payload: JSON.parse(raw) });
}
const source = sources.find(s=>s.name==='public/catalog.json');
if (!source || !Array.isArray(source.payload.series)) throw new Error('Missing public catalog');
const keys = new Set<string>();
const works = source.payload.series.map((work: Record<string,unknown>) => {
  if (!['novel','comic'].includes(String(work.medium)) || typeof work.slug!=='string' || typeof work.title!=='string' || !work.title.trim()) throw new Error('Invalid catalog entry');
  const key = `${work.medium}:${work.slug}`;
  if(keys.has(key)) throw new Error(`Duplicate source key: ${key}`); keys.add(key);
  const hash=createHash('sha256').update('novelverse-import:'+key).digest('hex');
  const id=`${hash.slice(0,8)}-${hash.slice(8,12)}-5${hash.slice(13,16)}-a${hash.slice(17,20)}-${hash.slice(20,32)}`;
  return {id,key,work};
});
console.log(JSON.stringify({dryRun,sources:sources.length,works:works.length,credentialsImported:false}));
if (!dryRun) {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const pool=new Pool({connectionString:process.env.DATABASE_URL});
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(await readFile(resolve(__dirname,'../prisma/import-baseline.sql'),'utf8'));
    for(const s of sources) await client.query('INSERT INTO import_sources(name,checksum,payload) VALUES($1,$2,$3) ON CONFLICT(name) DO NOTHING',[s.name,s.checksum,s.payload]);
    for(const {id,key,work} of works) await client.query('INSERT INTO catalog_works(id,source_key,slug,medium,title,metadata) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(source_key) DO NOTHING',[id,key,work.slug,work.medium,work.title,work]);
    await client.query('COMMIT');
    console.log('Import committed. Existing rows were preserved.');
  } catch(error) { await client.query('ROLLBACK'); throw error; }
  finally {client.release();await pool.end();}
}

}
void main().catch(error => { console.error(error instanceof Error ? error.message : "Import failed"); process.exitCode=1; });
