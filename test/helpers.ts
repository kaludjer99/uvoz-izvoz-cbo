// Pomocne funkcije za testove: pozivi API-ja kao iz pregledaca, pravljenje naloga, prijava.
import { env } from 'cloudflare:workers';
import app from '../src/app';
import { hashPassword } from '../src/auth/password';
import type { Env } from '../src/env';

export const ORIGIN = 'https://uvoz.test';
export const testEnv = env as unknown as Env;

let ipSeq = 0;
/** Svaki poziv dobija svoju IP adresu, da se ogranicenja po IP-u u testovima ne mesaju (osim kad se zada ip). */
const nextIp = () => `10.0.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`;

export interface CallOpts {
  method?: string;
  body?: unknown;
  cookie?: string;
  env?: Partial<Env>;
  origin?: string | null;
  contentType?: string | null;
  ip?: string;
  base?: string;
  headers?: Record<string, string>;
}

export function call(path: string, o: CallOpts = {}): Promise<Response> {
  const method = o.method ?? (o.body !== undefined ? 'POST' : 'GET');
  const h = new Headers({ 'CF-Connecting-IP': o.ip ?? nextIp() });
  if (method !== 'GET') {
    if (o.origin !== null) h.set('Origin', o.origin ?? o.base ?? ORIGIN);
    if (o.contentType !== null) h.set('Content-Type', o.contentType ?? 'application/json');
  }
  if (o.cookie) h.set('Cookie', o.cookie);
  for (const [k, v] of Object.entries(o.headers ?? {})) h.set(k, v);
  return Promise.resolve(app.request((o.base ?? ORIGIN) + path, {
    method, headers: h, body: o.body !== undefined ? JSON.stringify(o.body) : method === 'GET' ? undefined : '{}',
  }, { ...env, ...o.env }));
}

let seq = 0;
export const uniqueEmail = (prefix = 'k') => `${prefix}${Date.now().toString(36)}${++seq}@test.rs`;

export interface MakeUser {
  password?: string | null;
  role?: 'user' | 'coordinator' | 'admin';
  status?: 'pending' | 'active' | 'rejected' | 'disabled';
  municipalityId?: number | null;
  name?: string;
}

export async function makeUser(email: string, u: MakeUser = {}): Promise<string> {
  const hash = u.password === null ? '' : await hashPassword(u.password ?? 'lozinka-za-test');
  await testEnv.DB.prepare(`INSERT INTO users (email, password_hash, name, municipality_id, role, status, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'test', ?)`)
    .bind(email, hash, u.name ?? 'Test Korisnik', u.municipalityId === undefined ? 1 : u.municipalityId, u.role ?? 'user', u.status ?? 'active', new Date().toISOString())
    .run();
  return email;
}

/** "ime=vrednost" iz Set-Cookie zaglavlja (za slanje u sledecem zahtevu). */
export function cookieFrom(res: Response): string {
  const sc = res.headers.get('Set-Cookie') || '';
  return sc.split(';')[0];
}

export async function login(email: string, lozinka = 'lozinka-za-test'): Promise<string> {
  const res = await call('/api/auth/login', { body: { email, lozinka } });
  if (res.status !== 200) throw new Error('Prijava nije uspela: ' + res.status + ' ' + (await res.text()));
  return cookieFrom(res);
}

export async function json<T = Record<string, unknown>>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

/** Poziv kao zadati nalog (dev prijava na localhost-u, bez PBKDF2, da testovi budu brzi). */
export function asUser(email: string, extra: Partial<Env> = {}, actAs?: number): CallOpts {
  return {
    base: 'http://localhost:8788',
    env: { ENVIRONMENT: 'development', DEV_AUTH_EMAIL: email, ...extra },
    headers: actAs ? { 'X-Act-As': String(actAs) } : {},
  };
}

export const municipalityId = async (name: string) =>
  (await testEnv.DB.prepare('SELECT id FROM municipalities WHERE name = ?').bind(name).first<{ id: number }>())!.id;

/** Ispravan JMBG za datum rodjenja (kontrolna cifra po mod 11). */
export function makeJmbg(dd: number, mm: number, yyyy: number, rr = 71, bbb = 123): string {
  const p = (n: number, l: number) => String(n).padStart(l, '0');
  const s12 = p(dd, 2) + p(mm, 2) + p(yyyy % 1000, 3) + p(rr, 2) + p(bbb, 3);
  const d = s12.split('').map(Number);
  const w = [7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 6; i++) sum += w[i] * (d[i] + d[i + 6]);
  let m = 11 - (sum % 11);
  if (m > 9) m = 0;
  return s12 + m;
}
