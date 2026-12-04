// Stanje aplikacije i racunanje iz redova (preneto iz Index.html: setRows, groups, statsByOp, pctBar, kontaktLabel).
import { jmbgCounts, problemsFor } from '../shared/validators.js';
import { CONFIG } from '../shared/config.js';
import { esc } from './ui.js';

export const S = {
  me: null,          // /api/me
  rows: [],          // /api/state (mesta koja nisu otkazana)
  tab: 'zahtevi',
  actAs: null,       // id opstine iz "Radim kao"
  region: '',        // izabran region (Kome trebaju ljudi, Pregled)
  f: { funkcija: '', prioritet: '', q: '', op: '' },
  pregledOpen: {},
  loaded: false,
};
export const PRI = { Visok: 0, Srednji: 1, Nizak: 2 };
export { CONFIG };

/** Oznake problema i "kompletno" za svako mesto (kao setRows u Index.html). */
export function setRows(rows) {
  S.rows = rows || [];
  const cnt = jmbgCounts(S.rows);
  for (const r of S.rows) {
    const p = problemsFor(r, cnt).map(([t, c]) => [t, c === 'bad' ? 'bad' : 'warn']);
    r._p = p;
    r._ok = r.status === 'Popunjen' && p.length === 0;
  }
  S.loaded = true;
}

/** Zahtevi (grupe) sa brojevima: trazeno, popunjeno, kompletno, kontaktirano, otvoreno. */
export function groups(filterFn) {
  const m = new Map();
  for (const r of S.rows) {
    if (r.status === 'Otkazan') continue;
    let g = m.get(r.grupa);
    if (!g) {
      g = { grupa: r.grupa, opstina: r.opstina, opstinaId: r.opstinaId, region: r.region, regionId: r.regionId, funkcija: r.funkcija, prioritet: r.prioritet,
        analitPrioritet: r.analitPrioritet, analitProsek: r.analitProsek, analitBm: r.analitBm,
        glasanje: r.glasanje, napomena: r.napomena, kreirano: r.kreirano, kreirao: r.kreirao, kreiraoIme: r.kreiraoIme, rows: [] };
      m.set(r.grupa, g);
    }
    g.rows.push(r);
  }
  return [...m.values()].map(g => {
    g.trazeno = g.rows.length;
    g.popunjeno = g.rows.filter(r => r.status === 'Popunjen').length;
    g.kompletno = g.rows.filter(r => r._ok).length;
    g.kontaktirano = g.rows.filter(r => r.kontaktiran === 'Da').length;
    g.otvoreno = g.trazeno - g.popunjeno;
    return g;
  }).filter(filterFn || (() => true));
}

/** Po opstini: t trazeno, p popunjeno, k kompletno, c kontaktirano, f fali, d dala ljudi, hi fali visokog prioriteta. */
export function statsByOp() {
  const st = {};
  const get = n => st[n] || (st[n] = { t: 0, p: 0, k: 0, c: 0, f: 0, d: 0, hi: 0 });
  for (const g of groups()) {
    const o = get(g.opstina);
    o.t += g.trazeno; o.p += g.popunjeno; o.k += g.kompletno; o.c += g.kontaktirano; o.f += g.otvoreno;
    if (g.otvoreno && g.prioritet === 'Visok') o.hi += g.otvoreno;
  }
  for (const r of S.rows) if (r.status === 'Popunjen' && r.daje) get(r.daje).d++;
  return st;
}

export const sortGroups = (a, b) => (PRI[a.prioritet] - PRI[b.prioritet]) || (a.kreirano < b.kreirano ? 1 : -1);

export function pctBar(done, part, total, cls = '') {
  const a = total ? 100 * done / total : 0, b = total ? 100 * (part - done) / total : 0;
  return `<div class="progress ${cls}" role="img" aria-label="${done} kompletno, ${part} popunjeno od ${total}"><i class="done" style="width:${a}%"></i><i class="part" style="width:${b}%"></i></div>`;
}

function pol(r) { const j = String(r.jmbg || ''); if (!/^\d{13}$/.test(j)) return ''; return +j.slice(9, 12) < 500 ? 'm' : 'z'; }
export function kontaktLabel(r, forceYes) {
  const yes = forceYes || r.kontaktiran === 'Da', p = pol(r);
  const w = p === 'm' ? 'Kontaktiran' : p === 'z' ? 'Kontaktirana' : 'Kontaktiran/a';
  return yes ? w : 'Nije ' + w.toLowerCase();
}

export function probChips(r) {
  if (r.status !== 'Popunjen') return '';
  if (!r._p.length) return '<span class="chip ok">U redu</span>';
  return '<span class="probs">' + r._p.map(p => `<span class="chip ${p[1]}"><span class="dot"></span>${esc(p[0])}</span>`).join(' ') + '</span>';
}

export const PRI_CHIP = { Visok: 'chip-red', Srednji: 'chip-amber', Nizak: '' };

/** Analiticki prioritet opstine (PRIORITIZACIJA 2026): 1 najvisi, 5 najnizi. x: red ili grupa sa analitPrioritet. */
export function apBadge(x, long = false) {
  const n = +x.analitPrioritet;
  if (!(n >= 1 && n <= 5)) return '<span class="no" title="Analitički prioritet nije unet">nema</span>';
  const pr = x.analitProsek !== '' && x.analitProsek != null ? String(Math.round(x.analitProsek * 100) / 100).replace('.', ',') : '';
  const tip = `Analitički prioritet ${n} od 5 (1 je najviši)` + (pr ? ` · ponderisan prosek ${pr}` : '') + (x.analitBm ? ` · ukupno BM ${x.analitBm}` : '');
  return `<span class="ap ap-${n}" title="${esc(tip)}" data-sort="${n}">${long ? '<span>Analitički prioritet</span>' : ''}<b>${n}</b></span>`;
}

/** Sme li da menja zahteve opstine (opstina koja trazi, njen koordinator, admin). Server proverava isto. */
export const canRequester = opstinaId => S.me.uloga === 'admin' || S.me.radimKao.some(o => o.id === +opstinaId);
/** Sme li da menja osobu koju je dala opstina. */
export const canGiver = dajeId => S.me.uloga === 'admin' || S.me.radimKao.some(o => o.id === +dajeId);

export const myOpName = () => (S.me.radimKao.find(o => o.id === S.actAs) || S.me.opstina || {}).name || '';
export const regions = () => S.me.opstine.map(r => ({ id: r.id, name: r.name }));

// ---------- region i nadleznost (filteri i mapa) ----------
/** Id-jevi opstina iz nadleznosti koordinatora (N). Prazno za ostale. */
export function scopeIds() {
  const n = S.me && S.me.nadleznost;
  if (!n) return new Set();
  const rIds = new Set(n.regioni.map(r => r.id));
  const s = new Set(n.opstine.map(o => o.id));
  S.me.opstine.forEach(r => { if (rIds.has(r.id)) r.opstine.forEach(o => s.add(o.id)); });
  return s;
}

/** Da li red (ili zahtev, ili opstina) ulazi u izabrani region. S.region: '' sve, 'N' moja nadleznost, ili id regiona. */
export function inRegion(x) {
  if (!S.region) return true;
  if (S.region === 'N') return scopeIds().has(+x.opstinaId);
  return String(x.regionId) === String(S.region);
}

/** <option> lista za izbor regiona (koordinator dobija i "Moja nadleznost"). */
export function regionOptions() {
  const o = (v, t) => `<option value="${v}" ${String(S.region) === String(v) ? 'selected' : ''}>${esc(t)}</option>`;
  return o('', 'Svi regioni') + (S.me.nadleznost ? o('N', 'Moja nadležnost') : '') + S.me.opstine.map(r => o(r.id, r.name)).join('');
}

export function regionLabel() {
  if (!S.region) return '';
  if (S.region === 'N') return 'Moja nadležnost';
  return (S.me.opstine.find(r => String(r.id) === String(S.region)) || {}).name || '';
}
