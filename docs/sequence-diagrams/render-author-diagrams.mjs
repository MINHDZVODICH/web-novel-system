import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const diagrams = dirname(fileURLToPath(import.meta.url));
const root = resolve(diagrams, '../..');
const cli = join(root, 'backend/node_modules/@mermaid-js/mermaid-cli/src/cli.js');
const temp = mkdtempSync(join(tmpdir(), 'uc3-diagrams-'));
const browserConfig = join(temp, 'browser.json');
const mermaidConfig = join(temp, 'mermaid.json');
writeFileSync(browserConfig, JSON.stringify({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || '/opt/microsoft/msedge/msedge', args: ['--no-sandbox'] }));
writeFileSync(mermaidConfig, JSON.stringify({ theme: 'neutral', sequence: { wrap: true, actorMargin: 70, messageMargin: 42, noteMargin: 12 } }));
let count = 0;
try {
  for (const uc of ['3.1', '3.2', '3.3', '3.4', '3.5', '14.2']) {
    const folder = join(diagrams, 'uc-' + uc);
    const sources = readdirSync(folder).filter(n => n.endsWith('.mmd')).sort();
    const embedded = [...readFileSync(join(folder, 'README.md'), 'utf8').matchAll(/```mermaid\n([\s\S]*?)\n```/g)].map(m => m[1].trim());
    if (embedded.length !== sources.length) throw new Error('README/source count mismatch: ' + uc);
    for (const [i, name] of sources.entries()) {
      const input = join(folder, name);
      if (embedded[i] !== readFileSync(input, 'utf8').trim()) throw new Error('README/source mismatch: ' + input);
      const output = input.replace(/\.mmd$/, '.svg');
      execFileSync(process.execPath, [cli, '-i', input, '-o', output, '-p', browserConfig, '-c', mermaidConfig, '-b', 'white'], { stdio: 'inherit' });
      writeFileSync(output, readFileSync(output, 'utf8').replace(/(<svg\b[^>]*>)/, '$1<rect width="100%" height="100%" fill="white"/>'));
      count++;
    }
  }
  process.stdout.write(`Rendered ${count} author diagrams; all README embeds match sources.\n`);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
