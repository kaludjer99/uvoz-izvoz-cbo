// 6. Podesavanja (samo admin). Pregled na vrhu, pa pod-kartice:
//   Pravila (koordinatori odobravaju, najvise mesta, prijem zahteva), Liste vrednosti (funkcije, glasanje, obuka),
//   Regioni i opstine (sa vezom sa mapom), Dnevnik izmena (kao list Log), Rezervna kopija.
// Server proverava sve i trazi potvrdu pre premestanja ili deaktivacije opstine sa podacima.
import { get, post } from '../api.js';
import { $, busy, closeModal, esc, fmtDate, formError, icon, openModal, plural, toast, iconBtn } from '../ui.js';
import { refreshAll } from '../app.js';
import { apBadge } from '../state.js';

const SUBS = [['pravila', 'Pravila', 'shield-check'], ['liste', 'Liste vrednosti', 'note'], ['opstine', 'Regioni i opštine', 'map'], ['dnevnik', 'Dnevnik izmena', 'clock'], ['kopija', 'Rezervna kopija', 'download']];
const LIST_META = {
  funkcije: ['Funkcije', 'Šta kontrolor radi (npr. ČBO, Uzorak). Bira se pri pravljenju zahteva.'],
  glasanje: ['Mogućnost glasanja', 'Kako kontrolori glasaju kad putuju. Obavezno polje zahteva.'],
  obuka: ['Nivoi obuke', 'Bira se pri upisu osobe.'],
};

let D = null, APP = null, MAIN = null, Q = '', A = [], AQ = '', SUB = 'pravila', L = null, MAPNAMES = null;

export async function render(main) {
  MAIN = main;
  main.innerHTML = head() + '<div class="card empty">Učitavam…</div>';
  try {
    [D, APP, A] = await Promise.all([get('/api/settings/list'), get('/api/settings/app'), post('/api/settings/audit', { q: AQ }).then(r => r.stavke)]);
    resetLists();
  } catch (e) { main.innerHTML = head() + `<div class="alert err">${esc(e.message)}</div>`; return; }
  draw();
}

function head() {
  return `<div class="page-head"><div><div class="eyebrow">${icon('settings')}Samo admin</div><h1>Podešavanja</h1>
    <p class="lead">Pravila aplikacije, liste vrednosti, regioni i opštine, dnevnik izmena i rezervna kopija.</p></div></div>`;
}

function resetLists() {
  L = {};
  for (const k of Object.keys(LIST_META)) L[k] = APP.liste[k].map(x => ({ orig: x.v, v: x.v, n: x.n }));
}

// ---------- pregled na vrhu ----------
function overview() {
  const p = APP.pravila;
  const aktivnih = D.opstine.filter(o => o.active).length, regiona = D.regioni.filter(r => r.active).length;
  const k = (cls, ic, v, l, sub) => `<div class="kpi ${cls}"><span class="kic">${icon(ic)}</span><div><div class="v">${v}</div><div class="l">${l}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div></div>`;
  return `<section class="kpis" aria-label="Pregled podešavanja">
    ${k(p.prijemOtvoren ? 'green' : 'red', 'inbox', p.prijemOtvoren ? 'Otvoren' : 'Zatvoren', 'prijem zahteva za pristup', p.prijemOtvoren ? 'svako može da zatraži pristup' : 'nalozi se dodaju samo ručno')}
    ${k(p.koordinatorOdobrava ? 'green' : 'amber', 'users', p.koordinatorOdobrava ? 'Da' : 'Ne', 'koordinatori odobravaju', p.koordinatorOdobrava ? 'u svojoj nadležnosti' : 'odobrava samo admin')}
    ${k('', 'plus', p.maxMesta, 'najviše mesta po zahtevu', '')}
    ${k('', 'map', aktivnih, 'aktivnih opština', `u ${regiona} ${plural(regiona, 'regionu', 'regiona', 'regiona')}`)}
  </section>`;
}

function subnav() {
  return `<nav class="subnav" aria-label="Delovi podešavanja">${SUBS.map(([id, t, ic]) =>
    `<button type="button" data-act="st-sub" data-sub="${id}" aria-pressed="${SUB === id}">${icon(ic)}<span>${t}</span></button>`).join('')}</nav>`;
}

function draw() {
  const body = { pravila: panelRules, liste: panelLists, opstine: panelGeo, dnevnik: panelAudit, kopija: panelBackup }[SUB]();
  MAIN.innerHTML = head() + overview() + subnav() + body;
  const qi = $('#st-q');
  if (qi) qi.addEventListener('input', () => { Q = qi.value; const pos = qi.selectionStart; draw(); const n = $('#st-q'); n.focus(); n.setSelectionRange(pos, pos); });
}

// ---------- Pravila ----------
function panelRules() {
  const p = APP.pravila;
  const sw = (id, on, title, text) => `<label class="setting"><span class="setting-txt"><b>${title}</b><small>${text}</small></span>
    <span class="switch"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><i aria-hidden="true"></i></span></label>`;
  return `<section class="card section" aria-labelledby="st-pr"><div class="hd"><h3 id="st-pr">Pravila</h3></div>
    <form class="bd" id="rulesForm" novalidate>
      ${sw('pr-open', p.prijemOtvoren, 'Prijem novih zahteva za pristup', 'Kad je isključeno, na stranici za prijavu nema dugmeta "Zatraži pristup", a nove naloge dodaju samo admin i koordinatori (Pristup → Dodaj korisnike).')}
      ${sw('pr-koord', p.koordinatorOdobrava, 'Koordinatori odobravaju zahteve za pristup', 'Koordinator vidi i odobrava ili odbija zahteve iz opština svoje nadležnosti. Kad je isključeno, to radi samo admin.')}
      <div class="setting"><span class="setting-txt"><label for="pr-max"><b>Najviše mesta u jednom zahtevu</b></label><small>Važi za "Novi zahtev" i "Dodaj mesta". Postojeći zahtevi se ne menjaju.</small></span>
        <input id="pr-max" type="number" min="1" max="1000" inputmode="numeric" value="${p.maxMesta}" style="width:110px"></div>
      <div id="pr-err"></div>
      <div class="actions-row"><button class="btn primary" type="submit">Sačuvaj pravila</button></div>
    </form></section>`;
}

// ---------- Liste vrednosti ----------
function panelLists() {
  let h = '';
  for (const [k, [title, text]] of Object.entries(LIST_META)) {
    const extra = (APP.vanListe[k] || []);
    h += `<section class="card section" aria-labelledby="ls-${k}"><div class="hd"><h3 id="ls-${k}">${title}</h3><span class="muted small">${text}</span></div>
      <div class="bd">
        <div class="vlist">${L[k].map((x, i) => `<div class="vrow">
          <label class="sr-only" for="lv-${k}-${i}">${title}, vrednost ${i + 1}</label>
          <input id="lv-${k}-${i}" data-list="${k}" data-i="${i}" value="${esc(x.v)}" maxlength="40" placeholder="Nova vrednost">
          <span class="muted small vuse">${x.orig ? (x.n ? `u upotrebi: ${x.n}` : 'nije u upotrebi') : 'nova'}${x.orig && x.v.trim() && x.v.trim() !== x.orig ? ` · preimenuje se iz "${esc(x.orig)}"` : ''}</span>
          <button type="button" class="btn danger-line sm" data-act="ls-remove" data-k="${k}" data-i="${i}" aria-label="Ukloni vrednost ${esc(x.v || '')}">${icon('x')}</button>
        </div>`).join('')}</div>
        ${extra.length ? `<div class="note-box">U podacima postoje i vrednosti koje više nisu na listi (ostaju u starim zahtevima): ${extra.map(x => `${esc(x.v)} (${x.n})`).join(', ')}.</div>` : ''}
        <div class="actions-row" style="justify-content:space-between">
          <button type="button" class="btn line" data-act="ls-add" data-k="${k}">${icon('plus')}Dodaj vrednost</button>
          <span style="display:flex;gap:8px"><button type="button" class="btn line" data-act="ls-undo" data-k="${k}">Poništi</button><button type="button" class="btn primary" data-act="ls-save" data-k="${k}">Sačuvaj listu</button></span>
        </div>
        <p class="muted small" style="margin:0">Preimenovanje vrednosti menja i postojeće zahteve i ljude. Uklonjena vrednost ostaje u starim podacima, ali se više ne nudi.</p>
      </div></section>`;
  }
  h += `<section class="card section"><div class="hd"><h3>Prioriteti</h3><span class="muted small">Ne menjaju se: od njih zavise sortiranje i boje.</span></div>
    <div class="bd"><div style="display:flex;gap:6px;flex-wrap:wrap">${APP.prioriteti.map(p => `<span class="chip ${p === 'Visok' ? 'bad' : p === 'Srednji' ? 'warn' : ''}"><span class="dot"></span>${esc(p)}</span>`).join('')}</div></div></section>`;
  return h;
}

// ---------- Regioni i opstine ----------
function panelGeo() {
  const q = Q.trim().toLowerCase();
  return `<section class="card section" aria-labelledby="st-reg"><div class="hd"><h3 id="st-reg">Regioni</h3><span class="sp"></span><button class="btn primary sm" data-act="region-add">${icon('plus')}Dodaj region</button></div>
    <div class="tw"><table class="rtable"><thead><tr><th scope="col">Region</th><th scope="col" class="num">Opština</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Akcije</span></th></tr></thead><tbody>
    ${D.regioni.map(r => `<tr><td class="r-title">${esc(r.name)}</td><td class="num" data-label="Aktivnih opština">${D.opstine.filter(o => o.region_id === r.id && o.active).length}</td>
      <td data-label="Status">${r.active ? '<span class="chip ok">aktivan</span>' : '<span class="chip">neaktivan</span>'}</td>
      <td class="actions r-actions">${iconBtn('edit', 'Izmeni region', `data-act="region-edit" data-id="${r.id}"`)}</td></tr>`).join('')}
    </tbody></table></div></section>
    <section class="card section" aria-labelledby="st-op"><div class="hd"><h3 id="st-op">Opštine</h3><span class="muted small">${D.opstine.filter(o => o.active).length} aktivnih</span><span class="sp"></span><button class="btn primary sm" data-act="muni-add">${icon('plus')}Dodaj opštinu</button></div>
    <div class="filters"><input class="grow" type="search" id="st-q" value="${esc(Q)}" placeholder="Pretraži opštinu" aria-label="Pretraži opštinu"></div>
    <div class="tw"><table class="rtable"><thead><tr><th scope="col">Opština</th><th scope="col">Region</th><th scope="col" title="Analitički prioritet (PRIORITIZACIJA 2026): 1 najviši, 5 najniži">Analitički prioritet</th><th scope="col" class="num">Zahteva</th><th scope="col" class="num">Datih ljudi</th><th scope="col" class="num">Korisnika</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Akcije</span></th></tr></thead><tbody>
    ${D.opstine.filter(o => !q || o.name.toLowerCase().includes(q)).map(o => `<tr>
      <td class="r-title">${esc(o.name)}${o.map_name && o.map_name !== o.name ? `<span class="sub">na mapi: ${esc(o.map_name)}</span>` : ''}${!o.map_name ? '<span class="sub" style="color:var(--amber)">nije na mapi</span>' : ''}</td>
      <td data-label="Region">${esc((D.regioni.find(r => r.id === o.region_id) || {}).name)}</td>
      <td data-label="Analitički prioritet" data-sort="${o.analytic_priority || ''}">${apBadge({ analitPrioritet: o.analytic_priority, analitProsek: o.analytic_score, analitBm: o.analytic_bm })}</td>
      <td class="num" data-label="Zahteva">${o.zahteva}</td><td class="num" data-label="Datih ljudi">${o.datihLjudi}</td><td class="num" data-label="Korisnika">${o.korisnika}</td>
      <td data-label="Status">${o.active ? '<span class="chip ok">aktivna</span>' : '<span class="chip">neaktivna</span>'}</td>
      <td class="actions r-actions">${iconBtn('edit', 'Izmeni opštinu', `data-act="muni-edit" data-id="${o.id}"`)}</td></tr>`).join('')}
    </tbody></table></div><div class="ft">Ime opštine se može menjati bez straha za mapu: veza sa mapom ide preko polja "Ime na mapi".</div></section>`;
}

// ---------- Dnevnik izmena ----------
const ACTION = {
  'novi-zahtev': 'Novi zahtev', 'dodata-mesta': 'Dodata mesta', 'izmenjen-zahtev': 'Izmenjen zahtev', 'odvojen-deo-zahteva': 'Odvojen deo zahteva',
  'smanjen-zahtev': 'Smanjen zahtev', 'dodata-osoba': 'Dodata osoba', 'izmena-osobe': 'Izmena osobe', 'povucena-osoba': 'Povučena osoba', kontakt: 'Kontakt',
  prijava: 'Prijava', aktivacija: 'Postavljena lozinka', 'nova-lozinka': 'Nova lozinka (link)', 'promena-lozinke': 'Promena lozinke', 'zahtev-lozinka': 'Zahtev za novu lozinku',
  'zahtev-pristup': 'Zahtev za pristup', 'izmena-zahteva-pristupa': 'Izmena zahteva za pristup', 'povucen-zahtev': 'Povučen zahtev za pristup', 'ponovni-zahtev': 'Ponovni zahtev za pristup',
  'odobren-pristup': 'Odobren pristup', 'odbijen-pristup': 'Odbijen pristup', 'dodat-korisnik': 'Dodat korisnik', 'izmenjen-korisnik': 'Izmenjen korisnik',
  'uklonjen-pristup': 'Uklonjen pristup', 'vracen-pristup': 'Vraćen pristup', 'link-lozinka': 'Link za lozinku', 'obrisan-zahtev-lozinka': 'Obrisan zahtev za lozinku', 'bootstrap-admin': 'Stalni admin',
  'region-dodat': 'Dodat region', 'region-izmenjen': 'Izmenjen region', 'opstina-dodata': 'Dodata opština', 'opstina-izmenjena': 'Izmenjena opština', 'izvoz-baze': 'Izvoz baze',
  'pravila-izmenjena': 'Izmenjena pravila', 'lista-izmenjena': 'Izmenjena lista vrednosti',
};

function details(json) {
  let d;
  try { d = JSON.parse(json || '{}'); } catch { return ''; }
  const parts = [];
  for (const k of ['osoba', 'ide', 'opstina', 'broj', 'otkazano', 'ime', 'razlog', 'name']) if (d[k] != null && d[k] !== '' && typeof d[k] !== 'object') parts.push(String(d[k]));
  if (d.novo && d.novo.uloga) parts.push('uloga: ' + d.novo.uloga);
  if (d.kontaktiran !== undefined) parts.push(d.kontaktiran ? 'kontaktiran' : 'nije kontaktiran');
  if (Array.isArray(d.novo)) parts.push(d.novo.join(', '));
  return parts.join(' · ');
}

function panelAudit() {
  return `<section class="card section" aria-labelledby="st-log"><div class="hd"><h3 id="st-log">Dnevnik izmena</h3><span class="muted small">poslednjih ${A.length}</span></div>
    <form class="filters" id="au-form"><input class="grow" type="search" id="au-q" value="${esc(AQ)}" placeholder="Pretraži: mejl, opština, akcija, ime osobe" aria-label="Pretraži dnevnik izmena"><button class="btn line" type="submit">Traži</button></form>
    ${A.length ? `<div class="tw"><table class="rtable"><thead><tr><th scope="col">Vreme</th><th scope="col">Ko</th><th scope="col">U ime opštine</th><th scope="col">Akcija</th><th scope="col">Detalji</th></tr></thead><tbody>
    ${A.map(x => `<tr><td class="muted" data-label="Vreme">${esc(fmtDate(x.at))}</td><td class="r-sub">${esc(x.actor_email)}</td><td class="${x.opstina ? '' : 'r-empty'}" data-label="U ime opštine">${esc(x.opstina || '')}</td>
      <td class="r-title">${esc(ACTION[x.action] || x.action)}<span class="sub">${esc(x.entity)}${x.entity_id ? ' ' + esc(x.entity_id) : ''}</span></td>
      <td class="wrap muted r-wide${details(x.details_json) ? '' : ' r-empty'}" data-label="Detalji">${esc(details(x.details_json))}</td></tr>`).join('')}
    </tbody></table></div>` : '<div class="empty">Nema izmena za tu pretragu.</div>'}
    <div class="ft">U dnevniku nikad nema JMBG-a, telefona ni adrese. Ceo dnevnik je i u punom izvozu baze.</div></section>`;
}

// ---------- Rezervna kopija ----------
function panelBackup() {
  return `<section class="card section" aria-labelledby="st-bk"><div class="hd"><h3 id="st-bk">Rezervna kopija</h3></div>
    <div class="bd">
      <div class="setting"><span class="setting-txt"><b>Pun izvoz baze (JSON)</b><small>Svi regioni, opštine, korisnici (bez lozinki), zahtevi, mesta i dnevnik izmena. Sadrži JMBG-ove i telefone: čuvaj ga bezbedno.</small></span>
        <button class="btn primary" data-act="backup">${icon('download')}Preuzmi</button></div>
      <div class="note-box"><b>Vraćanje baze na raniji trenutak</b> (poslednjih 30 dana) radi se sa računara komandom
        <code>npx wrangler d1 time-travel restore uvoz-izvoz-cbo --env production --timestamp=...</code>. Uputstvo je u README-u, odeljak 9.</div>
    </div></section>`;
}

// ---------- akcije i prozori ----------
async function reload() {
  [D, APP] = await Promise.all([get('/api/settings/list'), get('/api/settings/app')]);
  resetLists();
}

async function save(path, body, errEl) {
  busy(true);
  try {
    let r;
    try { r = await post(path, body); }
    catch (e) {
      // server trazi potvrdu za opstinu (ili region) sa podacima
      if (e.status === 409 && e.data && e.data.potvrda && confirm(e.message)) r = await post(path, { ...body, potvrda: true });
      else throw e;
    }
    closeModal();
    toast(r.msg);
    await reload();
    draw();
    refreshAll(); // spiskovi opstina i liste vrednosti u zaglavlju i formama
  } catch (e) { formError(errEl, e.message); } finally { busy(false); }
}

function regionModal(r) {
  openModal(r ? 'Izmeni region' : 'Dodaj region', r ? esc(r.name) : '', `<form id="rgForm" novalidate style="display:flex;flex-direction:column;gap:14px">
    <div class="f"><label for="rg-n">Naziv</label><input id="rg-n" maxlength="80" value="${esc(r ? r.name : '')}"></div>
    ${r ? `<label class="inline-check"><input type="checkbox" id="rg-a" ${r.active ? 'checked' : ''}> Aktivan</label>` : ''}
    <div id="m-err"></div><div class="actions-row"><button type="button" class="btn line" data-action="modal-close">Otkaži</button><button class="btn primary" type="submit">Sačuvaj</button></div></form>`);
  $('#rgForm').addEventListener('submit', e => {
    e.preventDefault();
    if (r) save('/api/settings/region-update', { id: r.id, name: $('#rg-n').value, active: $('#rg-a').checked }, $('#m-err'));
    else save('/api/settings/region-add', { name: $('#rg-n').value }, $('#m-err'));
  });
}

async function mapNames() {
  if (MAPNAMES) return MAPNAMES;
  try { MAPNAMES = (await (await fetch('/data/mapa.json')).json()).m.filter(m => m.r).map(m => m.n).sort((a, b) => a.localeCompare(b, 'sr')); }
  catch { MAPNAMES = []; }
  return MAPNAMES;
}

async function muniModal(o) {
  const names = await mapNames();
  const regs = D.regioni.map(r => `<option value="${r.id}" ${o && r.id === o.region_id ? 'selected' : ''}>${esc(r.name)}</option>`).join('');
  openModal(o ? 'Izmeni opštinu' : 'Dodaj opštinu', o ? esc(o.name) : 'Nova opština se odmah pojavljuje u svim spiskovima.', `<form id="muForm" novalidate style="display:flex;flex-direction:column;gap:14px">
    <div class="f"><label for="mu-n">Naziv</label><input id="mu-n" maxlength="80" value="${esc(o ? o.name : '')}"></div>
    <div class="f"><label for="mu-r">Region</label><select id="mu-r">${o ? '' : '<option value="">Izaberi region</option>'}${regs}</select></div>
    <div class="f"><label for="mu-m">Ime na mapi</label><input id="mu-m" list="mu-ml" maxlength="80" value="${esc(o ? (o.map_name || '') : '')}" placeholder="${o ? '' : 'isto kao naziv'}" aria-describedby="mu-mh">
      <datalist id="mu-ml">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <small id="mu-mh">Kojoj opštini na mapi odgovara. Prazno: opština se ne boji na mapi.</small></div>
    ${o ? `<div class="f"><label for="mu-ap">Analitički prioritet</label><select id="mu-ap"><option value="">Nije unet</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${o.analytic_priority === n ? 'selected' : ''}>${n}${n === 1 ? ' (najviši)' : n === 5 ? ' (najniži)' : ''}</option>`).join('')}</select></div>` : ''}
    ${o ? `<label class="inline-check"><input type="checkbox" id="mu-a" ${o.active ? 'checked' : ''}> Aktivna</label>` : ''}
    ${o && (o.zahteva || o.datihLjudi || o.korisnika) ? `<div class="note-box warn">Opština ima podatke: ${o.zahteva} zahteva, ${o.datihLjudi} datih ljudi, ${o.korisnika} korisnika. Premeštanje ili deaktivacija traže potvrdu.</div>` : ''}
    <div id="m-err"></div><div class="actions-row"><button type="button" class="btn line" data-action="modal-close">Otkaži</button><button class="btn primary" type="submit">Sačuvaj</button></div></form>`);
  $('#muForm').addEventListener('submit', e => {
    e.preventDefault();
    if (o) save('/api/settings/municipality-update', { id: o.id, name: $('#mu-n').value, regionId: +$('#mu-r').value, active: $('#mu-a').checked, mapName: $('#mu-m').value, analyticPriority: $('#mu-ap').value || null }, $('#m-err'));
    else save('/api/settings/municipality-add', { name: $('#mu-n').value, regionId: +$('#mu-r').value || null, mapName: $('#mu-m').value }, $('#m-err'));
  });
}

async function downloadBackup() {
  busy(true);
  try {
    const res = await fetch('/api/backup', { credentials: 'same-origin' });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Izvoz nije uspeo.');
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `uvoz-izvoz-kontrolora-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast('Rezervna kopija je preuzeta. Čuvaj je bezbedno: sadrži lične podatke.');
  } catch (e) { toast(e.message, true); } finally { busy(false); }
}

async function saveList(k) {
  const rows = L[k].map(x => ({ ...x, v: x.v.trim() })).filter(x => x.v);
  const preimenuj = {};
  for (const x of rows) if (x.orig && x.v !== x.orig) preimenuj[x.orig] = x.v;
  busy(true);
  try {
    const r = await post('/api/settings/list', { kljuc: k, vrednosti: rows.map(x => x.v), preimenuj });
    toast(r.msg);
    await reload();
    draw();
    refreshAll();
  } catch (e) { toast(e.message, true); } finally { busy(false); }
}

document.addEventListener('submit', async e => {
  if (e.target.id === 'au-form') {
    e.preventDefault();
    AQ = $('#au-q').value;
    busy(true);
    try { A = (await post('/api/settings/audit', { q: AQ })).stavke; draw(); } catch (x) { toast(x.message, true); } finally { busy(false); }
  }
  if (e.target.id === 'rulesForm') {
    e.preventDefault();
    const max = Number($('#pr-max').value);
    if (!Number.isInteger(max) || max < 1 || max > 1000) return formError($('#pr-err'), 'Najveći broj mesta mora biti ceo broj od 1 do 1000.');
    busy(true);
    try {
      const r = await post('/api/settings/rules', { prijemOtvoren: $('#pr-open').checked, koordinatorOdobrava: $('#pr-koord').checked, maxMesta: max });
      toast(r.msg);
      await reload();
      draw();
      refreshAll();
    } catch (x) { formError($('#pr-err'), x.message); } finally { busy(false); }
  }
});

// kucanje u listi vrednosti: bez ponovnog crtanja (da fokus ostane), samo se azurira oznaka preimenovanja
document.addEventListener('input', e => {
  const inp = e.target.closest && e.target.closest('input[data-list]');
  if (!inp || !L) return;
  const x = L[inp.dataset.list][+inp.dataset.i];
  x.v = inp.value;
  const use = inp.parentElement.querySelector('.vuse');
  if (use) use.textContent = (x.orig ? (x.n ? `u upotrebi: ${x.n}` : 'nije u upotrebi') : 'nova') + (x.orig && x.v.trim() && x.v.trim() !== x.orig ? ` · preimenuje se iz "${x.orig}"` : '');
});

export const actions = {
  'st-sub': el => { SUB = el.dataset.sub; draw(); },
  'region-add': () => regionModal(null),
  'region-edit': el => regionModal(D.regioni.find(r => r.id === +el.dataset.id)),
  'muni-add': () => muniModal(null),
  'muni-edit': el => muniModal(D.opstine.find(o => o.id === +el.dataset.id)),
  backup: downloadBackup,
  'ls-add': el => { L[el.dataset.k].push({ orig: null, v: '', n: 0 }); draw(); const ins = document.querySelectorAll(`input[data-list="${el.dataset.k}"]`); ins[ins.length - 1].focus(); },
  'ls-remove': el => {
    const k = el.dataset.k, x = L[k][+el.dataset.i];
    if (x.orig && x.n && !confirm(`Vrednost "${x.orig}" je u upotrebi (${x.n}). Ostaje u postojećim podacima, ali se više neće nuditi. Ukloniti je sa liste?`)) return;
    L[k].splice(+el.dataset.i, 1);
    draw();
  },
  'ls-undo': el => { L[el.dataset.k] = APP.liste[el.dataset.k].map(x => ({ orig: x.v, v: x.v, n: x.n })); draw(); },
  'ls-save': el => saveList(el.dataset.k),
};
