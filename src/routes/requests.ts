// Zahtevi (grupe) i mesta: sve akcije iz odeljka 4 specifikacije, ponasanje kao u Code.gs (api_createRequest ... api_setContact).
// Svaka izmena vraca { ok, msg, rows } sa svezim stanjem, kao withLock_ u Code.gs.
import { Router } from '../lib/router';
import type { AppEnv, Ctx } from '../types';
import { readJson } from '../types';
import { requireActive } from '../authz/context';
import { actorOf, resolveActAs, type Actor } from '../authz/policy';
import { audit } from '../lib/audit';
import { cleanCount, cleanPerson, cleanRequest, type Person } from '../lib/person';
import { MAX } from '../../public/shared/config.js';
import { nowIso, shortId } from '../lib/util';
import { fail } from '../lib/errors';
import { getSettings } from '../lib/settings';
import { activeMunicipalitiesCached } from '../lib/geo';

export const requests = new Router<AppEnv>();
export const slots = new Router<AppEnv>();
export const state = new Router<AppEnv>();

// ===================== citanje =====================

/**
 * Sva mesta koja nisu otkazana, sa podacima zahteva, u obliku redova kao u Code.gs (readRows_).
 * Stedi citanja u D1: mesta i zahtevi se citaju po jednom (bez spajanja po redu), imena opstina
 * dolaze iz kesa (lib/geo.ts), a samo opstine kojih nema u kesu (deaktivirane) citaju se posebno.
 * Rezultat je isti kao ranije spajanje u jednom upitu (vidi test "readRows isto kao spajanje").
 */
export async function readRows(db: D1Database) {
  const [rq, sl] = await db.batch([
    db.prepare(`SELECT r.id, r.created_at, r.created_by, cu.name AS kreiraoIme, r.municipality_id, r.function, r.priority, r.voting, r.note
      FROM requests r LEFT JOIN users cu ON cu.email = r.created_by`),
    db.prepare(`SELECT id, request_id, seq, status, giver_municipality_id, filled_by, filled_at, first_name, last_name, jmbg,
      residence_place, residence_address, phone, email, training, own_accommodation, own_transport, giver_note, contacted, comment, updated_at, updated_by
      FROM slots WHERE status <> 'Otkazan'`),
  ]);
  type Req = { id: string; created_at: string; created_by: string; kreiraoIme: string | null; municipality_id: number; function: string; priority: string; voting: string; note: string | null };
  type Slot = Record<string, unknown> & { request_id: string; seq: number; giver_municipality_id: number | null; contacted: number | null; status: string };
  const reqs = new Map((rq.results as Req[]).map(r => [r.id, r]));
  type Mun = { name: string; region_id: number; region: string; analytic_priority?: number | null; analytic_score?: number | null; analytic_bm?: number | null };
  const muni = new Map<number, Mun>();
  for (const m of await activeMunicipalitiesCached(db)) muni.set(m.id, m);
  const need = new Set<number>();
  for (const r of reqs.values()) if (!muni.has(r.municipality_id)) need.add(r.municipality_id);
  for (const s of sl.results as Slot[]) if (s.giver_municipality_id != null && !muni.has(s.giver_municipality_id)) need.add(s.giver_municipality_id);
  const all = [...need];
  for (let i = 0; i < all.length; i += 90) { // D1 dozvoljava najvise 100 parametara po upitu
    const ids = all.slice(i, i + 90);
    const { results } = await db.prepare(`SELECT m.id, m.name, m.region_id, rg.name AS region, m.analytic_priority, m.analytic_score, m.analytic_bm FROM municipalities m JOIN regions rg ON rg.id = m.region_id
      WHERE m.id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<Mun & { id: number }>();
    for (const m of results) muni.set(m.id, m);
  }
  const out: Array<Record<string, unknown> & { _k: [string, string, number] }> = [];
  for (const s of sl.results as Slot[]) {
    const r = reqs.get(s.request_id);
    const m = r && muni.get(r.municipality_id);
    if (!r || !m) continue; // isto kao unutrasnje spajanje: bez zahteva ili opstine red se ne prikazuje
    const gm = s.giver_municipality_id != null ? muni.get(s.giver_municipality_id) : undefined;
    const row: Record<string, unknown> = {
      id: s.id, grupa: s.request_id, seq: s.seq, status: s.status,
      kreirano: r.created_at, kreirao: r.created_by, kreiraoIme: r.kreiraoIme, region: m.region, regionId: m.region_id, opstina: m.name, opstinaId: r.municipality_id,
      funkcija: r.function, prioritet: r.priority, glasanje: r.voting, napomena: r.note,
      analitPrioritet: m.analytic_priority, analitProsek: m.analytic_score, analitBm: m.analytic_bm,
      daje: gm ? gm.name : null, dajeId: s.giver_municipality_id, popunio: s.filled_by, popunjeno: s.filled_at,
      ime: s.first_name, prezime: s.last_name, jmbg: s.jmbg, mesto: s.residence_place, adresa: s.residence_address,
      telefon: s.phone, mejl: s.email, obuka: s.training, smestaj: s.own_accommodation, prevoz: s.own_transport,
      kontaktiran: s.status === 'Popunjen' ? (s.contacted === 1 ? 'Da' : 'Ne') : '',
      komentar: s.comment, izmenjeno: s.updated_at, izmenio: s.updated_by, napomenaDaje: s.giver_note,
    };
    // prazna polja kao prazni stringovi (kao u tabeli), brojevi ostaju brojevi
    for (const k of Object.keys(row)) if (row[k] == null) row[k] = '';
    out.push(Object.assign(row, { _k: [r.created_at, s.request_id, s.seq] as [string, string, number] }));
  }
  // ORDER BY r.created_at, s.request_id, s.seq (binarno poredjenje kao u SQLite)
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  out.sort((a, b) => cmp(a._k[0], b._k[0]) || cmp(a._k[1], b._k[1]) || a._k[2] - b._k[2]);
  return out.map(({ _k, ...row }) => row);
}

state.get('/', async c => {
  requireActive(c.get('user'));
  return c.json({ rows: await readRows(c.env.DB) });
});

// ===================== pomocne =====================

async function actor(c: Ctx): Promise<Actor> {
  return actorOf(c.env.DB, requireActive(c.get('user')));
}

/** Opstina koja trazi (ili njen koordinator, ili admin). */
const canRequester = (a: Actor, municipalityId: number) => a.user.role === 'admin' || a.scope.actAs.has(municipalityId);
/** Opstina koja je dala osobu (ili njen koordinator, ili admin). */
const canGiver = (a: Actor, municipalityId: number | null) => a.user.role === 'admin' || (municipalityId != null && a.scope.actAs.has(municipalityId));

interface RequestRow { id: string; municipality_id: number; opstina: string; function: string; priority: string; voting: string; note: string }

async function loadRequest(db: D1Database, id: unknown): Promise<RequestRow> {
  const r = await db.prepare(`SELECT r.id, r.municipality_id, m.name AS opstina, r.function, r.priority, r.voting, r.note
    FROM requests r JOIN municipalities m ON m.id = r.municipality_id WHERE r.id = ?`).bind(String(id ?? '')).first<RequestRow>();
  if (!r) fail(404, 'Zahtev nije pronađen.');
  return r!;
}

interface SlotRow { id: string; request_id: string; status: string; giver_municipality_id: number | null; requester: number; opstina: string; first_name: string; last_name: string }

async function loadSlot(db: D1Database, id: unknown): Promise<SlotRow> {
  const s = await db.prepare(`SELECT s.id, s.request_id, s.status, s.giver_municipality_id, r.municipality_id AS requester, m.name AS opstina, s.first_name, s.last_name
    FROM slots s JOIN requests r ON r.id = s.request_id JOIN municipalities m ON m.id = r.municipality_id WHERE s.id = ?`).bind(String(id ?? '')).first<SlotRow>();
  if (!s || s.status !== 'Popunjen') fail(404, 'Unos nije pronađen.');
  return s!;
}

/** Ko vec ima ovaj JMBG (na mestu koje nije otkazano), osim mesta exceptId. */
async function jmbgOwner(db: D1Database, jmbg: string, exceptId: string | null) {
  return db.prepare(`SELECT s.first_name, s.last_name, m.name AS ide, gm.name AS daje FROM slots s
      JOIN requests r ON r.id = s.request_id JOIN municipalities m ON m.id = r.municipality_id
      LEFT JOIN municipalities gm ON gm.id = s.giver_municipality_id
      WHERE s.jmbg = ? AND s.status <> 'Otkazan' AND s.id <> ? LIMIT 1`).bind(jmbg, exceptId ?? '').first<{ first_name: string; last_name: string; ide: string; daje: string }>();
}

async function failDuplicate(db: D1Database, jmbg: string, exceptId: string | null): Promise<never> {
  const d = await jmbgOwner(db, jmbg, exceptId);
  return fail(409, d
    ? `Osoba sa ovim JMBG-om je već uneta (${d.first_name} ${d.last_name}, ide u ${d.ide}, dala opština ${d.daje}).`
    : 'Osoba sa ovim JMBG-om je već uneta.');
}

const isUniqueError = (e: unknown) => /UNIQUE constraint failed/i.test(String(e instanceof Error ? e.message : e));

async function done(c: Ctx, msg: string) {
  return c.json({ ok: true, msg, rows: await readRows(c.env.DB) });
}

const personBinds = (p: Person) => [p.ime, p.prezime, p.jmbg, p.mesto, p.adresa, p.telefon, p.mejl, p.obuka, p.smestaj, p.prevoz, p.napomena];
const PERSON_SET = `first_name = ?, last_name = ?, jmbg = ?, residence_place = ?, residence_address = ?, phone = ?, email = ?, training = ?, own_accommodation = ?, own_transport = ?, giver_note = ?`;

// ===================== zahtevi =====================

// Novi zahtev (opstina iz "Radim kao"), ili dodavanje mesta postojecem (addTo).
requests.post('/create', async c => {
  const a = await actor(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const cs = await getSettings(db, c.env);
  const broj = cleanCount(b.broj, cs.maxMesta);
  const now = nowIso();
  const stmts: D1PreparedStatement[] = [];
  let reqId: string, startSeq = 1, opstina: string, munId: number;
  if (b.addTo) {
    const r = await loadRequest(db, b.addTo);
    if (!canRequester(a, r.municipality_id)) fail(403, 'Možeš da menjaš samo zahteve svoje opštine.');
    reqId = r.id; opstina = r.opstina; munId = r.municipality_id;
    const mx = await db.prepare('SELECT MAX(seq) AS m FROM slots WHERE request_id = ?').bind(reqId).first<{ m: number | null }>();
    startSeq = (mx?.m ?? 0) + 1;
    stmts.push(db.prepare('UPDATE requests SET updated_by = ?, updated_at = ? WHERE id = ?').bind(a.user.email, now, reqId));
  } else {
    munId = resolveActAs(a, c.req.header('X-Act-As'));
    const q = cleanRequest(b, cs);
    reqId = shortId();
    opstina = (await db.prepare('SELECT name FROM municipalities WHERE id = ?').bind(munId).first<{ name: string }>())!.name;
    stmts.push(db.prepare(`INSERT INTO requests (id, municipality_id, function, priority, voting, note, created_by, created_at, updated_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(reqId, munId, q.funkcija, q.prioritet, q.glasanje, q.napomena, a.user.email, now, a.user.email, now));
  }
  for (let i = 0; i < broj; i++) {
    stmts.push(db.prepare(`INSERT INTO slots (id, request_id, seq, status, updated_by, updated_at) VALUES (?, ?, ?, 'Otvoren', ?, ?)`)
      .bind(shortId(), reqId, startSeq + i, a.user.email, now));
  }
  stmts.push(audit(db, { actor: a.user.email, actingAs: munId, action: b.addTo ? 'dodata-mesta' : 'novi-zahtev', entity: 'request', entityId: reqId, details: { opstina, broj } }));
  await db.batch(stmts);
  return done(c, b.addTo ? `Dodato mesta: ${broj}` : `Zahtev napravljen: ${broj} mesta`);
});

// Izmena: n = 0 menja ceo zahtev (i popunjena mesta); n > 0 odvaja n otvorenih mesta u novi zahtev sa novim podesavanjima.
requests.post('/update', async c => {
  const a = await actor(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const r = await loadRequest(db, b.id);
  if (!canRequester(a, r.municipality_id)) fail(403, 'Možeš da menjaš samo zahteve svoje opštine.');
  const q = cleanRequest(b, await getSettings(db, c.env));
  const { results: live } = await db.prepare("SELECT id, status FROM slots WHERE request_id = ? AND status <> 'Otkazan' ORDER BY seq").bind(r.id).all<{ id: string; status: string }>();
  if (!live.length) fail(404, 'Zahtev nije pronađen.');
  const n = Math.max(0, parseInt(String(b.n ?? 0), 10) || 0);
  const now = nowIso();
  const staro = { funkcija: r.function, prioritet: r.priority, glasanje: r.voting, napomena: r.note };
  if (n > 0) {
    const open = live.filter(s => s.status === 'Otvoren');
    if (n > open.length) fail(400, `U zahtevu ima samo ${open.length} otvorenih mesta.`);
  }
  // kao u Code.gs: ako se "odvajaju" sva mesta zahteva, menja se isti zahtev
  if (n > 0 && n < live.length) {
    const open = live.filter(s => s.status === 'Otvoren');
    const target = open.slice(-n).map(s => s.id);
    const newId = shortId();
    const ph = target.map(() => '?').join(',');
    await db.batch([
      db.prepare(`INSERT INTO requests (id, municipality_id, function, priority, voting, note, created_by, created_at, updated_by, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(newId, r.municipality_id, q.funkcija, q.prioritet, q.glasanje, q.napomena, a.user.email, now, a.user.email, now),
      // samo mesta koja su i dalje otvorena (ako je neko u medjuvremenu popunjeno, ostaje u starom zahtevu)
      db.prepare(`UPDATE slots SET request_id = ?, updated_by = ?, updated_at = ? WHERE id IN (${ph}) AND status = 'Otvoren'`).bind(newId, a.user.email, now, ...target),
      audit(db, { actor: a.user.email, actingAs: r.municipality_id, action: 'odvojen-deo-zahteva', entity: 'request', entityId: newId, details: { iz: r.id, broj: n, staro, novo: q } }),
    ]);
    return done(c, `Odvojeno ${n} mesta u novi zahtev`);
  }
  await db.batch([
    db.prepare('UPDATE requests SET function = ?, priority = ?, voting = ?, note = ?, updated_by = ?, updated_at = ? WHERE id = ?')
      .bind(q.funkcija, q.prioritet, q.glasanje, q.napomena, a.user.email, now, r.id),
    audit(db, { actor: a.user.email, actingAs: r.municipality_id, action: 'izmenjen-zahtev', entity: 'request', entityId: r.id, details: { staro, novo: q } }),
  ]);
  return done(c, 'Zahtev izmenjen');
});

// Smanji broj: otkazuje do n OTVORENIH mesta (poslednja po redu). Popunjena se ne diraju.
requests.post('/cancel-open', async c => {
  const a = await actor(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const r = await loadRequest(db, b.id);
  if (!canRequester(a, r.municipality_id)) fail(403, 'Možeš da menjaš samo zahteve svoje opštine.');
  const { results: open } = await db.prepare("SELECT id FROM slots WHERE request_id = ? AND status = 'Otvoren' ORDER BY seq").bind(r.id).all<{ id: string }>();
  if (!open.length) fail(400, 'U ovom zahtevu nema otvorenih mesta.');
  const n = Math.min(parseInt(String(b.n ?? 0), 10) || 0, open.length);
  if (n < 1) fail(400, 'Upiši broj mesta.');
  const target = open.slice(-n).map(s => s.id);
  const now = nowIso();
  const res = await db.batch([
    db.prepare(`UPDATE slots SET status = 'Otkazan', updated_by = ?, updated_at = ? WHERE id IN (${target.map(() => '?').join(',')}) AND status = 'Otvoren'`)
      .bind(a.user.email, now, ...target),
    audit(db, { actor: a.user.email, actingAs: r.municipality_id, action: 'smanjen-zahtev', entity: 'request', entityId: r.id, details: { otkazano: n } }),
  ]);
  return done(c, `Otkazano mesta: ${res[0].meta.changes}`);
});

// ===================== mesta =====================

// Opstina koja daje upisuje osobu na PRVO slobodno mesto. Jedna SQL naredba, pa dva istovremena upisa ne mogu uzeti isto mesto.
slots.post('/fill', async c => {
  const a = await actor(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const giver = resolveActAs(a, c.req.header('X-Act-As'));
  const r = await loadRequest(db, b.requestId);
  if (r.municipality_id === giver && a.user.role !== 'admin') fail(400, 'Ne možeš da popuniš zahtev sopstvene opštine.');
  const p = cleanPerson(b.osoba, await getSettings(db, c.env));
  if (p.jmbg && (await jmbgOwner(db, p.jmbg, null))) await failDuplicate(db, p.jmbg, null);
  const now = nowIso();
  let row: { id: string } | null = null;
  try {
    row = await db.prepare(`UPDATE slots SET status = 'Popunjen', giver_municipality_id = ?, filled_by = ?, filled_at = ?, ${PERSON_SET},
        contacted = 0, comment = '', updated_by = ?, updated_at = ?
      WHERE id = (SELECT id FROM slots WHERE request_id = ? AND status = 'Otvoren' ORDER BY seq LIMIT 1) AND status = 'Otvoren'
      RETURNING id`).bind(giver, a.user.email, now, ...personBinds(p), a.user.email, now, r.id).first<{ id: string }>();
  } catch (e) {
    if (p.jmbg && isUniqueError(e)) await failDuplicate(db, p.jmbg, null);
    throw e;
  }
  if (!row) fail(409, 'Sva mesta u ovom zahtevu su u međuvremenu popunjena ili otkazana.');
  await audit(db, { actor: a.user.email, actingAs: giver, action: 'dodata-osoba', entity: 'slot', entityId: row!.id,
    details: { osoba: `${p.ime} ${p.prezime}`, ide: r.opstina } }).run();
  return done(c, `Dodato: ${p.ime} ${p.prezime}`);
});

slots.post('/update-person', async c => {
  const a = await actor(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const s = await loadSlot(db, b.id);
  if (!canGiver(a, s.giver_municipality_id)) fail(403, 'Podatke menja opština koja je dala osobu.');
  const p = cleanPerson(b.osoba, await getSettings(db, c.env));
  if (p.jmbg && (await jmbgOwner(db, p.jmbg, s.id))) await failDuplicate(db, p.jmbg, s.id);
  const now = nowIso();
  try {
    await db.batch([
      db.prepare(`UPDATE slots SET ${PERSON_SET}, updated_by = ?, updated_at = ? WHERE id = ? AND status = 'Popunjen'`)
        .bind(...personBinds(p), a.user.email, now, s.id),
      audit(db, { actor: a.user.email, actingAs: s.giver_municipality_id, action: 'izmena-osobe', entity: 'slot', entityId: s.id, details: { osoba: `${p.ime} ${p.prezime}` } }),
    ]);
  } catch (e) {
    if (p.jmbg && isUniqueError(e)) await failDuplicate(db, p.jmbg, s.id);
    throw e;
  }
  return done(c, 'Izmene sačuvane');
});

// Povlacenje osobe: podaci se brisu, mesto se ponovo otvara, kontakt i komentar se resetuju.
slots.post('/release', async c => {
  const a = await actor(c);
  const db = c.env.DB;
  const s = await loadSlot(db, (await readJson(c)).id);
  if (!canGiver(a, s.giver_municipality_id)) fail(403, 'Osobu može da povuče samo opština koja ju je dala.');
  const who = `${s.first_name} ${s.last_name}`;
  const now = nowIso();
  await db.batch([
    db.prepare(`UPDATE slots SET status = 'Otvoren', giver_municipality_id = NULL, filled_by = NULL, filled_at = NULL,
      first_name = NULL, last_name = NULL, jmbg = NULL, residence_place = NULL, residence_address = NULL, phone = NULL, email = NULL,
      training = NULL, own_accommodation = NULL, own_transport = NULL, giver_note = '', contacted = 0, comment = '', updated_by = ?, updated_at = ?
      WHERE id = ? AND status = 'Popunjen'`).bind(a.user.email, now, s.id),
    audit(db, { actor: a.user.email, actingAs: s.giver_municipality_id, action: 'povucena-osoba', entity: 'slot', entityId: s.id, details: { osoba: who, ide: s.opstina } }),
  ]);
  return done(c, `Povučeno: ${who}. Mesto je ponovo otvoreno.`);
});

// Opstina koja trazi belezi da li je kontaktirala osobu i komentar.
slots.post('/contact', async c => {
  const a = await actor(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const s = await loadSlot(db, b.id);
  if (!canRequester(a, s.requester)) fail(403, 'Kontakt beleži opština koja je tražila osobu.');
  const komentar = String(b.komentar ?? '').trim();
  if (komentar.length > MAX.komentar) fail(400, `Komentar je predugačak (najviše ${MAX.komentar} znakova).`);
  const kontaktiran = b.kontaktiran ? 1 : 0;
  const now = nowIso();
  await db.batch([
    db.prepare(`UPDATE slots SET contacted = ?, comment = ?, updated_by = ?, updated_at = ? WHERE id = ? AND status = 'Popunjen'`)
      .bind(kontaktiran, komentar, a.user.email, now, s.id),
    audit(db, { actor: a.user.email, actingAs: s.requester, action: 'kontakt', entity: 'slot', entityId: s.id, details: { kontaktiran: !!kontaktiran, komentar: !!komentar } }),
  ]);
  return done(c, 'Sačuvano');
});
