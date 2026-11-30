// Provere koje koriste i server i pregledac (isti fajl). Prenete doslovno iz Code.gs (checkJmbg, normPhone, phoneOk, emailOk).

export function checkJmbg(raw) {
  var s = String(raw == null ? '' : raw).replace(/[\s.\-]/g, '');
  if (!s) return { ok: false, empty: true, msg: 'JMBG nije unet' };
  if (!/^\d{13}$/.test(s)) return { ok: false, msg: 'JMBG mora imati tačno 13 cifara (sada ' + s.length + ')' };
  var d = s.split('').map(Number);
  var dd = +s.slice(0, 2), mm = +s.slice(2, 4), yyy = +s.slice(4, 7);
  var yyyy = yyy >= 800 ? 1000 + yyy : 2000 + yyy;
  var dt = new Date(yyyy, mm - 1, dd);
  if (dt.getFullYear() !== yyyy || dt.getMonth() !== mm - 1 || dt.getDate() !== dd) {
    return { ok: false, msg: 'Prvih 7 cifara nije ispravan datum rođenja' };
  }
  var w = [7, 6, 5, 4, 3, 2], sum = 0;
  for (var i = 0; i < 6; i++) sum += w[i] * (d[i] + d[i + 6]);
  var m = 11 - (sum % 11);
  if (m > 9) m = 0;
  if (m !== d[12]) return { ok: false, msg: 'Kontrolna cifra ne odgovara, verovatno je neka cifra pogrešno ukucana' };
  var now = new Date();
  var age = now.getFullYear() - yyyy - ((now.getMonth() < mm - 1 || (now.getMonth() === mm - 1 && now.getDate() < dd)) ? 1 : 0);
  var born = ('0' + dd).slice(-2) + '.' + ('0' + mm).slice(-2) + '.' + yyyy + '.';
  if (dt > now) return { ok: false, msg: 'Datum rođenja iz JMBG-a (' + born + ') je u budućnosti' };
  if (age < 18) return { ok: false, msg: 'Prema JMBG-u osoba ima ' + age + ' god. (rođena ' + born + '), mora biti punoletna' };
  if (age > 100) return { ok: false, msg: 'Prema JMBG-u osoba ima ' + age + ' god., proveri broj' };
  return { ok: true, value: s, born: born, age: age };
}

export function normPhone(raw) {
  var t = String(raw == null ? '' : raw).replace(/[\s\-\/().]/g, '');
  if (t.indexOf('00') === 0) t = '+' + t.slice(2);
  if (/^0\d/.test(t)) t = '+381' + t.slice(1);
  if (/^381\d/.test(t)) t = '+' + t;
  return t;
}

export function phoneOk(raw) {
  var t = normPhone(raw);
  return /^\+3816\d{7,8}$/.test(t) || /^\+381[1-5]\d{6,8}$/.test(t) || /^\+(?!381)\d{8,14}$/.test(t);
}

export function emailOk(raw) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(raw || ''));
}

/** Broj ponavljanja svakog JMBG-a medju mestima koja nisu otkazana (za oznaku "Duplikat JMBG"). */
export function jmbgCounts(rows) {
  /** @type {Record<string, number>} */
  const cnt = {};
  rows.forEach(r => { if (r.status !== 'Otkazan' && r.jmbg) cnt[r.jmbg] = (cnt[r.jmbg] || 0) + 1; });
  return cnt;
}

/**
 * Oznake problema za popunjeno mesto, kao setRows u Index.html: [[tekst, 'bad'|'warn'], ...].
 * Kompletan unos = popunjeno mesto bez ijednog problema.
 */
export function problemsFor(r, counts) {
  const p = [];
  if (r.status !== 'Popunjen') return p;
  if (!r.jmbg) p.push(['Nema JMBG', 'warn']);
  else if (!checkJmbg(r.jmbg).ok) p.push(['Neispravan JMBG', 'bad']);
  if (r.jmbg && counts && counts[r.jmbg] > 1) p.push(['Duplikat JMBG', 'bad']);
  if (!r.telefon) p.push(['Nema telefon', 'warn']);
  else if (!phoneOk(r.telefon)) p.push(['Proveri telefon', 'warn']);
  return p;
}
