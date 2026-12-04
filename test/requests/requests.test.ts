import { describe, expect, it } from 'vitest';
import { asUser, call, json, makeJmbg, makeUser, municipalityId, testEnv, uniqueEmail } from '../helpers';

type Row = Record<string, string | number>;
interface Done { ok: boolean; msg: string; rows: Row[] }

const db = () => testEnv.DB;
let jSeq = 100;
/** Svaki poziv daje nov ispravan JMBG (razlicit BBB deo). */
const jmbg = () => makeJmbg(12, 3, 1991, 71, ++jSeq);

async function user(opstina: string, role: 'user' | 'coordinator' | 'admin' = 'user') {
  return makeUser(uniqueEmail(role[0]), { role, municipalityId: role === 'admin' ? null : await municipalityId(opstina) });
}
const post = (email: string, path: string, body: unknown, actAs?: number) => call(path, { ...asUser(email, {}, actAs), body });

const REQ = { funkcija: 'ČBO', prioritet: 'Visok', glasanje: 'Glasaju pa putuju', napomena: 'za BM' };
const person = (extra: Record<string, unknown> = {}) => ({ ime: 'Ana', prezime: 'Anić', jmbg: jmbg(), telefon: '064 123 4567', mejl: 'ana@gmail.com', mesto: 'Bor', adresa: 'Glavna 1', obuka: 'Online', smestaj: 'Da', prevoz: 'Ne', ...extra });

/** Napravi zahtev opstine i vrati njegov id. */
async function newRequest(email: string, broj = 3, extra = {}) {
  const r = await post(email, '/api/requests/create', { ...REQ, broj, ...extra });
  expect(r.status).toBe(200);
  const rows = (await json<Done>(r)).rows;
  return String(rows.filter(x => x.kreirao === email).at(-1)!.grupa);
}
const slotsOf = (rows: Row[], grupa: string) => rows.filter(r => r.grupa === grupa);
const state = async (email: string) => (await json<{ rows: Row[] }>(await call('/api/state', asUser(email)))).rows;

describe('zahtevi', () => {
  it('novi zahtev pravi N otvorenih mesta za opstinu iz "Radim kao"', async () => {
    const bor = await user('Bor');
    const id = await newRequest(bor, 4);
    const mine = slotsOf(await state(bor), id);
    expect(mine).toHaveLength(4);
    expect(mine.every(r => r.status === 'Otvoren' && r.opstina === 'Bor' && r.region === 'Istok' && r.prioritet === 'Visok')).toBe(true);
  });

  it('provera polja: funkcija, prioritet, glasanje (obavezno), broj 1 do 200', async () => {
    const bor = await user('Bor');
    for (const bad of [{ funkcija: 'X' }, { prioritet: 'Visoka' }, { glasanje: '' }, { glasanje: 'nije bitno' }, { broj: 0 }, { broj: 201 }, { broj: 2.5 }, { napomena: 'x'.repeat(301) }]) {
      expect((await post(bor, '/api/requests/create', { ...REQ, broj: 1, ...bad })).status).toBe(400);
    }
  });

  it('korisnik ne moze da radi kao druga opstina; koordinator moze u nadleznosti', async () => {
    const bor = await user('Bor');
    expect((await post(bor, '/api/requests/create', { ...REQ, broj: 1 }, await municipalityId('Kladovo'))).status).toBe(403);
    const k = await user('Bor', 'coordinator');
    await db().prepare('INSERT INTO user_scopes (email, municipality_id) VALUES (?, ?)').bind(k, await municipalityId('Senta')).run();
    expect((await post(k, '/api/requests/create', { ...REQ, broj: 1 }, await municipalityId('Senta'))).status).toBe(200);
    expect((await post(k, '/api/requests/create', { ...REQ, broj: 1 }, await municipalityId('Kladovo'))).status).toBe(403);
  });

  it('samo opstina koja trazi (ili admin) menja zahtev', async () => {
    const bor = await user('Bor'), drugi = await user('Kladovo'), admin = await user('', 'admin');
    const id = await newRequest(bor, 2);
    expect((await post(drugi, '/api/requests/update', { id, ...REQ, prioritet: 'Nizak' })).status).toBe(403);
    expect((await post(drugi, '/api/requests/create', { addTo: id, broj: 1 })).status).toBe(403);
    expect((await post(drugi, '/api/requests/cancel-open', { id, n: 1 })).status).toBe(403);
    expect((await post(admin, '/api/requests/update', { id, ...REQ, prioritet: 'Nizak' })).status).toBe(200);
  });

  it('dodaj mesta, smanji broj (samo otvorena), izmeni ceo zahtev', async () => {
    const bor = await user('Bor'), kl = await user('Kladovo');
    const id = await newRequest(bor, 2);
    await post(kl, '/api/slots/fill', { requestId: id, osoba: person() });
    let rows = (await json<Done>(await post(bor, '/api/requests/create', { addTo: id, broj: 3 }))).rows;
    expect(slotsOf(rows, id)).toHaveLength(5);
    const c = await json<Done>(await post(bor, '/api/requests/cancel-open', { id, n: 10 }));
    expect(c.msg).toBe('Otkazano mesta: 4');
    expect(slotsOf(c.rows, id).map(r => r.status)).toEqual(['Popunjen']);
    expect((await post(bor, '/api/requests/cancel-open', { id, n: 1 })).status).toBe(400);
    rows = (await json<Done>(await post(bor, '/api/requests/update', { id, ...REQ, funkcija: 'Uzorak', prioritet: 'Srednji', n: 0 }))).rows;
    expect(slotsOf(rows, id)[0]).toMatchObject({ funkcija: 'Uzorak', prioritet: 'Srednji', ime: 'Ana' });
  });

  it('"samo deo otvorenih mesta": N otvorenih ide u novi zahtev, popunjena ostaju', async () => {
    const bor = await user('Bor'), kl = await user('Kladovo');
    const id = await newRequest(bor, 5);
    await post(kl, '/api/slots/fill', { requestId: id, osoba: person() });
    expect((await post(bor, '/api/requests/update', { id, ...REQ, prioritet: 'Nizak', n: 5 })).status).toBe(400);
    const r = await json<Done>(await post(bor, '/api/requests/update', { id, ...REQ, prioritet: 'Nizak', n: 3 }));
    expect(r.msg).toBe('Odvojeno 3 mesta u novi zahtev');
    const old = slotsOf(r.rows, id);
    expect(old).toHaveLength(2);
    expect(old.every(x => x.prioritet === 'Visok')).toBe(true);
    expect(old.some(x => x.status === 'Popunjen')).toBe(true);
    const moved = r.rows.filter(x => x.opstina === 'Bor' && x.prioritet === 'Nizak' && x.grupa !== id && x.kreirao === bor);
    expect(moved).toHaveLength(3);
    expect(moved.every(x => x.status === 'Otvoren')).toBe(true);
  });
});

describe('mesta', () => {
  it('druga opstina popunjava prvo slobodno mesto; telefon se normalizuje', async () => {
    const bor = await user('Bor'), kl = await user('Kladovo');
    const id = await newRequest(bor, 2);
    const r = await json<Done>(await post(kl, '/api/slots/fill', { requestId: id, osoba: person({ telefon: '064/123-45-67' }) }));
    const filled = slotsOf(r.rows, id).filter(x => x.status === 'Popunjen');
    expect(filled).toHaveLength(1);
    expect(filled[0]).toMatchObject({ seq: 1, daje: 'Kladovo', telefon: '+381641234567', kontaktiran: 'Ne', popunio: kl, smestaj: 'Da', prevoz: 'Ne' });
  });

  it('opstina ne moze da popuni sopstveni zahtev (admin moze)', async () => {
    const bor = await user('Bor'), admin = await user('', 'admin');
    const id = await newRequest(bor, 2);
    expect((await post(bor, '/api/slots/fill', { requestId: id, osoba: person() })).status).toBe(400);
    expect((await post(admin, '/api/slots/fill', { requestId: id, osoba: person() }, await municipalityId('Bor'))).status).toBe(200);
  });

  it('provere osobe: ime, prezime i telefon obavezni, JMBG, mejl, duzine', async () => {
    const bor = await user('Bor'), kl = await user('Kladovo');
    const id = await newRequest(bor, 1);
    for (const bad of [{ ime: '' }, { prezime: ' ' }, { telefon: '' }, { telefon: '  ' }, { jmbg: '1234567890123' }, { jmbg: makeJmbg(1, 1, 2015) }, { mejl: 'nije-mejl' }, { adresa: 'x'.repeat(201) }]) {
      const r = await post(kl, '/api/slots/fill', { requestId: id, osoba: person(bad) });
      expect(r.status).toBe(400);
    }
    expect((await json<{ error: string }>(await post(kl, '/api/slots/fill', { requestId: id, osoba: person({ telefon: '' }) }))).error).toBe('Telefon je obavezan.');
    const r = await json<{ error: string }>(await post(kl, '/api/slots/fill', { requestId: id, osoba: person({ jmbg: '1234567890123' }) }));
    expect(r.error).toMatch(/^JMBG: /);
    // JMBG nije obavezan pri unosu; nepoznate vrednosti lista se odbacuju
    const ok = await json<Done>(await post(kl, '/api/slots/fill', { requestId: id, osoba: person({ jmbg: '', obuka: 'Nepostoji', smestaj: 'Mozda' }) }));
    expect(slotsOf(ok.rows, id)[0]).toMatchObject({ jmbg: '', obuka: '', smestaj: '' });
  });

  it('duplikat JMBG se odbija sa porukom kome je dodeljen; posle povlacenja moze ponovo', async () => {
    const bor = await user('Bor'), kl = await user('Kladovo'), se = await user('Senta');
    const a = await newRequest(bor, 1), b = await newRequest(bor, 1);
    const j = jmbg();
    expect((await post(kl, '/api/slots/fill', { requestId: a, osoba: person({ jmbg: j, ime: 'Mika', prezime: 'Mikić' }) })).status).toBe(200);
    const dup = await post(se, '/api/slots/fill', { requestId: b, osoba: person({ jmbg: j }) });
    expect(dup.status).toBe(409);
    expect((await json<{ error: string }>(dup)).error).toBe('Osoba sa ovim JMBG-om je već uneta (Mika Mikić, ide u Bor, dala opština Kladovo).');
    const slotId = slotsOf(await state(bor), a)[0].id;
    expect((await post(kl, '/api/slots/release', { id: slotId })).status).toBe(200);
    expect((await post(se, '/api/slots/fill', { requestId: b, osoba: person({ jmbg: j }) })).status).toBe(200);
  });

  it('izmena i povlacenje: samo opstina koja je dala osobu (ili njen koordinator ili admin)', async () => {
    const bor = await user('Bor'), kl = await user('Kladovo'), se = await user('Senta');
    const id = await newRequest(bor, 1);
    await post(kl, '/api/slots/fill', { requestId: id, osoba: person() });
    const slotId = slotsOf(await state(bor), id)[0].id;
    expect((await post(se, '/api/slots/update-person', { id: slotId, osoba: person({ ime: 'X' }) })).status).toBe(403);
    expect((await post(bor, '/api/slots/update-person', { id: slotId, osoba: person({ ime: 'X' }) })).status).toBe(403);
    expect((await post(bor, '/api/slots/release', { id: slotId })).status).toBe(403);
    const k = await user('Senta', 'coordinator');
    await db().prepare('INSERT INTO user_scopes (email, region_id) VALUES (?, (SELECT region_id FROM municipalities WHERE name = ?))').bind(k, 'Kladovo').run();
    const r = await json<Done>(await post(k, '/api/slots/update-person', { id: slotId, osoba: person({ ime: 'Novo' }) }));
    expect(slotsOf(r.rows, id)[0].ime).toBe('Novo');
  });

  it('povlacenje brise podatke, otvara mesto i resetuje kontakt i komentar', async () => {
    const bor = await user('Bor'), kl = await user('Kladovo');
    const id = await newRequest(bor, 1);
    await post(kl, '/api/slots/fill', { requestId: id, osoba: person() });
    const slotId = slotsOf(await state(bor), id)[0].id;
    await post(bor, '/api/slots/contact', { id: slotId, kontaktiran: true, komentar: 'javio se' });
    const r = await json<Done>(await post(kl, '/api/slots/release', { id: slotId }));
    expect(r.msg).toBe('Povučeno: Ana Anić. Mesto je ponovo otvoreno.');
    expect(slotsOf(r.rows, id)[0]).toMatchObject({ status: 'Otvoren', ime: '', jmbg: '', telefon: '', daje: '', kontaktiran: '', komentar: '' });
    const raw = await db().prepare('SELECT contacted, comment, jmbg FROM slots WHERE id = ?').bind(slotId).first();
    expect(raw).toEqual({ contacted: 0, comment: '', jmbg: null });
  });

  it('kontakt i komentar belezi samo opstina koja trazi', async () => {
    const bor = await user('Bor'), kl = await user('Kladovo');
    const id = await newRequest(bor, 1);
    await post(kl, '/api/slots/fill', { requestId: id, osoba: person() });
    const slotId = slotsOf(await state(bor), id)[0].id;
    expect((await post(kl, '/api/slots/contact', { id: slotId, kontaktiran: true })).status).toBe(403);
    expect((await post(bor, '/api/slots/contact', { id: slotId, kontaktiran: true, komentar: 'x'.repeat(501) })).status).toBe(400);
    const r = await json<Done>(await post(bor, '/api/slots/contact', { id: slotId, kontaktiran: true, komentar: 'Dolazi u 7' }));
    expect(slotsOf(r.rows, id)[0]).toMatchObject({ kontaktiran: 'Da', komentar: 'Dolazi u 7' });
  });

  it('dnevnik izmena ne sadrzi JMBG, telefon ni adresu', async () => {
    const bor = await user('Bor'), kl = await user('Kladovo');
    const id = await newRequest(bor, 1);
    const p = person({ adresa: 'Tajna ulica 99' });
    await post(kl, '/api/slots/fill', { requestId: id, osoba: p });
    const slotId = slotsOf(await state(bor), id)[0].id;
    await post(kl, '/api/slots/update-person', { id: slotId, osoba: p });
    const { results } = await db().prepare("SELECT details_json FROM audit_log WHERE entity = 'slot' AND entity_id = ?").bind(slotId).all<{ details_json: string }>();
    expect(results.length).toBeGreaterThanOrEqual(2);
    const all = results.map(r => r.details_json).join(' ');
    expect(all).not.toContain(String(p.jmbg));
    expect(all).not.toContain('+381641234567');
    expect(all).not.toContain('Tajna ulica');
  });

  it('nalog bez pristupa ne vidi stanje ni ne menja nista', async () => {
    const pending = await makeUser(uniqueEmail('p'), { status: 'pending', municipalityId: await municipalityId('Bor') });
    const disabled = await makeUser(uniqueEmail('d'), { status: 'disabled', municipalityId: await municipalityId('Bor') });
    for (const e of [pending, disabled]) {
      expect((await call('/api/state', asUser(e))).status).toBe(403);
      expect((await post(e, '/api/requests/create', { ...REQ, broj: 1 })).status).toBe(403);
    }
    expect((await call('/api/state')).status).toBe(401);
  });
});

describe('konkurentnost', () => {
  it('dva istovremena "Dodaj osobu" na zahtev sa jednim slobodnim mestom: uspeva tacno jedan', async () => {
    const bor = await user('Bor'), kl = await user('Kladovo'), se = await user('Senta');
    const id = await newRequest(bor, 1);
    const res = await Promise.all([
      post(kl, '/api/slots/fill', { requestId: id, osoba: person() }),
      post(se, '/api/slots/fill', { requestId: id, osoba: person() }),
    ]);
    expect(res.map(r => r.status).sort()).toEqual([200, 409]);
    const bad = await json<{ error: string }>(res.find(r => r.status === 409)!);
    expect(bad.error).toBe('Sva mesta u ovom zahtevu su u međuvremenu popunjena ili otkazana.');
    expect(slotsOf(await state(bor), id).filter(r => r.status === 'Popunjen')).toHaveLength(1);
  });

  it('osam istovremenih upisa na tri mesta: tacno tri uspevaju, svako na svoje mesto', async () => {
    const bor = await user('Bor');
    const givers = await Promise.all(['Kladovo', 'Senta', 'Ruma', 'Šid', 'Ada', 'Kula', 'Irig', 'Opovo'].map(o => user(o)));
    const id = await newRequest(bor, 3);
    const res = await Promise.all(givers.map(g => post(g, '/api/slots/fill', { requestId: id, osoba: person() })));
    expect(res.filter(r => r.status === 200)).toHaveLength(3);
    expect(res.filter(r => r.status === 409)).toHaveLength(5);
    const filled = slotsOf(await state(bor), id).filter(r => r.status === 'Popunjen');
    expect(new Set(filled.map(r => r.id)).size).toBe(3);
    expect(new Set(filled.map(r => r.daje)).size).toBe(3);
  });

  it('isti JMBG u dva istovremena upisa: prolazi samo jedan', async () => {
    const bor = await user('Bor'), kl = await user('Kladovo'), se = await user('Senta');
    const id = await newRequest(bor, 2);
    const j = jmbg();
    const res = await Promise.all([kl, se].map(g => post(g, '/api/slots/fill', { requestId: id, osoba: person({ jmbg: j }) })));
    expect(res.map(r => r.status).sort()).toEqual([200, 409]);
  });
});

// Stari upit (jedno spajanje po redu) kao referenca: novi readRows mora da vrati potpuno isto.
const LEGACY = `SELECT s.id, s.request_id AS grupa, s.seq, s.status,
    r.created_at AS kreirano, r.created_by AS kreirao, cu.name AS kreiraoIme, rg.name AS region, rg.id AS regionId, m.name AS opstina, r.municipality_id AS opstinaId,
    r.function AS funkcija, r.priority AS prioritet, r.voting AS glasanje, r.note AS napomena,
    m.analytic_priority AS analitPrioritet, m.analytic_score AS analitProsek, m.analytic_bm AS analitBm,
    gm.name AS daje, s.giver_municipality_id AS dajeId, s.filled_by AS popunio, s.filled_at AS popunjeno,
    s.first_name AS ime, s.last_name AS prezime, s.jmbg, s.residence_place AS mesto, s.residence_address AS adresa,
    s.phone AS telefon, s.email AS mejl, s.training AS obuka, s.own_accommodation AS smestaj, s.own_transport AS prevoz,
    CASE WHEN s.status = 'Popunjen' THEN CASE s.contacted WHEN 1 THEN 'Da' ELSE 'Ne' END ELSE '' END AS kontaktiran,
    s.comment AS komentar, s.updated_at AS izmenjeno, s.updated_by AS izmenio, s.giver_note AS napomenaDaje
  FROM slots s JOIN requests r ON r.id = s.request_id JOIN municipalities m ON m.id = r.municipality_id
  JOIN regions rg ON rg.id = m.region_id LEFT JOIN municipalities gm ON gm.id = s.giver_municipality_id
  LEFT JOIN users cu ON cu.email = r.created_by
  WHERE s.status <> 'Otkazan' ORDER BY r.created_at, s.request_id, s.seq`;

describe('citanje redova', () => {
  it('readRows isto kao spajanje (i sa otkazanim mestima i deaktiviranom opstinom)', async () => {
    const { readRows } = await import('../../src/routes/requests');
    const bor = await user('Bor'), kl = await user('Kladovo'), za = await user('Zaječar');
    const a = await newRequest(bor, 3);
    const b = await newRequest(kl, 2, { napomena: '' });
    await post(kl, '/api/slots/fill', { requestId: a, osoba: person({ napomena: 'Zvati posle 17h' }) });
    const f = await json<Done>(await post(za, '/api/slots/fill', { requestId: a, osoba: person({ mejl: '', obuka: '', smestaj: '' }) }));
    const filled = slotsOf(f.rows, a).filter(r => r.status === 'Popunjen');
    await post(bor, '/api/slots/contact', { id: filled[0].id, kontaktiran: true, komentar: 'Javio se' });
    await post(bor, '/api/slots/fill', { requestId: b, osoba: person() });
    await post(kl, '/api/requests/cancel-open', { id: b, n: 1 });
    // opstina koja daje se deaktivira direktno u bazi: ime mora i dalje da se vidi
    await db().prepare("UPDATE municipalities SET active = 0 WHERE name = 'Zaječar'").run();
    const { results } = await db().prepare(LEGACY).all<Record<string, unknown>>();
    const legacy = results.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v == null ? '' : v])));
    const { resetGeoCache } = await import('../../src/lib/geo');
    resetGeoCache(); // kes bez Zajecara: ime se cita posebno
    const now = await readRows(db());
    expect(legacy.length).toBeGreaterThan(3);
    expect(now).toEqual(legacy);
    await db().prepare("UPDATE municipalities SET active = 1 WHERE name = 'Zaječar'").run();
  });
});

describe('napomena osobe i analiticki prioritet', () => {
  it('napomena opstine koja daje se cuva, menja, odbija predugacka i brise pri povlacenju', async () => {
    const bor = await user('Bor'), kl = await user('Kladovo');
    const id = await newRequest(bor, 1);
    expect((await post(kl, '/api/slots/fill', { requestId: id, osoba: person({ napomena: 'x'.repeat(301) }) })).status).toBe(400);
    const r = await json<Done>(await post(kl, '/api/slots/fill', { requestId: id, osoba: person({ napomena: '  Zvati posle 17h  ' }) }));
    const slot = slotsOf(r.rows, id)[0];
    expect(slot.napomenaDaje).toBe('Zvati posle 17h');
    // ciljana opstina vidi napomenu
    expect(slotsOf(await state(bor), id)[0].napomenaDaje).toBe('Zvati posle 17h');
    const u = await json<Done>(await post(kl, '/api/slots/update-person', { id: slot.id, osoba: person({ jmbg: slot.jmbg, napomena: 'Ima auto' }) }));
    expect(slotsOf(u.rows, id)[0].napomenaDaje).toBe('Ima auto');
    const rel = await json<Done>(await post(kl, '/api/slots/release', { id: slot.id }));
    expect(slotsOf(rel.rows, id)[0]).toMatchObject({ status: 'Otvoren', napomenaDaje: '' });
  });

  it('redovi nose analiticki prioritet opstine koja trazi (PRIORITIZACIJA 2026)', async () => {
    const bor = await user('Bor'), kl = await user('Kladovo');
    const a = await newRequest(bor, 1), b = await newRequest(kl, 1);
    const rows = await state(bor);
    expect(slotsOf(rows, a)[0]).toMatchObject({ analitPrioritet: 2, analitBm: 48 });
    expect(slotsOf(rows, b)[0]).toMatchObject({ analitPrioritet: 5 });
  });
});
