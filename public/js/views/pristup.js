// Kartica Pristup: A) zahtevi na cekanju, B) korisnici, C) dodavanje (jedan po jedan i masovno).
// Server proverava sva prava; ovde se samo sakriva ono sto korisnik ne sme.
import { get, post } from '../api.js';
import { $, busy, closeModal, copyText, esc, fmtDate, formError, icon, openModal, opstinaPicker, plural, toast , iconBtn, stateIcon } from '../ui.js';
import { ScopeTree, scopeShort, scopeSummary } from '../scope-tree.js';

const P = { f: { status: 'active', uloga: '', region: '', q: '' }, add: 'jedan', bulk: null, bulkText: '', sel: new Set(), data: null };
let ME = null, MAIN = null, CTX = null, tree = null, addTree = null;

const ROLE = { user: 'Korisnik', coordinator: 'Koordinator', admin: 'Admin' };
const STATUS = { active: ['Aktivan', 'ok', 'check-circle'], pending: ['Na čekanju', 'warn', 'clock'], rejected: ['Odbijen', 'bad', 'x-circle'], disabled: ['Pristup uklonjen', 'bad', 'ban'] };

const isAdmin = () => ME.uloga === 'admin';
const muniIndex = () => {
  const m = new Map();
  ME.opstine.forEach(r => r.opstine.forEach(o => m.set(o.id, { name: o.name, region: r.name, regionId: r.id })));
  return m;
};
/** Opstine kojima koordinator upravlja (N); za admina null = sve. */
function managed() {
  if (isAdmin()) return null;
  const n = ME.nadleznost || { regioni: [], opstine: [] };
  const rs = new Set(n.regioni.map(r => r.id));
  const s = new Set(n.opstine.map(o => o.id));
  ME.opstine.forEach(r => { if (rs.has(r.id)) r.opstine.forEach(o => s.add(o.id)); });
  return s;
}

export async function renderPristup(main, me, ctx) {
  ME = me; MAIN = main; CTX = ctx;
  main.innerHTML = `<div class="bar"><div><h2>Pristup aplikaciji</h2><p class="lead">${isAdmin() ? 'Ko ima pristup, u ime koje opštine radi i sa kojom ulogom.' : 'Nalozi u tvojoj nadležnosti.'}</p></div></div>
    <div class="card section"><div class="empty" role="status">Učitavam…</div></div>`;
  try {
    P.data = await get('/api/access-admin/list');
  } catch (e) {
    main.innerHTML = `<div class="alert err">${esc(e.message)}</div>`;
    return;
  }
  draw();
}

function draw() {
  drawSections();
  if (P.add === 'jedan') bindAddOne();
}

function drawSections() {
  const y = window.scrollY;
  MAIN.innerHTML = `<div class="bar"><div><h2>Pristup aplikaciji</h2><p class="lead">${isAdmin() ? 'Ko ima pristup, u ime koje opštine radi i sa kojom ulogom.' : 'Nalozi u tvojoj nadležnosti. Možeš da odobravaš, dodaješ i uklanjaš korisnike iz svojih opština.'}</p></div></div>
    ${sectionPending()}${sectionResets()}${sectionUsers()}${sectionAdd()}${sectionHistory()}`;
  window.scrollTo(0, y);
}

// ---------- A) zahtevi na cekanju ----------
function flags(k) {
  const f = [];
  if (k.ranijeOdbijen) f.push(`<span class="chip bad" title="Ranije odbijen ${esc(fmtDate(k.ranijeOdbijen))}">ranije odbijen ${esc(fmtDate(k.ranijeOdbijen, false))}</span>`);
  if (k.ranijeUklonjen) f.push(`<span class="chip bad" title="Ranije uklonjen ${esc(fmtDate(k.ranijeUklonjen))}">ranije uklonjen ${esc(fmtDate(k.ranijeUklonjen, false))}</span>`);
  return f.join(' ');
}

function sectionPending() {
  const mi = muniIndex();
  const pend = P.data.korisnici.filter(k => k.status === 'pending').sort((a, b) => String(a.zatrazeno).localeCompare(String(b.zatrazeno)));
  const can = pend.filter(k => k.moze.odluka);
  P.sel = new Set([...P.sel].filter(e => can.some(k => k.email === e)));
  let h = `<section class="card section" aria-labelledby="hA"><div class="hd"><h3 id="hA">${icon('inbox')} Zahtevi na čekanju</h3>
    ${pend.length ? `<span class="chip bad">${pend.length}</span>` : ''}<span class="sp"></span>
    ${can.length > 1 ? `<button class="btn primary sm" data-pa="bulk-approve" ${P.sel.size ? '' : 'disabled'}>${icon('check')} Odobri izabrane${P.sel.size ? ` (${P.sel.size})` : ''}</button>` : ''}</div>`;
  if (!P.data.koordinatorOdobrava && !isAdmin()) h += `<div class="bd"><div class="note-box">Odobravanje zahteva je trenutno dozvoljeno samo adminu.</div></div>`;
  if (!pend.length) return h + `<div class="empty">${icon('check')}Nema zahteva koji čekaju.</div></section>`;
  h += `<div class="tw"><table class="rtable"><thead><tr>
    <th style="width:1%">${can.length > 1 ? `<input type="checkbox" class="chk" data-pa="sel-all" aria-label="Izaberi sve zahteve" ${P.sel.size === can.length ? 'checked' : ''}>` : '<span class="sr-only">Izbor</span>'}</th>
    <th>Vreme</th><th>Korisnik</th><th>Opština</th><th>Napomena</th><th>Oznake</th><th></th></tr></thead><tbody>`;
  for (const k of pend) {
    const m = mi.get(k.opstinaId);
    h += `<tr>
      <td class="r-sel">${k.moze.odluka ? `<input type="checkbox" class="chk" data-pa="sel" data-email="${esc(k.email)}" ${P.sel.has(k.email) ? 'checked' : ''} aria-label="Izaberi zahtev ${esc(k.email)}">` : ''}</td>
      <td class="muted" data-label="Vreme">${esc(fmtDate(k.zatrazeno))}</td>
      <td class="r-title user-cell"><b>${esc(k.ime)}</b><span class="sub">${esc(k.email)}</span><span class="sub warn-txt" title="Aplikacija ne šalje mejlove, pa mejl nije potvrđen. Odobri samo ako znaš da je zahtev od ove osobe.">mejl nije potvrđen</span></td>
      <td data-label="Opština">${m ? `${esc(m.name)}<span class="sub">${esc(m.region)}</span>` : '<span class="muted">nije izabrana</span>'}</td>
      <td class="wrap muted r-wide${k.napomena ? '' : ' r-empty'}" data-label="Napomena">${esc(k.napomena)}</td>
      <td class="r-wide${flags(k) ? '' : ' r-empty'}">${flags(k)}</td>
      <td class="actions r-actions">${k.moze.odluka ? `<button class="btn danger-line sm" data-pa="reject" data-email="${esc(k.email)}">Odbij</button><button class="btn primary sm" data-pa="approve" data-email="${esc(k.email)}">Odobri</button>` : '<span class="muted small">nije u tvojoj nadležnosti</span>'}</td>
    </tr>`;
  }
  return h + '</tbody></table></div></section>';
}

function sectionResets() {
  const r = P.data.zahteviLozinke;
  if (!r.length) return '';
  return `<section class="card section" aria-labelledby="hR"><div class="hd"><h3 id="hR">${icon('key')} Zahtevi za novu lozinku</h3><span class="chip warn">${r.length}</span></div>
    <div class="tw"><table class="rtable"><thead><tr><th>Vreme</th><th>Korisnik</th><th></th></tr></thead><tbody>
    ${r.map(x => `<tr><td class="muted" data-label="Vreme">${esc(fmtDate(x.kada))}</td><td class="r-title user-cell"><b>${esc(x.ime || x.email)}</b>${x.ime ? `<span class="sub">${esc(x.email)}</span>` : ''}</td>
      <td class="actions r-actions"><button class="btn primary sm" data-pa="link" data-email="${esc(x.email)}">${icon('key')} Napravi link</button>${iconBtn('trash', 'Obriši zahtev', `data-pa="reset-delete" data-email="${esc(x.email)}"`, 'danger-line')}</td></tr>`).join('')}
    </tbody></table></div><div class="ft">Link pošalji toj osobi (Telegram, WhatsApp). Važi 7 dana i može se iskoristiti jednom. Pre slanja proveri da li je zahtev zaista od nje.</div></section>`;
}

// ---------- B) korisnici ----------
function scopeLine(k) {
  if (!k.nadleznost) return '';
  const s = scopeSummary(ME.opstine, k.nadleznost);
  return `<span class="sub scope-line" title="${esc(s ? 'Nadležnost: ' + s.text + ' · ukupno ' + s.total : '')}">${icon('shield-check')} ${esc(scopeShort(ME.opstine, k.nadleznost))}</span>`;
}

function sectionUsers() {
  const mi = muniIndex(), f = P.f;
  const q = f.q.trim().toLowerCase();
  const all = P.data.korisnici.filter(k => k.status !== 'pending');
  const rows = all.filter(k => (!f.status || k.status === f.status) && (!f.uloga || k.uloga === f.uloga)
    && (!f.region || (mi.get(k.opstinaId) || {}).regionId === +f.region)
    && (!q || (k.email + ' ' + (k.ime || '')).toLowerCase().includes(q)))
    .sort((a, b) => (a.ime || a.email).localeCompare(b.ime || b.email, 'sr'));
  const regions = ME.opstine.map(r => `<option value="${r.id}" ${String(r.id) === f.region ? 'selected' : ''}>${esc(r.name)}</option>`).join('');
  const opt = (v, label, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`;
  let h = `<section class="card section" aria-labelledby="hB"><div class="hd"><h3 id="hB">${icon('user')} Korisnici</h3>
    <span class="muted small">${all.filter(k => k.status === 'active').length} sa pristupom</span></div>
    <div class="filters">
      <select data-pf="status" aria-label="Filter po statusu">${opt('', 'Svi statusi', f.status)}${opt('active', 'Aktivni', f.status)}${opt('disabled', 'Uklonjeni', f.status)}${opt('rejected', 'Odbijeni', f.status)}</select>
      <select data-pf="uloga" aria-label="Filter po ulozi">${opt('', 'Sve uloge', f.uloga)}${opt('user', 'Korisnik', f.uloga)}${opt('coordinator', 'Koordinator', f.uloga)}${opt('admin', 'Admin', f.uloga)}</select>
      <select data-pf="region" aria-label="Filter po regionu"><option value="">Svi regioni</option>${regions}</select>
      <input class="grow" type="search" data-pf="q" value="${esc(f.q)}" placeholder="Pretraži ime ili mejl" aria-label="Pretraži korisnike">
    </div>`;
  if (!rows.length) return h + `<div class="empty">Nema korisnika za izabrane filtere.</div></section>`;
  h += `<div class="tw"><table class="rtable"><thead><tr><th>Korisnik</th><th>Opština</th><th>Uloga</th><th style="width:1%">Status</th><th>Poslednja prijava</th><th>Dodao ili odobrio</th><th><span class="sr-only">Akcije</span></th></tr></thead><tbody>`;
  for (const k of rows) {
    const m = mi.get(k.opstinaId), st = STATUS[k.status] || [k.status, ''];
    const me = k.email === P.data.ja;
    const who = k.odlucio || k.dodao;
    const stTip = st[0] + (k.status === 'rejected' && k.razlog ? ': ' + k.razlog : '') + (k.status === 'active' && !k.imaLozinku ? ' (još nije postavio lozinku)' : '');
    const em = `data-email="${esc(k.email)}"`;
    h += `<tr>
      <td class="r-title user-cell"><b>${esc(k.ime) || '<span class="muted">bez imena</span>'}</b>${me ? ' <span class="muted small">(ti)</span>' : ''}
        <span class="sub">${esc(k.email)}</span>${k.stalniAdmin ? '<span class="sub">stalni admin</span>' : ''}${!k.imaLozinku && k.status === 'active' ? '<span class="sub warn-txt">još nije postavio lozinku</span>' : ''}</td>
      <td data-label="Opština">${m ? `${esc(m.name)}<span class="sub">${esc(m.region)}</span>` : '<span class="muted">nema</span>'}${scopeLine(k)}</td>
      <td data-label="Uloga">${k.uloga === 'admin' ? '<span class="chip admin">Admin</span>' : k.uloga === 'coordinator' ? '<span class="chip koord">Koordinator</span>' : '<span class="muted">Korisnik</span>'}</td>
      <td data-label="Status" class="r-status">${stateIcon(st[2], stTip, st[1])}<span class="st-txt">${esc(st[0])}</span></td>
      <td class="muted" data-label="Poslednja prijava">${esc(fmtDate(k.poslednjaPrijava)) || 'nikad'}</td>
      <td class="muted" data-label="Dodao ili odobrio">${who ? esc(who) + `<span class="sub">${esc(fmtDate(k.odluceno || k.dodato))}</span>` : ''}</td>
      <td class="actions r-actions">
        ${k.moze.link ? iconBtn('key', 'Link za postavljanje lozinke', `data-pa="link" ${em}`) : ''}
        ${k.moze.izmena ? iconBtn('edit', 'Izmeni korisnika', `data-pa="edit" ${em}`) : ''}
        ${k.moze.ukloni ? iconBtn('ban', 'Ukloni pristup', `data-pa="disable" ${em}`, 'danger-line') : ''}
        ${k.moze.vrati ? iconBtn('undo', 'Vrati pristup', `data-pa="enable" ${em}`, 'primary') : ''}
      </td></tr>`;
  }
  return h + '</tbody></table></div></section>';
}

// ---------- C) dodavanje ----------
function roleChoice(cur) {
  if (!isAdmin()) return '<input type="hidden" id="uRole" value="user">';
  const r = (v, t, s) => `<label class="radio-card"><input type="radio" name="uRole" value="${v}" ${cur === v ? 'checked' : ''}><span><b>${t}</b><small>${s}</small></span></label>`;
  return `<fieldset class="f full" style="border:0;padding:0;margin:0"><legend class="small" style="font-weight:600;margin-bottom:6px">Uloga</legend><div class="radio-row">
    ${r('user', 'Korisnik', 'radi u ime svoje opštine')}
    ${r('coordinator', 'Koordinator', 'radi u ime opština iz nadležnosti')}
    ${r('admin', 'Admin', 'sve, uključujući Pristup')}</div></fieldset>`;
}

function sectionAdd() {
  const seg = `<div class="seg" role="group" aria-label="Način dodavanja">
    <button type="button" data-pa="add-mode" data-mode="jedan" aria-pressed="${P.add === 'jedan'}">Jedan po jedan</button>
    <button type="button" data-pa="add-mode" data-mode="masovno" aria-pressed="${P.add === 'masovno'}">Masovno</button></div>`;
  let body;
  if (P.add === 'jedan') {
    body = `<form id="addOne" class="bd" novalidate><div class="grid2">
      <div class="f"><label for="uMail">Mejl <span class="req" aria-hidden="true">*</span></label><input id="uMail" type="email" maxlength="200" placeholder="ime@gmail.com" required></div>
      <div class="f"><label for="uIme">Ime i prezime <span class="req" aria-hidden="true">*</span></label><input id="uIme" maxlength="100" required></div>
      <div class="full">${opstinaPicker('uOp', ME.opstine, '', { allowed: managed() })}</div>
      ${roleChoice('user')}
      <div class="full" id="uScopeWrap" hidden><div class="f"><label>Nadležnost koordinatora</label><div id="uScope"></div></div></div>
    </div><div id="uErr"></div>
    <div class="actions-row"><button class="btn primary" type="submit">${icon('plus')} Dodaj korisnika</button></div>
    <p class="muted small">Nalog je odmah aktivan. Dobićeš link i tekst poziva za kopiranje: osoba preko linka postavi lozinku i ulazi bez zahteva.</p></form>`;
  } else {
    body = `<div class="bd"><div class="f"><label for="bulkText">Spisak, red po red: <code>mejl; ime; opština</code> ili <code>mejl, ime, opština</code></label>
      <textarea id="bulkText" rows="7" placeholder="ana@gmail.com; Ana Anić; Zemun&#10;bora@gmail.com, Bora Borić, Niš-Medijana">${esc(P.bulkText)}</textarea>
      <small>Svi dobijaju ulogu korisnika. Pre upisa vidiš pregled: ispravne redove, nepoznate opštine sa predlogom, duplikate i postojeće korisnike.</small></div>
      <div class="actions-row"><button class="btn primary" data-pa="bulk-preview">Pregledaj</button></div>${bulkPreview()}</div>`;
  }
  return `<section class="card section" aria-labelledby="hC"><div class="hd"><h3 id="hC">${icon('plus')} Dodaj korisnike</h3><span class="sp"></span>${seg}</div>${body}</section>`;
}

const PROBLEM_CHIP = { mejl: 'bad', ime: 'bad', format: 'bad', duplikat: 'warn', postoji: 'info', opstina: 'warn', nadleznost: 'bad' };

function bulkPreview() {
  if (!P.bulk) return '';
  const rows = P.bulk;
  const ok = rows.filter(r => !r.problem).length;
  let h = `<div class="tw" style="margin-top:14px;border:1px solid var(--line);border-radius:12px"><table class="rtable"><thead><tr><th>Red</th><th>Mejl</th><th>Ime</th><th>Opština</th><th>Provera</th></tr></thead><tbody>`;
  rows.forEach((r, i) => {
    let op = r.opstina ? esc(r.opstina) : `<span class="muted">${esc(r.opstinaTekst) || 'nema'}</span>`;
    if (r.problem === 'opstina' || r.fix) {
      op = `<label class="sr-only" for="bfix${i}">Opština za red ${r.red}</label><select id="bfix${i}" data-pa="bulk-fix" data-i="${i}" style="min-width:180px">
        <option value="">${esc(r.opstinaTekst || 'Izaberi')}: nepoznata</option>${ME.opstine.map(g => `<optgroup label="${esc(g.name)}">${g.opstine.filter(o => !managed() || managed().has(o.id)).map(o => `<option value="${o.id}" ${o.id === r.opstinaId ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</optgroup>`).join('')}</select>
        ${r.predlog && !r.opstinaId ? `<span class="sub">predlog: <button class="btn link" data-pa="bulk-suggest" data-i="${i}">${esc(r.predlog.name)}</button></span>` : ''}`;
    }
    h += `<tr><td class="muted" data-label="Red">${r.red}</td><td class="r-sub">${esc(r.email)}</td><td class="r-title">${esc(r.ime)}</td><td class="r-wide" data-label="Opština">${op}</td>
      <td class="r-wide">${r.problem ? `<span class="chip ${PROBLEM_CHIP[r.problem] || 'warn'}">${esc(r.poruka)}</span>` : '<span class="chip ok">U redu</span>'}</td></tr>`;
  });
  h += `</tbody></table></div>
    <div class="actions-row"><span class="muted small" style="margin-right:auto">${ok} od ${rows.length} ${plural(rows.length, 'reda', 'reda', 'redova')} može da se upiše. Redovi sa problemom se preskaču.</span>
    <button class="btn line" data-pa="bulk-clear">Poništi</button><button class="btn primary" data-pa="bulk-commit" ${ok ? '' : 'disabled'}>Upiši ${ok} ${plural(ok, 'korisnika', 'korisnika', 'korisnika')}</button></div>`;
  return h;
}

function sectionHistory() {
  const h = P.data.istorija;
  if (!h.length) return '';
  const lab = { approved: ['Odobren', 'ok'], rejected: ['Odbijen', 'bad'], withdrawn: ['Povučen', ''] };
  return `<details class="card section"><summary class="hd" style="cursor:pointer"><h3>Ranije odluke o zahtevima (${h.length})</h3></summary>
    <div class="tw"><table class="rtable"><thead><tr><th>Mejl</th><th>Ime</th><th>Opština</th><th>Odluka</th><th>Razlog</th><th>Ko</th><th>Kada</th></tr></thead><tbody>
    ${h.map(x => `<tr><td class="r-sub">${esc(x.email)}</td><td class="r-title">${esc(x.name)}</td><td data-label="Opština">${esc(x.municipality_text)}</td>
      <td data-label="Odluka"><span class="chip ${(lab[x.status] || ['', ''])[1]}">${(lab[x.status] || [x.status])[0]}</span></td><td class="wrap muted r-wide${x.reason ? '' : ' r-empty'}" data-label="Razlog">${esc(x.reason)}</td>
      <td class="muted" data-label="Ko">${esc(x.decided_by || '')}</td><td class="muted" data-label="Kada">${esc(fmtDate(x.decided_at))}</td></tr>`).join('')}
    </tbody></table></div></details>`;
}

// ---------- prozori ----------
function userModal(kind, k) {
  const title = kind === 'approve' ? 'Odobri pristup' : 'Izmeni korisnika';
  const sub = esc(k.email) + (kind === 'approve' && k.napomena ? ' · ' + esc(k.napomena) : '');
  const role = k.uloga || 'user';
  const body = `<form id="uForm" novalidate><div class="grid2">
      <div class="f full"><label for="mIme">Ime i prezime</label><input id="mIme" value="${esc(k.ime)}" maxlength="100"></div>
      <div class="full">${opstinaPicker('mOp', ME.opstine, k.opstinaId || '', { allowed: managed() })}</div>
      ${roleChoice(role).replace(/name="uRole"/g, 'name="mRole"').replace('id="uRole"', 'id="mRole"')}
      <div class="full" id="mScopeWrap" ${role === 'coordinator' ? '' : 'hidden'}><div class="f"><label>Nadležnost koordinatora</label><div id="mScope"></div></div></div>
    </div>
    ${kind === 'approve' ? '<div class="note-box warn" style="margin-top:12px">Mejl nije potvrđen. Odobri samo ako znaš da je zahtev zaista od ove osobe.</div>' : ''}
    <div id="mErr"></div>
    <div class="actions-row"><button type="button" class="btn line" data-action="modal-close">Otkaži</button>
      <button class="btn primary" type="submit">${kind === 'approve' ? 'Odobri' : 'Sačuvaj'}</button></div></form>`;
  openModal(title, sub, body, { wide: true });
  tree = new ScopeTree($('#mScope'), ME.opstine, k.nadleznost || { regions: [], municipalities: [] });
  $('#uForm').addEventListener('submit', async e => {
    e.preventDefault();
    const uloga = ($('input[name=mRole]:checked') || $('#mRole') || {}).value || 'user';
    const body = { email: k.email, ime: $('#mIme').value, opstinaId: +$('#mOp').value || null, uloga };
    if (uloga === 'coordinator') {
      if (tree.isEmpty()) return formError($('#mErr'), 'Koordinator mora imati bar jednu stavku u nadležnosti.');
      body.nadleznost = tree.value();
    }
    if (!body.opstinaId) return formError($('#mErr'), 'Izaberi opštinu.');
    await act(kind === 'approve' ? '/api/access-admin/approve' : '/api/access-admin/update', body, $('#mErr'));
  });
}

function rejectModal(k) {
  openModal('Odbij zahtev', esc(k.email) + ' · ' + esc(k.ime), `<form id="rForm" novalidate>
    <div class="f"><label for="rRazlog">Razlog</label><textarea id="rRazlog" rows="3" maxlength="300" placeholder="Nije obavezno. Korisnik vidi razlog."></textarea></div>
    <div id="rErr"></div>
    <div class="actions-row"><button type="button" class="btn line" data-action="modal-close">Otkaži</button><button class="btn danger" type="submit">Odbij zahtev</button></div></form>`);
  $('#rForm').addEventListener('submit', async e => {
    e.preventDefault();
    await act('/api/access-admin/reject', { email: k.email, razlog: $('#rRazlog').value }, $('#rErr'));
  });
}

function disableModal(k) {
  openModal('Ukloniti pristup?', esc(k.email), `<p style="margin:0">${esc(k.ime || k.email)} od sledećeg zahteva vidi samo poruku "Pristup ti je uklonjen". Podaci koje je uneo ostaju. ${isAdmin() ? 'Pristup možeš kasnije da vratiš.' : 'Pristup kasnije vraća admin.'}</p>
    <div id="dErr"></div>
    <div class="actions-row"><button type="button" class="btn line" data-action="modal-close">Nazad</button><button class="btn danger" data-pa="disable-confirm" data-email="${esc(k.email)}">Ukloni pristup</button></div>`);
}

export function invitesModal(pozivi) {
  const all = pozivi.map(p => p.tekst).join('\n\n');
  openModal('Pozivi za slanje', `${pozivi.length} ${plural(pozivi.length, 'poziv', 'poziva', 'poziva')}. Pošalji svaki toj osobi (Telegram, WhatsApp, SMS).`, `
    <div class="invite-list">${pozivi.map((p, i) => `<div class="invite"><textarea id="inv${i}" readonly aria-label="Poziv za ${esc(p.email)}">${esc(p.tekst)}</textarea>
      <div class="invite-btns">${navigator.share ? `<button class="btn primary sm" data-pa="share" data-target="inv${i}">${icon('send')} Pošalji</button>` : ''}<button class="btn line sm" data-pa="copy" data-target="inv${i}">${icon('copy')} Kopiraj</button></div></div>`).join('')}</div>
    ${pozivi.length > 1 ? `<textarea id="invAll" hidden>${esc(all)}</textarea>` : ''}
    <p class="muted small" style="margin:0">Linkovi se prikazuju samo sada. Ako se izgube, napravi novi link (ikonica ključa u tabeli korisnika).</p>
    <div class="actions-row">${pozivi.length > 1 ? `<button class="btn line" data-pa="copy" data-target="invAll">${icon('copy')} Kopiraj sve</button>` : ''}<button class="btn primary" data-action="modal-close">Gotovo</button></div>`, { wide: true });
}

// ---------- akcije ----------
async function act(path, body, errEl) {
  busy(true);
  try {
    const r = await post(path, body);
    closeModal();
    toast(r.msg || 'Sačuvano');
    await CTX.refreshMe();
    if (r.pozivi && r.pozivi.length) invitesModal(r.pozivi);
    return r;
  } catch (e) {
    formError(errEl, e.message);
    return null;
  } finally { busy(false); }
}

const find = email => P.data.korisnici.find(k => k.email === email);

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-pa]');
  if (!b || !MAIN || !document.contains(MAIN)) return;
  const a = b.dataset.pa, k = b.dataset.email ? find(b.dataset.email) : null;
  if (a === 'sel' || a === 'sel-all' || a === 'bulk-fix') return; // obradjuje 'change'
  if (a !== 'copy') e.preventDefault();
  if (a === 'approve') return userModal('approve', { ...k, uloga: 'user' });
  if (a === 'reject') return rejectModal(k);
  if (a === 'edit') return userModal('edit', k);
  if (a === 'disable') return disableModal(k);
  if (a === 'disable-confirm') return act('/api/access-admin/disable', { email: b.dataset.email }, $('#dErr'));
  if (a === 'enable') return act('/api/access-admin/enable', { email: k.email });
  if (a === 'reset-delete') {
    if (!confirm(`Obrisati zahtev za novu lozinku (${b.dataset.email})? Nalog i trenutna lozinka ostaju isti.`)) return;
    return act('/api/access-admin/reset-delete', { email: b.dataset.email });
  }
  if (a === 'link') return act('/api/access-admin/invite-link', { email: b.dataset.email });
  if (a === 'bulk-approve') {
    if (!P.sel.size || !confirm(`Odobriti ${P.sel.size} ${plural(P.sel.size, 'zahtev', 'zahteva', 'zahteva')} sa opštinama iz zahteva i ulogom korisnika?`)) return;
    const emails = [...P.sel];
    P.sel.clear();
    return act('/api/access-admin/bulk-approve', { emails });
  }
  if (a === 'add-mode') { P.add = b.dataset.mode; draw(); return; }
  if (a === 'bulk-preview') {
    P.bulkText = $('#bulkText').value;
    if (!P.bulkText.trim()) return toast('Nalepi spisak.', true);
    busy(true);
    try { P.bulk = (await post('/api/access-admin/bulk-preview', { tekst: P.bulkText })).redovi; draw(); } catch (x) { toast(x.message, true); } finally { busy(false); }
    return;
  }
  if (a === 'bulk-suggest') { const r = P.bulk[+b.dataset.i]; fixRow(r, r.predlog.id); draw(); return; }
  if (a === 'bulk-clear') { P.bulk = null; P.bulkText = ''; draw(); return; }
  if (a === 'bulk-commit') {
    const redovi = P.bulk.filter(r => !r.problem).map(r => ({ email: r.email, ime: r.ime, opstinaId: r.opstinaId }));
    const r = await act('/api/access-admin/bulk-commit', { redovi });
    if (r) { P.bulk = null; P.bulkText = ''; }
    return;
  }
  if (a === 'copy') return copyText($('#' + b.dataset.target).value, $('#' + b.dataset.target));
  if (a === 'share') {
    // deljenje na telefonu (Telegram, WhatsApp, SMS...); ako korisnik odustane, nista se ne desava
    try { await navigator.share({ text: $('#' + b.dataset.target).value }); } catch { /* odustao */ }
    return;
  }
});

function fixRow(r, id) {
  const mi = muniIndex();
  r.fix = true;
  r.opstinaId = id || null;
  r.opstina = id ? mi.get(id).name : null;
  if (r.problem === 'opstina' && id) { r.problem = null; r.poruka = ''; }
  if (!id && !r.problem) { r.problem = 'opstina'; r.poruka = 'Nepoznata opština'; }
}

document.addEventListener('change', e => {
  const b = e.target.closest('[data-pa], [data-pf], input[name=uRole], input[name=mRole]');
  if (!b || !MAIN || !document.contains(MAIN)) return;
  if (b.dataset.pf) { P.f[b.dataset.pf] = b.value; draw(); return; }
  if (b.dataset.pa === 'sel') { b.checked ? P.sel.add(b.dataset.email) : P.sel.delete(b.dataset.email); draw(); return; }
  if (b.dataset.pa === 'sel-all') {
    const can = P.data.korisnici.filter(k => k.status === 'pending' && k.moze.odluka).map(k => k.email);
    P.sel = b.checked ? new Set(can) : new Set();
    draw();
    return;
  }
  if (b.dataset.pa === 'bulk-fix') { fixRow(P.bulk[+b.dataset.i], +b.value || null); draw(); return; }
  if (b.name === 'mRole') $('#mScopeWrap').hidden = b.value !== 'coordinator';
  if (b.name === 'uRole') {
    $('#uScopeWrap').hidden = b.value !== 'coordinator';
    if (b.value === 'coordinator' && !addTree) addTree = new ScopeTree($('#uScope'), ME.opstine);
  }
});

// pretraga u tabeli korisnika: posle kucanja, bez gubljenja fokusa
let qTimer = null;
document.addEventListener('input', e => {
  const b = e.target.closest('[data-pf="q"]');
  if (!b) return;
  clearTimeout(qTimer);
  qTimer = setTimeout(() => {
    P.f.q = b.value;
    const pos = b.selectionStart;
    draw();
    const n = $('[data-pf="q"]');
    if (n) { n.focus(); n.setSelectionRange(pos, pos); }
  }, 250);
});

function bindAddOne() {
  addTree = null;
  const f = $('#addOne');
  if (!f) return;
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const uloga = ($('input[name=uRole]:checked') || $('#uRole') || {}).value || 'user';
    const body = { email: $('#uMail').value.trim(), ime: $('#uIme').value, opstinaId: +$('#uOp').value || null, uloga };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(body.email)) return formError($('#uErr'), 'Mejl adresa nije ispravna.');
    if (!body.ime.trim()) return formError($('#uErr'), 'Upiši ime i prezime.');
    if (!body.opstinaId) return formError($('#uErr'), 'Izaberi opštinu.');
    if (uloga === 'coordinator') {
      if (!addTree || addTree.isEmpty()) return formError($('#uErr'), 'Koordinator mora imati bar jednu stavku u nadležnosti.');
      body.nadleznost = addTree.value();
    }
    await act('/api/access-admin/add', body, $('#uErr'));
  });
}
