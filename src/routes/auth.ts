// Prijava, odjava, zaboravljena lozinka i postavljanje lozinke iz pozivnog linka.
// Isti tok kao u mapa-trenera (functions/api/auth/*), sa istim ogranicenjima pokusaja.
import { Router } from '../lib/router';
import type { AppEnv } from '../types';
import { readJson } from '../types';
import { checkPassword, DUMMY_HASH, hashPassword, verifyPassword } from '../auth/password';
import { clearSessionCookie, createSession, deleteSession, findInvite, readSessionToken, sessionCookie } from '../auth/session';
import { overLimit, pruneEvents, recordEvent } from '../lib/ratelimit';
import { audit } from '../lib/audit';
import { clientIp, EMAIL_RE, normEmail, nowIso, sha256 } from '../lib/util';
import { requireLogin } from '../authz/context';
import { fail } from '../lib/errors';

const MIN15 = 15 * 60e3;
const WRONG = 'Pogrešan mejl ili lozinka.';
const BAD_LINK = 'Link nije važeći ili je istekao. Zatraži novi od administratora ili koordinatora.';

export const auth = new Router<AppEnv>();

auth.post('/login', async c => {
  const b = await readJson(c);
  const email = normEmail(b.email), lozinka = String(b.lozinka ?? '');
  if (!email || !lozinka) fail(400, 'Unesi mejl i lozinku.');
  if (lozinka.length > 200) fail(401, WRONG);
  const db = c.env.DB, ip = clientIp(c.req.raw);
  if (await overLimit(db, [['login-email:' + email, 5, MIN15], ['login-ip:' + ip, 20, MIN15]])) {
    fail(429, 'Previše pogrešnih pokušaja. Sačekaj 15 minuta.');
  }
  const row = await db.prepare('SELECT email, password_hash FROM users WHERE email = ?').bind(email).first<{ email: string; password_hash: string }>();
  // lozinka se proverava i kad nalog ne postoji, da se iz brzine odgovora ne vidi ko ima nalog
  const ok = await verifyPassword(lozinka, row?.password_hash || DUMMY_HASH);
  if (!row || !row.password_hash || !ok) {
    await db.batch([recordEvent(db, 'login-email:' + email), recordEvent(db, 'login-ip:' + ip), pruneEvents(db)]);
    fail(401, WRONG);
  }
  const token = await createSession(db, c.req.raw, email);
  await audit(db, { actor: email, action: 'prijava', entity: 'user', entityId: email }).run();
  c.header('Set-Cookie', sessionCookie(c.req.raw, token));
  return c.json({ ok: true });
});

auth.post('/logout', async c => {
  await deleteSession(c.env.DB, c.req.raw);
  c.header('Set-Cookie', clearSessionCookie(c.req.raw));
  return c.json({ ok: true });
});

// "Zaboravljena lozinka?": admin (ili koordinator) vidi zahtev na kartici Pristup i pravi novi link.
// Odgovor je uvek isti, da se ne moze proveriti ko ima nalog.
auth.post('/forgot', async c => {
  const b = await readJson(c);
  const email = normEmail(b.email);
  if (!EMAIL_RE.test(email)) fail(400, 'Unesi ispravan mejl.');
  const db = c.env.DB, ip = clientIp(c.req.raw);
  if (await overLimit(db, [['forgot-ip:' + ip, 5, MIN15]])) fail(429, 'Previše zahteva. Sačekaj 15 minuta.');
  const stmts = [recordEvent(db, 'forgot-ip:' + ip)];
  const u = await db.prepare('SELECT email FROM users WHERE email = ?').bind(email).first();
  if (u) {
    stmts.push(
      db.prepare(`INSERT INTO password_resets (email, at, ip) VALUES (?, ?, ?)
        ON CONFLICT(email) DO UPDATE SET at = excluded.at, ip = excluded.ip`).bind(email, nowIso(), ip),
      audit(db, { actor: email, action: 'zahtev-lozinka', entity: 'user', entityId: email }),
    );
  }
  await db.batch(stmts);
  return c.json({ ok: true, poruka: 'Zahtev je poslat. Kad administrator ili koordinator napravi link za novu lozinku, poslaće ti ga.' });
});

// Token je u telu zahteva (ne u URL-u), da ne ostane u logovima.
auth.post('/invite/check', async c => {
  const b = await readJson(c);
  const inv = await findInvite(c.env.DB, String(b.token ?? ''));
  if (!inv) fail(404, BAD_LINK);
  return c.json({ email: inv!.email, ime: inv!.name, nova: !inv!.password_hash });
});

auth.post('/invite/accept', async c => {
  const b = await readJson(c);
  const db = c.env.DB, ip = clientIp(c.req.raw);
  if (await overLimit(db, [['invite-ip:' + ip, 20, MIN15]])) fail(429, 'Previše pokušaja. Sačekaj 15 minuta.');
  const inv = await findInvite(db, String(b.token ?? ''));
  if (!inv) {
    await recordEvent(db, 'invite-ip:' + ip).run();
    fail(404, BAD_LINK);
  }
  const bad = checkPassword(b.lozinka);
  if (bad) fail(400, bad);
  const i = inv!;
  const hash = await hashPassword(String(b.lozinka));
  // Link se prvo "zauzme" jednom naredbom: od dva istovremena koriscenja istog linka uspeva samo prvo.
  const claim = await db.prepare('UPDATE invites SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?')
    .bind(nowIso(), i.token_hash, nowIso()).run();
  if (!claim.meta.changes) fail(404, BAD_LINK);
  // Stare sesije se gase (npr. posle zaboravljene lozinke), pa se pravi nova.
  await db.batch([
    db.prepare('UPDATE users SET password_hash = ? WHERE email = ?').bind(hash, i.email),
    db.prepare('DELETE FROM sessions WHERE email = ?').bind(i.email),
    db.prepare('DELETE FROM password_resets WHERE email = ?').bind(i.email),
    audit(db, { actor: i.email, action: i.password_hash ? 'nova-lozinka' : 'aktivacija', entity: 'user', entityId: i.email }),
  ]);
  const token = await createSession(db, c.req.raw, i.email);
  c.header('Set-Cookie', sessionCookie(c.req.raw, token));
  return c.json({ ok: true });
});

// Promena lozinke prijavljenog korisnika: trazi se trenutna lozinka; posle promene se gase sve druge sesije.
auth.post('/change-password', async c => {
  const u = requireLogin(c.get('user'));
  const b = await readJson(c);
  const db = c.env.DB;
  const key = 'login-email:' + u.email;
  if (await overLimit(db, [[key, 5, MIN15]])) fail(429, 'Previše pogrešnih pokušaja. Sačekaj 15 minuta.');
  const row = await db.prepare('SELECT password_hash FROM users WHERE email = ?').bind(u.email).first<{ password_hash: string }>();
  const stara = String(b.stara ?? '');
  if (!row || !row.password_hash || stara.length > 200 || !(await verifyPassword(stara, row.password_hash))) {
    await db.batch([recordEvent(db, key), pruneEvents(db)]);
    fail(400, 'Trenutna lozinka nije tačna.');
  }
  const bad = checkPassword(b.nova);
  if (bad) fail(400, bad);
  if (String(b.nova) === stara) fail(400, 'Nova lozinka mora biti drugačija od trenutne.');
  const token = readSessionToken(c.req.raw);
  const keep = token ? await sha256(token) : '';
  await db.batch([
    db.prepare('UPDATE users SET password_hash = ? WHERE email = ?').bind(await hashPassword(String(b.nova)), u.email),
    db.prepare('DELETE FROM sessions WHERE email = ? AND token_hash <> ?').bind(u.email, keep),
    db.prepare('DELETE FROM invites WHERE email = ? AND used_at IS NULL').bind(u.email),
    db.prepare('DELETE FROM password_resets WHERE email = ?').bind(u.email),
    audit(db, { actor: u.email, action: 'promena-lozinke', entity: 'user', entityId: u.email }),
  ]);
  return c.json({ ok: true, msg: 'Lozinka je promenjena. Na drugim uređajima treba se ponovo prijaviti.' });
});
