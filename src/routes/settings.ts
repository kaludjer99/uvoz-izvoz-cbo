// Podesavanja (samo admin): regioni i opstine. Dodaj, preimenuj, premesti u drugi region, deaktiviraj.
// Pre premestanja ili deaktivacije opstine koja ima podatke trazi se potvrda (potvrda: true).
// GET /api/backup: pun izvoz baze u JSON (rezervna kopija), bez lozinki i sesija.
import { Router } from '../lib/router';
import type { AppEnv, Ctx } from '../types';
import { readJson } from '../types';
import { requireAdmin } from '../authz/context';
import { audit } from '../lib/audit';
import { text, nowIso } from '../lib/util';
import { fail } from '../lib/errors';
import { getSettings, LIST_KEYS, type ListKey } from '../lib/settings';
import { GEO_KEY } from '../lib/geo';

export const settings = new Router<AppEnv>();
export const backup = new Router<AppEnv>();

const admin = (c: Ctx) => requireAdmin(c.get('user'));
const isUnique = (e: unknown) => /UNIQUE constraint failed/i.test(String(e instanceof Error ? e.message : e));

function cleanTitle(v: unknown, what: string): string {
  const s = text(v, 200);
  if (!s) fail(400, `Upiši naziv ${what}.`);
  if (s.length > 80) fail(400, 'Naziv je predugačak (najviše 80 znakova).');
  return s;
}

async function usage(db: D1Database, id: number) {
  return (await db.prepare(`SELECT
      (SELECT COUNT(*) FROM requests WHERE municipality_id = ?1) AS zahteva,
      (SELECT COUNT(*) FROM slots WHERE giver_municipality_id = ?1 AND status = 'Popunjen') AS datihLjudi,
      (SELECT COUNT(*) FROM users WHERE municipality_id = ?1) AS korisnika,
      (SELECT COUNT(*) FROM user_scopes WHERE municipality_id = ?1) AS nadleznosti`).bind(id).first<{ zahteva: number; datihLjudi: number; korisnika: number; nadleznosti: number }>())!;
}

settings.get('/list', async c => {
  admin(c);
  const db = c.env.DB;
  const { results: regioni } = await db.prepare('SELECT id, name, sort, active FROM regions ORDER BY sort, name').all();
  const { results: opstine } = await db.prepare(`SELECT m.id, m.name, m.region_id, m.active, m.map_name, m.analytic_priority, m.analytic_score, m.analytic_bm,
      (SELECT COUNT(*) FROM requests r WHERE r.municipality_id = m.id) AS zahteva,
      (SELECT COUNT(*) FROM slots s WHERE s.giver_municipality_id = m.id AND s.status = 'Popunjen') AS datihLjudi,
      (SELECT COUNT(*) FROM users u WHERE u.municipality_id = m.id) AS korisnika
    FROM municipalities m ORDER BY m.sort, m.name`).all();
  return c.json({ regioni, opstine });
});

settings.post('/region-add', async c => {
  const u = admin(c);
  const db = c.env.DB;
  const name = cleanTitle((await readJson(c)).name, 'regiona');
  try {
    const mx = await db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS s FROM regions').first<{ s: number }>();
    const r = await db.prepare('INSERT INTO regions (name, sort) VALUES (?, ?)').bind(name, mx!.s).run();
    await audit(db, { actor: u.email, action: 'region-dodat', entity: 'region', entityId: r.meta.last_row_id, details: { name } }).run();
  } catch (e) { if (isUnique(e)) fail(409, 'Region sa tim imenom već postoji.'); throw e; }
  return c.json({ ok: true, msg: `Dodat region ${name}.` });
});

settings.post('/region-update', async c => {
  const u = admin(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const r = await db.prepare('SELECT id, name, active FROM regions WHERE id = ?').bind(Number(b.id)).first<{ id: number; name: string; active: number }>();
  if (!r) fail(404, 'Region nije pronađen.');
  const name = b.name !== undefined ? cleanTitle(b.name, 'regiona') : r!.name;
  const active = b.active !== undefined ? (b.active ? 1 : 0) : r!.active;
  if (!active && r!.active && !b.potvrda) {
    const n = await db.prepare('SELECT COUNT(*) AS n FROM municipalities WHERE region_id = ? AND active = 1').bind(r!.id).first<{ n: number }>();
    if (n!.n) fail(409, `Region ima ${n!.n} aktivnih opština. Deaktivacijom se one skrivaju iz svih spiskova i iz nadležnosti koordinatora. Potvrdi ako to želiš.`, { potvrda: true });
  }
  try {
    await db.batch([
      db.prepare('UPDATE regions SET name = ?, active = ? WHERE id = ?').bind(name, active, r!.id),
      audit(db, { actor: u.email, action: 'region-izmenjen', entity: 'region', entityId: r!.id, details: { staro: { name: r!.name, active: r!.active }, novo: { name, active } } }),
    ]);
  } catch (e) { if (isUnique(e)) fail(409, 'Region sa tim imenom već postoji.'); throw e; }
  return c.json({ ok: true, msg: 'Region je sačuvan.' });
});

settings.post('/municipality-add', async c => {
  const u = admin(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const name = cleanTitle(b.name, 'opštine');
  const reg = await db.prepare('SELECT id FROM regions WHERE id = ?').bind(Number(b.regionId)).first();
  if (!reg) fail(400, 'Izaberi region.');
  const mapName = text(b.mapName, 80) || name;
  try {
    const mx = await db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS s FROM municipalities WHERE region_id = ?').bind(Number(b.regionId)).first<{ s: number }>();
    const r = await db.prepare('INSERT INTO municipalities (name, region_id, map_name, sort) VALUES (?, ?, ?, ?)').bind(name, Number(b.regionId), mapName, mx!.s).run();
    await audit(db, { actor: u.email, action: 'opstina-dodata', entity: 'municipality', entityId: r.meta.last_row_id, details: { name, region: Number(b.regionId) } }).run();
  } catch (e) { if (isUnique(e)) fail(409, 'Opština sa tim imenom već postoji.'); throw e; }
  return c.json({ ok: true, msg: `Dodata opština ${name}.` });
});

settings.post('/municipality-update', async c => {
  const u = admin(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const m = await db.prepare('SELECT id, name, region_id, active, map_name, analytic_priority FROM municipalities WHERE id = ?').bind(Number(b.id))
    .first<{ id: number; name: string; region_id: number; active: number; map_name: string | null; analytic_priority: number | null }>();
  if (!m) fail(404, 'Opština nije pronađena.');
  const name = b.name !== undefined ? cleanTitle(b.name, 'opštine') : m!.name;
  const regionId = b.regionId !== undefined ? Number(b.regionId) : m!.region_id;
  const active = b.active !== undefined ? (b.active ? 1 : 0) : m!.active;
  const mapName = b.mapName !== undefined ? (text(b.mapName, 80) || null) : m!.map_name;
  // analiticki prioritet: 1 do 5, ili prazno (nije unet)
  let ap = m!.analytic_priority;
  if (b.analyticPriority !== undefined) {
    const n = b.analyticPriority === null || b.analyticPriority === '' ? null : Number(b.analyticPriority);
    if (n !== null && !(Number.isInteger(n) && n >= 1 && n <= 5)) fail(400, 'Analitički prioritet mora biti od 1 do 5.');
    ap = n;
  }
  if (regionId !== m!.region_id && !(await db.prepare('SELECT 1 FROM regions WHERE id = ?').bind(regionId).first())) fail(400, 'Izaberi region.');
  // Premestanje ili deaktivacija opstine koja ima podatke: potrebna potvrda.
  if ((regionId !== m!.region_id || (!active && m!.active)) && !b.potvrda) {
    const us = await usage(db, m!.id);
    if (us.zahteva || us.datihLjudi || us.korisnika || us.nadleznosti) {
      const parts = [];
      if (us.zahteva) parts.push(`${us.zahteva} zahteva`);
      if (us.datihLjudi) parts.push(`${us.datihLjudi} datih ljudi`);
      if (us.korisnika) parts.push(`${us.korisnika} korisnika`);
      if (us.nadleznosti) parts.push(`${us.nadleznosti} nadležnosti koordinatora`);
      const what = !active && m!.active
        ? 'Deaktivirana opština se ne pojavljuje u spiskovima, a njeni korisnici ne mogu da rade u njeno ime.'
        : 'Premeštanje menja region u pregledu i nadležnost koordinatora tih regiona.';
      fail(409, `Opština ${m!.name} ima podatke (${parts.join(', ')}). ${what} Potvrdi ako to želiš.`, { potvrda: true });
    }
  }
  try {
    await db.batch([
      db.prepare('UPDATE municipalities SET name = ?, region_id = ?, active = ?, map_name = ?, analytic_priority = ? WHERE id = ?').bind(name, regionId, active, mapName, ap, m!.id),
      audit(db, { actor: u.email, action: 'opstina-izmenjena', entity: 'municipality', entityId: m!.id,
        details: { staro: { name: m!.name, region: m!.region_id, active: m!.active, mapa: m!.map_name }, novo: { name, region: regionId, active, mapa: mapName, analitickiPrioritet: ap } } }),
    ]);
  } catch (e) { if (isUnique(e)) fail(409, 'Opština sa tim imenom već postoji.'); throw e; }
  return c.json({ ok: true, msg: 'Opština je sačuvana.' });
});

// Dnevnik izmena (kao list "Log" u staroj tabeli): poslednjih 300 izmena, opciono pretraga po tekstu.
// U dnevniku nikad nema JMBG-a, telefona ni adrese.
// POST, ne GET: tekst pretrage (npr. mejl) ne sme u URL.
settings.post('/audit', async c => {
  admin(c);
  const q = text((await readJson(c)).q, 100).toLowerCase();
  const like = '%' + q.replace(/[%_]/g, '') + '%';
  const { results } = await c.env.DB.prepare(`SELECT a.id, a.at, a.actor_email, m.name AS opstina, a.action, a.entity, a.entity_id, a.details_json
      FROM audit_log a LEFT JOIN municipalities m ON m.id = a.acting_as_municipality
      WHERE ?1 = '' OR lower(a.actor_email || ' ' || a.action || ' ' || a.entity_id || ' ' || a.details_json || ' ' || ifnull(m.name, '')) LIKE ?2
      ORDER BY a.id DESC LIMIT 300`).bind(q, like).all();
  return c.json({ stavke: results });
});

// Pun izvoz baze (rezervna kopija). Bez hesova lozinki, sesija i pozivnih linkova.
backup.get('/', async c => {
  const u = admin(c);
  const db = c.env.DB;
  const all = async (sql: string) => (await db.prepare(sql).all()).results;
  const data = {
    napravljeno: nowIso(),
    napravio: u.email,
    regions: await all('SELECT * FROM regions'),
    municipalities: await all('SELECT * FROM municipalities'),
    users: await all(`SELECT email, name, municipality_id, role, status, request_note, reject_reason, requested_at, decided_by, decided_at, created_by, created_at, last_login_at FROM users`),
    user_scopes: await all('SELECT * FROM user_scopes'),
    access_requests: await all('SELECT * FROM access_requests'),
    requests: await all('SELECT * FROM requests'),
    slots: await all('SELECT * FROM slots'),
    audit_log: await all('SELECT * FROM audit_log ORDER BY id'),
  };
  await audit(db, { actor: u.email, action: 'izvoz-baze', entity: 'backup' }).run();
  const res = c.json(data);
  res.headers.set('Content-Disposition', `attachment; filename="uvoz-izvoz-kontrolora-${data.napravljeno.slice(0, 10)}.json"`);
  return res;
});

// ===================== Pravila i liste vrednosti =====================

const LIST_DATA: Record<ListKey, { sql: string; update: string }> = {
  funkcije: { sql: 'SELECT function AS v, COUNT(*) AS n FROM requests GROUP BY function', update: 'UPDATE requests SET function = ? WHERE function = ?' },
  glasanje: { sql: 'SELECT voting AS v, COUNT(*) AS n FROM requests GROUP BY voting', update: 'UPDATE requests SET voting = ? WHERE voting = ?' },
  obuka: { sql: "SELECT training AS v, COUNT(*) AS n FROM slots WHERE status <> 'Otkazan' AND training IS NOT NULL AND training <> '' GROUP BY training", update: 'UPDATE slots SET training = ? WHERE training = ?' },
};

const saveSetting = (db: D1Database, key: string, value: unknown, by: string) =>
  db.prepare(`INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
    .bind(key, JSON.stringify(value), by, nowIso());

settings.get('/app', async c => {
  admin(c);
  const db = c.env.DB;
  const s = await getSettings(db, c.env);
  const liste: Record<string, Array<{ v: string; n: number }>> = {};
  const vanListe: Record<string, Array<{ v: string; n: number }>> = {};
  for (const k of LIST_KEYS) {
    const { results } = await db.prepare(LIST_DATA[k].sql).all<{ v: string; n: number }>();
    const used = new Map(results.map(r => [r.v, r.n]));
    liste[k] = s[k].map(v => ({ v, n: used.get(v) ?? 0 }));
    vanListe[k] = results.filter(r => r.v && !s[k].includes(r.v));
  }
  const { results: izmene } = await db.prepare('SELECT key, updated_by, updated_at FROM app_settings WHERE key <> ?').bind(GEO_KEY).all();
  return c.json({
    pravila: { koordinatorOdobrava: s.koordinatorOdobrava, maxMesta: s.maxMesta, prijemOtvoren: s.prijemOtvoren },
    liste, vanListe, prioriteti: s.prioriteti, izmene,
  });
});

settings.post('/rules', async c => {
  const u = admin(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const old = await getSettings(db, c.env);
  const stmts: D1PreparedStatement[] = [];
  const novo: Record<string, unknown> = {};
  if (b.koordinatorOdobrava !== undefined) { novo.koordinatorOdobrava = !!b.koordinatorOdobrava; }
  if (b.prijemOtvoren !== undefined) { novo.prijemOtvoren = !!b.prijemOtvoren; }
  if (b.maxMesta !== undefined) {
    const n = Number(b.maxMesta);
    if (!Number.isInteger(n) || n < 1 || n > 1000) fail(400, 'Najveći broj mesta mora biti ceo broj od 1 do 1000.');
    novo.maxMesta = n;
  }
  if (!Object.keys(novo).length) fail(400, 'Nema izmena.');
  for (const [k, v] of Object.entries(novo)) stmts.push(saveSetting(db, k, v, u.email));
  const staro = Object.fromEntries(Object.keys(novo).map(k => [k, (old as unknown as Record<string, unknown>)[k]]));
  stmts.push(audit(db, { actor: u.email, action: 'pravila-izmenjena', entity: 'settings', entityId: Object.keys(novo).join(','), details: { staro, novo } }));
  await db.batch(stmts);
  return c.json({ ok: true, msg: 'Pravila su sačuvana.' });
});

// Lista vrednosti: nova lista + preimenovanja (staro -> novo), koja se primenjuju i na postojece podatke.
settings.post('/list', async c => {
  const u = admin(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const key = String(b.kljuc) as ListKey;
  if (!(LIST_KEYS as readonly string[]).includes(key)) fail(400, 'Nepoznata lista.');
  const raw = Array.isArray(b.vrednosti) ? b.vrednosti : [];
  const vals = raw.map(v => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim()).filter(Boolean);
  if (!vals.length) fail(400, 'Lista mora imati bar jednu vrednost.');
  if (vals.length > 20) fail(400, 'Najviše 20 vrednosti u listi.');
  if (vals.some(v => v.length > 40)) fail(400, 'Vrednost je predugačka (najviše 40 znakova).');
  const low = vals.map(v => v.toLowerCase());
  if (new Set(low).size !== low.length) fail(400, 'Vrednosti u listi se ponavljaju.');
  const old = (await getSettings(db, c.env))[key];
  const ren = (b.preimenuj && typeof b.preimenuj === 'object' ? b.preimenuj : {}) as Record<string, unknown>;
  const stmts: D1PreparedStatement[] = [];
  const renamed: Record<string, string> = {};
  for (const [from, toRaw] of Object.entries(ren)) {
    const to = String(toRaw ?? '').trim();
    if (!old.includes(from)) fail(400, `Vrednost "${from}" nije u listi.`);
    if (!vals.includes(to)) fail(400, `Nova vrednost "${to}" nije u listi.`);
    if (from !== to) { stmts.push(db.prepare(LIST_DATA[key].update).bind(to, from)); renamed[from] = to; }
  }
  stmts.push(saveSetting(db, key, vals, u.email));
  stmts.push(audit(db, { actor: u.email, action: 'lista-izmenjena', entity: 'settings', entityId: key, details: { staro: old, novo: vals, preimenovano: renamed } }));
  await db.batch(stmts);
  return c.json({ ok: true, msg: 'Lista je sačuvana.' + (Object.keys(renamed).length ? ' Preimenovanja su primenjena i na postojeće podatke.' : '') });
});
