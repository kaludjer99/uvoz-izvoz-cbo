// Ko salje zahtev: korisnik iz sesije (ili dev mejla), sa statusom i ulogom iz baze.
// Frontendu se nikad ne veruje za mejl, ulogu ni opstinu.
import { bootstrapAdmins, devAuthEmail, type Env } from '../env';
import { sessionEmail } from '../auth/session';
import { audit } from '../lib/audit';
import { nowIso } from '../lib/util';
import { fail } from '../lib/errors';

export type Role = 'user' | 'coordinator' | 'admin';
export type Status = 'none' | 'pending' | 'active' | 'rejected' | 'disabled';

export interface AuthUser {
  email: string;
  name: string;
  role: Role;
  /** 'none' = prijavljen (samo u dev rezimu moguce), ali bez zapisa u users. */
  status: Status;
  municipality_id: number | null;
  /** Mejl iz BOOTSTRAP_ADMINS: uvek aktivan admin, ne moze se ukloniti ni degradirati. */
  bootstrap: boolean;
  hasPassword: boolean;
}

interface UserRow { email: string; name: string; role: Role; status: Exclude<Status, 'none'>; municipality_id: number | null; password_hash: string }

const SELECT_USER = 'SELECT email, name, role, status, municipality_id, password_hash FROM users WHERE email = ?';

/** Mejl iz BOOTSTRAP_ADMINS se upisuje (ili vraca) kao aktivan admin. */
export async function syncBootstrapAdmin(db: D1Database, email: string, row: UserRow | null): Promise<UserRow> {
  if (row && row.role === 'admin' && row.status === 'active') return row;
  const now = nowIso();
  await db.batch([
    db.prepare(`INSERT INTO users (email, role, status, created_by, created_at) VALUES (?, 'admin', 'active', 'bootstrap', ?)
      ON CONFLICT(email) DO UPDATE SET role = 'admin', status = 'active'`).bind(email, now),
    db.prepare('DELETE FROM user_scopes WHERE email = ?').bind(email),
    audit(db, { actor: 'sistem', action: 'bootstrap-admin', entity: 'user', entityId: email, details: { staro: row ? { role: row.role, status: row.status } : null } }),
  ]);
  return (await db.prepare(SELECT_USER).bind(email).first<UserRow>())!;
}

export async function loadUser(env: Env, request: Request): Promise<AuthUser | null> {
  const email = devAuthEmail(env, request) ?? (await sessionEmail(env.DB, request));
  if (!email) return null;
  let row = await env.DB.prepare(SELECT_USER).bind(email).first<UserRow>();
  const bootstrap = bootstrapAdmins(env).includes(email);
  if (bootstrap) row = await syncBootstrapAdmin(env.DB, email, row);
  if (!row) return { email, name: '', role: 'user', status: 'none', municipality_id: null, bootstrap: false, hasPassword: false };
  return {
    email: row.email, name: row.name, role: row.role, status: row.status,
    municipality_id: row.municipality_id, bootstrap, hasPassword: !!row.password_hash,
  };
}

const STATUS_MSG: Record<Status, string> = {
  none: 'Nemaš nalog. Pošalji zahtev za pristup.',
  pending: 'Tvoj zahtev za pristup još čeka odobrenje.',
  rejected: 'Tvoj zahtev za pristup je odbijen.',
  disabled: 'Pristup ti je uklonjen.',
  active: '',
};

/** Prijavljen korisnik bilo kog statusa, inace 401. */
export function requireLogin(user: AuthUser | null): AuthUser {
  if (!user) fail(401, 'Prijava je istekla. Prijavi se ponovo.', { prijava: true });
  return user!;
}

/** Samo aktivan nalog; ostali dobijaju 403 sa svojim statusom. */
export function requireActive(user: AuthUser | null): AuthUser {
  const u = requireLogin(user);
  if (u.status !== 'active') fail(403, STATUS_MSG[u.status], { status: u.status });
  return u;
}

export function requireAdmin(user: AuthUser | null): AuthUser {
  const u = requireActive(user);
  if (u.role !== 'admin') fail(403, 'Ovo može samo admin.');
  return u;
}
