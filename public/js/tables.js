// Tabele: sortiranje klikom na zaglavlje kolone (rastuce, pa opadajuce) i sirenje ili suzavanje kolona prevlacenjem ivice.
// Radi automatski za svaku tabelu sa zaglavljem (posmatra DOM), pa prikazi ne moraju nista posebno da rade.
// Stanje sortiranja se pamti dok je stranica otvorena, sirine kolona u localStorage (po tabeli).
// Kolona bez teksta u zaglavlju (akcije) ili sa klasom no-sort se ne sortira.
import { icon } from './ui.js';

const SORT = new Map(); // kljuc tabele -> { col, dir }
const MIN_W = 48;
const coll = new Intl.Collator('sr', { numeric: true, sensitivity: 'base' });

function headers(table) { return [...table.tHead.rows[0].cells]; }
function keyOf(table) {
  return table.dataset.tkey || 't:' + headers(table).map(th => th.textContent.trim()).join('|');
}
function widthKey(table) { return 'kolone:' + keyOf(table); }

// ---------- sortiranje ----------
function cellValue(td) {
  if (!td) return '';
  if (td.dataset.sort !== undefined) return td.dataset.sort;
  const cb = td.querySelector('input[type=checkbox]');
  if (cb) return cb.checked ? '1' : '0';
  const t = td.innerText.trim();
  if (t && !/^(nema|nikad|nije uneto|bez imena)$/i.test(t)) return t;
  const lab = td.querySelector('[aria-label]');
  return t ? '' : (lab ? lab.getAttribute('aria-label') : '');
}

const DATE = /^(\d{1,2})\.(\d{1,2})\.(\d{4})\.?(?:\s+(\d{1,2}):(\d{2}))?/;
function toKey(v) {
  const d = DATE.exec(v);
  if (d) return { n: Date.UTC(+d[3], d[2] - 1, +d[1], +(d[4] || 0), +(d[5] || 0)) };
  const m = /^[+-]?\d+(?:[.,]\d+)?(?=\s|\/|$)/.exec(v);
  if (m && !/^\+?\d{9,}/.test(v.replace(/\s/g, ''))) return { n: parseFloat(m[0].replace(',', '.')) };
  return { s: v };
}
function compare(a, b) {
  if (a === '' || b === '') return a === b ? 0 : a === '' ? 1 : -1; // prazno uvek na kraj
  const x = toKey(a), y = toKey(b);
  if (x.n !== undefined && y.n !== undefined) return x.n - y.n;
  return coll.compare(a, b);
}

function sortTable(table, col, dir) {
  const body = table.tBodies[0];
  if (!body) return;
  // red sa jednom celijom preko cele sirine (detalji) ide uz red iznad njega
  const groups = [];
  for (const tr of [...body.rows]) {
    const detail = tr.cells.length === 1 && tr.cells[0].colSpan > 1;
    if (detail && groups.length) groups[groups.length - 1].rows.push(tr);
    else groups.push({ rows: [tr], v: cellValue(tr.cells[col]), i: groups.length });
  }
  groups.sort((a, b) => {
    const empty = (a.v === '') - (b.v === '');
    if (empty) return empty;
    return (compare(a.v, b.v) * dir) || (a.i - b.i);
  });
  const frag = document.createDocumentFragment();
  groups.forEach(g => g.rows.forEach(r => frag.appendChild(r)));
  body.appendChild(frag);
}

function markSort(table, st) {
  headers(table).forEach((th, i) => {
    if (!th.classList.contains('sortable')) return;
    const on = st && st.col === i;
    th.setAttribute('aria-sort', on ? (st.dir > 0 ? 'ascending' : 'descending') : 'none');
    const ic = th.querySelector('.sort-ic');
    if (ic) ic.innerHTML = icon(on ? (st.dir > 0 ? 'arrow-up' : 'arrow-down') : 'arrow-up-down');
  });
}

function onSortClick(table, i) {
  const k = keyOf(table), cur = SORT.get(k);
  const st = { col: i, dir: cur && cur.col === i ? -cur.dir : 1 };
  SORT.set(k, st);
  // sve tabele sa istim kljucem (npr. ljudi u svakom zahtevu) sortiraju se isto
  document.querySelectorAll('table[data-enh]').forEach(t => {
    if (keyOf(t) === k) { sortTable(t, st.col, st.dir); markSort(t, st); }
  });
}

// ---------- sirine kolona ----------
function freeze(table, widths) {
  const ths = headers(table);
  const ws = widths || ths.map(th => th.getBoundingClientRect().width);
  ths.forEach((th, i) => { th.style.width = Math.max(MIN_W, Math.round(ws[i])) + 'px'; });
  table.style.width = ws.reduce((a, w) => a + Math.max(MIN_W, Math.round(w)), 0) + 'px';
  table.classList.add('cols-set');
}
function unfreeze(table) {
  headers(table).forEach(th => { th.style.width = ''; });
  table.style.width = '';
  table.classList.remove('cols-set');
}
function saveWidths(table) {
  try { localStorage.setItem(widthKey(table), JSON.stringify(headers(table).map(th => parseFloat(th.style.width) || 0))); } catch { /* pun ili blokiran */ }
}
function loadWidths(table) {
  try {
    const w = JSON.parse(localStorage.getItem(widthKey(table)) || 'null');
    return Array.isArray(w) && w.length === headers(table).length && w.every(x => x > 0) ? w : null;
  } catch { return null; }
}

function startResize(e, table, th) {
  e.preventDefault();
  e.stopPropagation();
  if (!table.classList.contains('cols-set')) freeze(table);
  const x0 = e.clientX, w0 = th.getBoundingClientRect().width, tw0 = table.getBoundingClientRect().width;
  const h = e.currentTarget;
  h.setPointerCapture(e.pointerId);
  document.body.classList.add('col-resizing');
  const move = ev => {
    const w = Math.max(MIN_W, w0 + ev.clientX - x0);
    th.style.width = w + 'px';
    table.style.width = (tw0 + w - w0) + 'px';
  };
  const up = () => {
    h.removeEventListener('pointermove', move);
    h.removeEventListener('pointerup', up);
    h.removeEventListener('pointercancel', up);
    document.body.classList.remove('col-resizing');
    saveWidths(table);
    // sinhronizuj sve tabele sa istim kljucem
    const w = loadWidths(table), k = keyOf(table);
    document.querySelectorAll('table[data-enh]').forEach(t => { if (t !== table && keyOf(t) === k && w) freeze(t, w); });
  };
  h.addEventListener('pointermove', move);
  h.addEventListener('pointerup', up);
  h.addEventListener('pointercancel', up);
}

function resetWidths(table) {
  const k = keyOf(table);
  try { localStorage.removeItem(widthKey(table)); } catch { /* nista */ }
  document.querySelectorAll('table[data-enh]').forEach(t => { if (keyOf(t) === k) unfreeze(t); });
}

// ---------- povezivanje ----------
function enhance(table) {
  if (table.dataset.enh || !table.tHead || !table.tHead.rows.length || table.classList.contains('no-enh')) return;
  table.dataset.enh = '1';
  const ths = headers(table);
  ths.forEach((th, i) => {
    th.classList.add('th-x');
    const label = th.textContent.trim();
    const visible = label && !th.querySelector('.sr-only') && !th.classList.contains('no-sort');
    if (visible) {
      th.classList.add('sortable');
      th.tabIndex = 0;
      th.title = 'Klikni za sortiranje (rastuće, pa opadajuće)';
      th.insertAdjacentHTML('beforeend', `<span class="sort-ic" aria-hidden="true">${icon('arrow-up-down')}</span>`);
      th.addEventListener('click', e => { if (!e.target.closest('.col-rs')) onSortClick(table, i); });
      th.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSortClick(table, i); } });
    }
    if (i < ths.length - 1 || ths.length === 1) {
      const h = document.createElement('span');
      h.className = 'col-rs';
      h.title = 'Prevuci za širinu kolone. Dupli klik vraća prvobitne širine.';
      h.setAttribute('aria-hidden', 'true');
      h.addEventListener('pointerdown', e => startResize(e, table, th));
      h.addEventListener('click', e => e.stopPropagation());
      h.addEventListener('dblclick', e => { e.stopPropagation(); resetWidths(table); });
      th.appendChild(h);
    }
  });
  const w = loadWidths(table);
  if (w) freeze(table, w);
  const st = SORT.get(keyOf(table));
  if (st && st.col < ths.length && ths[st.col].classList.contains('sortable')) sortTable(table, st.col, st.dir);
  markSort(table, st);
}

function scan() {
  document.querySelectorAll('table:not([data-enh])').forEach(enhance);
}

// skracen tekst (tri tacke): ceo sadrzaj celije se vidi u opisu kad se misem predje preko nje
function showFull(e) {
  const td = e.target.closest && e.target.closest('td');
  if (!td || td.title || !td.closest('table[data-enh]')) return;
  const cut = td.scrollWidth > td.clientWidth + 1 || [...td.querySelectorAll('.sub, b, small')].some(x => x.scrollWidth > x.clientWidth + 1);
  if (!cut) return;
  const txt = td.innerText.trim().replace(/\s*\n\s*/g, ' · ');
  if (txt) { td.title = txt; td.addEventListener('mouseleave', () => td.removeAttribute('title'), { once: true }); }
}

/** Pokrece se jednom: svaka tabela koja se pojavi na stranici dobija sortiranje i sirenje kolona. */
export function initTables() {
  // povratni poziv posmatraca je mikrozadatak: tabela se sredi pre iscrtavanja, bez treptanja
  document.addEventListener('mouseover', showFull);
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  scan();
}
