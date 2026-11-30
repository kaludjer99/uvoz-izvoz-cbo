import { describe, expect, it } from 'vitest';
import { checkJmbg, emailOk, jmbgCounts, normPhone, phoneOk, problemsFor } from '../../public/shared/validators.js';
import { makeJmbg } from '../helpers';

describe('checkJmbg (isto kao Code.gs)', () => {
  const ok = makeJmbg(1, 1, 1990);

  it('ispravan JMBG: datum i godine', () => {
    const c = checkJmbg(ok);
    expect(c.ok).toBe(true);
    expect(c.value).toBe(ok);
    expect(c.born).toBe('01.01.1990.');
    expect(c.age).toBeGreaterThanOrEqual(36);
  });

  it('razmaci, tacke i crtice se uklanjaju', () => {
    const messy = `${ok.slice(0, 2)} ${ok.slice(2, 4)}.${ok.slice(4, 7)}-${ok.slice(7)}`;
    expect(checkJmbg(messy)).toMatchObject({ ok: true, value: ok });
  });

  it('prazno, pogresna duzina, slova', () => {
    expect(checkJmbg('')).toMatchObject({ ok: false, empty: true, msg: 'JMBG nije unet' });
    expect(checkJmbg('123').msg).toBe('JMBG mora imati tačno 13 cifara (sada 3)');
    expect(checkJmbg('01019907112a3').ok).toBe(false);
  });

  it('pogresna kontrolna cifra', () => {
    const bad = ok.slice(0, 12) + ((+ok[12] + 1) % 10);
    expect(checkJmbg(bad).msg).toMatch(/Kontrolna cifra ne odgovara/);
  });

  it('nemoguc datum', () => {
    expect(checkJmbg('3102990711230').msg).toBe('Prvih 7 cifara nije ispravan datum rođenja');
    expect(checkJmbg('0113990711230').msg).toBe('Prvih 7 cifara nije ispravan datum rođenja');
  });

  it('GGG >= 800 je 1GGG, inace 2GGG', () => {
    expect(checkJmbg(makeJmbg(15, 6, 1985)).born).toBe('15.06.1985.');
    expect(checkJmbg(makeJmbg(15, 6, 2001)).born).toBe('15.06.2001.');
  });

  it('maloletna osoba', () => {
    expect(checkJmbg(makeJmbg(1, 1, 2015)).msg).toMatch(/mora biti punoletna/);
  });

  it('datum u buducnosti', () => {
    expect(checkJmbg(makeJmbg(1, 1, 2035)).msg).toMatch(/u budućnosti/);
  });

  it('vise od 100 godina', () => {
    expect(checkJmbg(makeJmbg(1, 1, 1900)).msg).toMatch(/proveri broj/);
  });
});

describe('telefon i mejl', () => {
  it('normalizacija na +381', () => {
    expect(normPhone('064 123 4567')).toBe('+381641234567');
    expect(normPhone('064/123-45-67')).toBe('+381641234567');
    expect(normPhone('00381641234567')).toBe('+381641234567');
    expect(normPhone('381641234567')).toBe('+381641234567');
    expect(normPhone('011 123 4567')).toBe('+381111234567');
  });

  it('srpski mobilni, fiksni i strani su u redu, ostalo dobija upozorenje', () => {
    expect(phoneOk('064 123 4567')).toBe(true);
    expect(phoneOk('060 1234567')).toBe(true);
    expect(phoneOk('011 1234567')).toBe(true);
    expect(phoneOk('+49 176 12345678')).toBe(true);
    expect(phoneOk('123')).toBe(false);
    expect(phoneOk('064 12')).toBe(false);
    expect(phoneOk('+381 9 123')).toBe(false);
  });

  it('mejl', () => {
    expect(emailOk('ana@gmail.com')).toBe(true);
    expect(emailOk('ana@gmail')).toBe(false);
    expect(emailOk('ana gmail.com')).toBe(false);
  });
});

describe('oznake problema', () => {
  it('kao setRows u Index.html', () => {
    const j = makeJmbg(1, 1, 1990);
    const rows = [
      { status: 'Popunjen', jmbg: j, telefon: '064 123 4567' },
      { status: 'Popunjen', jmbg: '', telefon: '' },
      { status: 'Popunjen', jmbg: '1234567890123', telefon: '123' },
      { status: 'Popunjen', jmbg: j, telefon: '0641234567' },
      { status: 'Otkazan', jmbg: j, telefon: '' },
      { status: 'Otvoren', jmbg: '', telefon: '' },
    ];
    const cnt = jmbgCounts(rows);
    expect(cnt[j]).toBe(2);
    const names = (r: object) => problemsFor(r, cnt).map((p: string[]) => p[0]);
    expect(names(rows[0])).toEqual(['Duplikat JMBG']);
    expect(names(rows[1])).toEqual(['Nema JMBG', 'Nema telefon']);
    expect(names(rows[2])).toEqual(['Neispravan JMBG', 'Proveri telefon']);
    expect(names(rows[5])).toEqual([]);
  });
});
