// Stablo nadleznosti koordinatora: region (roditelj) i njegove opstine, sa stiklama i pretragom.
// Stikla na regionu = ceo region (cuva se kao region). Opstine pokrivene regionom su stiklirane i zakljucane.
// Nekoliko opstina regiona = region u stanju "delimicno". Sve opstine rucno = ponuda da se sacuva kao ceo region.
import { esc, icon, plural } from './ui.js';

export class ScopeTree {
  /**
   * @param {HTMLElement} root
   * @param {Array<{id:number,name:string,opstine:Array<{id:number,name:string}>}>} regions
   * @param {{regions:number[], municipalities:number[]}} initial
   */
  constructor(root, regions, initial = { regions: [], municipalities: [] }) {
    this.root = root;
    this.regions = regions;
    this.selR = new Set(initial.regions || []);
    this.selM = new Set(initial.municipalities || []);
    this.open = new Set([...this.selM].map(m => this.regionOf(m)).filter(Boolean));
    this.q = '';
    this.root.classList.add('scope-tree');
    this.root.innerHTML = `<div class="picker-search">${icon('search')}<input type="search" placeholder="Pretraži opštine" aria-label="Pretraži opštine u nadležnosti"></div>
      <div class="st-list" role="tree" aria-label="Nadležnost: regioni i opštine"></div>
      <div class="st-offer" hidden></div>
      <div class="st-sum" aria-live="polite"></div>`;
    this.root.querySelector('input[type=search]').addEventListener('input', e => { this.q = e.target.value; this.render(); });
    this.root.addEventListener('change', e => this.onChange(e));
    this.root.addEventListener('click', e => this.onClick(e));
    this.render();
  }

  regionOf(mid) { return (this.regions.find(r => r.opstine.some(o => o.id === mid)) || {}).id; }

  /** Vrednost za server: { regions, municipalities } (opstine pokrivene regionom se ne salju). */
  value() {
    const munis = [...this.selM].filter(m => !this.selR.has(this.regionOf(m)));
    return { regions: [...this.selR], municipalities: munis };
  }

  isEmpty() { const v = this.value(); return !v.regions.length && !v.municipalities.length; }

  onChange(e) {
    const t = e.target;
    if (t.dataset.region) {
      const id = +t.dataset.region;
      if (t.checked) {
        this.selR.add(id);
        // pojedinacne opstine tog regiona vise ne treba cuvati posebno
        this.regions.find(r => r.id === id).opstine.forEach(o => this.selM.delete(o.id));
      } else this.selR.delete(id);
      this.render();
    } else if (t.dataset.muni) {
      const id = +t.dataset.muni;
      t.checked ? this.selM.add(id) : this.selM.delete(id);
      this.render();
    }
  }

  onClick(e) {
    const tog = e.target.closest('[data-toggle]');
    if (tog) {
      const id = +tog.dataset.toggle;
      this.open.has(id) ? this.open.delete(id) : this.open.add(id);
      this.render();
      return;
    }
    const whole = e.target.closest('[data-whole]');
    if (whole) {
      const id = +whole.dataset.whole;
      this.selR.add(id);
      this.regions.find(r => r.id === id).opstine.forEach(o => this.selM.delete(o.id));
      this.render();
    }
  }

  render() {
    const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj');
    const q = norm(this.q.trim());
    const list = this.root.querySelector('.st-list');
    let h = '';
    const fullManual = [];
    for (const r of this.regions) {
      const whole = this.selR.has(r.id);
      const picked = r.opstine.filter(o => this.selM.has(o.id)).length;
      if (!whole && picked === r.opstine.length && picked > 0) fullManual.push(r);
      const matches = q ? r.opstine.filter(o => norm(o.name).includes(q)) : r.opstine;
      if (q && !matches.length && !norm(r.name).includes(q)) continue;
      const isOpen = q ? true : this.open.has(r.id);
      const count = whole ? r.opstine.length : picked;
      h += `<div class="st-region" role="treeitem" aria-expanded="${isOpen}">
        <div class="st-row">
          <button type="button" class="st-tog${isOpen ? ' open' : ''}" data-toggle="${r.id}" aria-label="${isOpen ? 'Zatvori' : 'Otvori'} region ${esc(r.name)}">${icon('chevron')}</button>
          <label class="st-check"><input type="checkbox" data-region="${r.id}" ${whole ? 'checked' : ''} data-partial="${!whole && picked > 0 ? 1 : 0}">
            <b>${esc(r.name)}</b> <span class="muted small">${whole ? 'ceo region' : picked ? `${picked} od ${r.opstine.length}` : r.opstine.length + ' ' + plural(r.opstine.length, 'opština', 'opštine', 'opština')}</span></label>
          ${count ? `<span class="st-count">${count}</span>` : ''}
        </div>`;
      if (isOpen) {
        h += '<div class="st-munis" role="group">' + (q ? matches : r.opstine).map(o => `<label class="st-check${whole ? ' locked' : ''}">
            <input type="checkbox" data-muni="${o.id}" ${whole || this.selM.has(o.id) ? 'checked' : ''} ${whole ? 'disabled title="Pokriva je ceo region"' : ''}> ${esc(o.name)}</label>`).join('') + '</div>';
      }
      h += '</div>';
    }
    list.innerHTML = h || '<p class="muted small">Nema opštine za tu pretragu.</p>';
    list.querySelectorAll('input[data-partial="1"]').forEach(i => { i.indeterminate = true; });

    const offer = this.root.querySelector('.st-offer');
    offer.hidden = !fullManual.length;
    offer.innerHTML = fullManual.map(r => `<div>Štiklirane su sve opštine regiona <b>${esc(r.name)}</b>.
      <button type="button" class="btn line sm" data-whole="${r.id}">Sačuvaj kao ceo region</button>
      <span class="muted small">(nove opštine tog regiona se tada dodaju same)</span></div>`).join('');

    this.root.querySelector('.st-sum').innerHTML = summaryHtml(this.regions, this.value());
  }
}

/** "Nadležnost: Istok (22 opštine), Zapad (31), Zemun, Pančevo · ukupno 55 opština" */
export function scopeSummary(regions, v) {
  if (!v) return '';
  const parts = [], munis = [];
  let total = 0;
  (v.regions || []).forEach((id, i) => {
    const r = regions.find(x => x.id === id);
    if (!r) return;
    total += r.opstine.length;
    parts.push(`${r.name} (${r.opstine.length}${i === 0 ? ' ' + plural(r.opstine.length, 'opština', 'opštine', 'opština') : ''})`);
  });
  (v.municipalities || []).forEach(id => {
    for (const r of regions) { const o = r.opstine.find(x => x.id === id); if (o) { munis.push(o.name); total++; } }
  });
  if (!parts.length && !munis.length) return '';
  return { text: [...parts, ...munis].join(', '), total, regions: parts.length, munis };
}

function summaryHtml(regions, v) {
  const s = scopeSummary(regions, v);
  if (!s) return '<span class="st-empty">Nadležnost je prazna. Izaberi bar jedan region ili opštinu.</span>';
  return `<b>Nadležnost:</b> ${esc(s.text)} · ukupno <b>${s.total}</b> ${plural(s.total, 'opština', 'opštine', 'opština')}`;
}

/** Kratak opis za tabelu: "Istok, Zapad + 3 opštine". */
export function scopeShort(regions, v) {
  if (!v) return '';
  const rn = (v.regions || []).map(id => (regions.find(r => r.id === id) || {}).name).filter(Boolean);
  const n = (v.municipalities || []).length;
  if (!rn.length && !n) return 'prazna';
  if (!rn.length) {
    const names = (v.municipalities || []).map(id => { for (const r of regions) { const o = r.opstine.find(x => x.id === id); if (o) return o.name; } return ''; }).filter(Boolean);
    return names.length <= 2 ? names.join(', ') : `${names.length} ${plural(names.length, 'opština', 'opštine', 'opština')}`;
  }
  return rn.join(', ') + (n ? ` + ${n} ${plural(n, 'opština', 'opštine', 'opština')}` : '');
}
