import { describe, expect, it } from 'vitest';
import { call, cookieFrom, json, login, makeUser, testEnv, uniqueEmail, type CallOpts } from '../helpers';
import { actorOf, resolveActAs } from '../../src/authz/policy';
import { effectiveScope } from '../../src/authz/scope';
import { loadUser } from '../../src/authz/context';

const db = () => testEnv.DB;
const mid = async (name: string) => (await db().prepare('SELECT id FROM municipalities WHERE name = ?').bind(name).first<{ id: number }>())!.id;
const rid = async (name: string) => (await db().prepare('SELECT id FROM regions WHERE name = ?').bind(name).first<{ id: number }>())!.id;

/** Poziv kao zadati nalog (dev prijava na localhost-u, bez PBKDF2, da testovi budu brzi). */
const as = (email: string, extra: Partial<CallOpts['env']> = {}): CallOpts => ({
  base: 'http://localhost:8788', env: { ENVIRONMENT: 'development', DEV_AUTH_EMAIL: email, ...extra },
});
const post = (email: string, path: string, body: unknown, extra: Partial<CallOpts['env']> = {}) => call(path, { ...as(email, extra), body });
const getAs = (email: string, path: string) => call(path, as(email));
const status = async (email: string) => (await db().prepare('SELECT status FROM users WHERE email = ?').bind(email).first<{ status: string }>())?.status ?? null;

async function makeAdmin() { return makeUser(uniqueEmail('admin'), { role: 'admin', municipalityId: null }); }

/** Koordinator sa nadleznoscu: ceo region Istok + Zemun i Pancevo (region Beograd). */
async function makeCoordinator() {
  const email = await makeUser(uniqueEmail('koord'), { role: 'coordinator', municipalityId: await mid('Zaječar') });
  await db().batch([
    db().prepare('INSERT INTO user_scopes (email, region_id) VALUES (?, ?)').bind(email, await rid('Istok')),
    db().prepare('INSERT INTO user_scopes (email, municipality_id) VALUES (?, ?)').bind(email, await mid('Zemun')),
    db().prepare('INSERT INTO user_scopes (email, municipality_id) VALUES (?, ?)').bind(email, await mid('Pančevo')),
  ]);
  return email;
}

async function register(email: string, opstina: string, extra: Record<string, unknown> = {}) {
  return call('/api/access/register', { body: { email, lozinka: 'lozinka za test', ime: 'Pera Perić', opstinaId: await mid(opstina), napomena: 'uputio me X', ...extra } });
}

describe('zahtev za pristup (korisnik)', () => {
  it('samoregistracija pravi nalog na cekanju i prijavljuje; nalog na cekanju ne moze nista drugo', async () => {
    const email = uniqueEmail('novi');
    const res = await register(email, 'Bor');
    expect(res.status).toBe(200);
    const cookie = cookieFrom(res);
    const me = await json(await call('/api/me', { cookie }));
    expect(me).toMatchObject({ email, status: 'pending', uloga: 'user' });
    expect((me.zahtev as { opstina: { name: string } }).opstina.name).toBe('Bor');
    expect((await call('/api/access-admin/list', { cookie })).status).toBe(403);
    expect((await call('/api/access-admin/approve', { cookie, body: { email, uloga: 'admin' } })).status).toBe(403);
    expect((await call('/api/access-admin/add', { cookie, body: { email: uniqueEmail(), ime: 'X', opstinaId: 1 } })).status).toBe(403);
  });

  it('provera polja na serveru', async () => {
    const email = uniqueEmail('novi');
    expect((await register(email, 'Bor', { ime: '' })).status).toBe(400);
    expect((await register(email, 'Bor', { ime: 'x'.repeat(101) })).status).toBe(400);
    expect((await register(email, 'Bor', { napomena: 'x'.repeat(301) })).status).toBe(400);
    expect((await register(email, 'Bor', { opstinaId: 99999 })).status).toBe(400);
    expect((await register(email, 'Bor', { lozinka: 'kratka' })).status).toBe(400);
    expect((await register('nije-mejl', 'Bor')).status).toBe(400);
  });

  it('samoregistracija ne dira nalog koji je admin vec otvorio (bez lozinke)', async () => {
    const email = await makeUser(uniqueEmail('otvoren'), { password: null });
    expect((await register(email, 'Bor')).status).toBe(409);
    const row = await db().prepare('SELECT password_hash, status FROM users WHERE email = ?').bind(email).first();
    expect(row).toEqual({ password_hash: '', status: 'active' });
  });

  it('izmena i povlacenje zahteva', async () => {
    const email = uniqueEmail('novi');
    const cookie = cookieFrom(await register(email, 'Bor'));
    expect((await call('/api/access/update', { cookie, body: { ime: 'Mika Mikić', opstinaId: await mid('Kladovo'), napomena: '' } })).status).toBe(200);
    expect((await json(await call('/api/me', { cookie }))).ime).toBe('Mika Mikić');
    const w = await call('/api/access/withdraw', { cookie, body: {} });
    expect(w.status).toBe(200);
    expect(await status(email)).toBeNull();
    expect((await call('/api/me', { cookie })).status).toBe(401);
    const hist = await db().prepare('SELECT status FROM access_requests WHERE email = ?').bind(email).first();
    expect(hist).toEqual({ status: 'withdrawn' });
  });

  it('najvise 3 zahteva po mejlu dnevno (izmene se ne broje)', async () => {
    const email = uniqueEmail('limit');
    for (let i = 0; i < 3; i++) {
      const cookie = cookieFrom(await register(email, 'Bor'));
      await call('/api/access/update', { cookie, body: { ime: 'Izmena ' + i, opstinaId: await mid('Bor') } });
      await call('/api/access/withdraw', { cookie, body: {} });
    }
    expect((await register(email, 'Bor')).status).toBe(429);
  }, 30_000);
});

describe('odobravanje i odbijanje (admin)', () => {
  it('ceo tok: zahtev → admin odobri sa opstinom i ulogom → korisnik ulazi', async () => {
    const admin = await makeAdmin();
    const email = uniqueEmail('tok');
    const cookie = cookieFrom(await register(email, 'Bor'));
    const list = await json<{ korisnici: Array<{ email: string; moze: { odluka: boolean } }> }>(await getAs(admin, '/api/access-admin/list'));
    expect(list.korisnici.find(k => k.email === email)?.moze.odluka).toBe(true);
    const ok = await post(admin, '/api/access-admin/approve', { email, ime: 'Pera Perić', opstinaId: await mid('Negotin'), uloga: 'user' });
    expect(ok.status).toBe(200);
    const me = await json(await call('/api/me', { cookie }));
    expect(me).toMatchObject({ status: 'active', uloga: 'user' });
    expect((me.opstina as { name: string }).name).toBe('Negotin');
    const a = await db().prepare("SELECT details_json FROM audit_log WHERE action = 'odobren-pristup' AND entity_id = ?").bind(email).first<{ details_json: string }>();
    expect(JSON.parse(a!.details_json)).toMatchObject({ staro: { status: 'pending' }, novo: { status: 'active', uloga: 'user' } });
  });

  it('odbijanje sa razlogom → korisnik vidi razlog → novi zahtev → admin vidi oznaku "ranije odbijen"', async () => {
    const admin = await makeAdmin();
    const email = uniqueEmail('odbij');
    const cookie = cookieFrom(await register(email, 'Bor'));
    expect((await post(admin, '/api/access-admin/reject', { email, razlog: 'Ne poznajemo te.' })).status).toBe(200);
    expect(await json(await call('/api/me', { cookie }))).toMatchObject({ status: 'rejected', razlog: 'Ne poznajemo te.' });
    expect((await call('/api/access/resubmit', { cookie, body: { ime: 'Pera', opstinaId: await mid('Bor'), napomena: 'Sad me zna Mika' } })).status).toBe(200);
    const list = await json<{ korisnici: Array<{ email: string; status: string; ranijeOdbijen: string | null }> }>(await getAs(admin, '/api/access-admin/list'));
    const k = list.korisnici.find(x => x.email === email)!;
    expect(k.status).toBe('pending');
    expect(k.ranijeOdbijen).toBeTruthy();
  });

  it('admin dodeljuje koordinatora; prazna nadleznost se odbija', async () => {
    const admin = await makeAdmin();
    const email = uniqueEmail('k');
    await register(email, 'Bor');
    expect((await post(admin, '/api/access-admin/approve', { email, opstinaId: await mid('Bor'), uloga: 'coordinator', nadleznost: { regions: [], municipalities: [] } })).status).toBe(400);
    const res = await post(admin, '/api/access-admin/approve', { email, opstinaId: await mid('Bor'), uloga: 'coordinator',
      nadleznost: { regions: [await rid('Istok')], municipalities: [await mid('Zemun'), await mid('Bor')] } });
    expect(res.status).toBe(200);
    // Bor je vec pokriven regionom Istok, pa se ne cuva posebno
    const { results } = await db().prepare('SELECT region_id, municipality_id FROM user_scopes WHERE email = ?').bind(email).all();
    expect(results).toHaveLength(2);
    expect((await post(admin, '/api/access-admin/update', { email, uloga: 'coordinator', nadleznost: {} })).status).toBe(400);
  });

  it('masovno odobravanje sa opstinama iz zahteva', async () => {
    const admin = await makeAdmin();
    const e1 = uniqueEmail('m'), e2 = uniqueEmail('m');
    await register(e1, 'Bor'); await register(e2, 'Senta');
    const r = await post(admin, '/api/access-admin/bulk-approve', { emails: [e1, e2] });
    expect((await json(r)).msg).toMatch(/Odobreno: 2/);
    expect(await status(e1)).toBe('active');
    expect(await status(e2)).toBe('active');
  });
});

describe('koordinator (ceo region Istok + Zemun i Pancevo iz Beograda)', () => {
  it('"Radim kao" pokriva tacno nadleznost i sopstvenu opstinu', async () => {
    const k = await makeCoordinator();
    const me = await json<{ radimKao: Array<{ name: string; region: string }>; nadleznost: { ukupno: number } }>(await getAs(k, '/api/me'));
    const names = me.radimKao.map(m => m.name);
    expect(names).toContain('Bor');
    expect(names).toContain('Zemun');
    expect(names).toContain('Pančevo');
    expect(names).not.toContain('Vračar');
    expect(names).not.toContain('Novi Sad');
    expect(me.radimKao.filter(m => m.region === 'Istok')).toHaveLength(22);
    expect(me.nadleznost.ukupno).toBe(24);
  });

  it('odobrava samo zahteve iz nadleznosti i samo kao korisnika', async () => {
    const k = await makeCoordinator();
    const inN = uniqueEmail('n'), outN = uniqueEmail('n');
    await register(inN, 'Zemun'); await register(outN, 'Vračar');
    expect((await post(k, '/api/access-admin/approve', { email: outN, opstinaId: await mid('Zemun'), uloga: 'user' })).status).toBe(403);
    expect((await post(k, '/api/access-admin/reject', { email: outN })).status).toBe(403);
    expect((await post(k, '/api/access-admin/approve', { email: inN, opstinaId: await mid('Zemun'), uloga: 'coordinator', nadleznost: { regions: [1] } })).status).toBe(403);
    expect((await post(k, '/api/access-admin/approve', { email: inN, opstinaId: await mid('Zemun'), uloga: 'admin' })).status).toBe(403);
    expect((await post(k, '/api/access-admin/approve', { email: inN, opstinaId: await mid('Vračar'), uloga: 'user' })).status).toBe(403);
    expect((await post(k, '/api/access-admin/approve', { email: inN, opstinaId: await mid('Pančevo'), uloga: 'user' })).status).toBe(200);
    const list = await json<{ korisnici: Array<{ email: string }> }>(await getAs(k, '/api/access-admin/list'));
    expect(list.korisnici.some(u => u.email === inN)).toBe(true);
    expect(list.korisnici.some(u => u.email === outN)).toBe(false);
  });

  it('dodaje samo korisnike u nadleznosti, ne menja uloge ni nadleznost', async () => {
    const k = await makeCoordinator();
    expect((await post(k, '/api/access-admin/add', { email: uniqueEmail(), ime: 'A', opstinaId: await mid('Bor'), uloga: 'admin' })).status).toBe(403);
    expect((await post(k, '/api/access-admin/add', { email: uniqueEmail(), ime: 'A', opstinaId: await mid('Bor'), uloga: 'coordinator', nadleznost: { regions: [1] } })).status).toBe(403);
    expect((await post(k, '/api/access-admin/add', { email: uniqueEmail(), ime: 'A', opstinaId: await mid('Vračar'), uloga: 'user' })).status).toBe(403);
    const okRes = await post(k, '/api/access-admin/add', { email: uniqueEmail('dodat'), ime: 'A', opstinaId: await mid('Bor'), uloga: 'user' });
    expect(okRes.status).toBe(200);
    const poz = (await json<{ pozivi: Array<{ link: string; tekst: string }> }>(okRes)).pozivi[0];
    expect(poz.link).toMatch(/\/prijava#poziv=/);
    expect(poz.tekst).toContain('postavi lozinku');

    const other = await makeCoordinator();
    expect((await post(k, '/api/access-admin/update', { email: other, uloga: 'coordinator', nadleznost: { regions: [1] } })).status).toBe(403);
    const u = await makeUser(uniqueEmail('u'), { municipalityId: await mid('Bor') });
    expect((await post(k, '/api/access-admin/update', { email: u, uloga: 'coordinator', nadleznost: { regions: [1] } })).status).toBe(403);
    expect((await post(k, '/api/access-admin/update', { email: u, ime: 'Novo Ime', opstinaId: await mid('Zemun') })).status).toBe(200);
  });

  it('uklanja pristup samo korisnicima iz nadleznosti; ne vraca pristup', async () => {
    const k = await makeCoordinator();
    const inN = await makeUser(uniqueEmail('u'), { municipalityId: await mid('Kladovo') });
    const outN = await makeUser(uniqueEmail('u'), { municipalityId: await mid('Vračar') });
    const adm = await makeUser(uniqueEmail('a'), { role: 'admin', municipalityId: await mid('Kladovo') });
    expect((await post(k, '/api/access-admin/disable', { email: outN })).status).toBe(403);
    expect((await post(k, '/api/access-admin/disable', { email: adm })).status).toBe(403);
    expect((await post(k, '/api/access-admin/disable', { email: inN })).status).toBe(200);
    expect(await status(inN)).toBe('disabled');
    expect((await post(k, '/api/access-admin/enable', { email: inN })).status).toBe(403);
  });

  it('opstina dodata u region posle dodele automatski ulazi u nadleznost', async () => {
    const k = await makeCoordinator();
    await db().prepare("INSERT INTO municipalities (name, region_id, map_name) VALUES (?, ?, NULL)").bind('Nova opština ' + k, await rid('Istok')).run();
    const newId = await mid('Nova opština ' + k);
    const scope = await effectiveScope(db(), (await loadUser({ ...testEnv, ENVIRONMENT: 'development', DEV_AUTH_EMAIL: k }, new Request('http://localhost/')))!);
    expect(scope.managed.has(newId)).toBe(true);
    expect(scope.actAs.has(newId)).toBe(true);
    await db().prepare('UPDATE municipalities SET active = 0 WHERE id = ?').bind(newId).run();
  });

  it('bez COORDINATOR_CAN_APPROVE koordinator ne odobrava', async () => {
    const k = await makeCoordinator();
    const email = uniqueEmail('n');
    await register(email, 'Bor');
    expect((await post(k, '/api/access-admin/approve', { email, opstinaId: await mid('Bor'), uloga: 'user' }, { COORDINATOR_CAN_APPROVE: 'false' })).status).toBe(403);
  });

  it('promena nadleznosti vazi odmah, a uklonjen koordinator je odmah blokiran', async () => {
    const admin = await makeAdmin();
    const k = await makeCoordinator();
    expect((await post(admin, '/api/access-admin/update', { email: k, uloga: 'coordinator', nadleznost: { municipalities: [await mid('Senta')] } })).status).toBe(200);
    const names = (await json<{ radimKao: Array<{ name: string }> }>(await getAs(k, '/api/me'))).radimKao.map(m => m.name);
    expect(names.sort()).toEqual(['Senta', 'Zaječar']);
    expect((await post(admin, '/api/access-admin/disable', { email: k })).status).toBe(200);
    const res = await getAs(k, '/api/access-admin/list');
    expect(res.status).toBe(403);
    expect((await json(res)).status).toBe('disabled');
  });
});

describe('"Radim kao"', () => {
  it('korisnik ne moze da radi kao druga opstina; koordinator samo u nadleznosti; admin svuda', async () => {
    const user = await makeUser(uniqueEmail('u'), { municipalityId: await mid('Bor') });
    const k = await makeCoordinator();
    const admin = await makeAdmin();
    const actor = async (email: string) => actorOf(db(), (await loadUser({ ...testEnv, ENVIRONMENT: 'development', DEV_AUTH_EMAIL: email }, new Request('http://localhost/')))!);
    const ua = await actor(user), ka = await actor(k), aa = await actor(admin);
    const kladovo = String(await mid('Kladovo')), vracar = String(await mid('Vračar'));
    expect(resolveActAs(ua, null)).toBe(await mid('Bor'));
    expect(() => resolveActAs(ua, kladovo)).toThrow(/Nemaš pravo/);
    expect(resolveActAs(ka, String(await mid('Kladovo')))).toBe(await mid('Kladovo'));
    expect(resolveActAs(ka, String(await mid('Zemun')))).toBe(await mid('Zemun'));
    expect(resolveActAs(ka, null)).toBe(await mid('Zaječar'));
    expect(() => resolveActAs(ka, vracar)).toThrow(/Nemaš pravo/);
    expect(() => resolveActAs(ka, 'abc')).toThrow(/Nemaš pravo/);
    expect(resolveActAs(aa, String(await mid('Vračar')))).toBe(await mid('Vračar'));
    expect(() => resolveActAs(aa, null)).toThrow(/Radim kao/);
  });
});

describe('zastite admina', () => {
  it('admin ne moze sebi da skine admin ulogu ni da ukloni sebi pristup', async () => {
    const admin = await makeUser(uniqueEmail('admin'), { role: 'admin', municipalityId: await mid('Bor') });
    expect((await post(admin, '/api/access-admin/update', { email: admin, uloga: 'user' })).status).toBe(400);
    expect((await post(admin, '/api/access-admin/disable', { email: admin })).status).toBe(400);
  });

  it('stalni admin (BOOTSTRAP_ADMINS) ne moze da se ukloni ni degradira', async () => {
    const admin = await makeAdmin();
    await getAs('glavni@test.rs', '/api/me'); // upisuje stalnog admina
    expect((await post(admin, '/api/access-admin/disable', { email: 'glavni@test.rs' })).status).toBe(400);
    expect((await post(admin, '/api/access-admin/update', { email: 'glavni@test.rs', uloga: 'user', opstinaId: await mid('Bor') })).status).toBe(400);
  });

  it('poslednji aktivan admin ne moze da izgubi ulogu', async () => {
    // Izolovano: svi drugi admini se privremeno gase, pa ostaju samo A i B.
    const a = await makeAdmin(), b = await makeAdmin();
    const others = await db().prepare("SELECT email FROM users WHERE role = 'admin' AND status = 'active' AND email NOT IN (?, ?)").bind(a, b).all<{ email: string }>();
    await db().prepare("UPDATE users SET status = 'disabled' WHERE role = 'admin' AND email NOT IN (?, ?)").bind(a, b).run();
    try {
      expect((await post(a, '/api/access-admin/disable', { email: b })).status).toBe(200);
      // Sada je A jedini aktivan admin; B je uklonjen i vise ne moze nista.
      expect((await post(b, '/api/access-admin/update', { email: a, uloga: 'user' })).status).toBe(403);
      expect((await post(a, '/api/access-admin/update', { email: a, uloga: 'user' })).status).toBe(400);
    } finally {
      for (const o of others.results) await db().prepare("UPDATE users SET status = 'active' WHERE email = ?").bind(o.email).run();
    }
  });

  it('koordinator i korisnik ne vide karticu Pristup bez uloge', async () => {
    const user = await makeUser(uniqueEmail('u'), { municipalityId: await mid('Bor') });
    expect((await getAs(user, '/api/access-admin/list')).status).toBe(403);
    expect((await post(user, '/api/access-admin/add', { email: uniqueEmail(), ime: 'A', opstinaId: await mid('Bor') })).status).toBe(403);
  });
});

describe('masovno dodavanje', () => {
  it('pregled prepoznaje ; i , i daje predlog za nepoznatu opstinu', async () => {
    const admin = await makeAdmin();
    const existing = await makeUser(uniqueEmail('postoji'));
    const e1 = uniqueEmail('m'), e2 = uniqueEmail('m');
    const tekst = [
      `${e1}; Ana Anić; Zemun`,
      `${e2}, Bora Borić, nis medijana`,
      `${e1}; Ana Ponovo; Zemun`,
      `${existing}; Postoji; Bor`,
      `${uniqueEmail('m')}; Ceca; Zemunn`,
      `nije-mejl; X; Bor`,
      `samo-dva@test.rs; Ime`,
    ].join('\n');
    const r = await json<{ redovi: Array<{ problem: string | null; opstina: string | null; predlog: { name: string } | null }>; ispravnih: number }>(
      await post(admin, '/api/access-admin/bulk-preview', { tekst }));
    expect(r.redovi.map(x => x.problem)).toEqual([null, null, 'duplikat', 'postoji', 'opstina', 'mejl', 'format']);
    expect(r.redovi[1].opstina).toBe('Niš-Medijana');
    expect(r.redovi[4].predlog?.name).toBe('Zemun');
    expect(r.ispravnih).toBe(2);
  });

  it('upis posle potvrde pravi naloge i pozivne linkove; ponovni upis se odbija', async () => {
    const admin = await makeAdmin();
    const e1 = uniqueEmail('m'), e2 = uniqueEmail('m');
    const redovi = [{ email: e1, ime: 'Ana', opstinaId: await mid('Zemun') }, { email: e2, ime: 'Bora', opstinaId: await mid('Bor') }];
    const r = await post(admin, '/api/access-admin/bulk-commit', { redovi });
    expect(r.status).toBe(200);
    expect((await json<{ pozivi: unknown[] }>(r)).pozivi).toHaveLength(2);
    expect(await status(e1)).toBe('active');
    expect((await post(admin, '/api/access-admin/bulk-commit', { redovi })).status).toBe(409);
  });

  it('koordinator ne moze masovno van nadleznosti', async () => {
    const k = await makeCoordinator();
    const r = await json<{ redovi: Array<{ problem: string | null }> }>(await post(k, '/api/access-admin/bulk-preview', { tekst: `${uniqueEmail()}; A; Vračar\n${uniqueEmail()}; B; Bor` }));
    expect(r.redovi.map(x => x.problem)).toEqual(['nadleznost', null]);
    expect((await post(k, '/api/access-admin/bulk-commit', { redovi: [{ email: uniqueEmail(), ime: 'A', opstinaId: await mid('Vračar') }] })).status).toBe(403);
  });
});

describe('direktno dodat korisnik', () => {
  it('admin doda → korisnik postavi lozinku iz linka → ulazi bez zahteva', async () => {
    const admin = await makeAdmin();
    const email = uniqueEmail('direkt');
    const r = await json<{ pozivi: Array<{ link: string }> }>(await post(admin, '/api/access-admin/add', { email, ime: 'Direkt', opstinaId: await mid('Ruma'), uloga: 'user' }));
    const token = r.pozivi[0].link.split('#poziv=')[1];
    const acc = await call('/api/auth/invite/accept', { body: { token, lozinka: 'moja nova lozinka' } });
    expect(acc.status).toBe(200);
    expect(await json(await call('/api/me', { cookie: cookieFrom(acc) }))).toMatchObject({ status: 'active', email });
    await login(email, 'moja nova lozinka');
  });

  it('link za lozinku iz kartice Pristup', async () => {
    const admin = await makeAdmin();
    const u = await makeUser(uniqueEmail('u'));
    await call('/api/auth/forgot', { body: { email: u } });
    const list = await json<{ zahteviLozinke: Array<{ email: string }> }>(await getAs(admin, '/api/access-admin/list'));
    expect(list.zahteviLozinke.some(x => x.email === u)).toBe(true);
    const r = await json<{ pozivi: Array<{ link: string; tekst: string }> }>(await post(admin, '/api/access-admin/invite-link', { email: u }));
    expect(r.pozivi[0].tekst).toContain('Link za novu lozinku');
  });

  it('brisanje zahteva za lozinku: samo ko upravlja nalogom; nalog i lozinka ostaju', async () => {
    const admin = await makeAdmin(), k = await makeCoordinator();
    const van = await makeUser(uniqueEmail('van'), { municipalityId: await mid('Ruma') });
    const unutra = await makeUser(uniqueEmail('unutra'), { municipalityId: await mid('Bor') });
    for (const email of [van, unutra]) await db().prepare('INSERT INTO password_resets (email, at) VALUES (?, ?)').bind(email, new Date().toISOString()).run();
    const ima = async (email: string) => !!(await db().prepare('SELECT 1 FROM password_resets WHERE email = ?').bind(email).first());
    const hes = () => db().prepare('SELECT password_hash, status FROM users WHERE email = ?').bind(van).first();
    const pre = await hes();
    const path = '/api/access-admin/reset-delete';
    expect((await call(path, { body: { email: van } })).status).toBe(401);
    expect((await post(unutra, path, { email: van })).status).toBe(403);
    expect((await post(k, path, { email: van })).status).toBe(403);
    expect(await ima(van)).toBe(true);
    expect((await post(k, path, { email: unutra })).status).toBe(200);
    expect(await ima(unutra)).toBe(false);
    expect(await ima(van)).toBe(true);
    expect((await post(admin, path, { email: van })).status).toBe(200);
    expect(await ima(van)).toBe(false);
    expect((await post(admin, path, { email: van })).status).toBe(404);
    expect(await hes()).toEqual(pre);
  });
});
