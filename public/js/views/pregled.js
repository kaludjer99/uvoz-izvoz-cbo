// 4. Pregled i mapa: brojevi, greske koje treba ispraviti i tabela po opstinama (kao viewPregled u Index.html).
// Izvoz: admin sve ili region; koordinator svoja nadleznost.
import { esc, icon } from '../ui.js';
import { S, groups, kontaktLabel, pctBar, probChips, PRI_CHIP } from '../state.js';
import { renderTab } from '../app.js';
import { exportModal } from '../export.js';
import { mapBlock } from '../map.js';

export function render(main) {
  const gs = groups();
  const inRegion = x => !S.region || String(x.regionId) === String(S.region);
  const byOp = {};
  for (const g of gs) {
    const o = byOp[g.opstina] || (byOp[g.opstina] = { opstina: g.opstina, region: g.region, regionId: g.regionId, t: 0, p: 0, k: 0, c: 0, groups: [] });
    o.t += g.trazeno; o.p += g.popunjeno; o.k += g.kompletno; o.c += g.kontaktirano; o.groups.push(g);
  }
  const list = Object.values(byOp).filter(inRegion).sort((a, b) => (b.t - b.p) - (a.t - a.p) || a.opstina.localeCompare(b.opstina, 'sr'));
  const tot = list.reduce((a, o) => (a.t += o.t, a.p += o.p, a.k += o.k, a.c += o.c, a), { t: 0, p: 0, k: 0, c: 0 });
  const probs = S.rows.filter(r => r.status === 'Popunjen' && r._p.some(p => p[1] === 'bad') && inRegion(r));
  const regName = S.region ? (S.me.opstine.find(r => String(r.id) === String(S.region)) || {}).name : '';
  const isAdmin = S.me.uloga === 'admin', isKoord = S.me.uloga === 'coordinator';

  let h = `<div class="page-head"><div><div class="eyebrow">${icon('map')}${regName ? 'Region ' + esc(regName) : 'Cela mreža'}</div><h1>Pregled</h1>
      <p class="lead">Klikni opštinu u tabeli da vidiš ko je dodeljen.</p></div>
    <div class="actions">
      <label class="sr-only" for="pr-reg">Region</label><select id="pr-reg" data-change="set-region" style="width:auto">${'<option value="">Svi regioni</option>' + S.me.opstine.map(r => `<option value="${r.id}" ${String(r.id) === String(S.region) ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
      ${isAdmin ? `<button class="btn line" data-act="export-all">${icon('download')}Izvezi ${S.region ? 'region' : 'sve'}</button>` : ''}
      ${isKoord ? `<button class="btn line" data-act="export-scope">${icon('download')}Izvezi nadležnost</button>` : ''}
    </div></div>`;
  const k = (cls, v, l) => `<div class="kpi ${cls}"><div><div class="v">${v}</div><div class="l">${l}</div></div></div>`;
  h += `<section class="kpis" aria-label="Brojevi">${k('', tot.t, 'traženo')}${k('', tot.p, 'popunjeno')}${k('red', tot.t - tot.p, 'još fali')}${k('green', tot.k, 'kompletno i ispravno')}${k('amber', tot.c, 'kontaktirano')}</section>`;

  let right = '';
  if (probs.length) {
    right += `<section class="card section" aria-labelledby="pr-err"><div class="hd"><h3 id="pr-err" style="color:var(--red-ink)">${icon('alert')}Greške koje treba ispraviti (${probs.length})</h3></div>
      <div class="tw"><table><thead><tr><th scope="col">Osoba</th><th scope="col">Problem</th><th scope="col">Ispravlja</th><th scope="col">Ide u</th></tr></thead><tbody>
      ${probs.map(r => `<tr><td>${esc(r.ime)} ${esc(r.prezime)}<span class="sub mono">${esc(r.jmbg)}</span></td><td>${probChips(r)}</td><td><b>${esc(r.daje)}</b></td><td>${esc(r.opstina)}</td></tr>`).join('')}
      </tbody></table></div></section>`;
  }
  if (!list.length) right += `<div class="card empty">Još nema zahteva${S.region ? ' u ovom regionu' : ''}.</div>`;
  else {
    right += `<section class="card section" aria-label="Po opštinama"><div class="tw"><table><thead><tr><th scope="col">Opština</th><th scope="col" class="num">Traženo</th><th scope="col" class="num">Popunj.</th><th scope="col" class="num">Fali</th><th scope="col" class="num">Kompl.</th><th scope="col">Napredak</th></tr></thead><tbody>`;
    for (const o of list) {
      const open = S.pregledOpen[o.opstina];
      right += `<tr class="click${open ? ' hl' : ''}" data-act="toggle-op" data-op="${esc(o.opstina)}" tabindex="0" aria-expanded="${!!open}">
        <td><b>${open ? '▾' : '▸'} ${esc(o.opstina)}</b><span class="sub">${esc(o.region)}</span></td>
        <td class="num">${o.t}</td><td class="num">${o.p}</td><td class="num">${o.t - o.p ? `<span class="big-num red-num">${o.t - o.p}</span>` : '<span class="chip ok">0</span>'}</td>
        <td class="num">${o.k}</td><td>${pctBar(o.k, o.p, o.t, 'prog-sm')}</td></tr>`;
      if (open) {
        for (const g of o.groups) {
          const filled = g.rows.filter(r => r.status === 'Popunjen');
          right += `<tr><td colspan="6" style="background:var(--surface-2);white-space:normal;padding:12px 18px">
            <span class="chip violet">${esc(g.funkcija)}</span> <span class="chip ${PRI_CHIP[g.prioritet] || ''}">${esc(g.prioritet)}</span> <span class="muted small">${g.popunjeno}/${g.trazeno} popunjeno</span>
            ${filled.length ? '<div style="margin-top:8px;display:flex;flex-direction:column;gap:4px">' + filled.map(r => `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>${esc(r.ime)} ${esc(r.prezime)}</b>
              <span class="muted">daje ${esc(r.daje)}${r.telefon ? ' · ' + esc(r.telefon) : ''}</span> ${probChips(r)} ${r.kontaktiran === 'Da' ? `<span class="chip ok">${esc(kontaktLabel(r).toLowerCase())}</span>` : ''}</div>`).join('') + '</div>' : '<div class="muted" style="margin-top:6px">Još niko nije dodeljen.</div>'}
          </td></tr>`;
        }
      }
    }
    right += '</tbody></table></div></section>';
  }
  main.innerHTML = h + `<div class="split"><div class="sticky">${mapBlock('map-pr', 'Mapa')}</div><div style="display:flex;flex-direction:column;gap:20px">${right}</div></div>`;
}

/** Opstine iz nadleznosti koordinatora (za izvoz). */
function scopeNames() {
  const n = S.me.nadleznost;
  if (!n) return new Set();
  const rIds = new Set(n.regioni.map(r => r.id));
  const s = new Set(n.opstine.map(o => o.name));
  S.me.opstine.forEach(r => { if (rIds.has(r.id)) r.opstine.forEach(o => s.add(o.name)); });
  return s;
}

export const actions = {
  'toggle-op': el => { const n = el.dataset.op; S.pregledOpen[n] = !S.pregledOpen[n]; renderTab(); },
  'export-all': () => {
    const reg = S.region ? (S.me.opstine.find(r => String(r.id) === String(S.region)) || {}).name : '';
    exportModal(S.rows.filter(r => !S.region || String(r.regionId) === String(S.region)), reg ? 'region ' + reg : 'cela mreža');
  },
  'export-scope': () => { const s = scopeNames(); exportModal(S.rows.filter(r => s.has(r.opstina)), 'nadležnost'); },
};

// Enter na redu opstine radi isto kao klik (rad tastaturom)
document.addEventListener('keydown', e => {
  const tr = e.target.closest && e.target.closest('tr[data-act="toggle-op"]');
  if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tr.click(); }
});
