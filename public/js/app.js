// Aplikacija posle prijave: zaglavlje ("Radim kao", uloga, Osvezi, Odjava), kartice i ekrani za one bez pristupa.
import { get, post, setActAs } from './api.js';
import { $, busy, esc, fmtDate, formError, icon, opstinaPicker, plural, toast } from './ui.js';
import { renderPristup } from './views/pristup.js';

const S = { me: null, tab: 'zahtevi', actAs: null };
const root = () => $('#root');

const TABS = [
  ['zahtevi', 'Moji zahtevi'],
  ['otvoreni', 'Kome trebaju ljudi'],
  ['ljudi', 'Ljudi koje dajemo'],
  ['pregled', 'Pregled i mapa'],
];

async function loadMe() {
  try {
    S.me = await get('/api/me');
  } catch (e) {
    if (e.status === 401) { location.replace('/prijava'); return false; }
    root().innerHTML = `<div class="placeholder card"><h2>Greška</h2><p>${esc(e.message)}</p><button class="btn primary" data-action="reload">Pokušaj ponovo</button></div>`;
    return false;
  }
  return true;
}

async function start() {
  if (!(await loadMe())) return;
  const t = (location.hash || '').slice(1);
  if (t) S.tab = t;
  render();
}

export async function refreshMe() {
  if (await loadMe()) render();
}

function render() {
  const me = S.me;
  if (me.status !== 'active') return renderStatus();
  // "Radim kao": zapamceno po nalogu, ali samo ako je i dalje dozvoljeno
  const allowed = new Set(me.radimKao.map(o => o.id));
  const saved = +localStorage.getItem('radimKao:' + me.email);
  S.actAs = allowed.has(saved) ? saved : (me.opstina && allowed.has(me.opstina.id) ? me.opstina.id : (me.radimKao[0] || {}).id || null);
  setActAs(S.actAs);
  const tabs = TABS.slice();
  if (me.pristup) tabs.push(['pristup', 'Pristup']);
  if (me.uloga === 'admin') tabs.push(['podesavanja', 'Podešavanja']);
  if (!tabs.some(t => t[0] === S.tab)) S.tab = 'zahtevi';

  root().innerHTML = `${header(tabs)}<main class="app" id="main" tabindex="-1"></main>`;
  renderTab();
}

function roleBadge(me) {
  if (me.uloga === 'admin') return '<span class="role-badge admin">ADMIN</span>';
  if (me.uloga === 'coordinator') {
    const n = me.nadleznost;
    const parts = n.regioni.map(r => r.name).concat(n.opstine.length ? [`${n.opstine.length} ${plural(n.opstine.length, 'opština', 'opštine', 'opština')}`] : []);
    const full = n.regioni.map(r => `${r.name} (${r.opstina})`).concat(n.opstine.map(o => o.name)).join(', ');
    return `<span class="role-badge koord" title="Nadležnost: ${esc(full)} · ukupno ${n.ukupno}">KOORDINATOR<small>${esc(parts.join(', '))}</small></span>`;
  }
  return '';
}

function actAsSelect(me) {
  if (me.radimKao.length <= 1) return me.opstina ? `<span>Opština <b>${esc(me.opstina.name)}</b></span>` : '';
  const byR = new Map();
  me.radimKao.forEach(o => { if (!byR.has(o.region)) byR.set(o.region, []); byR.get(o.region).push(o); });
  const opts = [...byR].map(([r, os]) => `<optgroup label="${esc(r)}">${os.map(o => `<option value="${o.id}" ${o.id === S.actAs ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</optgroup>`).join('');
  return `<label class="actas"><span>Radim kao</span><select id="actAs" aria-label="Radim kao opština">${opts}</select></label>`;
}

function header(tabs) {
  const me = S.me;
  return `<header class="top"><div class="top-in">
    <div class="top-row">
      <a class="brand" href="/"><span class="logo">${icon('check')}</span><span>Uvoz/izvoz kontrolora<small>razmena ljudi između opština</small></span></a>
      <div class="me">
        <div class="who"><b>${esc(me.ime || me.email)}</b>${me.ime ? `<span>${esc(me.email)}</span>` : ''}</div>
        ${actAsSelect(me)}
        ${roleBadge(me)}
        <button class="ghost" data-action="refresh" title="Osveži podatke">${icon('refresh')}<span>Osveži</span></button>
        <button class="ghost" data-action="logout">${icon('logout')}<span>Odjava</span></button>
      </div>
    </div>
    <nav class="tabs" role="tablist" aria-label="Kartice">${tabs.map(([id, name]) => {
      const n = id === 'pristup' && me.naCekanju ? `<span class="n alert-n" title="zahtevi na čekanju">${me.naCekanju}</span>` : '';
      return `<button role="tab" aria-selected="${S.tab === id}" data-tab="${id}">${esc(name)}${n}</button>`;
    }).join('')}</nav>
  </div></header>`;
}

function renderTab() {
  const main = $('#main');
  if (S.tab === 'pristup') return renderPristup(main, S.me, { refreshMe });
  const soon = {
    zahtevi: 'Zahtevi tvoje opštine, popunjena mesta i štikla "Kontaktiran".',
    otvoreni: 'Mapa i spisak opština kojima trebaju ljudi.',
    ljudi: 'Ljudi koje tvoja opština daje drugima.',
    pregled: 'Pregled cele mreže, greške i mapa.',
    podesavanja: 'Spisak opština i regiona.',
  }[S.tab];
  main.innerHTML = `<div class="placeholder card"><div class="empty">${icon('inbox')}<p><b>${esc(soon)}</b></p>
    <p class="small">Ova kartica stiže u sledećim fazama (zahtevi i mesta, pa novi izgled svih ekrana).</p></div></div>`;
}

// ---------- ekrani za one koji nemaju pristup ----------
function requestForm(me, mode) {
  const z = me.zahtev || {};
  return `<form id="reqForm" class="auth-card" novalidate>
    <div class="f"><label for="qMail">Mejl</label><input id="qMail" value="${esc(me.email)}" readonly aria-describedby="qMailHelp"><small id="qMailHelp">Mejl se ne menja: to je nalog sa kojim si prijavljen.</small></div>
    <div class="f"><label for="qIme">Ime i prezime <span class="req" aria-hidden="true">*</span></label><input id="qIme" value="${esc(z.ime || me.ime || '')}" maxlength="100" required></div>
    ${opstinaPicker('qOp', me.opstine, (z.opstina || me.opstina || {}).id || '', { label: 'Opština u čije ime radiš' })}
    <div class="f"><label for="qNote">Napomena</label><textarea id="qNote" rows="2" maxlength="300" placeholder="npr. koordinator za BM u Bloku 45, ili: uputio me Marko">${esc(z.napomena || '')}</textarea></div>
    <div id="qErr"></div>
    <div class="actions-row">${mode === 'update' ? '<button type="button" class="btn line" data-action="status-cancel">Otkaži</button>' : ''}<button class="btn primary" type="submit">${mode === 'update' ? 'Sačuvaj izmene' : 'Pošalji zahtev'}</button></div>
  </form>`;
}

function statusShell(inner) {
  root().innerHTML = `<div class="auth" style="min-height:100vh"><main class="auth-wrap" style="max-width:520px">
    <div class="auth-brand"><span class="logo">${icon('check')}</span><span><b>Uvoz/izvoz kontrolora</b><small>Razmena ljudi između opština</small></span></div>
    <div class="card auth-card">${inner}</div>
    <p class="auth-foot"><button class="btn link" data-action="logout" style="color:#c9c1ff">Odjavi se (${esc(S.me.email)})</button></p>
  </main></div>`;
  document.body.classList.add('auth');
}

function renderStatus(editing = false) {
  const me = S.me, z = me.zahtev || {};
  if (me.status === 'pending' && !editing) {
    return statusShell(`<div class="status-icon">${icon('clock')}</div>
      <div><h1>Zahtev je poslat</h1><p class="muted">Admin ili koordinator tvoje opštine će ga pregledati. Kad te odobri, samo ponovo otvori aplikaciju.</p></div>
      <dl class="kv"><dt>Mejl</dt><dd>${esc(me.email)}</dd><dt>Ime</dt><dd>${esc(z.ime)}</dd>
        <dt>Opština</dt><dd>${esc((z.opstina || {}).name || '')}</dd>${z.napomena ? `<dt>Napomena</dt><dd>${esc(z.napomena)}</dd>` : ''}
        <dt>Poslato</dt><dd>${esc(fmtDate(z.poslato))}</dd></dl>
      <div class="actions-row"><button class="btn danger-line" data-action="withdraw">Povuci zahtev</button><button class="btn primary" data-action="status-edit">Izmeni zahtev</button></div>`);
  }
  if (me.status === 'pending') {
    return statusShell(`<div><h1>Izmeni zahtev</h1></div>${requestForm(me, 'update')}`), bindReqForm('update');
  }
  if ((me.status === 'rejected' || me.status === 'disabled') && editing) {
    return statusShell(`<div><h1>Novi zahtev za pristup</h1></div>${requestForm(me, 'resubmit')}`), bindReqForm('resubmit');
  }
  if (me.status === 'rejected') {
    return statusShell(`<div class="status-icon bad">${icon('x')}</div>
      <div><h1>Zahtev je odbijen</h1><p class="muted">${me.odluceno ? 'Odluka: ' + esc(fmtDate(me.odluceno)) : ''}</p></div>
      ${me.razlog ? `<div class="note-box"><b>Razlog:</b> ${esc(me.razlog)}</div>` : ''}
      <div class="actions-row"><button class="btn primary" data-action="status-edit">Pošalji novi zahtev</button></div>`);
  }
  if (me.status === 'disabled') {
    return statusShell(`<div class="status-icon bad">${icon('shield')}</div>
      <div><h1>Pristup ti je uklonjen</h1><p class="muted">Podaci koje si uneo ostaju. Ako ti pristup ponovo treba, pošalji zahtev.</p></div>
      <div class="actions-row"><button class="btn primary" data-action="status-edit">Zatraži ponovo</button></div>`);
  }
  return statusShell(`<div><h1>Nemaš nalog</h1><p class="muted">Za ovaj mejl ne postoji nalog. Odjavi se i izaberi "Zatraži pristup" na stranici za prijavu.</p></div>`);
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
      await refreshMe();
    } catch (x) { formError($('#qErr'), x.message); } finally { busy(false); }
  });
}

// ---------- dogadjaji ----------
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-tab]');
  if (t) {
    S.tab = t.dataset.tab;
    history.replaceState(null, '', '#' + S.tab);
    render();
    $('#main').focus({ preventScroll: true });
    return;
  }
  const a = e.target.closest('[data-action]');
  if (!a) return;
  const act = a.dataset.action;
  if (act === 'reload') location.reload();
  if (act === 'refresh') { busy(true); try { await refreshMe(); toast('Osveženo'); } finally { busy(false); } }
  if (act === 'logout') { try { await post('/api/auth/logout', {}); } finally { location.replace('/prijava'); } }
  if (act === 'status-edit') renderStatus(true);
  if (act === 'status-cancel') renderStatus(false);
  if (act === 'withdraw') {
    if (!confirm('Povući zahtev za pristup? Nalog se briše, a kasnije možeš poslati novi zahtev.')) return;
    busy(true);
    try { await post('/api/access/withdraw', {}); location.replace('/prijava'); } catch (x) { toast(x.message, true); } finally { busy(false); }
  }
});

document.addEventListener('change', e => {
  if (e.target.id === 'actAs') {
    S.actAs = +e.target.value;
    localStorage.setItem('radimKao:' + S.me.email, String(S.actAs));
    setActAs(S.actAs);
    renderTab();
  }
});

start();
