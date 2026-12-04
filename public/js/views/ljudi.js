// 3. Ljudi koje dajemo: svi ljudi koje daje opstina iz "Radim kao" (kao viewLjudi u Index.html), problematicni prvi.
import { esc, icon, iconBtn, plural, stateIcon } from '../ui.js';
import { S, canGiver, myOpName, probChips } from '../state.js';
import { renderTab } from '../app.js';
import { exportModal } from '../export.js';

export function render(main) {
  const op = S.actAs, name = myOpName();
  const rs = S.rows.filter(r => r.status === 'Popunjen' && r.dajeId === op)
    .sort((a, b) => (b._p.length - a._p.length) || (a.prezime + a.ime).localeCompare(b.prezime + b.ime, 'sr'));
  let h = `<div class="page-head"><div><div class="eyebrow">${icon('pin')}Opština ${esc(name)}</div><h1>Ljudi koje dajemo</h1>
      <p class="lead">Svi ljudi koje daje opština ${esc(name)}. Ovde se ispravljaju podaci ili se osoba povlači.</p></div>
    <div class="actions">${rs.length ? `<button class="btn line" data-act="export-given">${icon('download')}Izvezi</button>` : ''}<button class="btn primary" data-tab="otvoreni">${icon('plus')}Dodaj novu osobu</button></div></div>`;
  if (!rs.length) {
    main.innerHTML = h + `<div class="card empty">${icon('users')}<p><b>Opština ${esc(name)} još nije dala nijednog čoveka.</b></p><p class="muted">Otvori "Kome trebaju ljudi" i izaberi kome šaljete.</p></div>`;
    return;
  }
  const bad = rs.filter(r => r._p.length).length, kont = rs.filter(r => r.kontaktiran === 'Da').length;
  const k = (cls, ic, v, l) => `<div class="kpi ${cls}"><span class="kic">${icon(ic)}</span><div><div class="v">${v}</div><div class="l">${l}</div></div></div>`;
  h += `<section class="kpis" aria-label="Brojevi">${k('', 'users', rs.length, 'ukupno datih ljudi')}${k('green', 'shield-check', rs.length - bad, 'podaci u redu')}${k(kont === rs.length ? 'green' : 'amber', 'phone', kont + ' / ' + rs.length, 'kontaktirala ih je opština koja ih prima')}${k(bad ? 'red' : 'green', 'alert', bad, 'treba dopuniti ili ispraviti')}</section>`;
  h += `<section class="card section" aria-label="Spisak ljudi"><div class="tw"><table class="rtable"><thead><tr>
    <th scope="col">Ime i prezime</th><th scope="col">JMBG</th><th scope="col">Telefon</th><th scope="col">Funkcija</th><th scope="col">Obuka</th><th scope="col">Provera</th><th scope="col">Ide u</th><th scope="col" style="width:1%">Kontakt</th><th scope="col"><span class="sr-only">Akcije</span></th>
  </tr></thead><tbody>`;
  for (const r of rs) {
    const can = canGiver(r.dajeId);
    h += `<tr><td class="r-title">${esc(r.ime)} ${esc(r.prezime)}${r.napomenaDaje ? ' ' + stateIcon('note', `Vaša napomena za opštinu ${r.opstina}: ${r.napomenaDaje}`, 'warn') : ''}</td><td class="mono" data-label="JMBG">${r.jmbg ? esc(r.jmbg) : '<span class="no">nema</span>'}</td><td class="mono" data-label="Telefon">${esc(r.telefon) || '<span class="no">nema</span>'}</td>
      <td data-label="Funkcija">${esc(r.funkcija)}</td><td data-label="Obuka">${esc(r.obuka) || '<span class="no">nije uneto</span>'}</td><td class="r-wide">${probChips(r)}</td><td class="muted r-sub">ide u ${esc(r.opstina)}<span class="sub">${esc(r.region)}</span></td>
      <td data-label="Kontakt" class="r-status"><span class="cell-ic">${r.kontaktiran === 'Da'
        ? stateIcon('check-circle', `Opština ${r.opstina} je kontaktirala ovu osobu`, 'ok') + '<span class="st-txt">kontaktiran</span>'
        : stateIcon('clock', `Opština ${r.opstina} još nije kontaktirala ovu osobu`, 'mut') + '<span class="st-txt">čeka kontakt</span>'}${r.komentar
        ? stateIcon('comment', `Komentar opštine ${r.opstina}: ${r.komentar}`, 'warn') : ''}</span></td>
      <td class="actions r-actions">${can ? iconBtn('edit', 'Izmeni podatke', `data-act="edit-person" data-id="${esc(r.id)}"`) + iconBtn('undo', 'Povuci osobu', `data-act="release" data-id="${esc(r.id)}"`, 'danger-line') : ''}</td></tr>`;
  }
  main.innerHTML = h + `</tbody></table></div><div class="ft">${rs.length} ${plural(rs.length, 'osoba', 'osobe', 'osoba')}, oni sa problemom su na vrhu.</div></section>`;
}

export const actions = {
  'export-given': () => exportModal(S.rows.filter(r => r.status === 'Popunjen' && r.dajeId === S.actAs), 'daje ' + myOpName()),
  _refresh: renderTab,
};
