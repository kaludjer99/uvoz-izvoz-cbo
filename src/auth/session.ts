// Sesije u kolacicu i jednokratni pozivni linkovi. Isti obrazac kao mapa-trenera (lib/auth.js):
// u kolacicu je nasumican token, u bazi samo njegov SHA-256, pa ni procurela baza ne daje pristup.
import { clientIp, inDays, nowIso, randomToken, sha256 } from '../lib/util';

export const SESSION_DAYS = 14;
export const INVITE_DAYS = 7;

const isHttps = (request: Request) => new URL(request.url).protocol === 'https:';

// Na https koristi __Host- prefiks: kolacic mora biti Secure, Path=/ i bez Domain, pa ga poddomen ne moze podmetnuti.
export const cookieName = (request: Request) => (isHttps(request) ? '__Host-uk_sesija' : 'uk_sesija');

export function readSessionToken(request: Request): string {
  const name = cookieName(request);
  for (const part of (request.headers.get('Cookie') || '').split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1);
  }
  return '';
}

// SameSite=Lax (ne Strict): link iz Telegrama ili mejla otvara aplikaciju vec prijavljenu.
// Zastitu od CSRF-a daje provera Origin zaglavlja na svim zahtevima koji menjaju podatke (src/guard.ts).
const attrs = (request: Request) => `Path=/; HttpOnly; SameSite=Lax${isHttps(request) ? '; Secure' : ''}`;
export const sessionCookie = (request: Request, token: string) =>
  `${cookieName(request)}=${token}; ${attrs(request)}; Max-Age=${SESSION_DAYS * 86400}`;
export const clearSessionCookie = (request: Request) => `${cookieName(request)}=; ${attrs(request)}; Max-Age=0`;

/** Nova sesija; vraca token za kolacic. */
export async function createSession(db: D1Database, request: Request, email: string): Promise<string> {
  const token = randomToken();
  const now = nowIso();
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
    db.prepare('INSERT INTO sessions (token_hash, email, created_at, expires_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(await sha256(token), email, now, inDays(SESSION_DAYS), clientIp(request), String(request.headers.get('User-Agent') || '').slice(0, 200)),
    db.prepare('UPDATE users SET last_login_at = ? WHERE email = ?').bind(now, email),
  ]);
  return token;
}

/** Mejl iz vazece sesije ili null. Sesija se produzava dok se koristi (najvise jednom dnevno upis). */
export async function sessionEmail(db: D1Database, request: Request): Promise<string | null> {
  const token = readSessionToken(request);
  if (!token || token.length > 100) return null;
  const h = await sha256(token);
  const row = await db.prepare('SELECT email, expires_at FROM sessions WHERE token_hash = ? AND expires_at > ?')
    .bind(h, nowIso()).first<{ email: string; expires_at: string }>();
  if (!row) return null;
  if (Date.parse(row.expires_at) - Date.now() < (SESSION_DAYS - 1) * 864e5) {
    await db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').bind(inDays(SESSION_DAYS), h).run();
  }
  return row.email;
}

export async function deleteSession(db: D1Database, request: Request): Promise<void> {
  const token = readSessionToken(request);
  if (token && token.length <= 100) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
}

/** Novi pozivni link za nalog (raniji neiskorisceni prestaju da vaze). Vraca token. */
export async function createInvite(db: D1Database, email: string, by: string): Promise<string> {
  const token = randomToken();
  await db.batch(inviteStatements(db, email, by, await sha256(token)));
  return token;
}

export const inviteStatements = (db: D1Database, email: string, by: string, tokenHash: string) => [
  db.prepare('DELETE FROM invites WHERE email = ? AND used_at IS NULL').bind(email),
  db.prepare('INSERT INTO invites (token_hash, email, created_at, expires_at, created_by) VALUES (?, ?, ?, ?, ?)')
    .bind(tokenHash, email, nowIso(), inDays(INVITE_DAYS), by),
];

/** Link nosi token u delu posle #, pa ga pregledac ne salje serveru i ne ostaje u logovima. */
export const inviteLink = (request: Request, token: string) => new URL(request.url).origin + '/prijava#poziv=' + token;

export interface InviteRow { token_hash: string; email: string; name: string; status: string; password_hash: string }

export async function findInvite(db: D1Database, token: string): Promise<InviteRow | null> {
  if (!token || token.length > 100) return null;
  return db.prepare(`SELECT i.token_hash, i.email, u.name, u.status, u.password_hash FROM invites i JOIN users u ON u.email = i.email
    WHERE i.token_hash = ? AND i.used_at IS NULL AND i.expires_at > ?`).bind(await sha256(token), nowIso()).first<InviteRow>();
}
