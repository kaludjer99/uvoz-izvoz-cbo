// Kartica Pristup: zahtevi na cekanju, korisnici, dodavanje (pojedinacno i masovno), linkovi za lozinku.
// Admin sve; koordinator samo u svojoj nadleznosti N i samo nad obicnim korisnicima (vidi src/authz/policy.ts).
import { Router } from '../lib/router';
import type { AppEnv, Ctx } from '../types';
import { readJson } from '../types';
import { requireActive, type Role } from '../authz/context';
import { actorOf, canDecideFor, canManage, checkAssign, requirePanel, type Actor } from '../authz/policy';
import { normalizeScope, replaceScopeStatements, type ScopeItems } from '../authz/scope';
import { inviteLink, inviteStatements } from '../auth/session';
import { audit } from '../lib/audit';
import { activeMunicipalities, cleanName, cleanNote, cleanRole, municipality } from '../lib/validate';
import { EMAIL_RE, normEmail, nowIso, randomToken, sha256 } from '../lib/util';
import { fail } from '../lib/errors';
import { bootstrapAdmins } from '../env';
import { getSettings } from '../lib/settings';
import { MAX } from '../../public/shared/config.js';
import { findMunicipality } from '../../public/shared/text.js';

export const accessAdmin = new Router<AppEnv>();

interface Target { email: string; name: string; role: Role; status: string; municipality_id: number | null; password_hash: string }

async function panelActor(c: Ctx): Promise<Actor> {
  const a = await actorOf(c.env.DB, requireActive(c.get('user')));
  requirePanel(a);
  return a;
}

const target = (db: D1Database, email: string) =>
  db.prepare('SELECT email, name, role, status, municipality_id, password_hash FROM users WHERE email = ?').bind(email).first<Target>();

async function requireTarget(db: D1Database, raw: unknown): Promise<Target> {
  const t = await target(db, normEmail(raw));
  if (!t) fail(404, 'Korisnik nije pronađen.');
  return t!;
}

async function scopeFor(db: D1Database, role: Role, raw: unknown): Promise<ScopeItems | null> {
  if (role !== 'coordinator') return null;
  const s = await normalizeScope(db, raw);
  if (typeof s === 'string') fail(400, s);
  return s as ScopeItems;
}

/** Ostaje li bar jedan aktivan admin ako se ovom nalogu skine admin uloga ili pristup. */
async function otherActiveAdmins(db: D1Database, email: string): Promise<number> {
  const r = await db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status = 'active' AND email <> ?").bind(email).first<{ n: number }>();
  return r?.n ?? 0;
}

function inviteText(origin: string, email: string, link: string | null) {
  return link
    ? `Dobio si pristup aplikaciji Uvoz/izvoz kontrolora. Otvori ${link} i postavi lozinku za nalog ${email}. Link važi 7 dana.`
    : `Dobio si pristup aplikaciji Uvoz/izvoz kontrolora. Otvori ${origin} i prijavi se sa ${email}.`;
}

/** Naredbe za pozivni link (ako nalog nema lozinku) i tekst poziva za kopiranje. */
async function invitation(c: Ctx, email: string, hasPassword: boolean, by: string) {
  const origin = new URL(c.req.url).origin;
  if (hasPassword) return { stmts: [] as D1PreparedStatement[], poziv: { email, link: null as string | null, tekst: inviteText(origin, email, null) } };
  const token = randomToken();
  const link = inviteLink(c.req.raw, token);
  return { stmts: inviteStatements(c.env.DB, email, by, await sha256(token)), poziv: { email, link, tekst: inviteText(origin, email, link) } };
}

// ===================== Spisak =====================

accessAdmin.get('/list', async c => {
  const a = await panelActor(c);
  const db = c.env.DB;
  const canApprove = (await getSettings(db, c.env)).koordinatorOdobrava;
  const admin = a.user.role === 'admin';
  const visible = (mid: number | null) => admin || (mid != null && a.scope.managed.has(mid));

  const { results: users } = await db.prepare(`SELECT email, name, municipality_id, role, status, request_note, reject_reason, requested_at,
      decided_by, decided_at, created_by, created_at, last_login_at, password_hash <> '' AS has_password FROM users ORDER BY created_at`).all<Record<string, unknown> & { email: string; municipality_id: number | null; status: string; role: Role }>();
  const { results: scopes } = await db.prepare('SELECT email, region_id, municipality_id FROM user_scopes').all<{ email: string; region_id: number | null; municipality_id: number | null }>();
  const { results: rejected } = await db.prepare("SELECT email, MAX(decided_at) AS at FROM access_requests WHERE status = 'rejected' GROUP BY email").all<{ email: string; at: string }>();
  const { results: removed } = await db.prepare("SELECT entity_id AS email, MAX(at) AS at FROM audit_log WHERE action = 'uklonjen-pristup' GROUP BY entity_id").all<{ email: string; at: string }>();
  const { results: open } = await db.prepare("SELECT email, MAX(created_at) AS at FROM access_requests WHERE status = 'pending' GROUP BY email").all<{ email: string; at: string }>();
  const { results: resets } = await db.prepare(`SELECT p.email, p.at, u.name, u.municipality_id, u.role FROM password_resets p JOIN users u ON u.email = p.email ORDER BY p.at`).all<{ email: string; at: string; name: string; municipality_id: number | null; role: Role }>();
  const { results: history } = await db.prepare(`SELECT id, email, name, municipality_id, municipality_text, status, decided_by, decided_at, reason, created_at
      FROM access_requests WHERE status <> 'pending' ORDER BY id DESC LIMIT 200`).all<{ municipality_id: number | null }>();

  const byEmail = <T extends { email: string }>(rows: T[]) => new Map(rows.map(r => [r.email, r]));
  const rej = byEmail(rejected), rem = byEmail(removed), opn = byEmail(open);
  const boot = bootstrapAdmins(c.env);
  const scopeOf = (email: string) => ({
    regions: scopes.filter(s => s.email === email && s.region_id != null).map(s => s.region_id),
    municipalities: scopes.filter(s => s.email === email && s.municipality_id != null).map(s => s.municipality_id),
  });

  const list = users.filter(u => visible(u.municipality_id)).map(u => ({
    email: u.email, ime: u.name, opstinaId: u.municipality_id, uloga: u.role, status: u.status,
    napomena: u.request_note, razlog: u.reject_reason, zatrazeno: opn.get(u.email)?.at ?? u.requested_at,
    odlucio: u.decided_by, odluceno: u.decided_at, dodao: u.created_by, dodato: u.created_at, poslednjaPrijava: u.last_login_at,
    imaLozinku: !!u.has_password, stalniAdmin: boot.includes(u.email),
    ranijeOdbijen: rej.get(u.email)?.at ?? null, ranijeUklonjen: rem.get(u.email)?.at ?? null,
    nadleznost: u.role === 'coordinator' ? scopeOf(u.email) : null,
    moze: {
      odluka: u.status === 'pending' && canDecideFor(canApprove, a, u.municipality_id),
      izmena: canManage(a, u),
      ukloni: u.status === 'active' && canManage(a, u) && u.email !== a.user.email && !boot.includes(u.email),
      vrati: admin && (u.status === 'disabled' || u.status === 'rejected'),
      link: canManage(a, u),
    },
  }));

  return c.json({
    ja: a.user.email,
    uloga: a.user.role,
    koordinatorOdobrava: canApprove,
    korisnici: list,
    zahteviLozinke: resets.filter(r => visible(r.municipality_id) && canManage(a, r)).map(r => ({ email: r.email, ime: r.name, kada: r.at })),
    istorija: history.filter(h => visible(h.municipality_id)),
  });
});

// ===================== Odluke o zahtevima =====================

accessAdmin.post('/approve', async c => {
  const a = await panelActor(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const t = await requireTarget(db, b.email);
  if (t.status !== 'pending') fail(409, 'Ovaj zahtev više nije na čekanju. Osveži stranicu.');
  if (!canDecideFor((await getSettings(db, c.env)).koordinatorOdobrava, a, t.municipality_id)) fail(403, 'Nemaš pravo da odlučuješ o ovom zahtevu.');
  const ime = cleanName(b.ime ?? t.name);
  const m = await municipality(db, b.opstinaId ?? t.municipality_id);
  const role = cleanRole(b.uloga);
  checkAssign(a, role, m.id);
  const scope = await scopeFor(db, role, b.nadleznost);
  const now = nowIso();
  const res = await db.batch([
    db.prepare(`UPDATE users SET status = 'active', role = ?, name = ?, municipality_id = ?, reject_reason = '', decided_by = ?, decided_at = ?
      WHERE email = ? AND status = 'pending'`).bind(role, ime, m.id, a.user.email, now, t.email),
    ...replaceScopeStatements(db, t.email, scope),
    db.prepare("UPDATE access_requests SET status = 'approved', decided_by = ?, decided_at = ? WHERE email = ? AND status = 'pending'").bind(a.user.email, now, t.email),
    audit(db, { actor: a.user.email, action: 'odobren-pristup', entity: 'user', entityId: t.email, details: {
      staro: { status: t.status, ime: t.name, opstina: t.municipality_id, uloga: t.role },
      novo: { status: 'active', ime, opstina: m.id, uloga: role, nadleznost: scope },
    } }),
  ]);
  if (!res[0].meta.changes) fail(409, 'Ovaj zahtev više nije na čekanju. Osveži stranicu.');
  return c.json({ ok: true, msg: `Odobreno: ${ime} (${m.name}).` });
});

accessAdmin.post('/reject', async c => {
  const a = await panelActor(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const t = await requireTarget(db, b.email);
  if (t.status !== 'pending') fail(409, 'Ovaj zahtev više nije na čekanju. Osveži stranicu.');
  if (!canDecideFor((await getSettings(db, c.env)).koordinatorOdobrava, a, t.municipality_id)) fail(403, 'Nemaš pravo da odlučuješ o ovom zahtevu.');
  const razlog = cleanNote(b.razlog, MAX.razlog);
  const now = nowIso();
  await db.batch([
    db.prepare(`UPDATE users SET status = 'rejected', role = 'user', reject_reason = ?, decided_by = ?, decided_at = ? WHERE email = ? AND status = 'pending'`)
      .bind(razlog, a.user.email, now, t.email),
    db.prepare('DELETE FROM user_scopes WHERE email = ?').bind(t.email),
    db.prepare("UPDATE access_requests SET status = 'rejected', reason = ?, decided_by = ?, decided_at = ? WHERE email = ? AND status = 'pending'")
      .bind(razlog, a.user.email, now, t.email),
    audit(db, { actor: a.user.email, action: 'odbijen-pristup', entity: 'user', entityId: t.email, details: { razlog } }),
  ]);
  return c.json({ ok: true, msg: 'Zahtev je odbijen.' });
});

// Masovno: odobrava izabrane zahteve sa opstinama iz zahteva i ulogom korisnika.
accessAdmin.post('/bulk-approve', async c => {
  const a = await panelActor(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const emails = [...new Set((Array.isArray(b.emails) ? b.emails : []).map(normEmail))].slice(0, 300);
  if (!emails.length) fail(400, 'Izaberi bar jedan zahtev.');
  const now = nowIso();
  const canApprove = (await getSettings(db, c.env)).koordinatorOdobrava;
  const stmts: D1PreparedStatement[] = [];
  let ok = 0, skip = 0;
  for (const email of emails) {
    const t = await target(db, email);
    if (!t || t.status !== 'pending' || !t.municipality_id || !canDecideFor(canApprove, a, t.municipality_id)) { skip++; continue; }
    ok++;
    stmts.push(
      db.prepare(`UPDATE users SET status = 'active', role = 'user', reject_reason = '', decided_by = ?, decided_at = ? WHERE email = ? AND status = 'pending'`)
        .bind(a.user.email, now, email),
      db.prepare('DELETE FROM user_scopes WHERE email = ?').bind(email),
      db.prepare("UPDATE access_requests SET status = 'approved', decided_by = ?, decided_at = ? WHERE email = ? AND status = 'pending'").bind(a.user.email, now, email),
      audit(db, { actor: a.user.email, action: 'odobren-pristup', entity: 'user', entityId: email, details: { masovno: true, novo: { status: 'active', opstina: t.municipality_id, uloga: 'user' } } }),
    );
  }
  if (stmts.length) await db.batch(stmts);
  return c.json({ ok: true, msg: `Odobreno: ${ok}` + (skip ? `, preskočeno: ${skip}` : '') + '.' });
});

// ===================== Dodavanje korisnika =====================

accessAdmin.post('/add', async c => {
  const a = await panelActor(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const email = normEmail(b.email);
  if (!EMAIL_RE.test(email)) fail(400, 'Mejl adresa nije ispravna.');
  const ime = cleanName(b.ime);
  const m = await municipality(db, b.opstinaId);
  const role = cleanRole(b.uloga);
  checkAssign(a, role, m.id);
  const scope = await scopeFor(db, role, b.nadleznost);
  const t = await target(db, email);
  if (t?.status === 'active') fail(409, 'Korisnik sa ovim mejlom već ima pristup.');
  if (t && a.user.role !== 'admin') fail(403, 'Ovaj nalog već postoji. Odobri ga u zahtevima na čekanju, a vraćanje pristupa radi admin.');
  const now = nowIso();
  const inv = await invitation(c, email, !!t?.password_hash, a.user.email);
  const write = t
    ? db.prepare(`UPDATE users SET status = 'active', role = ?, name = ?, municipality_id = ?, reject_reason = '', decided_by = ?, decided_at = ? WHERE email = ?`)
      .bind(role, ime, m.id, a.user.email, now, email)
    : db.prepare(`INSERT INTO users (email, name, municipality_id, role, status, created_by, created_at, decided_by, decided_at)
      VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?)`).bind(email, ime, m.id, role, a.user.email, now, a.user.email, now);
  await db.batch([
    write,
    ...replaceScopeStatements(db, email, scope),
    db.prepare("UPDATE access_requests SET status = 'approved', decided_by = ?, decided_at = ? WHERE email = ? AND status = 'pending'").bind(a.user.email, now, email),
    ...inv.stmts,
    audit(db, { actor: a.user.email, action: t ? 'vracen-pristup' : 'dodat-korisnik', entity: 'user', entityId: email, details: {
      staro: t ? { status: t.status, uloga: t.role, opstina: t.municipality_id } : null,
      novo: { status: 'active', ime, opstina: m.id, uloga: role, nadleznost: scope },
    } }),
  ]);
  return c.json({ ok: true, msg: `Dodat: ${ime} (${m.name}).`, pozivi: [inv.poziv] });
});

interface BulkRow {
  red: number; email: string; ime: string; opstinaTekst: string;
  opstinaId: number | null; opstina: string | null; problem: string | null; poruka: string; predlog: { id: number; name: string } | null;
}

/** Deli red na mejl, ime i opstinu. Prepoznaje "mejl; ime; opstina" i "mejl, ime, opstina". */
function splitLine(line: string): string[] {
  const sep = line.includes(';') ? ';' : line.includes('\t') ? '\t' : ',';
  return line.split(sep).map(s => s.trim());
}

async function parseBulk(db: D1Database, a: Actor, text: string): Promise<BulkRow[]> {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length > 300) fail(400, 'Najviše 300 redova odjednom.');
  const muns = (await activeMunicipalities(db)).map(m => ({ id: m.id, name: m.name }));
  const { results: existing } = await db.prepare('SELECT email, status FROM users').all<{ email: string; status: string }>();
  const ex = new Map(existing.map(e => [e.email, e.status]));
  const seen = new Set<string>();
  const STATUS: Record<string, string> = { active: 'ima pristup', pending: 'čeka odobrenje', rejected: 'odbijen', disabled: 'uklonjen' };
  return lines.map((line, i) => {
    const p = splitLine(line);
    const email = normEmail(p[0]), ime = String(p[1] ?? '').slice(0, 300), opstinaTekst = p.slice(2).join(' ').trim();
    const row: BulkRow = { red: i + 1, email, ime, opstinaTekst, opstinaId: null, opstina: null, problem: null, poruka: '', predlog: null };
    const f = findMunicipality(opstinaTekst, muns);
    if (f.match) { row.opstinaId = f.match.id; row.opstina = f.match.name; }
    const set = (problem: string, poruka: string) => { if (!row.problem) { row.problem = problem; row.poruka = poruka; } };
    if (p.length < 3) set('format', 'Očekujem: mejl; ime; opština');
    if (!EMAIL_RE.test(email)) set('mejl', 'Neispravan mejl');
    if (!ime) set('ime', 'Nema imena');
    else if (ime.length > MAX.ime) set('ime', 'Ime je predugačko');
    if (seen.has(email)) set('duplikat', 'Mejl se ponavlja u spisku');
    seen.add(email);
    if (ex.has(email)) set('postoji', 'Već postoji (' + (STATUS[ex.get(email)!] ?? ex.get(email)) + ')');
    if (!f.match) { row.predlog = f.suggestion ? { id: f.suggestion.id, name: f.suggestion.name } : null; set('opstina', 'Nepoznata opština'); }
    else if (a.user.role !== 'admin' && !a.scope.managed.has(f.match.id)) set('nadleznost', 'Opština nije u tvojoj nadležnosti');
    return row;
  });
}

// Pregled pre upisa: ispravni redovi, nepoznate opstine (sa predlogom), duplikati, postojeci korisnici.
accessAdmin.post('/bulk-preview', async c => {
  const a = await panelActor(c);
  const b = await readJson(c);
  const rows = await parseBulk(c.env.DB, a, String(b.tekst ?? ''));
  return c.json({ redovi: rows, ispravnih: rows.filter(r => !r.problem).length });
});

// Upis posle potvrde. Svaki red se ponovo proverava; svi dobijaju ulogu korisnika.
accessAdmin.post('/bulk-commit', async c => {
  const a = await panelActor(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const input = (Array.isArray(b.redovi) ? b.redovi : []) as Array<Record<string, unknown>>;
  if (!input.length) fail(400, 'Nema redova za upis.');
  if (input.length > 300) fail(400, 'Najviše 300 redova odjednom.');
  const muns = new Map((await activeMunicipalities(db)).map(m => [m.id, m]));
  const seen = new Set<string>();
  const now = nowIso();
  const stmts: D1PreparedStatement[] = [];
  const pozivi = [];
  for (const [i, r] of input.entries()) {
    const email = normEmail(r.email);
    const where = `Red ${i + 1} (${email || 'bez mejla'}): `;
    if (!EMAIL_RE.test(email)) fail(400, where + 'neispravan mejl.');
    if (seen.has(email)) fail(400, where + 'mejl se ponavlja.');
    seen.add(email);
    const ime = String(r.ime ?? '').trim();
    if (!ime || ime.length > MAX.ime) fail(400, where + 'ime nedostaje ili je predugačko.');
    const m = muns.get(Number(r.opstinaId));
    if (!m) fail(400, where + 'izaberi opštinu.');
    if (a.user.role !== 'admin' && !a.scope.managed.has(m!.id)) fail(403, where + 'opština nije u tvojoj nadležnosti.');
    if (await target(db, email)) fail(409, where + 'korisnik već postoji.');
    const inv = await invitation(c, email, false, a.user.email);
    pozivi.push(inv.poziv);
    stmts.push(
      db.prepare(`INSERT INTO users (email, name, municipality_id, role, status, created_by, created_at, decided_by, decided_at)
        VALUES (?, ?, ?, 'user', 'active', ?, ?, ?, ?)`).bind(email, ime, m!.id, a.user.email, now, a.user.email, now),
      ...inv.stmts,
      audit(db, { actor: a.user.email, action: 'dodat-korisnik', entity: 'user', entityId: email, details: { masovno: true, novo: { ime, opstina: m!.id, uloga: 'user' } } }),
    );
  }
  await db.batch(stmts);
  return c.json({ ok: true, msg: `Dodato korisnika: ${pozivi.length}.`, pozivi });
});

// ===================== Izmena, uklanjanje, vracanje, link za lozinku =====================

accessAdmin.post('/update', async c => {
  const a = await panelActor(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const t = await requireTarget(db, b.email);
  if (!canManage(a, t)) fail(403, 'Nemaš pravo da menjaš ovaj nalog.');
  const ime = cleanName(b.ime ?? t.name);
  const m = await municipality(db, b.opstinaId ?? t.municipality_id);
  const role = cleanRole(b.uloga ?? t.role);
  checkAssign(a, role, m.id);
  const boot = bootstrapAdmins(c.env).includes(t.email);
  if (t.role === 'admin' && role !== 'admin') {
    if (t.email === a.user.email) fail(400, 'Ne možeš sebi da skineš admin ulogu.');
    if (boot) fail(400, 'Ovaj nalog je stalni admin (BOOTSTRAP_ADMINS) i ne može mu se skinuti uloga.');
    if (t.status === 'active' && (await otherActiveAdmins(db, t.email)) < 1) fail(400, 'Mora ostati bar jedan aktivan admin.');
  }
  // Koordinator ne menja nadleznost (i ne moze da dodeli ulogu koordinatora, vidi checkAssign).
  const scope = await scopeFor(db, role, b.nadleznost);
  const oldScope = await db.prepare('SELECT region_id, municipality_id FROM user_scopes WHERE email = ?').bind(t.email).all();
  await db.batch([
    db.prepare('UPDATE users SET name = ?, municipality_id = ?, role = ? WHERE email = ?').bind(ime, m.id, role, t.email),
    ...replaceScopeStatements(db, t.email, scope),
    audit(db, { actor: a.user.email, action: 'izmenjen-korisnik', entity: 'user', entityId: t.email, details: {
      staro: { ime: t.name, opstina: t.municipality_id, uloga: t.role, nadleznost: oldScope.results },
      novo: { ime, opstina: m.id, uloga: role, nadleznost: scope },
    } }),
  ]);
  return c.json({ ok: true, msg: 'Izmene su sačuvane.' });
});

accessAdmin.post('/disable', async c => {
  const a = await panelActor(c);
  const db = c.env.DB;
  const b = await readJson(c);
  const t = await requireTarget(db, b.email);
  if (t.email === a.user.email) fail(400, 'Ne možeš sebi da ukloniš pristup.');
  if (bootstrapAdmins(c.env).includes(t.email)) fail(400, 'Ovaj nalog je stalni admin (BOOTSTRAP_ADMINS) i ne može mu se ukloniti pristup.');
  if (!canManage(a, t)) fail(403, 'Nemaš pravo da ukloniš pristup ovom nalogu.');
  if (t.status !== 'active') fail(409, 'Ovaj nalog trenutno nema aktivan pristup.');
  const now = nowIso();
  // Uslov u WHERE: poslednji aktivan admin ne moze da se ukloni ni kad dva admina rade u isto vreme.
  const res = await db.batch([
    db.prepare(`UPDATE users SET status = 'disabled', decided_by = ?, decided_at = ? WHERE email = ? AND status = 'active'
      AND (role <> 'admin' OR (SELECT COUNT(*) FROM users WHERE role = 'admin' AND status = 'active' AND email <> ?) >= 1)`)
      .bind(a.user.email, now, t.email, t.email),
    audit(db, { actor: a.user.email, action: 'uklonjen-pristup', entity: 'user', entityId: t.email, details: { uloga: t.role, opstina: t.municipality_id } }),
  ]);
  if (!res[0].meta.changes) {
    await db.prepare("DELETE FROM audit_log WHERE id = ?").bind(res[1].meta.last_row_id).run();
    fail(400, 'Mora ostati bar jedan aktivan admin.');
  }
  return c.json({ ok: true, msg: 'Pristup je uklonjen.' });
});

accessAdmin.post('/enable', async c => {
  const a = await panelActor(c);
  if (a.user.role !== 'admin') fail(403, 'Pristup vraća admin.');
  const db = c.env.DB;
  const t = await requireTarget(db, (await readJson(c)).email);
  if (t.status !== 'disabled' && t.status !== 'rejected') fail(409, 'Ovaj nalog nije uklonjen ni odbijen.');
  if (!t.municipality_id && t.role !== 'admin') fail(400, 'Nalog nema opštinu. Prvo ga izmeni.');
  if (t.role === 'coordinator') {
    const n = await db.prepare('SELECT COUNT(*) AS n FROM user_scopes WHERE email = ?').bind(t.email).first<{ n: number }>();
    if (!n?.n) fail(400, 'Koordinator nema nadležnost. Prvo mu izaberi nadležnost (Izmeni).');
  }
  const now = nowIso();
  await db.batch([
    db.prepare(`UPDATE users SET status = 'active', reject_reason = '', decided_by = ?, decided_at = ? WHERE email = ?`).bind(a.user.email, now, t.email),
    audit(db, { actor: a.user.email, action: 'vracen-pristup', entity: 'user', entityId: t.email, details: { staro: t.status } }),
  ]);
  return c.json({ ok: true, msg: 'Pristup je vraćen.' });
});

// Brise samo zahtev "Zaboravljena lozinka?" sa spiska. Nalog, lozinka i vec napravljeni linkovi ostaju isti.
accessAdmin.post('/reset-delete', async c => {
  const a = await panelActor(c);
  const db = c.env.DB;
  const t = await requireTarget(db, (await readJson(c)).email);
  if (!canManage(a, t)) fail(403, 'Nemaš pravo da obrišeš zahtev ovog naloga.');
  const r = await db.prepare('DELETE FROM password_resets WHERE email = ? RETURNING email').bind(t.email).first();
  if (!r) fail(404, 'Ovaj zahtev za novu lozinku više ne postoji.');
  await audit(db, { actor: a.user.email, action: 'obrisan-zahtev-lozinka', entity: 'user', entityId: t.email }).run();
  return c.json({ ok: true, msg: 'Zahtev za novu lozinku je obrisan.' });
});

accessAdmin.post('/invite-link', async c => {
  const a = await panelActor(c);
  const db = c.env.DB;
  const t = await requireTarget(db, (await readJson(c)).email);
  if (!canManage(a, t)) fail(403, 'Nemaš pravo da praviš link za ovaj nalog.');
  const inv = await invitation(c, t.email, false, a.user.email);
  await db.batch([...inv.stmts, audit(db, { actor: a.user.email, action: 'link-lozinka', entity: 'user', entityId: t.email })]);
  const poziv = t.password_hash
    ? { ...inv.poziv, tekst: `Link za novu lozinku u aplikaciji Uvoz/izvoz kontrolora: ${inv.poziv.link} (nalog ${t.email}, važi 7 dana, jednokratan).` }
    : inv.poziv;
  return c.json({ ok: true, msg: 'Link je napravljen.', pozivi: [poziv] });
});
