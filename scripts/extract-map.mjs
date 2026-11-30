// Izvlaci geometriju opstina iz reference/apps-script/Mapa.html u public/data/mapa.json.
//   node scripts/extract-map.mjs
// Oblik: { w, h, m: [{ n: ime, r: region ('' = Kosovo i Metohija), d: putanja, x, y: centar }], reg: { region: putanja }, kim: putanja }
import { readFileSync, writeFileSync } from 'node:fs';

const t = readFileSync('reference/apps-script/Mapa.html', 'utf8');
const start = t.indexOf('const MAPA = ') + 'const MAPA = '.length;
const end = t.lastIndexOf('};') + 1;
const mapa = JSON.parse(t.slice(start, end));
writeFileSync('public/data/mapa.json', JSON.stringify(mapa));
console.log(`Opština: ${mapa.m.length} (KiM: ${mapa.m.filter(m => !m.r).length}), regiona: ${Object.keys(mapa.reg).length}, ${Math.round(JSON.stringify(mapa).length / 1024)} KB`);
