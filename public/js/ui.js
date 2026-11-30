// Zajednicke sitnice za prikaz: escape, prozori, poruke, kopiranje, datumi, izbor opstine.

export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  return (a === 1 && b !== 11) ? one : (a >= 2 && a <= 4 && (b < 12 || b > 14)) ? few : many;
}

export function fmtDate(iso, withTime = true) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}.` + (withTime ? ` ${p(d.getHours())}:${p(d.getMinutes())}` : '');
}

// ---------- poruke ----------
export function toast(msg, bad = false) {
  $$('.toast').forEach(x => x.remove());
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' bad' : '');
  t.setAttribute('role', bad ? 'alert' : 'status');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), bad ? 6000 : 3000);
}

let busyEl = null;
export function busy(on) {
  if (on && !busyEl) { busyEl = document.createElement('div'); busyEl.className = 'busy'; document.body.appendChild(busyEl); }
  if (!on && busyEl) { busyEl.remove(); busyEl = null; }
}

// ---------- prozor (modal) ----------
let lastFocus = null;
export function openModal(title, sub, body, { wide = false } = {}) {
  lastFocus = document.activeElement;
  const root = $('#modal');
  root.innerHTML = `<div class="modal-bg" data-action="modal-bg"><div class="modal${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="m-title">
    <div class="mhd"><div><h3 id="m-title">${title}</h3>${sub ? `<div class="sub">${sub}</div>` : ''}</div>
    <button class="icon-btn" data-action="modal-close" aria-label="Zatvori">${icon('x')}</button></div>
    <div class="mbd">${body}</div></div></div>`;
  const first = root.querySelector('.mbd input:not([type=hidden]):not([disabled]), .mbd select, .mbd textarea, .mbd button');
  if (first) first.focus();
  return root.querySelector('.modal');
}
export function closeModal() {
  $('#modal').innerHTML = '';
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#modal .modal')) closeModal(); });
document.addEventListener('click', e => {
  const a = e.target.closest('[data-action]');
  if (!a) return;
  if (a.dataset.action === 'modal-close') closeModal();
  if (a.dataset.action === 'modal-bg' && e.target === a) closeModal();
});

export function formError(el, msg) {
  if (!el) return toast(msg, true);
  el.innerHTML = msg ? `<div class="alert err" role="alert">${esc(msg)}</div>` : '';
}

// ---------- kopiranje ----------
export async function copyText(text, fallbackEl) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch { /* stari pregledac */ }
  if (!ok && fallbackEl) { fallbackEl.focus(); fallbackEl.select(); try { ok = document.execCommand('copy'); } catch { /* nista */ } }
  toast(ok ? 'Kopirano' : 'Tekst je označen, pritisni Ctrl+C', !ok);
  return ok;
}

// ---------- ikonice (lagan SVG set) ----------
const ICONS = {
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>',
  inbox: '<path d="M4 13l2.5-8h11L20 13v6H4zM4 13h5l1 2h4l1-2h5"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};
export const icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

// ---------- izbor opstine (grupisano po regionima, sa pretragom) ----------
const pickers = new Map();

/**
 * HTML za izbor opstine. regions: [{ id, name, opstine: [{ id, name }] }].
 * allowed: Set id-jeva koje smeju da se izaberu (null = sve).
 */
export function opstinaPicker(id, regions, selected, { label = 'Opština', allowed = null, required = true } = {}) {
  pickers.set(id, { regions, allowed });
  return `<div class="f picker">
    <label for="${id}">${esc(label)}${required ? ' <span class="req" aria-hidden="true">*</span>' : ''}</label>
    <div class="picker-search">${icon('search')}<input type="search" data-filter-for="${id}" placeholder="Pretraži opštinu" aria-label="Pretraži opštinu za polje ${esc(label)}" autocomplete="off"></div>
    <select id="${id}" ${required ? 'required' : ''}>${pickerOptions(id, selected, '')}</select>
  </div>`;
}

function pickerOptions(id, selected, q) {
  const { regions, allowed } = pickers.get(id);
  const n = String(q || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj');
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj');
  const groups = [];
  for (const r of regions) {
    const ops = r.opstine.filter(o => (!allowed || allowed.has(o.id)) && (!n || norm(o.name).includes(n) || norm(r.name).includes(n)));
    if (ops.length) groups.push([r, ops]);
  }
  // Pri pretrazi se bira najbolje poklapanje: isto ime, pa ime koje pocinje upitom, pa bilo koje.
  let pick = String(selected || '');
  if (n) {
    const all = groups.flatMap(g => g[1]);
    if (!all.some(o => String(o.id) === pick)) {
      const best = all.find(o => norm(o.name) === n) || all.find(o => norm(o.name).startsWith(n)) || all[0];
      pick = best ? String(best.id) : '';
    }
  }
  let h = n ? '' : '<option value="">Izaberi opštinu</option>';
  for (const [r, ops] of groups) {
    h += `<optgroup label="${esc(r.name)}">` + ops.map(o => `<option value="${o.id}" ${String(o.id) === pick ? 'selected' : ''}>${esc(o.name)}</option>`).join('') + '</optgroup>';
  }
  return h || '<option value="">Nema opštine za tu pretragu</option>';
}

document.addEventListener('input', e => {
  const inp = e.target.closest('input[data-filter-for]');
  if (!inp) return;
  const sel = document.getElementById(inp.dataset.filterFor);
  if (!sel || !pickers.has(sel.id)) return;
  // pri novoj pretrazi ranije izabrana opstina ne zadrzava izbor, bira se najbolje poklapanje
  sel.innerHTML = pickerOptions(sel.id, '', inp.value);
});
// Enter u pretrazi potvrdjuje izabranu opstinu i prelazi na spisak
document.addEventListener('keydown', e => {
  const inp = e.target.closest && e.target.closest('input[data-filter-for]');
  if (!inp || e.key !== 'Enter') return;
  e.preventDefault();
  const sel = document.getElementById(inp.dataset.filterFor);
  if (sel) sel.focus();
});
