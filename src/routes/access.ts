// Zahtev za pristup iz ugla korisnika: samoregistracija, izmena, povlacenje, novi zahtev posle odbijanja ili uklanjanja.
// Statusi: (nema) → pending (sam), pending → (nema) (povuce), rejected/disabled → pending (novi zahtev).
import { Router } from '../lib/router';
import type { AppEnv } from '../types';
import { readJson } from '../types';
import { requireLogin, type AuthUser } from '../authz/context';
import { checkPassword, hashPassword } from '../auth/password';
import { clearSessionCookie, createSession, sessionCookie } from '../auth/session';
import { overLimit, pruneEvents, recordEvent } from '../lib/ratelimit';
import { audit } from '../lib/audit';
import { activeMunicipalities, cleanName, cleanNote, municipality } from '../lib/validate';
import { agoMs, clientIp, EMAIL_RE, normEmail, nowIso } from '../lib/util';
import { fail } from '../lib/errors';
import { getSettings } from '../lib/settings';

const DAY = 864e5;
const PER_EMAIL_DAY = 3;
const PER_IP_DAY = 10;

export const access = new Router<AppEnv>();

/** Spisak opstina za formu (javno: nije licni podatak). */
export async function opstineList(db: D1Database) {
  const ms = await activeMunicipalities(db);
  const regions: Array<{ id: number; name: string; opstine: Array<{ id: number; name: string; map: string | null }> }> = [];
  for (const m of ms) {
    let r = regions.find(x => x.id === m.region_id);
    if (!r) regions.push(r = { id: m.region_id, name: m.region, opstine: [] });
    r.opstine.push({ id: m.id, name: m.name, map: m.map_name ?? null });
  }
  return regions;
}

async function checkDailyLimit(db: D1Database, email: string) {
  const r = await db.prepare('SELECT COUNT(*) AS n FROM access_requests WHERE email = ? AND created_at > ?').bind(email, agoMs(DAY)).first<{ n: number }>();
  if ((r?.n ?? 0) >= PER_EMAIL_DAY) fail(429, `Najviše ${PER_EMAIL_DAY} zahteva dnevno. Pokušaj ponovo sutra.`);
}

async function readRequestFields(db: D1Database, b: Record<string, unknown>) {
  const ime = cleanName(b.ime);
  const m = await municipality(db, b.opstinaId);
  const napomena = cleanNote(b.napomena);
  return { ime, m, napomena };
}

const insertRequest = (db: D1Database, email: string, f: { ime: string; m: { id: number; name: string }; napomena: string }, now: string) =>
  db.prepare(`INSERT INTO access_requests (email, name, municipality_text, municipality_id, note, created_at, updated_at, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`).bind(email, f.ime, f.m.name, f.m.id, f.napomena, now, now);

// POST /api/access/register: nov nalog sa lozinkom i statusom pending (javno, bez sesije).
access.post('/register', async c => {
  const db = c.env.DB, ip = clientIp(c.req.raw);
  if (!(await getSettings(db, c.env)).prijemOtvoren) fail(403, 'Prijem novih zahteva za pristup je trenutno zatvoren. Javi se koordinatoru.');
  const b = await readJson(c);
  const email = normEmail(b.email);
  if (!EMAIL_RE.test(email)) fail(400, 'Unesi ispravan mejl.');
  const bad = checkPassword(b.lozinka);
  if (bad) fail(400, bad);
  const f = await readRequestFields(db, b);
  if (await overLimit(db, [['register-ip:' + ip, PER_IP_DAY, DAY]])) fail(429, 'Previše zahteva sa ove adrese. Pokušaj ponovo sutra.');
  await checkDailyLimit(db, email);
  await db.batch([recordEvent(db, 'register-ip:' + ip), pruneEvents(db)]);

  // Samoregistracija nikad ne dira postojeci nalog (inace bi neko preoteo nalog koji je admin otvorio).
  const exists = await db.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first();
  if (exists) fail(409, 'Za ovaj mejl nalog već postoji. Prijavi se, ili na stranici za prijavu izaberi "Zaboravljena lozinka?".');

  const now = nowIso();
  const res = await db.batch([
    db.prepare(`INSERT INTO users (email, password_hash, name, municipality_id, role, status, request_note, requested_at, created_by, created_at)
      VALUES (?, ?, ?, ?, 'user', 'pending', ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING`)
      .bind(email, await hashPassword(String(b.lozinka)), f.ime, f.m.id, f.napomena, now, email, now),
    insertRequest(db, email, f, now),
    audit(db, { actor: email, action: 'zahtev-pristup', entity: 'user', entityId: email, details: { ime: f.ime, opstina: f.m.name } }),
  ]);
  if (!res[0].meta.changes) {
    // Istovremeno je napravljen isti nalog: zahtev koji je usao u istoriju se ponistava.
    await db.prepare("UPDATE access_requests SET status = 'withdrawn' WHERE id = ?").bind(res[1].meta.last_row_id).run();
    fail(409, 'Za ovaj mejl nalog već postoji. Prijavi se, ili na stranici za prijavu izaberi "Zaboravljena lozinka?".');
  }
  const token = await createSession(db, c.req.raw, email);
  c.header('Set-Cookie', sessionCookie(c.req.raw, token));
  return c.json({ ok: true });
});

function requireStatus(user: AuthUser | null, ...allowed: AuthUser['status'][]): AuthUser {
  const u = requireLogin(user);
  if (!allowed.includes(u.status)) fail(409, 'Ova radnja trenutno nije moguća. Osveži stranicu.');
  return u;
}

// POST /api/access/update: izmena zahteva na cekanju (ne broji se u dnevni limit).
access.post('/update', async c => {
  const u = requireStatus(c.get('user'), 'pending');
  const db = c.env.DB;
  const f = await readRequestFields(db, await readJson(c));
  const now = nowIso();
  await db.batch([
    db.prepare("UPDATE users SET name = ?, municipality_id = ?, request_note = ? WHERE email = ? AND status = 'pending'").bind(f.ime, f.m.id, f.napomena, u.email),
    db.prepare(`UPDATE access_requests SET name = ?, municipality_text = ?, municipality_id = ?, note = ?, updated_at = ?
      WHERE id = (SELECT MAX(id) FROM access_requests WHERE email = ? AND status = 'pending')`).bind(f.ime, f.m.name, f.m.id, f.napomena, now, u.email),
    audit(db, { actor: u.email, action: 'izmena-zahteva-pristupa', entity: 'user', entityId: u.email, details: { ime: f.ime, opstina: f.m.name } }),
  ]);
  return c.json({ ok: true, msg: 'Zahtev je izmenjen.' });
});

// POST /api/access/withdraw: povlacenje zahteva. Nalog se brise (ostaje samo u istoriji zahteva i dnevniku).
access.post('/withdraw', async c => {
  const u = requireStatus(c.get('user'), 'pending');
  const db = c.env.DB;
  await db.batch([
    db.prepare("UPDATE access_requests SET status = 'withdrawn', decided_by = ?, decided_at = ? WHERE email = ? AND status = 'pending'").bind(u.email, nowIso(), u.email),
    db.prepare("DELETE FROM users WHERE email = ? AND status = 'pending'").bind(u.email),
    audit(db, { actor: u.email, action: 'povucen-zahtev', entity: 'user', entityId: u.email }),
  ]);
  c.header('Set-Cookie', clearSessionCookie(c.req.raw));
  return c.json({ ok: true, msg: 'Zahtev je povučen.' });
});

// POST /api/access/resubmit: novi zahtev posle odbijanja ili uklanjanja pristupa.
access.post('/resubmit', async c => {
  const u = requireStatus(c.get('user'), 'rejected', 'disabled');
  if (u.bootstrap) fail(409, 'Ovaj nalog je uvek aktivan.');
  const db = c.env.DB;
  const f = await readRequestFields(db, await readJson(c));
  await checkDailyLimit(db, u.email);
  const now = nowIso();
  await db.batch([
    // Uloga i nadleznost se ponistavaju: o njima ponovo odlucuje onaj ko odobrava.
    db.prepare(`UPDATE users SET status = 'pending', role = 'user', name = ?, municipality_id = ?, request_note = ?, requested_at = ?,
      reject_reason = '', decided_by = NULL, decided_at = NULL WHERE email = ?`).bind(f.ime, f.m.id, f.napomena, now, u.email),
    db.prepare('DELETE FROM user_scopes WHERE email = ?').bind(u.email),
    insertRequest(db, u.email, f, now),
    audit(db, { actor: u.email, action: 'ponovni-zahtev', entity: 'user', entityId: u.email, details: { staro: u.status, ime: f.ime, opstina: f.m.name } }),
  ]);
  return c.json({ ok: true, msg: 'Zahtev je poslat.' });
});
