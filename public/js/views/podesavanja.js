// 6. Podesavanja (samo admin): regioni i opstine, dnevnik izmena (kao list Log) i pun izvoz baze (JSON) kao rezervna kopija.
// Ne mora biti lepo, mora biti bezbedno: server trazi potvrdu pre premestanja ili deaktivacije opstine sa podacima.
import { get, post } from '../api.js';
import { $, busy, closeModal, esc, fmtDate, formError, icon, openModal, toast } from '../ui.js';
import { refreshAll } from '../app.js';

let D = null, MAIN = null, Q = '', A = [], AQ = '';

export async function render(main) {
  MAIN = main;
  main.innerHTML = `<div class="page-head"><div><div class="eyebrow">${icon('settings')}Samo admin</div><h1>Podešavanja</h1><p class="lead">Regioni i opštine, i rezervna kopija cele baze.</p></div></div><div class="card empty">Učitavam…</div>`;
  try {
    D = await get('/api/settings/list');
    A = (await post('/api/settings/audit', { q: AQ })).stavke;
  } catch (e) { main.innerHTML = `<div class="alert err">${esc(e.message)}</div>`; return; }
  draw();
}

function draw() {
  const q = Q.trim().toLowerCase();
  let h = `<div class="page-head"><div><div class="eyebrow">${icon('settings')}Samo admin</div><h1>Podešavanja</h1><p class="lead">Regioni i opštine, i rezervna kopija cele baze.</p></div>
    <div class="actions"><button class="btn line" data-act="backup">${icon('download')}Pun izvoz baze (JSON)</button></div></div>
    <section class="card section" aria-labelledby="st-reg"><div class="hd"><h3 id="st-reg">Regioni</h3><span class="sp"></span><button class="btn primary sm" data-act="region-add">${icon('plus')}Dodaj region</button></div>
    <div class="tw"><table><thead><tr><th scope="col">Region</th><th scope="col" class="num">Opština</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Akcije</span></th></tr></thead><tbody>
    ${D.regioni.map(r => `<tr><td><b>${esc(r.name)}</b></td><td class="num">${D.opstine.filter(o => o.region_id === r.id && o.active).length}</td>
      <td>${r.active ? '<span class="chip ok">aktivan</span>' : '<span class="chip">neaktivan</span>'}</td>
      <td class="actions"><button class="btn line sm" data-act="region-edit" data-id="${r.id}">Izmeni</button></td></tr>`).join('')}
    </tbody></table></div></section>
    <section class="card section" aria-labelledby="st-op"><div class="hd"><h3 id="st-op">Opštine</h3><span class="muted small">${D.opstine.filter(o => o.active).length} aktivnih</span><span class="sp"></span><button class="btn primary sm" data-act="muni-add">${icon('plus')}Dodaj opštinu</button></div>
    <div class="filters"><input class="grow" type="search" id="st-q" value="${esc(Q)}" placeholder="Pretraži opštinu" aria-label="Pretraži opštinu"></div>
    <div class="tw"><table><thead><tr><th scope="col">Opština</th><th scope="col">Region</th><th scope="col" class="num">Zahteva</th><th scope="col" class="num">Datih ljudi</th><th scope="col" class="num">Korisnika</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Akcije</span></th></tr></thead><tbody>
    ${D.opstine.filter(o => !q || o.name.toLowerCase().includes(q)).map(o => `<tr>
      <td><b>${esc(o.name)}</b>${o.map_name && o.map_name !== o.name ? `<span class="sub">na mapi: ${esc(o.map_name)}</span>` : ''}${!o.map_name ? '<span class="sub">nije na mapi</span>' : ''}</td>
      <td>${esc((D.regioni.find(r => r.id === o.region_id) || {}).name)}</td>
      <td class="num">${o.zahteva}</td><td class="num">${o.datihLjudi}</td><td class="num">${o.korisnika}</td>
      <td>${o.active ? '<span class="chip ok">aktivna</span>' : '<span class="chip">neaktivna</span>'}</td>
      <td class="actions"><button class="btn line sm" data-act="muni-edit" data-id="${o.id}">Izmeni</button></td></tr>`).join('')}
    </tbody></table></div><div class="ft">Ime opštine se može menjati bez straha za mapu: veza sa mapom ide preko posebnog polja.</div></section>
    ${auditSection()}`;
  MAIN.innerHTML = h;
  const qi = $('#st-q');
  qi.addEventListener('input', () => { Q = qi.value; const pos = qi.selectionStart; draw(); const n = $('#st-q'); n.focus(); n.setSelectionRange(pos, pos); });
}

// ---------- dnevnik izmena ----------
const ACTION = {
  'novi-zahtev': 'Novi zahtev', 'dodata-mesta': 'Dodata mesta', 'izmenjen-zahtev': 'Izmenjen zahtev', 'odvojen-deo-zahteva': 'Odvojen deo zahteva',
  'smanjen-zahtev': 'Smanjen zahtev', 'dodata-osoba': 'Dodata osoba', 'izmena-osobe': 'Izmena osobe', 'povucena-osoba': 'Povučena osoba', kontakt: 'Kontakt',
  prijava: 'Prijava', aktivacija: 'Postavljena lozinka', 'nova-lozinka': 'Nova lozinka (link)', 'promena-lozinke': 'Promena lozinke', 'zahtev-lozinka': 'Zahtev za novu lozinku',
  'zahtev-pristup': 'Zahtev za pristup', 'izmena-zahteva-pristupa': 'Izmena zahteva za pristup', 'povucen-zahtev': 'Povučen zahtev za pristup', 'ponovni-zahtev': 'Ponovni zahtev za pristup',
  'odobren-pristup': 'Odobren pristup', 'odbijen-pristup': 'Odbijen pristup', 'dodat-korisnik': 'Dodat korisnik', 'izmenjen-korisnik': 'Izmenjen korisnik',
  'uklonjen-pristup': 'Uklonjen pristup', 'vracen-pristup': 'Vraćen pristup', 'link-lozinka': 'Link za lozinku', 'bootstrap-admin': 'Stalni admin',
  'region-dodat': 'Dodat region', 'region-izmenjen': 'Izmenjen region', 'opstina-dodata': 'Dodata opština', 'opstina-izmenjena': 'Izmenjena opština', 'izvoz-baze': 'Izvoz baze',
};

function details(json) {
  let d;
  try { d = JSON.parse(json || '{}'); } catch { return ''; }
  const parts = [];
  for (const k of ['osoba', 'ide', 'opstina', 'broj', 'otkazano', 'ime', 'razlog', 'name']) if (d[k] != null && d[k] !== '') parts.push(String(d[k]));
  if (d.novo && d.novo.uloga) parts.push('uloga: ' + d.novo.uloga);
  if (d.kontaktiran !== undefined) parts.push(d.kontaktiran ? 'kontaktiran' : 'nije kontaktiran');
  return parts.join(' · ');
}

function auditSection() {
  return `<section class="card section" aria-labelledby="st-log"><div class="hd"><h3 id="st-log">Dnevnik izmena</h3><span class="muted small">poslednjih ${A.length}</span></div>
    <form class="filters" id="au-form"><input class="grow" type="search" id="au-q" value="${esc(AQ)}" placeholder="Pretraži: mejl, opština, akcija, ime osobe" aria-label="Pretraži dnevnik izmena"><button class="btn line" type="submit">Traži</button></form>
    ${A.length ? `<div class="tw"><table class="rtable"><thead><tr><th scope="col">Vreme</th><th scope="col">Ko</th><th scope="col">U ime opštine</th><th scope="col">Akcija</th><th scope="col">Detalji</th></tr></thead><tbody>
    ${A.map(x => `<tr><td class="muted" data-label="Vreme">${esc(fmtDate(x.at))}</td><td class="r-sub">${esc(x.actor_email)}</td><td data-label="U ime opštine">${esc(x.opstina || '')}</td>
      <td class="r-title">${esc(ACTION[x.action] || x.action)}<span class="sub">${esc(x.entity)}${x.entity_id ? ' ' + esc(x.entity_id) : ''}</span></td>
      <td class="wrap muted r-wide${details(x.details_json) ? '' : ' r-empty'}" data-label="Detalji">${esc(details(x.details_json))}</td></tr>`).join('')}
    </tbody></table></div>` : '<div class="empty">Nema izmena za tu pretragu.</div>'}
    <div class="ft">U dnevniku nikad nema JMBG-a, telefona ni adrese. Ceo dnevnik je i u punom izvozu baze.</div></section>`;
}

document.addEventListener('submit', async e => {
  if (e.target.id !== 'au-form') return;
  e.preventDefault();
  AQ = $('#au-q').value;
  busy(true);
  try { A = (await post('/api/settings/audit', { q: AQ })).stavke; draw(); } catch (x) { toast(x.message, true); } finally { busy(false); }
});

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
    D = await get('/api/settings/list');
    draw();
    refreshAll(); // spiskovi opstina u zaglavlju i formama
  } catch (e) { formError(errEl, e.message); } finally { busy(false); }
}

function regionModal(r) {
  openModal(r ? 'Izmeni region' : 'Dodaj region', r ? esc(r.name) : '', `<form id="rgForm" novalidate>
    <div class="f"><label for="rg-n">Naziv</label><input id="rg-n" maxlength="80" value="${esc(r ? r.name : '')}"></div>
    ${r ? `<label class="inline-check"><input type="checkbox" id="rg-a" ${r.active ? 'checked' : ''}> Aktivan</label>` : ''}
    <div id="m-err"></div><div class="actions-row"><button type="button" class="btn line" data-action="modal-close">Otkaži</button><button class="btn primary" type="submit">Sačuvaj</button></div></form>`);
  $('#rgForm').addEventListener('submit', e => {
    e.preventDefault();
    if (r) save('/api/settings/region-update', { id: r.id, name: $('#rg-n').value, active: $('#rg-a').checked }, $('#m-err'));
    else save('/api/settings/region-add', { name: $('#rg-n').value }, $('#m-err'));
  });
}

function muniModal(o) {
  const regs = D.regioni.map(r => `<option value="${r.id}" ${o && r.id === o.region_id ? 'selected' : ''}>${esc(r.name)}</option>`).join('');
  openModal(o ? 'Izmeni opštinu' : 'Dodaj opštinu', o ? esc(o.name) : 'Nova opština se odmah pojavljuje u svim spiskovima.', `<form id="muForm" novalidate>
    <div class="f"><label for="mu-n">Naziv</label><input id="mu-n" maxlength="80" value="${esc(o ? o.name : '')}"></div>
    <div class="f"><label for="mu-r">Region</label><select id="mu-r">${o ? '' : '<option value="">Izaberi region</option>'}${regs}</select></div>
    ${o ? `<label class="inline-check"><input type="checkbox" id="mu-a" ${o.active ? 'checked' : ''}> Aktivna</label>` : ''}
    ${o && (o.zahteva || o.datihLjudi || o.korisnika) ? `<div class="note-box warn">Opština ima podatke: ${o.zahteva} zahteva, ${o.datihLjudi} datih ljudi, ${o.korisnika} korisnika. Premeštanje ili deaktivacija traže potvrdu.</div>` : ''}
    <div id="m-err"></div><div class="actions-row"><button type="button" class="btn line" data-action="modal-close">Otkaži</button><button class="btn primary" type="submit">Sačuvaj</button></div></form>`);
  $('#muForm').addEventListener('submit', e => {
    e.preventDefault();
    if (o) save('/api/settings/municipality-update', { id: o.id, name: $('#mu-n').value, regionId: +$('#mu-r').value, active: $('#mu-a').checked }, $('#m-err'));
    else save('/api/settings/municipality-add', { name: $('#mu-n').value, regionId: +$('#mu-r').value || null }, $('#m-err'));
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

export const actions = {
  'region-add': () => regionModal(null),
  'region-edit': el => regionModal(D.regioni.find(r => r.id === +el.dataset.id)),
  'muni-add': () => muniModal(null),
  'muni-edit': el => muniModal(D.opstine.find(o => o.id === +el.dataset.id)),
  backup: downloadBackup,
};
