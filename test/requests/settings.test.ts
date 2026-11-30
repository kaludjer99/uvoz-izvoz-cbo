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
