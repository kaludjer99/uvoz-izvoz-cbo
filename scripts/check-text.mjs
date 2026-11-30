// Proverava da se znak U+2014 (duga crta) ne pojavljuje nigde u projektu (osim u reference/ i node_modules/).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SKIP = new Set(['node_modules', '.git', '.wrangler', 'reference', 'test-results', 'playwright-report']);
const EXT = /\.(ts|js|mjs|html|css|md|sql|json|toml|txt|example)$/;
const BAD = String.fromCharCode(0x2014);
const found = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    if (SKIP.has(f)) continue;
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (EXT.test(f) || f.startsWith('.dev.vars')) {
      readFileSync(p, 'utf8').split('\n').forEach((l, i) => { if (l.includes(BAD)) found.push(`${p}:${i + 1}`); });
    }
  }
})('.');
if (found.length) { console.error('Pronađena duga crta (U+2014):\n' + found.join('\n')); process.exit(1); }
console.log('Tekst je u redu (bez U+2014).');
