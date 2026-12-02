// Aplikacija posle prijave: zaglavlje ("Radim kao", uloga, tema, Osvezi, Odjava), kartice, ekrani bez pristupa.
// Akcije u ekranima idu preko data-act="ime" (vidi ACTIONS); svaka izmena vraca sveze redove sa servera.
import { get, post, setActAs } from './api.js';
import { $, busy, closeModal, esc, fmtDate, formError, icon, openModal, opstinaPicker, plural, toast } from './ui.js';
import { CONFIG, S, groups, setRows } from './state.js';
import { renderPristup } from './views/pristup.js';
import * as zahtevi from './views/zahtevi.js';
import * as otvoreni from './views/otvoreni.js';
import * as ljudi from './views/ljudi.js';
import * as pregled from './views/pregled.js';
import * as podesavanja from './views/podesavanja.js';
import * as osoba from './person.js';
import * as izvoz from './export.js';
import * as mapa from './map.js';
import { initTables } from './tables.js';

const VIEWS = { zahtevi, otvoreni, ljudi, pregled, podesavanja };
const ACTIONS = Object.assign({}, zahtevi.actions, otvoreni.actions, ljudi.actions, pregled.actions, podesavanja.actions, osoba.actions, izvoz.actions, mapa.actions);
const root = () => $('#root');

// ---------- tema ----------
function applyTheme() {
  const t = localStorage.getItem('tema');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
}
const isDark = () => (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
applyTheme();

// ---------- podaci ----------
async function loadMe() {
  try {
    S.me = await get('/api/me');
    // liste vrednosti i najveci broj mesta iz Podesavanja (menja ih admin)
    if (S.me.config) Object.assign(CONFIG, S.me.config);
    return true;
  } catch (e) {
    if (e.status === 401) { location.replace('/prijava'); return false; }
    root().innerHTML = `<div class="placeholder card"><h2>Greška</h2><p class="muted" style="margin:10px 0 16px">${esc(e.message)}</p><button class="btn primary" data-act="reload">Pokušaj ponovo</button></div>`;
    return false;
  }
}

async function loadRows() {
  try {
    setRows((await get('/api/state')).rows);
  } catch (e) {
    if (e.status === 401) return location.replace('/prijava');
    toast(e.message, true);
  }
}

/** Pozove API, zameni redove svezim stanjem, zatvori prozor i ponovo nacrta ekran. */
export async function act(path, body, errEl) {
  busy(true);
  try {
    const r = await post(path, body);
    if (r.rows) setRows(r.rows);
    closeModal();
    renderTab();
    updateTabCounts();
    toast(r.msg || 'Sačuvano');
    return r;
  } catch (e) {
    formError(errEl, e.message);
    return null;
  } finally { busy(false); }
}

export async function refreshAll(msg) {
  busy(true);
  try {
    if (!(await loadMe())) return;
    if (S.me.status === 'active') await loadRows();
    render();
    if (msg) toast(msg);
  } finally { busy(false); }
}

async function start() {
  if (!(await loadMe())) return;
  const t = (location.hash || '').slice(1);
  if (t) S.tab = t;
  if (S.me.status !== 'active') return renderStatus();
  render(); // skeleton dok stizu podaci
  await loadRows();
  render();
}

// ---------- zaglavlje i kartice ----------
function tabsFor(me) {
  // [id, naziv, ikonica, kratak naziv za donju traku na telefonu]
  const t = [['zahtevi', 'Moji zahtevi', 'inbox', 'Zahtevi'], ['otvoreni', 'Kome trebaju ljudi', 'send', 'Traže'], ['ljudi', 'Ljudi koje dajemo', 'users', 'Dajemo'], ['pregled', 'Pregled i mapa', 'map', 'Pregled']];
  if (me.pristup) t.push(['pristup', 'Pristup', 'shield', 'Pristup']);
  if (me.uloga === 'admin') t.push(['podesavanja', 'Podešavanja', 'settings', 'Postavke']);
  return t;
}

function tabCount(id) {
  if (!S.loaded) return '';
  const op = S.actAs;
  if (id === 'zahtevi') { const n = groups(g => g.opstinaId === op).reduce((a, g) => a + g.otvoreno, 0); return n ? `<span class="n red" title="mesta koja fale">${n}</span>` : ''; }
  if (id === 'otvoreni') { const n = groups(g => g.otvoreno > 0 && g.opstinaId !== op).reduce((a, g) => a + g.otvoreno, 0); return `<span class="n" title="slobodna mesta kod drugih opština">${n}</span>`; }
  if (id === 'ljudi') { const n = S.rows.filter(r => r.status === 'Popunjen' && r.dajeId === op).length; return `<span class="n" title="ljudi koje daje vaša opština">${n}</span>`; }
  if (id === 'pristup' && S.me.naCekanju) return `<span class="n red" title="zahtevi na čekanju">${S.me.naCekanju}</span>`;
  return '';
}

function updateTabCounts() {
  document.querySelectorAll('.tab[data-tab], .bn[data-tab]').forEach(b => {
    const old = b.querySelector('.n');
    if (old) old.remove();
    (b.querySelector('.bn-ic') || b).insertAdjacentHTML('beforeend', tabCount(b.dataset.tab));
  });
}

function roleBadge(me) {
  if (me.uloga === 'admin') return '<span class="role admin">ADMIN</span>';
  if (me.uloga === 'coordinator' && me.nadleznost) {
    const n = me.nadleznost;
    const parts = n.regioni.map(r => r.name).concat(n.opstine.length ? [`${n.opstine.length} ${plural(n.opstine.length, 'opština', 'opštine', 'opština')}`] : []);
    const full = n.regioni.map(r => `${r.name} (${r.opstina})`).concat(n.opstine.map(o => o.name)).join(', ');
    return `<span class="role koord" title="Nadležnost: ${esc(full)} · ukupno ${n.ukupno}">KOORDINATOR<small>${esc(parts.join(' + '))}</small></span>`;
  }
  return '';
}

function actAsControl(me) {
  if (me.radimKao.length <= 1) {
    const o = me.radimKao[0] || me.opstina;
    return o ? `<div class="actas single"><span class="lbl">Opština</span><b>${esc(o.name)}</b></div>` : '';
  }
  const byR = new Map();
  me.radimKao.forEach(o => { if (!byR.has(o.region)) byR.set(o.region, []); byR.get(o.region).push(o); });
  const opts = [...byR].map(([r, os]) => `<optgroup label="${esc(r)}">${os.map(o => `<option value="${o.id}" ${o.id === S.actAs ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</optgroup>`).join('');
  return `<label class="actas"><span class="lbl">Radim kao</span><select id="actAs" aria-label="Radim kao, opština">${opts}</select>${icon('chevron-down')}</label>`;
}

function header(tabs) {
  const me = S.me;
  return `<header class="hdr"><div class="hdr-in">
    <div class="hdr-row">
      <a class="brand" href="#zahtevi" data-tab="zahtevi" aria-label="Uvoz/izvoz kontrolora, početna"><span class="mark">${icon('check')}</span><span><b>Uvoz/izvoz kontrolora</b><small>razmena kontrolora između opština</small></span></a>
      <div class="hdr-right">
        ${actAsControl(me)}
        ${roleBadge(me)}
        <button class="icon-btn" data-act="refresh" aria-label="Osveži podatke" title="Osveži podatke">${icon('refresh')}</button>
        <div class="umenu">
          <button class="user-btn" data-act="umenu" aria-haspopup="menu" aria-expanded="false" aria-controls="umenu-pop"><span class="avatar" aria-hidden="true">${icon('user')}</span><span class="uname">${esc((me.ime || 'Nalog').split(' ')[0])}</span>${icon('chevron-down')}<span class="sr-only">Nalog ${esc(me.email)}</span></button>
          <div class="umenu-pop" id="umenu-pop" role="menu" hidden>
            <div class="umenu-head"><span class="avatar" aria-hidden="true">${icon('user')}</span><span><b>${esc(me.ime || me.email)}</b>${me.ime ? `<small>${esc(me.email)}</small>` : ""}</span></div>
            <button role="menuitem" data-act="change-password">${icon('key')}Promeni lozinku</button>
            <button role="menuitem" data-act="theme">${icon(isDark() ? 'sun' : 'moon')}${isDark() ? 'Svetla tema' : 'Tamna tema'}</button>
            <button role="menuitem" class="danger" data-act="logout">${icon('logout')}Odjavi se</button>
          </div>
        </div>
      </div>
    </div>
    <nav class="tabs" role="tablist" aria-label="Kartice">${tabs.map(([id, name]) =>
      `<button class="tab" role="tab" aria-selected="${S.tab === id}" data-tab="${id}">${esc(name)}${tabCount(id)}</button>`).join('')}</nav>
  </div></header>`;
}

/** Donja traka sa ikonicama, vidi se samo na telefonu (umesto kartica u zaglavlju). */
function bottomNav(tabs) {
  return `<nav class="bnav" aria-label="Kartice, donja traka">${tabs.map(([id, name, ic, short]) =>
    `<button class="bn" data-tab="${id}" ${S.tab === id ? 'aria-current="page"' : ''} title="${esc(name)}"><span class="bn-ic">${icon(ic)}${tabCount(id)}</span><span class="bn-l">${esc(short)}</span></button>`).join('')}</nav>`;
}

function chooseActAs() {
  const me = S.me;
  const allowed = new Set(me.radimKao.map(o => o.id));
  const saved = +localStorage.getItem('radimKao:' + me.email);
  S.actAs = allowed.has(saved) ? saved : (me.opstina && allowed.has(me.opstina.id) ? me.opstina.id : (me.radimKao[0] || {}).id || null);
  // podrazumevani region za mapu i pregled: region nadleznosti koordinatora (prvi put po ucitavanju)
  if (!S.regionInit) {
    S.regionInit = true;
    if (me.uloga === 'coordinator' && me.nadleznost) S.region = 'N';
  }
  setActAs(S.actAs);
}

function render() {
  const me = S.me;
  if (me.status !== 'active') return renderStatus();
  chooseActAs();
  const tabs = tabsFor(me);
  if (!tabs.some(t => t[0] === S.tab)) S.tab = 'zahtevi';
  root().innerHTML = `${header(tabs)}<main class="page" id="main" tabindex="-1"></main>${bottomNav(tabs)}`;
  renderTab();
  scrollTabIntoView();
}

export function renderTab() {
  const main = $('#main');
  if (!main) return;
  const y = window.scrollY;
  if (S.tab === 'pristup') { renderPristup(main, S.me, { refreshMe: () => refreshAll() }); return; }
  if (!S.loaded && S.tab !== 'podesavanja') {
    main.innerHTML = '<div class="skel" aria-busy="true" aria-label="Učitavam"><i style="width:220px;height:30px"></i><div class="row"><i class="k"></i><i class="k"></i><i class="k"></i><i class="k"></i></div><i class="c"></i><i class="c"></i></div>';
    return;
  }
  VIEWS[S.tab].render(main);
  // zahtevi za pristup na cekanju: traka na vrhu (na telefonu se kartica Pristup cesto ne vidi bez skrolovanja)
  if (S.me.pristup && S.me.naCekanju && S.tab !== 'pristup') {
    main.insertAdjacentHTML('afterbegin', `<a class="notice" href="#pristup" data-tab="pristup">${icon('inbox')}<span><b>${S.me.naCekanju}</b> ${plural(S.me.naCekanju, 'zahtev za pristup čeka', 'zahteva za pristup čekaju', 'zahteva za pristup čeka')} odobrenje</span><span class="go">Otvori ${icon('chevron')}</span></a>`);
  }
  window.scrollTo(0, y);
}

// ---------- ekrani bez pristupa ----------
const BRAND = `<a class="brand" href="/"><span class="mark">${icon('check')}</span><span><b>Uvoz/izvoz kontrolora</b><small>razmena kontrolora između opština</small></span></a>`;

function statusShell(inner) {
  root().innerHTML = `<div class="auth">
    <aside class="auth-side">${BRAND}<div><h2>Opštine šalju kontrolore tamo gde fale.</h2><p class="sub">Pristup dobijaju samo odobreni ljudi iz mreže. Admin ili koordinator tvoje opštine odlučuje o zahtevu.</p></div>
      <div class="trust">${icon('lock')}<span>Lični podaci kontrolora vide se tek posle odobrenja.</span></div></aside>
    <main class="auth-main"><div class="auth-card">${inner}</div>
      <p class="auth-foot"><button class="btn link" data-act="logout">Odjavi se (${esc(S.me.email)})</button></p></main>
  </div>`;
}

function requestForm(me, mode) {
  const z = me.zahtev || {};
  return `<form id="reqForm" novalidate style="display:flex;flex-direction:column;gap:16px">
    <div class="f"><label for="qMail">Mejl</label><input id="qMail" value="${esc(me.email)}" readonly aria-describedby="qMailHelp"><small id="qMailHelp">Mejl se ne menja: to je nalog sa kojim si prijavljen.</small></div>
    <div class="f"><label for="qIme">Ime i prezime <span class="req" aria-hidden="true">*</span></label><input id="qIme" value="${esc(z.ime || me.ime || '')}" maxlength="100" required></div>
    ${opstinaPicker('qOp', me.opstine, (z.opstina || me.opstina || {}).id || '', { label: 'Opština u čije ime radiš' })}
    <div class="f"><label for="qNote">Napomena</label><textarea id="qNote" rows="2" maxlength="300" placeholder="npr. koordinator za BM u Bloku 45, ili: uputio me Marko">${esc(z.napomena || '')}</textarea></div>
    <div id="qErr"></div>
    <div class="actions-row">${mode === 'update' ? '<button type="button" class="btn line" data-act="status-cancel">Otkaži</button>' : ''}<button class="btn primary" type="submit">${mode === 'update' ? 'Sačuvaj izmene' : 'Pošalji zahtev'}</button></div>
  </form>`;
}

function renderStatus(editing = false) {
  const me = S.me, z = me.zahtev || {};
  if (me.status === 'pending' && !editing) {
    return statusShell(`<span class="status-icon">${icon('clock')}</span>
      <div><h1>Zahtev je poslat</h1><p class="lead">Admin ili koordinator tvoje opštine će ga pregledati. Kad te odobri, samo ponovo otvori aplikaciju.</p></div>
      <div class="timeline" aria-label="Status zahteva"><span class="st done"><i></i>Poslat</span><span class="ln"></span><span class="st now"><i></i>Čeka odobrenje</span><span class="ln"></span><span class="st"><i></i>Pristup</span></div>
      <dl class="kv"><dt>Mejl</dt><dd>${esc(me.email)}</dd><dt>Ime</dt><dd>${esc(z.ime)}</dd>
        <dt>Opština</dt><dd>${esc((z.opstina || {}).name || '')}${z.opstina ? ' · ' + esc(z.opstina.region) : ''}</dd>${z.napomena ? `<dt>Napomena</dt><dd>${esc(z.napomena)}</dd>` : ''}
        <dt>Poslato</dt><dd>${esc(fmtDate(z.poslato))}</dd></dl>
      <div class="actions-row"><button class="btn primary" data-act="status-edit">${icon('edit')}Izmeni zahtev</button><button class="btn danger-line" data-act="withdraw">Povuci zahtev</button></div>`);
  }
  if (me.status === 'pending') {
    statusShell(`<div><h1>Izmeni zahtev</h1></div>${requestForm(me, 'update')}`);
    return bindReqForm('update');
  }
  if ((me.status === 'rejected' || me.status === 'disabled') && editing) {
    statusShell(`<div><h1>Novi zahtev za pristup</h1></div>${requestForm(me, 'resubmit')}`);
    return bindReqForm('resubmit');
  }
  if (me.status === 'rejected') {
    return statusShell(`<span class="status-icon bad">${icon('x')}</span>
      <div><h1>Zahtev je odbijen</h1><p class="lead">${me.odluceno ? 'Odluka: ' + esc(fmtDate(me.odluceno)) : ''}</p></div>
      ${me.razlog ? `<div class="note-box"><b>Razlog:</b> ${esc(me.razlog)}</div>` : ''}
      <div class="actions-row"><button class="btn primary" data-act="status-edit">Pošalji novi zahtev</button></div>`);
  }
  if (me.status === 'disabled') {
    return statusShell(`<span class="status-icon bad">${icon('shield')}</span>
      <div><h1>Pristup ti je uklonjen</h1><p class="lead">Podaci koje si uneo ostaju. Ako ti pristup ponovo treba, pošalji zahtev.</p></div>
      <div class="actions-row"><button class="btn primary" data-act="status-edit">Zatraži ponovo</button></div>`);
  }
  return statusShell(`<div><h1>Nemaš nalog</h1><p class="lead">Za ovaj mejl ne postoji nalog. Odjavi se i izaberi "Zatraži pristup" na stranici za prijavu.</p></div>`);
}

function bindReqForm(mode) {
  $('#reqForm').addEventListener('submit', async e => {
    e.preventDefault();
    const body = { ime: $('#qIme').value, opstinaId: +$('#qOp').value || null, napomena: $('#qNote').value };
    if (!body.ime.trim()) return formError($('#qErr'), 'Upiši ime i prezime.');
    if (!body.opstinaId) return formError($('#qErr'), 'Izaberi opštinu.');
    busy(true);
    try {
      const r = await post(mode === 'update' ? '/api/access/update' : '/api/access/resubmit', body);
      toast(r.msg);
      await refreshAll();
    } catch (x) { formError($('#qErr'), x.message); } finally { busy(false); }
  });
}

/** Aktivna kartica se pomera u vidno polje (na telefonu se traka kartica skroluje). */
function scrollTabIntoView() {
  const t = document.querySelector('.tab[aria-selected="true"]');
  if (t && t.parentElement) t.parentElement.scrollLeft = Math.max(0, t.offsetLeft - 12);
}

// ---------- nalog: meni i promena lozinke ----------
function closeUserMenu() {
  const pop = $('#umenu-pop');
  if (!pop) return;
  pop.hidden = true;
  const b = $('.umenu .user-btn');
  if (b) b.setAttribute('aria-expanded', 'false');
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#umenu-pop') && !$('#umenu-pop').hidden) { closeUserMenu(); $('.umenu .user-btn').focus(); } });

function changePassword() {
  openModal('Promeni lozinku', esc(S.me.email), `<form id="cpForm" novalidate style="display:flex;flex-direction:column;gap:14px">
    <input type="email" autocomplete="username" value="${esc(S.me.email)}" hidden>
    <div class="f"><label for="cp-old">Trenutna lozinka</label><input id="cp-old" type="password" autocomplete="current-password" required></div>
    <div class="f"><label for="cp-new">Nova lozinka</label><input id="cp-new" type="password" autocomplete="new-password" minlength="10" required aria-describedby="cp-h"><small id="cp-h">Najmanje 10 znakova. Najbolje nekoliko reči koje lako pamtiš.</small></div>
    <div class="f"><label for="cp-new2">Ponovi novu lozinku</label><input id="cp-new2" type="password" autocomplete="new-password" required></div>
    <div id="m-err"></div>
    <div class="actions-row"><button type="button" class="btn line" data-action="modal-close">Otkaži</button><button class="btn primary" type="submit">Sačuvaj lozinku</button></div></form>`);
  $('#cpForm').addEventListener('submit', async e => {
    e.preventDefault();
    const stara = $('#cp-old').value, nova = $('#cp-new').value;
    if (nova.length < 10) return formError($('#m-err'), 'Nova lozinka mora imati bar 10 znakova.');
    if (nova !== $('#cp-new2').value) return formError($('#m-err'), 'Nove lozinke se ne poklapaju.');
    busy(true);
    try {
      const r = await post('/api/auth/change-password', { stara, nova });
      closeModal();
      toast(r.msg);
    } catch (x) { formError($('#m-err'), x.message); } finally { busy(false); }
  });
}

// ---------- dogadjaji ----------
const CORE = {
  reload: () => location.reload(),
  refresh: () => refreshAll('Osveženo'),
  theme: () => { localStorage.setItem('tema', isDark() ? 'light' : 'dark'); applyTheme(); render(); },
  umenu: el => {
    const pop = $('#umenu-pop');
    const open = pop.hidden;
    pop.hidden = !open;
    el.setAttribute('aria-expanded', String(open));
    if (open) pop.querySelector('[role=menuitem]').focus();
  },
  'change-password': () => changePassword(),
  logout: async () => { try { await post('/api/auth/logout', {}); } finally { location.replace('/prijava'); } },
  'status-edit': () => renderStatus(true),
  'status-cancel': () => renderStatus(false),
  withdraw: async () => {
    if (!confirm('Povući zahtev za pristup? Nalog se briše, a kasnije možeš poslati novi zahtev.')) return;
    busy(true);
    try { await post('/api/access/withdraw', {}); location.replace('/prijava'); } catch (x) { toast(x.message, true); } finally { busy(false); }
  },
};

document.addEventListener('click', e => {
  // meni naloga se zatvara klikom van njega
  const pop = $('#umenu-pop');
  if (pop && !pop.hidden && !e.target.closest('.umenu')) closeUserMenu();
  if (pop && !pop.hidden && e.target.closest('.umenu-pop [role=menuitem]')) closeUserMenu();
  const t = e.target.closest('[data-tab]');
  if (t) {
    e.preventDefault();
    S.tab = t.dataset.tab;
    history.replaceState(null, '', '#' + S.tab);
    document.querySelectorAll('.tab[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === S.tab)));
    document.querySelectorAll('.bn[data-tab]').forEach(b => b.toggleAttribute('aria-current', b.dataset.tab === S.tab));
    renderTab();
    scrollTabIntoView();
    $('#main').focus({ preventScroll: true });
    return;
  }
  const a = e.target.closest('[data-act]');
  if (!a) return;
  // red tabele sa akcijom: stikla, link ili polje u redu rade svoje (ne otvaraju prozor reda)
  if (a.tagName === 'TR' && e.target.closest('input, label, a, select, textarea')) return;
  const fn = CORE[a.dataset.act] || ACTIONS[a.dataset.act];
  if (fn) { if (a.tagName !== 'INPUT') e.preventDefault(); fn(a, e); }
});

document.addEventListener('change', e => {
  if (e.target.id === 'actAs') {
    S.actAs = +e.target.value;
    localStorage.setItem('radimKao:' + S.me.email, String(S.actAs));
    setActAs(S.actAs);
    S.f.op = '';
    renderTab();
    updateTabCounts();
    return;
  }
  const a = e.target.closest('[data-change]');
  if (a && ACTIONS[a.dataset.change]) ACTIONS[a.dataset.change](a, e);
});

initTables();
start();
