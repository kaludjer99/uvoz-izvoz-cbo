// 2. Kome trebaju ljudi: zahtevi drugih opstina sa slobodnim mestima (kao viewOtvoreni u Index.html).
import { esc, icon, plural } from '../ui.js';
import { CONFIG, PRI, PRI_CHIP, S, groups, inRegion, regionOptions, apBadge } from '../state.js';
import { renderTab } from '../app.js';
import { drawMap, mapBlock, resetMapView } from '../map.js';

const opts = (list, sel, empty) => `<option value="">${esc(empty)}</option>` + list.map(v => `<option value="${esc(v.id ?? v)}" ${String(v.id ?? v) === String(sel) ? 'selected' : ''}>${esc(v.name ?? v)}</option>`).join('');

export function render(main) {
  const op = S.actAs, f = S.f, q = f.q.trim().toLowerCase();
  const all = groups(g => g.otvoreno > 0 && g.opstinaId !== op);
  const gs = all.filter(g => inRegion(g) && (!f.op || g.opstina === f.op)
      && (!f.funkcija || g.funkcija === f.funkcija) && (!f.prioritet || g.prioritet === f.prioritet)
      && (!q || (g.opstina + ' ' + g.napomena).toLowerCase().includes(q)))
    .sort((a, b) => (PRI[a.prioritet] - PRI[b.prioritet]) || (b.otvoreno - a.otvoreno));
  const sum = gs.reduce((a, g) => a + g.otvoreno, 0);
  let h = `<div class="page-head"><div><div class="eyebrow">${icon('users')}Šalje opština ${esc((S.me.radimKao.find(o => o.id === op) || {}).name || '')}</div>
    <h1>Kome trebaju ljudi</h1><p class="lead">Izaberi opštinu na mapi ili u listi i dodaj čoveka kog vaša opština šalje. Ko prvi upiše, njegovo je mesto.</p></div></div>`;
  if (!all.length) return (main.innerHTML = h + `<div class="card empty">${icon('check')}<p><b>Trenutno nema otvorenih zahteva drugih opština.</b></p></div>`);
  let list = `<section class="card section" aria-label="Spisak zahteva sa slobodnim mestima"><div class="filters">
      ${f.op ? `<span class="chip sel">${esc(f.op)}<button data-act="clear-op" aria-label="Poništi izbor opštine ${esc(f.op)}">×</button></span>` : ''}
      <select data-change="set-region" aria-label="Region">${regionOptions()}</select>
      <select data-change="set-filter" data-k="funkcija" aria-label="Funkcija">${opts(CONFIG.funkcije, f.funkcija, 'Sve funkcije')}</select>
      <select data-change="set-filter" data-k="prioritet" aria-label="Prioritet">${opts(CONFIG.prioriteti, f.prioritet, 'Svi prioriteti')}</select>
      <input class="grow" type="search" data-change="set-filter" data-k="q" value="${esc(f.q)}" placeholder="Traži opštinu ili napomenu" aria-label="Traži opštinu ili napomenu">
    </div>`;
  if (!gs.length) list += `<div class="empty">Nema zahteva za izabrane filtere.</div>`;
  else {
    list += `<div class="ft" style="border-top:0">${gs.length} ${plural(gs.length, 'zahtev', 'zahteva', 'zahteva')}, ukupno <b class="red-num">${sum}</b> ${plural(sum, 'slobodno mesto', 'slobodna mesta', 'slobodnih mesta')}.</div>
      <div class="tw"><table class="rtable"><thead><tr><th scope="col">Opština</th><th scope="col">Funkcija</th><th scope="col">Prioritet</th><th scope="col" title="Analitički prioritet opštine (PRIORITIZACIJA 2026): 1 najviši, 5 najniži">Analitički prioritet</th><th scope="col">Napomena</th><th scope="col" class="num">Fali</th><th scope="col"><span class="sr-only">Akcija</span></th></tr></thead><tbody>`;
    for (const g of gs) {
      list += `<tr class="${f.op === g.opstina ? 'hl' : ''}">
        <td class="r-title"><b>${esc(g.opstina)}</b><span class="sub">${esc(g.region)}${g.glasanje ? ' · ' + esc(g.glasanje) : ''}</span></td>
        <td data-label="Funkcija">${esc(g.funkcija)}</td><td data-label="Prioritet"><span class="chip ${PRI_CHIP[g.prioritet] || ''}"><span class="dot"></span>${esc(g.prioritet)}</span></td>
        <td data-label="Analitički prioritet" data-sort="${+g.analitPrioritet || ''}">${apBadge(g)}</td>
        <td class="wrap muted r-wide${g.napomena ? '' : ' r-empty'}" data-label="Napomena">${esc(g.napomena)}</td>
        <td class="num" data-label="Fali"><span class="big-num red-num">${g.otvoreno}</span> <span class="muted">/ ${g.trazeno}</span></td>
        <td class="actions r-actions"><button class="btn primary sm" data-act="add-person" data-g="${esc(g.grupa)}">${icon('plus')}Dodaj osobu</button></td></tr>`;
    }
    list += '</tbody></table></div>';
  }
  list += '</section>';
  main.innerHTML = h + `<div class="split"><div class="sticky">${mapBlock('map-ot', 'Gde se traže ljudi')}</div><div>${list}</div></div>`;
  drawMap('map-ot', n => { S.f.op = S.f.op === n ? '' : n; renderTab(); }, n => S.f.op === n);
}

let qTimer = null;
export const actions = {
  'clear-op': () => { S.f.op = ''; renderTab(); },
  'set-region': el => { S.region = el.value; S.f.op = ''; resetMapView(); renderTab(); },
  'set-filter': el => {
    const apply = () => { S.f[el.dataset.k] = el.value; renderTab(); };
    if (el.dataset.k === 'q') { clearTimeout(qTimer); qTimer = setTimeout(apply, 50); } else apply();
  },
  'pick-op': el => { S.f.op = S.f.op === el.dataset.op ? '' : el.dataset.op; renderTab(); },
};
