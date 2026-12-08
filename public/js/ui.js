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
  'chevron-down': '<path d="M6 9l6 6 6-6"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>',
  minus: '<path d="M5 12h14"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6 6 0 0 1 3.5 5.5"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
  'shield-check': '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  note: '<path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4M8 9h8M8 13h5"/>',
  pin: '<path d="M12 21s7-6 7-11.5A7 7 0 0 0 5 9.5C5 15 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  send: '<path d="M4 12l16-8-6 16-2-7z"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  'check-circle': '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
  'x-circle': '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
  comment: '<path d="M4 5h16v11H9l-5 4z"/>',
  'comment-plus': '<path d="M4 5h16v11H9l-5 4z"/><path d="M12 8v5M9.5 10.5h5"/>',
  dash: '<path d="M8 12h8"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
  'arrow-up-down': '<path d="M8 4v16M4 8l4-4 4 4M16 20V4M12 16l4 4 4-4"/>',
  'arrow-up': '<path d="M12 20V4M6 10l6-6 6 6"/>',
  'arrow-down': '<path d="M12 4v16M6 14l6 6 6-6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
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

/**
 * Dugme samo sa ikonicom: opis je u tooltip-u (title) i za citace ekrana (aria-label).
 * Na telefonu (u karticama) prikazuje se i tekst (.lbl). attrs: dodatni atributi, npr. data-act="edit" data-id="1".
 */
export function iconBtn(ic, label, attrs, cls = 'line') {
  return `<button type="button" class="btn ${cls} sm icon-only" ${attrs} title="${esc(label)}" aria-label="${esc(label)}">${icon(ic)}<span class="lbl" aria-hidden="true">${esc(label)}</span></button>`;
}

/** Ikonica stanja sa opisom (tooltip). kind: ok, bad, warn, mut. */
export function stateIcon(ic, label, kind) {
  return `<span class="st-ic ${kind}" role="img" aria-label="${esc(label)}" title="${esc(label)}">${icon(ic)}</span>`;
}
