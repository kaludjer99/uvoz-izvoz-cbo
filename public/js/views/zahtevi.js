// 1. Moji zahtevi: SVI zahtevi opstine iz "Radim kao", bez obzira ko ih je napravio (kao viewZahtevi u Index.html).
import { $, copyText, esc, fmtDate, formError, icon, iconBtn, openModal, plural, stateIcon } from '../ui.js';
import { checkJmbg } from '../../shared/validators.js';
import { CONFIG, PRI_CHIP, S, apBadge, canRequester, groups, kontaktLabel, myOpName, pctBar, probChips, sortGroups } from '../state.js';
import { act } from '../app.js';
import { exportModal } from '../export.js';

const opts = (list, sel, empty) => (empty != null ? `<option value="">${esc(empty)}</option>` : '') + list.map(v => `<option ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');
const yn = (v, what) => '<span class="cell-ic">' + (v === 'Da' ? stateIcon('check-circle', what + ': da', 'ok') + '<span class="st-txt">da</span>'
  : v === 'Ne' ? stateIcon('x-circle', what + ': ne', 'mut') + '<span class="st-txt">ne</span>'
  : stateIcon('dash', what + ': nije uneto', 'mut') + '<span class="st-txt">nije uneto</span>') + '</span>';

function kpis(gs) {
  const t = gs.reduce((a, g) => (a.t += g.trazeno, a.p += g.popunjeno, a.k += g.kompletno, a.c += g.kontaktirano, a), { t: 0, p: 0, k: 0, c: 0 });
  const k = (cls, ic, v, l, s) => `<div class="kpi ${cls}"><span class="kic">${icon(ic)}</span><div><div class="v">${v}</div><div class="l">${l}</div><div class="s">${s}</div></div></div>`;
  return `<section class="kpis" aria-label="Brojevi">
    ${k('', 'users', t.t, 'traženo ukupno', `u ${gs.length} ${plural(gs.length, 'zahtevu', 'zahteva', 'zahteva')}`)}
    ${k('red', 'alert', t.t - t.p, 'još fali', 'čeka da ih neka opština popuni')}
    ${k('green', 'shield-check', t.k, 'kompletno i ispravno', `od ${t.p} popunjenih`)}
    ${k('amber', 'phone', t.p - t.c, 'čeka da ih kontaktirate', 'štiklirajte kad se javite')}
  </section>`;
}

function personRow(r, can) {
  const id = 'k-' + r.id;
  return `<tr class="person-row${r.kontaktiran === 'Da' ? ' is-contacted' : ''}" data-act="person-view" data-id="${esc(r.id)}">
    <td class="c-check"><label class="sr-only" for="${id}">${esc(kontaktLabel(r, true))}: ${esc(r.ime)} ${esc(r.prezime)}</label>
      <input type="checkbox" class="check" id="${id}" data-change="contact" data-id="${esc(r.id)}" ${r.kontaktiran === 'Da' ? 'checked' : ''} ${can ? '' : 'disabled'} title="${esc(kontaktLabel(r, true))}"></td>
    <td class="name"><span class="cell-ic"><button type="button" class="pname" data-act="person-view" data-id="${esc(r.id)}" title="Otvori sve podatke o osobi"><b>${esc(r.ime)} ${esc(r.prezime)}</b></button>${r.napomenaDaje ? stateIcon('note', `Napomena opštine ${r.daje}: ${r.napomenaDaje}`, 'warn') : ''}</span><small>daje ${esc(r.daje)}</small></td>
    <td class="probs-cell">${probChips(r)}</td>
    <td data-label="JMBG" class="mono">${r.jmbg ? esc(r.jmbg) : '<span class="no">nema</span>'}</td>
    <td data-label="Telefon" class="mono">${r.telefon ? esc(r.telefon) : '<span class="no">nema</span>'}</td>
    <td data-label="Mejl" class="wide trunc" title="${esc(r.mejl)}">${r.mejl ? esc(r.mejl) : '<span class="no">nema</span>'}</td>
    <td data-label="Mesto">${esc(r.mesto)}</td>
    <td data-label="Obuka" class="wrapc">${r.obuka ? esc(r.obuka) : '<span class="no">nije uneto</span>'}</td>
    <td data-label="Lični smeštaj">${yn(r.smestaj, 'Lični smeštaj')}</td>
    <td data-label="Lični prevoz">${yn(r.prevoz, 'Lični prevoz')}</td>
    <td data-label="Opština koja daje" class="giver hide-sm">${esc(r.daje)}</td>
    <td data-label="Komentar" class="comment wide"><span class="cell-ic">${can ? iconBtn(r.komentar ? 'edit' : 'comment-plus', r.komentar ? 'Izmeni komentar' : 'Dodaj komentar', `data-act="comment" data-id="${esc(r.id)}"`) : ''}${r.komentar ? `<span>${esc(r.komentar)}</span>` : ''}</span></td>
  </tr>`;
}

function card(g) {
  const can = canRequester(g.opstinaId);
  const filled = g.rows.filter(r => r.status === 'Popunjen');
  const who = g.kreiraoIme || g.kreirao;
  let h = `<article class="reqc${g.prioritet === 'Visok' && g.otvoreno ? ' urgent' : ''}" aria-label="Zahtev ${esc(g.funkcija)}, ${esc(g.prioritet)} prioritet">
    <div class="req-hd">
      <div>
        <div class="req-tags"><span class="chip violet">${esc(g.funkcija)}</span><span class="chip ${PRI_CHIP[g.prioritet] || ''}"><span class="dot"></span>${esc(g.prioritet)} prioritet</span><span class="ap-tag">${apBadge(g, true)}</span>
          ${g.glasanje ? `<span class="chip">${esc(g.glasanje)}</span>` : ''}<span class="author">napravio/la ${esc(who)}, ${esc(fmtDate(g.kreirano, false))}</span></div>
        <div class="req-title"><span class="big">${g.popunjeno}<span class="of"> / ${g.trazeno} popunjeno</span></span>
          <span class="stats">kompletno <b>${g.kompletno}</b> · kontaktirano <b>${g.kontaktirano}</b>${g.otvoreno ? ` · <b class="fali">fali ${g.otvoreno}</b>` : ''}</span></div>
      </div>
      <div class="req-actions">${can ? `
        <button class="btn ghost-btn sm" data-act="edit-request" data-g="${esc(g.grupa)}">${icon('edit')}Izmeni</button>
        <button class="btn ghost-btn sm" data-act="add-slots" data-g="${esc(g.grupa)}">${icon('plus')}Dodaj mesta</button>
        ${g.otvoreno ? `<button class="btn ghost-btn sm" data-act="cancel-slots" data-g="${esc(g.grupa)}">${icon('minus')}Smanji broj</button>` : ''}` : ''}
        ${filled.length ? `<button class="btn ghost-btn sm" data-act="export-group" data-g="${esc(g.grupa)}">${icon('download')}Izvezi</button>` : ''}
      </div>
      ${pctBar(g.kompletno, g.popunjeno, g.trazeno)}
      <div class="legend"><span><i class="l-done"></i>kompletno i ispravno</span><span><i class="l-part"></i>popunjeno, treba dopuniti</span><span><i class="l-free"></i>slobodno</span></div>
    </div>
    ${g.napomena ? `<div class="req-note">${icon('note')}<span>${esc(g.napomena)}</span></div>` : ''}`;
  if (filled.length) {
    h += `<div class="tw people-wrap"><table class="people"><thead><tr>
      <th scope="col" class="c-check">Kontaktiran</th><th scope="col">Ime i prezime</th><th scope="col">Provera</th><th scope="col">JMBG</th><th scope="col">Telefon</th><th scope="col">Mejl</th>
      <th scope="col">Mesto</th><th scope="col">Obuka</th><th scope="col">Lični smeštaj</th><th scope="col">Lični prevoz</th><th scope="col" class="hide-sm">Opština koja daje</th><th scope="col">Komentar</th>
    </tr></thead><tbody>${filled.map(r => personRow(r, can)).join('')}</tbody></table></div>`;
  } else {
    h += `<div class="req-empty">${icon('inbox')}<div><b>Još niko nije dodeljen.</b><br><span class="muted">Zahtev vide sve opštine na kartici "Kome trebaju ljudi".</span></div></div>`;
  }
  if (g.otvoreno) {
    h += `<div class="req-ft"><span class="slots" aria-hidden="true">${'<i></i>'.repeat(Math.min(g.otvoreno, 10))}</span>
      <span>Još <b>${g.otvoreno}</b> ${plural(g.otvoreno, 'mesto čeka', 'mesta čekaju', 'mesta čeka')} da ih neka opština popuni.</span></div>`;
  }
  return h + '</article>';
}

export function render(main) {
  const op = S.actAs, name = myOpName();
  const opRow = S.me.radimKao.find(o => o.id === op) || {};
  const gs = groups(g => g.opstinaId === op).sort(sortGroups);
  let h = `<div class="page-head">
    <div><div class="eyebrow">${icon('pin')}Opština ${esc(name)}${opRow.region ? ' · region ' + esc(opRow.region) : ''}</div><h1>Moji zahtevi</h1>
      <p class="lead">Svi zahtevi opštine ${esc(name)}, bez obzira ko ih je napravio. Vidi ih i menja svako ko radi za ${esc(name)}.</p></div>
    <div class="actions">${gs.some(g => g.popunjeno) ? `<button class="btn line" data-act="export-mine">${icon('download')}Izvezi sve dobijene</button>` : ''}
      ${op ? `<button class="btn primary" data-act="new-request">${icon('plus')}Novi zahtev</button>` : ''}</div>
  </div>`;
  if (!op) return (main.innerHTML = h + '<div class="card empty">Nemaš izabranu opštinu.</div>');
  if (!gs.length) {
    main.innerHTML = h + `<div class="card empty">${icon('inbox')}<p><b>Opština ${esc(name)} još nema zahteva.</b></p><p class="muted">Klikni "Novi zahtev" i upiši koliko vam ljudi treba.</p></div>`;
    return;
  }
  h += kpis(gs);
  h += `<div class="list-head"><span>${gs.length} ${plural(gs.length, 'zahtev', 'zahteva', 'zahteva')}, sortirano po prioritetu</span><span class="sp"></span><span>Štikla u prvoj koloni čuva se odmah.</span></div>`;
  h += gs.map(card).join('');
  main.innerHTML = h;
}

// ---------- prozori ----------
const findGroup = id => groups(g => g.grupa === id)[0];
const v = id => ($('#' + id) || {}).value || '';

function newRequest() {
  const c = CONFIG;
  openModal('Novi zahtev', `Opština ${esc(myOpName())} traži kontrolore. Druge opštine će videti zahtev i popunjavati mesta.`, `
    <form id="nrForm" novalidate><div class="grid2">
      <div class="f"><label for="nr-f">Funkcija</label><select id="nr-f">${opts(c.funkcije, c.funkcije[0])}</select></div>
      <div class="f"><label for="nr-b">Broj ljudi</label><input id="nr-b" type="number" min="1" max="${c.maxMestaPoZahtevu}" value="1" inputmode="numeric"></div>
      <div class="f"><label for="nr-p">Prioritet</label><select id="nr-p">${opts(c.prioriteti, 'Srednji')}</select></div>
      <div class="f"><label for="nr-g">Mogućnost glasanja <span class="req" aria-hidden="true">*</span></label><select id="nr-g">${opts(c.glasanje, '', 'Izaberi')}</select></div>
      <div class="f full"><label for="nr-n">Napomena (nije obavezno)</label><input id="nr-n" maxlength="300" placeholder="npr. potrebni za BM u selima, obezbeđen smeštaj"></div>
    </div><div id="m-err" style="margin-top:12px"></div>
    <div class="actions-row"><button type="button" class="btn line" data-action="modal-close">Otkaži</button><button class="btn primary" type="submit">${icon('plus')}Napravi zahtev</button></div></form>`);
  $('#nrForm').addEventListener('submit', e => {
    e.preventDefault();
    const p = { funkcija: v('nr-f'), broj: +v('nr-b'), prioritet: v('nr-p'), glasanje: v('nr-g'), napomena: v('nr-n') };
    if (!p.glasanje) return formError($('#m-err'), 'Izaberi mogućnost glasanja.');
    if (!(p.broj >= 1 && p.broj <= c.maxMestaPoZahtevu)) return formError($('#m-err'), `Broj mesta mora biti između 1 i ${c.maxMestaPoZahtevu}.`);
    act('/api/requests/create', p, $('#m-err'));
  });
}

function editRequest(el) {
  const g = findGroup(el.dataset.g), c = CONFIG;
  const canSplit = g.otvoreno > 0 && g.trazeno > 1;
  openModal('Izmeni zahtev', `${esc(g.opstina)} · ${g.trazeno} ${plural(g.trazeno, 'mesto', 'mesta', 'mesta')}, od toga ${g.otvoreno} ${plural(g.otvoreno, 'otvoreno', 'otvorena', 'otvorenih')}`, `
    <form id="erForm" novalidate><div class="grid2">
      <div class="f"><label for="er-f">Funkcija</label><select id="er-f">${opts(c.funkcije, g.funkcija)}</select></div>
      <div class="f"><label for="er-p">Prioritet</label><select id="er-p">${opts(c.prioriteti, g.prioritet)}</select></div>
      <div class="f full"><label for="er-g">Mogućnost glasanja</label><select id="er-g">${opts(c.glasanje, g.glasanje, g.glasanje ? null : 'Izaberi')}</select></div>
      <div class="f full"><label for="er-n">Napomena</label><input id="er-n" maxlength="300" value="${esc(g.napomena)}"></div>
    </div>
    ${canSplit ? `<fieldset class="scope-box" style="margin-top:14px;border:1px solid var(--line)"><legend class="small" style="font-weight:700;padding:0 4px">Primeni na</legend>
      <label class="inline-check"><input type="radio" name="er-sc" value="all" checked> Ceo zahtev (svih ${g.trazeno} mesta, i popunjena)</label>
      <label class="inline-check"><input type="radio" name="er-sc" value="part"> Samo deo otvorenih mesta:
        <input id="er-k" type="number" min="1" max="${g.otvoreno}" value="${Math.max(1, Math.floor(g.otvoreno / 2))}" style="width:90px;min-height:36px;padding:4px 8px" aria-label="Broj mesta koja se odvajaju"> od ${g.otvoreno}</label>
      <span class="muted small">Deo se odvaja kao poseban zahtev sa novim podešavanjima. Već upisani ljudi ostaju u postojećem zahtevu.</span></fieldset>` : ''}
    <div id="m-err" style="margin-top:12px"></div>
    <div class="actions-row"><button type="button" class="btn line" data-action="modal-close">Otkaži</button><button class="btn primary" type="submit">Sačuvaj</button></div></form>`);
  const k = $('#er-k');
  if (k) k.addEventListener('focus', () => { $('input[name=er-sc][value=part]').checked = true; });
  $('#erForm').addEventListener('submit', e => {
    e.preventDefault();
    const p = { id: g.grupa, funkcija: v('er-f'), prioritet: v('er-p'), glasanje: v('er-g'), napomena: v('er-n'), n: 0 };
    if (!p.glasanje) return formError($('#m-err'), 'Izaberi mogućnost glasanja.');
    const part = $('input[name=er-sc][value=part]');
    if (part && part.checked) {
      p.n = parseInt(v('er-k'), 10) || 0;
      if (p.n < 1) return formError($('#m-err'), 'Upiši koliko mesta odvajaš.');
    }
    act('/api/requests/update', p, $('#m-err'));
  });
}

function addSlots(el) {
  openModal('Dodaj mesta', 'Koliko još ljudi treba u ovom zahtevu?', `<form id="asForm" novalidate>
    <div class="f"><label for="as-b">Broj</label><input id="as-b" type="number" min="1" max="${CONFIG.maxMestaPoZahtevu}" value="1" inputmode="numeric"></div><div id="m-err"></div>
    <div class="actions-row"><button type="button" class="btn line" data-action="modal-close">Otkaži</button><button class="btn primary" type="submit">${icon('plus')}Dodaj</button></div></form>`);
  $('#asForm').addEventListener('submit', e => { e.preventDefault(); act('/api/requests/create', { addTo: el.dataset.g, broj: +v('as-b') }, $('#m-err')); });
}

function cancelSlots(el) {
  const g = findGroup(el.dataset.g);
  openModal('Smanji broj', `Otkazuju se samo otvorena mesta (trenutno ${g.otvoreno}). Već unete osobe ostaju.`, `<form id="cnForm" novalidate>
    <div class="f"><label for="cn-b">Koliko mesta otkazati</label><input id="cn-b" type="number" min="1" max="${g.otvoreno}" value="1" inputmode="numeric"></div><div id="m-err"></div>
    <div class="actions-row"><button type="button" class="btn line" data-action="modal-close">Nazad</button><button class="btn danger" type="submit">Otkaži mesta</button></div></form>`);
  $('#cnForm').addEventListener('submit', e => { e.preventDefault(); act('/api/requests/cancel-open', { id: g.grupa, n: +v('cn-b') }, $('#m-err')); });
}

function comment(el) {
  const r = S.rows.find(x => x.id === el.dataset.id);
  openModal('Komentar', `${esc(r.ime)} ${esc(r.prezime)} · daje ${esc(r.daje)}`, `<form id="cmForm" novalidate>
    <div class="f"><label for="cm-t">Komentar ciljane opštine</label><textarea id="cm-t" rows="4" maxlength="500">${esc(r.komentar)}</textarea></div>
    <label class="inline-check"><input type="checkbox" id="cm-k" ${r.kontaktiran === 'Da' ? 'checked' : ''}> ${esc(kontaktLabel(r, true))}</label>
    <div id="m-err"></div>
    <div class="actions-row"><button type="button" class="btn line" data-action="modal-close">Otkaži</button><button class="btn primary" type="submit">Sačuvaj</button></div></form>`);
  $('#cmForm').addEventListener('submit', e => { e.preventDefault(); act('/api/slots/contact', { id: r.id, kontaktiran: $('#cm-k').checked, komentar: v('cm-t') }, $('#m-err')); });
}

/** Prozor sa svim podacima o predlozenoj osobi (klik na ime ili red u tabeli). */
function personView(el, e) {
  // klik na stiklu, dugme ili link u redu radi svoje, ne otvara prozor
  if (e && el.tagName === 'TR' && e.target.closest('input, label, button, a, .c-check')) return;
  const r = S.rows.find(x => x.id === el.dataset.id);
  if (!r) return;
  const can = canRequester(r.opstinaId);
  const g = findGroup(r.grupa) || {};
  const none = t => `<span class="no">${t}</span>`;
  const j = r.jmbg ? checkJmbg(r.jmbg) : null;
  const yn = x => (x === 'Da' ? 'Da' : x === 'Ne' ? 'Ne' : none('nije uneto'));
  const row = (k, val) => `<dt>${k}</dt><dd>${val}</dd>`;
  const kont = r.kontaktiran === 'Da';
  openModal(`${esc(r.ime)} ${esc(r.prezime)}`, `${esc(r.funkcija)} za opštinu ${esc(r.opstina)} · predložila opština <b style="color:#fff">${esc(r.daje)}</b>`, `
    <div class="pv">
      <div class="pv-top">${probChips(r)}<span class="chip ${kont ? 'ok' : ''}">${esc(kontaktLabel(r))}</span></div>
      <div class="pv-quick">
        ${r.telefon ? `<a class="btn primary" href="tel:${esc(r.telefon)}">${icon('phone')}Pozovi ${esc(r.telefon)}</a><button type="button" class="btn line" data-act="pv-copy" data-v="${esc(r.telefon)}">${icon('copy')}Kopiraj broj</button>` : none('Telefon nije unet')}
      </div>
      <h4 class="pv-h">Kontakt</h4>
      <dl class="kv">${row('Telefon', r.telefon ? `<span class="mono">${esc(r.telefon)}</span>` : none('nema'))}${row('Mejl', r.mejl ? esc(r.mejl) : none('nema'))}</dl>
      <h4 class="pv-h">Lični podaci</h4>
      <dl class="kv">
        ${row('JMBG', r.jmbg ? `<span class="mono">${esc(r.jmbg)}</span>${j && j.ok ? `<span class="sub">rođen/a ${esc(j.born)}, ${j.age} god.</span>` : j ? `<span class="sub bad-txt">${esc(j.msg)}</span>` : ''}` : none('nije unet'))}
        ${row('Mesto prebivališta', r.mesto ? esc(r.mesto) : none('nije uneto'))}
        ${row('Adresa', r.adresa ? esc(r.adresa) : none('nije uneta'))}
      </dl>
      <h4 class="pv-h">Angažovanje</h4>
      <dl class="kv">
        ${row('Funkcija', esc(r.funkcija))}
        ${row('Nivo obuke', r.obuka ? esc(r.obuka) : none('nije uneto'))}
        ${row('Lični smeštaj', yn(r.smestaj))}
        ${row('Lični prevoz', yn(r.prevoz))}
        ${g.prioritet ? row('Prioritet zahteva', esc(g.prioritet)) : ''}
        ${row('Analitički prioritet opštine', apBadge(r))}
        ${g.glasanje ? row('Glasanje', esc(g.glasanje)) : ''}
      </dl>
      <h4 class="pv-h">Ko je predložio</h4>
      <dl class="kv">
        ${row('Opština koja daje', esc(r.daje))}
        ${row('Upisao/la', `${esc(r.popunio) || none('nepoznato')}${r.popunjeno ? `<span class="sub">${esc(fmtDate(r.popunjeno))}</span>` : ''}`)}
        ${r.izmenjeno && r.izmenjeno !== r.popunjeno ? row('Poslednja izmena', `${esc(r.izmenio)}<span class="sub">${esc(fmtDate(r.izmenjeno))}</span>`) : ''}
      </dl>
      <h4 class="pv-h">Napomena opštine koja daje</h4>
      <p class="pv-com">${r.napomenaDaje ? esc(r.napomenaDaje) : none('Nema napomene.')}</p>
      <h4 class="pv-h">Komentar vaše opštine</h4>
      <p class="pv-com">${r.komentar ? esc(r.komentar) : none('Nema komentara.')}</p>
    </div>
    <div id="m-err"></div>
    <div class="actions-row">
      ${can ? `<button type="button" class="btn line" data-act="comment" data-id="${esc(r.id)}">${icon(r.komentar ? 'edit' : 'comment-plus')}${r.komentar ? 'Izmeni komentar' : 'Dodaj komentar'}</button>
      <button type="button" class="btn ${kont ? 'line' : 'primary'}" data-act="pv-contact" data-id="${esc(r.id)}">${icon(kont ? 'undo' : 'check')}${kont ? 'Poništi kontakt' : 'Označi da je ' + esc(kontaktLabel(r, true).toLowerCase())}</button>` : ''}
      <button type="button" class="btn line" data-action="modal-close">Zatvori</button>
    </div>`, { wide: true });
}

function pvContact(el) {
  const r = S.rows.find(x => x.id === el.dataset.id);
  // posle cuvanja prozor ostaje otvoren sa osvezenim podacima
  act('/api/slots/contact', { id: r.id, kontaktiran: r.kontaktiran !== 'Da', komentar: r.komentar }, $('#m-err')).then(res => { if (res) personView({ dataset: { id: r.id }, tagName: 'BUTTON' }); });
}

function contact(el) {
  const r = S.rows.find(x => x.id === el.dataset.id);
  el.closest('tr').classList.toggle('is-contacted', el.checked);
  act('/api/slots/contact', { id: r.id, kontaktiran: el.checked, komentar: r.komentar }).then(res => { if (!res) el.checked = !el.checked; });
}

export const actions = {
  'new-request': newRequest,
  'edit-request': editRequest,
  'add-slots': addSlots,
  'cancel-slots': cancelSlots,
  comment,
  contact,
  'person-view': personView,
  'pv-contact': pvContact,
  'pv-copy': el => copyText(el.dataset.v),
  'export-group': el => { const g = findGroup(el.dataset.g); exportModal(g.rows, `${g.opstina} ${g.funkcija}`); },
  'export-mine': () => exportModal(S.rows.filter(r => r.opstinaId === S.actAs), myOpName()),
};
