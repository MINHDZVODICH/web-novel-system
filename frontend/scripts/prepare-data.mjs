import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = async (p) => JSON.parse(await readFile(new URL(existsSync(new URL(p, root)) ? p : 'research/'+p, root), 'utf8'));
await mkdir(new URL('../storage/public/assets/', root), { recursive: true });
await mkdir(new URL('data/', root), { recursive: true });
await mkdir(new URL('research/', root), { recursive: true });
const observed = await read('observed-home.json');
const extras = await read('observed-extras.json');
const api = await read('api-home.json');
const metadata = new Map(api.rows.flatMap(r => r.items).map(s => [s.slug, s]));
const assets = new Map();
function asset(url) {
  if (!url) return '';
  const path = new URL(url).pathname;
  const local = '/assets/' + path.replace(/^\//, '').replaceAll('/', '-');
  assets.set(url, local);
  return local;
}
const sections = observed.sections.filter(s => s.cards.length).map(s => ({
  title: s.title, href: s.href,
  items: s.cards.map(c => {
    const slug = c.href.split('/').at(-1);
    const info = metadata.get(slug);
    return { slug, title: c.title, image: asset(c.image.replace('cover.webp','cover_400.webp')),
      type: c.type?.trim() || 'manhwa', rating: Number(c.rating) || 0, views: c.views?.trim() || '0',
      status: info?.status || '', chapters: info?.chapter_count || null, latestChapter: info?.latest_chapter || null };
  }),
}));
const lists = extras.lists.map(s => ({ title: s.title, items: s.items.map(i => {
  const text = i.text.trim().split(/\s+/);
  const creator = text.pop();
  const counts = [];
  while (text.length && /^\d[\d.,Kk]*$/.test(text.at(-1))) counts.unshift(text.pop());
  return { href: i.href, title: text.join(' '), creator, counts, images: i.images.map(im => asset(im.src.replace('cover.webp','cover_200.webp'))) };
}) }));
const chat = extras.chat.map(c => {
  const [name, message] = c.text.trim().split(' just now ');
  return {name, message, avatar:asset(c.image)};
});
asset('https://chikari.moe/_app/immutable/assets/inter-latin-wght-normal.Dx4kXJAl.woff2');
asset('https://chikari.moe/favicon.svg');
const pending = [...assets];
let completed = 0;
const failed = [];
await Promise.all(Array.from({ length: 6 }, async () => {
  while(pending.length) {
    const [url, local] = pending.shift();
    const file = new URL('../storage/public'+local, root);
    if (!existsSync(file)) {
      try {
        const response = await fetch(url);
        if(!response.ok) throw new Error(response.status+' '+url);
        await writeFile(file, Buffer.from(await response.arrayBuffer()));
      } catch(e) { failed.push(String(e)); }
    }
    completed++;
  }
}));
if(failed.length) throw new Error(failed.join('\n'));
await writeFile(new URL('data/catalog.json', root), JSON.stringify({sections,lists,chat},null,2));
await writeFile(new URL('research/asset-sources.json', root), JSON.stringify(Object.fromEntries(assets),null,2));
for(const name of ['observed-home.json','observed-extras.json','home-inventory.json','api-home.json','original-desktop.png','original-mobile.png','observed-login.json']) {
  if(existsSync(new URL(name,root))) await rename(new URL(name,root),new URL('research/'+name,root));
}
console.log(`Saved ${sections.length} catalog sections, ${lists.length} list sections and ${completed} assets.`);
