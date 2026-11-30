import { describe, expect, it } from 'vitest';
import { onRequest as pagesMiddleware } from '../../functions/_middleware';
import { createInvite, SESSION_DAYS } from '../../src/auth/session';
import { sha256 } from '../../src/lib/util';
import { call, cookieFrom, json, login, makeUser, testEnv, uniqueEmail } from '../helpers';
import type { Env } from '../../src/env';

/** Minimalan Pages kontekst za poziv middleware-a (bez ASSETS bindinga). */
function pagesCtx(url: string, env: Env, next: () => Response) {
  return {
    request: new Request(url), env, params: {}, data: {}, functionPath: '/',
    next: async () => next(), waitUntil: () => {}, passThroughOnException: () => {},
  } as unknown as Parameters<typeof pagesMiddleware>[0];
}

describe('DEV_AUTH_EMAIL (lazna prijava za lokalni razvoj)', () => {
  it('van developmenta server odbija SVE zahteve (fail closed)', async () => {
    for (const ENVIRONMENT of ['production', 'preview', undefined]) {
      const e = { ENVIRONMENT, DEV_AUTH_EMAIL: 'glavni@test.rs' };
      expect((await call('/api/me', { env: e })).status).toBe(500);
      expect((await call('/api/auth/login', { env: e, body: { email: 'a@b.rs', lozinka: 'x' } })).status).toBe(500);
    }
  });

  it('fail closed vazi i za Pages middleware (stranice i statiku)', async () => {
    const res = await pagesMiddleware(pagesCtx('https://uvoz.test/', { ...testEnv, ENVIRONMENT: 'production', DEV_AUTH_EMAIL: 'glavni@test.rs' }, () => new Response('stranica')));
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain('stranica');
  });

  it('u developmentu na localhost-u radi kao zadati nalog', async () => {
    const email = await makeUser(uniqueEmail('dev'));
    const res = await call('/api/me', { base: 'http://localhost:8788', env: { ENVIRONMENT: 'development', DEV_AUTH_EMAIL: email } });
    expect(res.status).toBe(200);
    expect((await json(res)).email).toBe(email);
  });

  it('u developmentu, ali ne na localhost-u, ne preskace prijavu', async () => {
    const email = await makeUser(uniqueEmail('dev'));
    const res = await call('/api/me', { env: { ENVIRONMENT: 'development', DEV_AUTH_EMAIL: email } });
    expect(res.status).toBe(401);
  });
});

describe('prijava i sesija', () => {
  it('bez sesije API vraca 401', async () => {
    const res = await call('/api/me');
    expect(res.status).toBe(401);
    expect((await json(res)).prijava).toBe(true);
  });

  it('ispravna prijava postavlja bezbedan kolacic, a /api/me vraca nalog', async () => {
    const email = await makeUser(uniqueEmail());
    const res = await call('/api/auth/login', { body: { email: email.toUpperCase(), lozinka: 'lozinka-za-test' } });
    expect(res.status).toBe(200);
    const sc = res.headers.get('Set-Cookie')!;
    expect(sc).toMatch(/^__Host-uk_sesija=/);
    expect(sc).toContain('HttpOnly');
    expect(sc).toContain('Secure');
    expect(sc).toContain('SameSite=Lax');
    expect(sc).toContain('Path=/');
    const me = await json(await call('/api/me', { cookie: cookieFrom(res) }));
    expect(me.email).toBe(email);
    expect(me.status).toBe('active');
  });

  it('u bazi je samo hes tokena, ne sam token', async () => {
    const email = await makeUser(uniqueEmail());
    const cookie = await login(email);
    const token = cookie.split('=')[1];
    const row = await testEnv.DB.prepare('SELECT token_hash FROM sessions WHERE email = ?').bind(email).first<{ token_hash: string }>();
    expect(row!.token_hash).toBe(await sha256(token));
    expect(row!.token_hash).not.toBe(token);
  });

  it('pogresna lozinka i nepostojeci nalog daju istu poruku', async () => {
    const email = await makeUser(uniqueEmail());
    const a = await call('/api/auth/login', { body: { email, lozinka: 'pogresna-lozinka' } });
    const b = await call('/api/auth/login', { body: { email: uniqueEmail('nema'), lozinka: 'pogresna-lozinka' } });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect((await json(a)).error).toBe((await json(b)).error);
  });

  it('nalog bez lozinke (ceka pozivni link) ne moze da se prijavi', async () => {
    const email = await makeUser(uniqueEmail(), { password: null });
    expect((await call('/api/auth/login', { body: { email, lozinka: '' } })).status).toBe(400);
    expect((await call('/api/auth/login', { body: { email, lozinka: 'bilo-koja-lozinka' } })).status).toBe(401);
  });

  it('posle 5 pogresnih pokusaja za isti mejl blokira se i tacna lozinka', async () => {
    const email = await makeUser(uniqueEmail());
    for (let i = 0; i < 5; i++) expect((await call('/api/auth/login', { body: { email, lozinka: 'pogresna-' + i } })).status).toBe(401);
    expect((await call('/api/auth/login', { body: { email, lozinka: 'lozinka-za-test' } })).status).toBe(429);
  });

  it('posle 20 pogresnih pokusaja sa iste IP adrese blokira se i drugi nalog', async () => {
    const ip = '192.0.2.77';
    for (let i = 0; i < 20; i++) await call('/api/auth/login', { ip, body: { email: uniqueEmail('x'), lozinka: 'pogresna' } });
    const email = await makeUser(uniqueEmail());
    expect((await call('/api/auth/login', { ip, body: { email, lozinka: 'lozinka-za-test' } })).status).toBe(429);
  }, 60_000);

  it('istekla sesija ne vazi', async () => {
    const email = await makeUser(uniqueEmail());
    const cookie = await login(email);
    await testEnv.DB.prepare('UPDATE sessions SET expires_at = ? WHERE email = ?').bind(new Date(Date.now() - 1000).toISOString(), email).run();
    expect((await call('/api/me', { cookie })).status).toBe(401);
  });

  it('sesija se produzava dok se koristi', async () => {
    const email = await makeUser(uniqueEmail());
    const cookie = await login(email);
    const soon = new Date(Date.now() + 2 * 864e5).toISOString();
    await testEnv.DB.prepare('UPDATE sessions SET expires_at = ? WHERE email = ?').bind(soon, email).run();
    expect((await call('/api/me', { cookie })).status).toBe(200);
    const row = await testEnv.DB.prepare('SELECT expires_at FROM sessions WHERE email = ?').bind(email).first<{ expires_at: string }>();
    expect(Date.parse(row!.expires_at)).toBeGreaterThan(Date.now() + (SESSION_DAYS - 1) * 864e5);
  });

  it('odjava brise sesiju', async () => {
    const email = await makeUser(uniqueEmail());
    const cookie = await login(email);
    const out = await call('/api/auth/logout', { cookie, body: {} });
    expect(out.status).toBe(200);
    expect(out.headers.get('Set-Cookie')).toContain('Max-Age=0');
    expect((await call('/api/me', { cookie })).status).toBe(401);
  });

  it('obrisan nalog gubi sesiju odmah', async () => {
    const email = await makeUser(uniqueEmail());
    const cookie = await login(email);
    await testEnv.DB.prepare('DELETE FROM users WHERE email = ?').bind(email).run();
    expect((await call('/api/me', { cookie })).status).toBe(401);
  });

  it('nalog sa statusom disabled moze da se prijavi, ali vidi samo svoj status', async () => {
    const email = await makeUser(uniqueEmail(), { status: 'disabled' });
    const cookie = await login(email);
    expect((await json(await call('/api/me', { cookie }))).status).toBe('disabled');
  });
});

describe('pozivni link (postavljanje lozinke)', () => {
  it('link postavlja lozinku, prijavljuje i ne moze se iskoristiti dva puta', async () => {
    const email = await makeUser(uniqueEmail(), { password: null });
    const token = await createInvite(testEnv.DB, email, 'admin@test.rs');
    const chk = await call('/api/auth/invite/check', { body: { token } });
    expect(chk.status).toBe(200);
    expect(await json(chk)).toMatchObject({ email, nova: true });

    expect((await call('/api/auth/invite/accept', { body: { token, lozinka: 'kratka' } })).status).toBe(400);
    const ok = await call('/api/auth/invite/accept', { body: { token, lozinka: 'nova lozinka 2026' } });
    expect(ok.status).toBe(200);
    expect((await call('/api/me', { cookie: cookieFrom(ok) })).status).toBe(200);

    expect((await call('/api/auth/invite/accept', { body: { token, lozinka: 'druga lozinka 2026' } })).status).toBe(404);
    expect((await call('/api/auth/invite/check', { body: { token } })).status).toBe(404);
    await login(email, 'nova lozinka 2026');
  });

  it('nova lozinka gasi stare sesije i zahtev za novu lozinku', async () => {
    const email = await makeUser(uniqueEmail());
    const old = await login(email);
    await call('/api/auth/forgot', { body: { email } });
    expect(await testEnv.DB.prepare('SELECT 1 FROM password_resets WHERE email = ?').bind(email).first()).not.toBeNull();
    const token = await createInvite(testEnv.DB, email, 'admin@test.rs');
    expect(await json(await call('/api/auth/invite/check', { body: { token } }))).toMatchObject({ nova: false });
    expect((await call('/api/auth/invite/accept', { body: { token, lozinka: 'sasvim nova lozinka' } })).status).toBe(200);
    expect((await call('/api/me', { cookie: old })).status).toBe(401);
    expect(await testEnv.DB.prepare('SELECT 1 FROM password_resets WHERE email = ?').bind(email).first()).toBeNull();
  });

  it('dva istovremena koriscenja istog linka: uspeva tacno jedno', async () => {
    const email = await makeUser(uniqueEmail(), { password: null });
    const token = await createInvite(testEnv.DB, email, 'admin@test.rs');
    const res = await Promise.all([1, 2, 3].map(i => call('/api/auth/invite/accept', { body: { token, lozinka: 'lozinka broj ' + i } })));
    expect(res.map(r => r.status).sort()).toEqual([200, 404, 404]);
  });

  it('istekao link ne vazi, a novi link ponistava stari', async () => {
    const email = await makeUser(uniqueEmail(), { password: null });
    const t1 = await createInvite(testEnv.DB, email, 'admin@test.rs');
    const t2 = await createInvite(testEnv.DB, email, 'admin@test.rs');
    expect((await call('/api/auth/invite/check', { body: { token: t1 } })).status).toBe(404);
    await testEnv.DB.prepare('UPDATE invites SET expires_at = ? WHERE email = ?').bind(new Date(Date.now() - 1000).toISOString(), email).run();
    expect((await call('/api/auth/invite/check', { body: { token: t2 } })).status).toBe(404);
  });
});

describe('zaboravljena lozinka', () => {
  it('isti odgovor bez obzira da li nalog postoji', async () => {
    const email = await makeUser(uniqueEmail());
    const a = await json(await call('/api/auth/forgot', { body: { email } }));
    const b = await json(await call('/api/auth/forgot', { body: { email: uniqueEmail('nema') } }));
    expect(a).toEqual(b);
  });
});

describe('BOOTSTRAP_ADMINS', () => {
  it('mejl iz liste je uvek aktivan admin, i kad ga neko degradira', async () => {
    const email = 'glavni@test.rs';
    await testEnv.DB.prepare(`INSERT INTO users (email, password_hash, role, status, created_at) VALUES (?, '', 'user', 'disabled', ?)
      ON CONFLICT(email) DO UPDATE SET role = 'user', status = 'disabled'`).bind(email, new Date().toISOString()).run();
    const res = await call('/api/me', { base: 'http://localhost:8788', env: { ENVIRONMENT: 'development', DEV_AUTH_EMAIL: email } });
    expect(await json(res)).toMatchObject({ email, uloga: 'admin', status: 'active' });
    const row = await testEnv.DB.prepare('SELECT role, status FROM users WHERE email = ?').bind(email).first();
    expect(row).toEqual({ role: 'admin', status: 'active' });
  });
});

describe('CSRF i zaglavlja', () => {
  it('izmena bez Origin, sa tudjim Origin-om ili bez JSON-a se odbija', async () => {
    const email = await makeUser(uniqueEmail());
    const body = { email, lozinka: 'lozinka-za-test' };
    expect((await call('/api/auth/login', { body, origin: null })).status).toBe(403);
    expect((await call('/api/auth/login', { body, origin: 'https://zli-sajt.example' })).status).toBe(403);
    expect((await call('/api/auth/login', { body, contentType: 'text/plain' })).status).toBe(403);
    expect((await call('/api/auth/login', { body })).status).toBe(200);
  });

  it('API odgovori imaju bezbednosna zaglavlja i ne kesiraju se', async () => {
    for (const res of [await call('/api/me'), await call('/api/nepostoji'), await call('/api/auth/login', { body: { email: 'a', lozinka: '' } })]) {
      expect(res.headers.get('Content-Security-Policy')).toContain("script-src 'self'");
      expect(res.headers.get('X-Frame-Options')).toBe('DENY');
      expect(res.headers.get('Referrer-Policy')).toBe('no-referrer');
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(res.headers.get('Strict-Transport-Security')).toContain('max-age=');
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    }
  });

  it('Pages middleware preusmerava aplikaciju bez sesije na /prijava, a stranicu za prijavu pusta', async () => {
    const mk = (path: string) => pagesCtx('https://uvoz.test' + path, testEnv, () => new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }));
    const app = await pagesMiddleware(mk('/'));
    expect(app.status).toBe(302);
    expect(app.headers.get('Location')).toBe('/prijava');
    const pr = await pagesMiddleware(mk('/prijava'));
    expect(pr.status).toBe(200);
    expect(pr.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
  });
});

describe('ogranicenje broja izmena', () => {
  it('posle limita izmene po korisniku se odbijaju sa 429, a citanje radi', async () => {
    const email = await makeUser(uniqueEmail('lim'), { municipalityId: 1 });
    const o = { base: 'http://localhost:8788', env: { ENVIRONMENT: 'development', DEV_AUTH_EMAIL: email, WRITE_LIMIT_PER_MIN: '3' } };
    const body = { funkcija: 'ČBO', prioritet: 'Visok', glasanje: 'Glasaju pa putuju', broj: 1 };
    for (let i = 0; i < 3; i++) expect((await call('/api/requests/create', { ...o, body })).status).toBe(200);
    const r = await call('/api/requests/create', { ...o, body });
    expect(r.status).toBe(429);
    expect((await json(r)).error).toMatch(/Previše izmena/);
    expect((await call('/api/state', o)).status).toBe(200);
  });
});

describe('promena lozinke', () => {
  it('trazi tacnu trenutnu lozinku, menja je i gasi druge sesije, a trenutna ostaje', async () => {
    const email = await makeUser(uniqueEmail('pw'));
    const cur = await login(email);
    const other = await login(email);
    expect((await call('/api/auth/change-password', { cookie: cur, body: { stara: 'pogresna-lozinka', nova: 'sasvim nova lozinka' } })).status).toBe(400);
    expect((await call('/api/auth/change-password', { cookie: cur, body: { stara: 'lozinka-za-test', nova: 'kratka' } })).status).toBe(400);
    expect((await call('/api/auth/change-password', { cookie: cur, body: { stara: 'lozinka-za-test', nova: 'lozinka-za-test' } })).status).toBe(400);
    const ok = await call('/api/auth/change-password', { cookie: cur, body: { stara: 'lozinka-za-test', nova: 'sasvim nova lozinka' } });
    expect(ok.status).toBe(200);
    expect((await call('/api/me', { cookie: cur })).status).toBe(200);
    expect((await call('/api/me', { cookie: other })).status).toBe(401);
    expect((await call('/api/auth/login', { body: { email, lozinka: 'lozinka-za-test' } })).status).toBe(401);
    await login(email, 'sasvim nova lozinka');
  });

  it('bez prijave nije moguce', async () => {
    expect((await call('/api/auth/change-password', { body: { stara: 'a', nova: 'bbbbbbbbbbbb' } })).status).toBe(401);
  });
});
