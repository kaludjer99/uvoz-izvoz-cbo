// Kes spiska aktivnih opstina (sa regionima) u memoriji radnog procesa.
// Spisak se menja retko (samo u Podesavanjima), a cita se skoro pri svakom pozivu (/api/me, nadleznost).
// Umesto ~500 procitanih redova po pozivu, proverava se jedan red "verzije" u app_settings (citanje po kljucu).
// Verziju menjaju okidaci u bazi (migrations/0004) pri svakoj izmeni tabela municipalities i regions,
// i kad se menja iz aplikacije i rucno, pa svi radni procesi odmah vide novo stanje.
// Za svaki slucaj kes vazi najvise GEO_TTL_MS.
import type { MunicipalityRow } from './validate';

export const GEO_KEY = '_geo_verzija';
const GEO_TTL_MS = 10 * 60 * 1000;

let cache: { v: string; at: number; list: MunicipalityRow[] } | null = null;

async function version(db: D1Database): Promise<string> {
  const r = await db.prepare('SELECT value FROM app_settings WHERE key = ?').bind(GEO_KEY).first<{ value: string }>();
  return r ? r.value : '0';
}

/** Aktivne opstine u aktivnim regionima, poredjane kao u spiskovima. */
export async function activeMunicipalitiesCached(db: D1Database): Promise<MunicipalityRow[]> {
  const v = await version(db);
  if (cache && cache.v === v && Date.now() - cache.at < GEO_TTL_MS) return cache.list;
  const { results } = await db.prepare(`SELECT m.id, m.name, m.region_id, r.name AS region, m.active, m.map_name, m.analytic_priority, m.analytic_score, m.analytic_bm FROM municipalities m
    JOIN regions r ON r.id = m.region_id WHERE m.active = 1 AND r.active = 1 ORDER BY r.sort, m.sort, m.name`).all<MunicipalityRow>();
  cache = { v, at: Date.now(), list: results };
  return results;
}

/** Samo za testove: prazni kes. */
export function resetGeoCache() { cache = null; }
