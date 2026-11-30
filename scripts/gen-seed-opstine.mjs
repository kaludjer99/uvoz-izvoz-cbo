// Pravi migrations/0002_seed_regions_municipalities.sql iz OPSTINE_DEFAULT u reference/apps-script/Code.gs.
//   node scripts/gen-seed-opstine.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync('reference/apps-script/Code.gs', 'utf8');
const m = src.match(/const OPSTINE_DEFAULT = (\{[\s\S]*?\n\});/);
if (!m) throw new Error('OPSTINE_DEFAULT nije pronadjen u Code.gs');
const data = JSON.parse(m[1].replace(/'/g, '"').replace(/([{,]\s*)"?([^":\s]+)"?\s*:/g, '$1"$2":'));

const q = s => "'" + String(s).replace(/'/g, "''") + "'";
const lines = ['-- Sest operativnih regiona i opstine iz OPSTINE_DEFAULT (Code.gs). Kosovo i Metohija nije region, postoji samo na mapi.', ''];
Object.keys(data).forEach((r, i) => lines.push(`INSERT INTO regions (id, name, sort) VALUES (${i + 1}, ${q(r)}, ${i + 1});`));
lines.push('');
let n = 0;
Object.keys(data).forEach((r, i) => data[r].forEach((o, j) => {
  n++;
  lines.push(`INSERT INTO municipalities (name, region_id, map_name, sort) VALUES (${q(o)}, ${i + 1}, ${q(o)}, ${j + 1});`);
}));
writeFileSync('migrations/0002_seed_regions_municipalities.sql', lines.join('\n') + '\n');
console.log(`Regiona: ${Object.keys(data).length}, opstina: ${n}`);
