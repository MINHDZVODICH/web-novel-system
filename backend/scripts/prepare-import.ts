import { createHash } from 'node:crypto';
import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, relative, join } from 'node:path';

type SourceFile = { path: string; sha256: string; bytes: number };
export async function prepareImport(sourceRoot: string, outputRoot: string) {
  const source=resolve(sourceRoot),output=resolve(outputRoot);
  if (source===output || output.startsWith(source+'/') || output.startsWith(source+'\\')) throw new Error('Output must be outside the input directory');
  const files: { entry: SourceFile; content: Buffer }[]=[];
  async function visit(dir: string) {
    for(const item of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))) {
      const file=join(dir,item.name);
      if(item.isSymbolicLink()) throw new Error('Import sources must not contain symbolic links');
      if(item.isDirectory()) {await visit(file);continue;}
      if(!item.name.endsWith('.json') || /^demo-(account|admin)\.json$/.test(item.name)) continue;
      const content=await readFile(file);const value:unknown=JSON.parse(content.toString('utf8').replace(/^\uFEFF/,''));
      function check(v:unknown):void {
        if(!v||typeof v!=='object')return;
        for(const [key,nested] of Object.entries(v)) {
          if(/^(password|passwordDigest|passwordHash|accessToken|refreshToken)$/i.test(key))throw new Error(`Credential field found in ${relative(source,file)}`);
          check(nested);
        }
      }
      check(value);
      files.push({entry:{path:relative(source,file).replaceAll('\\','/'),sha256:createHash('sha256').update(content).digest('hex'),bytes:content.length},content});
    }
  }
  await visit(source);
  // Validate all input before touching the previous prepared output.
  for(const {entry,content} of files) {
    const path=join(output,'sources',entry.path);await mkdir(resolve(path,'..'),{recursive:true});await writeFile(path,content);
  }
  const manifest={formatVersion:1,credentialsIncluded:false,files:files.map(f=>f.entry)};
  await mkdir(join(output,'manifests'),{recursive:true});
  await writeFile(join(output,'manifests','sources.json'),JSON.stringify(manifest,null,2)+'\n');
  return manifest;
}
if(require.main===module) {
  void prepareImport(resolve(__dirname,'../../frontend/data'),resolve(__dirname,'../../storage/import')).then(manifest=>console.log(JSON.stringify({files:manifest.files.length,databaseConnected:false}))).catch(error=>{console.error(error instanceof Error?error.message:'Preparation failed');process.exitCode=1;});
}
