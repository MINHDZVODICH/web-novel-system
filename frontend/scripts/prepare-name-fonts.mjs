import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url);
const records=[];const css=[];
await mkdir(new URL('../storage/public/assets/name-fonts/',root),{recursive:true});
for(const [family,weight,folder]of [
  ['UnifrakturCook',700,'unifrakturcook'],['Caveat',600,'caveat'],['Cinzel',600,'cinzel'],['Lora',400,'lora'],
  ['JetBrains Mono',400,'jetbrainsmono'],['Space Grotesk',600,'spacegrotesk'],['Baloo 2',800,'baloo2'],
  ['Zilla Slab',600,'zillaslab'],['Bebas Neue',400,'bebasneue'],['Orbitron',600,'orbitron'],
  ['Dancing Script',600,'dancingscript'],['Pacifico',400,'pacifico'],['Permanent Marker',400,'permanentmarker'],
  ['Bangers',400,'bangers'],['Press Start 2P',400,'pressstart2p']
]){
  const response=await fetch(`https://fonts.googleapis.com/css2?family=${family}:wght@${weight}&display=swap`,{headers:{'User-Agent':'Mozilla/5.0 Chrome/130.0.0.0 Safari/537.36'}});
  if(!response.ok)throw new Error('Font CSS '+response.status);
  const source=await response.text();const url=[...source.matchAll(/url\((https:[^)]+)\)/g)].at(-1)?.[1];
  if(!url)throw new Error('No font URL for '+family);
  const file=`/assets/name-fonts/${folder}.woff2`,font=await fetch(url);if(!font.ok)throw new Error('Font bytes unavailable');
  const bytes=Buffer.from(await font.arrayBuffer());await writeFile(new URL('../storage/public'+file,root),bytes);
  const licence=folder==='permanentmarker'?`apache/${folder}/LICENSE.txt`:`ofl/${folder}/OFL.txt`;
  const license=await fetch(`https://raw.githubusercontent.com/google/fonts/main/${licence}`);if(!license.ok)throw new Error('Font license unavailable for '+family);
  await writeFile(new URL(`../storage/public/assets/name-fonts/${folder}-${folder==='permanentmarker'?'LICENSE':'OFL'}.txt`,root),await license.text());
  css.push(`@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};font-display:swap;src:url('${file}') format('woff2')}`);
  records.push({family,url,file,sha256:createHash('sha256').update(bytes).digest('hex')});
}
const dyslexic=await readFile(new URL('research/public-coverage/assets/chikari.moe/_app/immutable/assets/opendyslexic-latin-400-normal.nUhe5EwG.woff2',root));
await writeFile(new URL('../storage/public/assets/name-fonts/opendyslexic.woff2',root),dyslexic);
const dyslexicLicense=await fetch('https://raw.githubusercontent.com/antijingoist/opendyslexic/master/OFL.txt');
if(!dyslexicLicense.ok)throw new Error('OpenDyslexic license unavailable');
await writeFile(new URL('../storage/public/assets/name-fonts/opendyslexic-OFL.txt',root),await dyslexicLicense.text());
css.push("@font-face{font-family:'OpenDyslexic';font-style:normal;font-weight:400;font-display:swap;src:url('/assets/name-fonts/opendyslexic.woff2') format('woff2')}");
records.push({family:'OpenDyslexic',source:'captured frontend asset',file:'/assets/name-fonts/opendyslexic.woff2',sha256:createHash('sha256').update(dyslexic).digest('hex')});
await writeFile(new URL('app/name-fonts.css',root),css.join('\n')+'\n');
await writeFile(new URL('research/public-ui-font-sources.json',root),JSON.stringify(records,null,2));
console.log('Saved name fonts and OFL licenses.');
