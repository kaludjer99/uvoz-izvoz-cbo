// Provera podataka o osobi (kao cleanPerson_ u Code.gs) i provera zahteva (cleanReq_).
import { checkJmbg, emailOk, normPhone } from '../../public/shared/validators.js';
import { CONFIG, MAX } from '../../public/shared/config.js';
import { fail } from './errors';

export interface Person {
  ime: string; prezime: string; jmbg: string | null; mesto: string; adresa: string;
  telefon: string; mejl: string; obuka: string; smestaj: string | null; prevoz: string | null;
}

const KEYS = ['ime', 'prezime', 'jmbg', 'mesto', 'adresa', 'telefon', 'mejl', 'obuka', 'smestaj', 'prevoz'] as const;

/** Cisti i proverava osobu. Duplikat JMBG-a proverava pozivalac (treba mu baza). */
export function cleanPerson(raw: unknown): Person {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const o: Record<string, string> = {};
  for (const k of KEYS) {
    const v = String(p[k] ?? '').trim();
    if (v.length > MAX.osoba) fail(400, 'Polje je predugačko (najviše ' + MAX.osoba + ' znakova).');
    o[k] = v;
  }
  if (!o.ime || !o.prezime) fail(400, 'Ime i prezime su obavezni.');
  let jmbg: string | null = null;
  if (o.jmbg) {
    const c = checkJmbg(o.jmbg);
    if (!c.ok) fail(400, 'JMBG: ' + c.msg);
    jmbg = c.value as string;
  }
  if (o.mejl && !emailOk(o.mejl)) fail(400, 'Mejl adresa nije ispravna.');
  const yn = (v: string) => (CONFIG.daNe.includes(v) ? v : null);
  return {
    ime: o.ime, prezime: o.prezime, jmbg, mesto: o.mesto, adresa: o.adresa,
    telefon: o.telefon ? normPhone(o.telefon) : '',
    mejl: o.mejl,
    obuka: CONFIG.obuka.includes(o.obuka) ? o.obuka : '',
    smestaj: yn(o.smestaj), prevoz: yn(o.prevoz),
  };
}

export interface RequestFields { funkcija: string; prioritet: string; glasanje: string; napomena: string }

export function cleanRequest(raw: unknown): RequestFields {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const f = String(p.funkcija ?? ''), pr = String(p.prioritet ?? ''), g = String(p.glasanje ?? '');
  if (!CONFIG.funkcije.includes(f)) fail(400, 'Izaberi funkciju.');
  if (!CONFIG.prioriteti.includes(pr)) fail(400, 'Izaberi prioritet.');
  if (!CONFIG.glasanje.includes(g)) fail(400, 'Izaberi mogućnost glasanja.');
  const napomena = String(p.napomena ?? '').trim();
  if (napomena.length > MAX.napomenaZahteva) fail(400, `Napomena je predugačka (najviše ${MAX.napomenaZahteva} znakova).`);
  return { funkcija: f, prioritet: pr, glasanje: g, napomena };
}

/** Broj mesta: ceo broj od 1 do max. */
export function cleanCount(raw: unknown, max = CONFIG.maxMestaPoZahtevu): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > max) fail(400, `Broj mesta mora biti između 1 i ${max}.`);
  return n;
}
