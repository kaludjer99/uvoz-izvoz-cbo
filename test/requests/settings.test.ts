import { describe, expect, it } from 'vitest';
import { asUser, call, json, makeUser, municipalityId, testEnv, uniqueEmail } from '../helpers';

const post = (email: string, path: string, body: unknown) => call(path, { ...asUser(email), body });
const admin = () => makeUser(uniqueEmail('admin'), { role: 'admin', municipalityId: null });
const rid = async (name: string) => (await testEnv.DB.prepare('SELECT id FROM regions WHERE name = ?').bind(name).first<{ id: number }>())!.id;

describe('Podešavanja (opštine i regioni)', () => {
  it('samo admin', async () => {
    const u = await makeUser(uniqueEmail('u'), { municipalityId: await municipalityId('Bor') });
    expect((await call('/api/settings/list', asUser(u))).status).toBe(403);
    expect((await post(u, '/api/settings/municipality-add', { name: 'X', regionId: 1 })).status).toBe(403);
    expect((await call('/api/backup', asUser(u))).status).toBe(403);
  });

  it('nova opština se odmah vidi u spisku; isto ime se odbija', async () => {
    const a = await admin();
    const name = 'Probna ' + uniqueEmail('o').slice(0, 8);
    expect((await post(a, '/api/settings/municipality-add', { name, regionId: await rid('Istok') })).status).toBe(200);
    const regs = (await json<{ regioni: Array<{ name: string; opstine: Array<{ name: string }> }> }>(await call('/api/opstine'))).regioni;
    expect(regs.find(r => r.name === 'Istok')!.opstine.some(o => o.name === name)).toBe(true);
    expect((await post(a, '/api/settings/municipality-add', { name, regionId: await rid('Istok') })).status).toBe(409);
  });

  it('deaktivacija ili premeštanje opštine sa podacima traži potvrdu', async () => {
    const a = await admin();
    const name = 'Sa podacima ' + uniqueEmail('o').slice(0, 8);
    await post(a, '/api/settings/municipality-add', { name, regionId: await rid('Zapad') });
    const id = await municipalityId(name);
    await makeUser(uniqueEmail('u'), { municipalityId: id });
    const r1 = await post(a, '/api/settings/municipality-update', { id, active: false });
    expect(r1.status).toBe(409);
    expect((await json<{ potvrda: boolean }>(r1)).potvrda).toBe(true);
    expect((await post(a, '/api/settings/municipality-update', { id, regionId: await rid('Istok') })).status).toBe(409);
    expect((await post(a, '/api/settings/municipality-update', { id, regionId: await rid('Istok'), potvrda: true })).status).toBe(200);
    expect((await post(a, '/api/settings/municipality-update', { id, active: false, potvrda: true })).status).toBe(200);
    const regs = (await json<{ regioni: Array<{ opstine: Array<{ name: string }> }> }>(await call('/api/opstine'))).regioni;
    expect(regs.some(r => r.opstine.some(o => o.name === name))).toBe(false);
  });

  it('preimenovanje ne menja vezu sa mapom', async () => {
    const a = await admin();
    const name = 'Staro ime ' + uniqueEmail('o').slice(0, 8);
    await post(a, '/api/settings/municipality-add', { name, regionId: await rid('Niš') });
    const id = await municipalityId(name);
    expect((await post(a, '/api/settings/municipality-update', { id, name: name.replace('Staro', 'Novo') })).status).toBe(200);
    const row = await testEnv.DB.prepare('SELECT name, map_name FROM municipalities WHERE id = ?').bind(id).first<{ name: string; map_name: string }>();
    expect(row!.name.startsWith('Novo')).toBe(true);
    expect(row!.map_name).toBe(name);
  });

  it('rezervna kopija sadrži podatke, ali ne lozinke ni sesije', async () => {
    const a = await admin();
    const res = await call('/api/backup', asUser(a));
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Disposition')).toContain('attachment');
    const text = await res.text();
    const b = JSON.parse(text);
    expect(b.municipalities.length).toBeGreaterThanOrEqual(168);
    expect(Array.isArray(b.slots)).toBe(true);
    expect(text).not.toContain('pbkdf2$');
    expect(b.sessions).toBeUndefined();
  });
});

describe('keš spiska opština', () => {
  it('izmena u Podešavanjima odmah važi i kad je spisak već u kešu', async () => {
    const a = await admin();
    type Me = { opstine: Array<{ opstine: Array<{ id: number; name: string }> }>; radimKao: Array<{ id: number; name: string }> };
    const me = async () => json<Me>(await call('/api/me', asUser(a)));
    const names = (m: Me) => m.opstine.flatMap(r => r.opstine.map(o => o.name));
    await me(); // spisak ulazi u keš
    const name = 'Keš ' + uniqueEmail('o').slice(0, 8);
    expect((await post(a, '/api/settings/municipality-add', { name, regionId: await rid('Istok') })).status).toBe(200);
    let m = await me();
    expect(names(m)).toContain(name);
    expect(m.radimKao.some(o => o.name === name)).toBe(true);
    const id = await municipalityId(name);
    const novo = name.replace('Keš', 'Nov');
    expect((await post(a, '/api/settings/municipality-update', { id, name: novo })).status).toBe(200);
    m = await me();
    expect(names(m)).toContain(novo);
    expect(names(m)).not.toContain(name);
    expect((await post(a, '/api/settings/municipality-update', { id, active: false, potvrda: true })).status).toBe(200);
    m = await me();
    expect(names(m)).not.toContain(novo);
    expect(m.radimKao.some(o => o.id === id)).toBe(false);
    // verzija keša se ne prikazuje među izmenama podešavanja
    const app = await json<{ izmene: Array<{ key: string }> }>(await call('/api/settings/app', asUser(a)));
    expect(app.izmene.some(x => x.key.startsWith('_'))).toBe(false);
  });
});

describe('analitički prioritet u Podešavanjima', () => {
  it('admin menja prioritet 1 do 5 ili ga briše; drugo se odbija', async () => {
    const a = await admin();
    const id = await municipalityId('Bor');
    expect((await post(a, '/api/settings/municipality-update', { id, analyticPriority: 6 })).status).toBe(400);
    expect((await post(a, '/api/settings/municipality-update', { id, analyticPriority: 1 })).status).toBe(200);
    const ap = async () => (await testEnv.DB.prepare('SELECT analytic_priority AS p FROM municipalities WHERE id = ?').bind(id).first<{ p: number | null }>())!.p;
    expect(await ap()).toBe(1);
    expect((await post(a, '/api/settings/municipality-update', { id, analyticPriority: null })).status).toBe(200);
    expect(await ap()).toBe(null);
    expect((await post(a, '/api/settings/municipality-update', { id, analyticPriority: 2 })).status).toBe(200);
    expect(await ap()).toBe(2);
  });
});

describe('dnevnik izmena', () => {
  it('admin vidi poslednje izmene, ostali ne', async () => {
    const a = await admin();
    const u = await makeUser(uniqueEmail('u'), { municipalityId: await municipalityId('Bor') });
    await post(a, '/api/settings/region-add', { name: 'Dnevnik ' + uniqueEmail('r').slice(0, 8) });
    const r = await json<{ stavke: Array<{ action: string; actor_email: string }> }>(await post(a, '/api/settings/audit', {}));
    expect(r.stavke.length).toBeGreaterThan(0);
    expect(r.stavke.some(s => s.action === 'region-dodat' && s.actor_email === a)).toBe(true);
    const f = await json<{ stavke: Array<{ actor_email: string }> }>(await post(a, '/api/settings/audit', { q: a }));
    expect(f.stavke.every(s => s.actor_email === a || JSON.stringify(s).includes(a))).toBe(true);
    expect((await post(u, '/api/settings/audit', {})).status).toBe(403);
  });
});

describe('pravila i liste vrednosti', () => {
  const REQ = { funkcija: 'ČBO', prioritet: 'Visok', glasanje: 'Glasaju pa putuju', broj: 1 };
  const reset = () => testEnv.DB.prepare('DELETE FROM app_settings').run();

  it('najveći broj mesta, prijem zahteva i odobravanje koordinatora se podešavaju', async () => {
    const a = await admin();
    try {
      const bor = await makeUser(uniqueEmail('u'), { municipalityId: await municipalityId('Bor') });
      expect((await post(a, '/api/settings/rules', { maxMesta: 0 })).status).toBe(400);
      expect((await post(a, '/api/settings/rules', { maxMesta: 5, prijemOtvoren: false, koordinatorOdobrava: false })).status).toBe(200);
      expect((await post(bor, '/api/requests/create', { ...REQ, broj: 6 })).status).toBe(400);
      expect((await post(bor, '/api/requests/create', { ...REQ, broj: 5 })).status).toBe(200);
      const me = await json<{ config: { maxMestaPoZahtevu: number } }>(await call('/api/me', asUser(bor)));
      expect(me.config.maxMestaPoZahtevu).toBe(5);
      // prijem zatvoren
      expect((await json<{ prijemOtvoren: boolean }>(await call('/api/opstine'))).prijemOtvoren).toBe(false);
      const reg = await call('/api/access/register', { body: { email: uniqueEmail('n'), lozinka: 'lozinka za test', ime: 'X', opstinaId: await municipalityId('Bor') } });
      expect(reg.status).toBe(403);
      // koordinator ne odobrava
      const k = await makeUser(uniqueEmail('k'), { role: 'coordinator', municipalityId: await municipalityId('Bor') });
      await testEnv.DB.prepare('INSERT INTO user_scopes (email, region_id) VALUES (?, ?)').bind(k, await rid('Istok')).run();
      const p = await makeUser(uniqueEmail('p'), { status: 'pending', municipalityId: await municipalityId('Kladovo') });
      expect((await post(k, '/api/access-admin/approve', { email: p, opstinaId: await municipalityId('Kladovo'), uloga: 'user' })).status).toBe(403);
      expect((await post(a, '/api/settings/rules', { koordinatorOdobrava: true })).status).toBe(200);
      expect((await post(k, '/api/access-admin/approve', { email: p, opstinaId: await municipalityId('Kladovo'), uloga: 'user' })).status).toBe(200);
      // samo admin
      expect((await post(bor, '/api/settings/rules', { maxMesta: 10 })).status).toBe(403);
    } finally { await reset(); }
  });

  it('lista funkcija: dodavanje, preimenovanje (i u postojećim podacima) i uklanjanje', async () => {
    const a = await admin();
    try {
      const bor = await makeUser(uniqueEmail('u'), { municipalityId: await municipalityId('Bor') });
      const r1 = await json<{ rows: Array<{ grupa: string; funkcija: string; kreirao: string }> }>(await post(bor, '/api/requests/create', { ...REQ, funkcija: 'Uzorak' }));
      const id = r1.rows.filter(r => r.kreirao === bor).at(-1)!.grupa;
      expect((await post(a, '/api/settings/list', { kljuc: 'funkcije', vrednosti: [] })).status).toBe(400);
      expect((await post(a, '/api/settings/list', { kljuc: 'funkcije', vrednosti: ['A', 'a'] })).status).toBe(400);
      expect((await post(a, '/api/settings/list', { kljuc: 'nepostoji', vrednosti: ['A'] })).status).toBe(400);
      const ok = await post(a, '/api/settings/list', { kljuc: 'funkcije', vrednosti: ['ČBO', 'Uzorak tim', 'Rezerva'], preimenuj: { Uzorak: 'Uzorak tim' } });
      expect(ok.status).toBe(200);
      const st = await json<{ rows: Array<{ grupa: string; funkcija: string }> }>(await call('/api/state', asUser(bor)));
      expect(st.rows.find(r => r.grupa === id)!.funkcija).toBe('Uzorak tim');
      expect((await post(bor, '/api/requests/create', { ...REQ, funkcija: 'Rezerva' })).status).toBe(200);
      expect((await post(bor, '/api/requests/create', { ...REQ, funkcija: 'Uzorak' })).status).toBe(400);
      const app = await json<{ liste: { funkcije: Array<{ v: string; n: number }> } }>(await call('/api/settings/app', asUser(a)));
      expect(app.liste.funkcije.map(x => x.v)).toEqual(['ČBO', 'Uzorak tim', 'Rezerva']);
      expect(app.liste.funkcije.find(x => x.v === 'Uzorak tim')!.n).toBeGreaterThanOrEqual(1);
    } finally { await reset(); }
  });
});
