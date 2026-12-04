// Prozor za osobu: dodavanje na prvo slobodno mesto (opstina koja daje) i izmena; povlacenje osobe.
// Provere uzivo kao u Index.html (hintJmbg, hintTel), isti kod kao na serveru.
import { $, esc, formError, icon, openModal } from './ui.js';
import { CONFIG, S, groups, myOpName } from './state.js';
import { checkJmbg, emailOk, normPhone, phoneOk } from '../shared/validators.js';
import { MAX } from '../shared/config.js';
import { act } from './app.js';

const opts = (list, sel, empty) => `<option value="">${esc(empty)}</option>` + list.map(v => `<option ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');
const v = id => ($('#' + id) || {}).value || '';
const KEYS = ['ime', 'prezime', 'jmbg', 'telefon', 'mejl', 'mesto', 'adresa', 'obuka', 'smestaj', 'prevoz', 'napomena'];

function personModal(id, grupa) {
  const r = id ? S.rows.find(x => x.id === id) : {};
  const g = grupa ? groups(x => x.grupa === grupa)[0] : null;
  const title = id ? 'Izmena podataka' : 'Dodaj osobu';
  const sub = id ? `${esc(r.funkcija)} za opštinu ${esc(r.opstina)} · daje ${esc(r.daje)}`
    : `${esc(g.funkcija)} za opštinu <b style="color:#fff">${esc(g.opstina)}</b> · šalje opština ${esc(myOpName())}`;
  openModal(title, sub, `<form id="pForm" novalidate><div class="grid2">
      <div class="f"><label for="p-ime">Ime <span class="req" aria-hidden="true">*</span></label><input id="p-ime" value="${esc(r.ime)}" maxlength="200" autocomplete="off" required></div>
      <div class="f"><label for="p-prezime">Prezime <span class="req" aria-hidden="true">*</span></label><input id="p-prezime" value="${esc(r.prezime)}" maxlength="200" autocomplete="off" required></div>
      <div class="f"><label for="p-jmbg">JMBG</label><input id="p-jmbg" class="mono" inputmode="numeric" maxlength="17" value="${esc(r.jmbg)}" autocomplete="off" aria-describedby="h-jmbg"><span class="hint" id="h-jmbg" aria-live="polite"></span></div>
      <div class="f"><label for="p-telefon">Telefon <span class="req" aria-hidden="true">*</span></label><input id="p-telefon" inputmode="tel" required value="${esc(r.telefon)}" placeholder="06x xxx xxxx" autocomplete="off" aria-describedby="h-tel"><span class="hint" id="h-tel" aria-live="polite"></span></div>
      <div class="f full"><label for="p-mejl">Mejl</label><input id="p-mejl" type="email" value="${esc(r.mejl)}" maxlength="200" autocomplete="off"></div>
      <div class="f"><label for="p-mesto">Mesto prebivališta</label><input id="p-mesto" value="${esc(r.mesto)}" maxlength="200"></div>
      <div class="f"><label for="p-adresa">Adresa prebivališta</label><input id="p-adresa" value="${esc(r.adresa)}" maxlength="200"></div>
      <div class="f"><label for="p-obuka">Nivo obuke</label><select id="p-obuka">${opts(CONFIG.obuka, r.obuka, 'Nije uneto')}</select></div>
      <div class="f"><label for="p-smestaj">Lični smeštaj</label><select id="p-smestaj">${opts(CONFIG.daNe, r.smestaj, 'Nije uneto')}</select></div>
      <div class="f"><label for="p-prevoz">Lični prevoz</label><select id="p-prevoz">${opts(CONFIG.daNe, r.prevoz, 'Nije uneto')}</select></div>
      <div class="f full"><label for="p-napomena">Napomena za opštinu koja će zvati (nije obavezno)</label><textarea id="p-napomena" rows="2" maxlength="${MAX.napomenaOsobe}" placeholder="npr. zvati posle 17h, ima iskustva kao predsednik BO">${esc(r.napomenaDaje || '')}</textarea></div>
    </div>
    <div id="m-err" style="margin-top:12px"></div>
    <div class="actions-row"><button type="button" class="btn line" data-action="modal-close">Otkaži</button><button class="btn primary" type="submit">${id ? 'Sačuvaj' : icon('plus') + 'Dodaj'}</button></div></form>`, { wide: true });
  hintJmbg(id || '');
  hintTel();
  $('#p-jmbg').addEventListener('input', () => hintJmbg(id || ''));
  $('#p-telefon').addEventListener('input', hintTel);
  $('#p-ime').focus();
  $('#pForm').addEventListener('submit', e => {
    e.preventDefault();
    const p = {};
    KEYS.forEach(k => { p[k] = v('p-' + k); });
    const err = $('#m-err');
    if (!p.ime.trim() || !p.prezime.trim()) return formError(err, 'Ime i prezime su obavezni.');
    if (!p.telefon.trim()) { $('#p-telefon').focus(); return formError(err, 'Telefon je obavezan.'); }
    if (p.jmbg) { const c = checkJmbg(p.jmbg); if (!c.ok) return formError(err, 'JMBG: ' + c.msg); }
    if (p.mejl && !emailOk(p.mejl)) return formError(err, 'Mejl adresa nije ispravna.');
    if (id) act('/api/slots/update-person', { id, osoba: p }, err);
    else act('/api/slots/fill', { requestId: grupa, osoba: p }, err);
  });
}

function hintJmbg(id) {
  const val = v('p-jmbg'), el = $('#h-jmbg');
  if (!val) { el.className = 'hint warn'; el.textContent = 'Može i kasnije, ali bez JMBG-a unos nije kompletan'; return; }
  const c = checkJmbg(val);
  if (!c.ok) { el.className = 'hint bad'; el.textContent = c.msg; return; }
  const dup = S.rows.find(r => r.status !== 'Otkazan' && r.jmbg === c.value && r.id !== id);
  if (dup) { el.className = 'hint bad'; el.textContent = `Već uneto: ${dup.ime} ${dup.prezime} (ide u ${dup.opstina})`; return; }
  el.className = 'hint ok'; el.textContent = `✓ Ispravan, rođen ${c.born} (${c.age} god.)`;
}

function hintTel() {
  const val = v('p-telefon'), el = $('#h-tel');
  if (!val) { el.className = 'hint warn'; el.textContent = 'Telefon je obavezan'; return; }
  if (phoneOk(val)) { el.className = 'hint ok'; el.textContent = '✓ ' + normPhone(val); }
  else { el.className = 'hint warn'; el.textContent = 'Neobičan format, proveri broj'; }
}

function release(el) {
  const r = S.rows.find(x => x.id === el.dataset.id);
  openModal('Povući osobu?', `${esc(r.ime)} ${esc(r.prezime)} se uklanja iz zahteva opštine ${esc(r.opstina)}, a mesto se ponovo otvara za druge.`,
    `<p class="muted" style="margin:0">Podaci o osobi se brišu iz ovog mesta. Kontakt i komentar ciljane opštine se poništavaju.</p><div id="m-err"></div>
    <div class="actions-row"><button type="button" class="btn line" data-action="modal-close">Nazad</button><button class="btn danger" data-act="release-confirm" data-id="${esc(r.id)}">${icon('undo')}Povuci</button></div>`);
}

export const actions = {
  'add-person': el => personModal(null, el.dataset.g),
  'edit-person': el => personModal(el.dataset.id),
  release,
  'release-confirm': el => act('/api/slots/release', { id: el.dataset.id }, $('#m-err')),
};
