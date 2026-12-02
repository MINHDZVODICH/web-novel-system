import {build} from 'esbuild';
import {mkdir,cp} from 'node:fs/promises';
await build({entryPoints:['lambdas/image-verifier/handler.ts'],outfile:'dist-verifier/index.js',bundle:true,platform:'node',target:'node22',format:'cjs',external:['sharp']});
await mkdir('dist-verifier/node_modules',{recursive:true});
await cp('node_modules/sharp','dist-verifier/node_modules/sharp',{recursive:true});
await cp('node_modules/@img','dist-verifier/node_modules/@img',{recursive:true});
for(const dependency of ['detect-libc','semver'])await cp('node_modules/'+dependency,'dist-verifier/node_modules/'+dependency,{recursive:true});
console.log('Verifier built for the current platform. Build/package inside Lambda Linux x64 before deployment.');
