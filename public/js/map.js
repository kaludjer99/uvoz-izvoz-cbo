// Mapa opstina (preneto iz Index.html: mapBlock, drawMap, zoomAt; geometrija iz Mapa.html u /data/mapa.json).
// Dva rezima: "Gde fali" (crvena skala) i "Ko daje" (plava skala). Kruzici sa brojem su iste velicine u pikselima pri svakom zumu.
// Kosovo i Metohija: iscrtano i uokvireno, ali nije region (nema dugme, ne moze se kliknuti, nije u spisku opstina).
import { esc, icon } from './ui.js';
import { S, regionLabel, scopeIds, statsByOp } from './state.js';
import { renderTab } from './app.js';

const SCALE_F = [[1, '#fcd9d4'], [5, '#f5a097'], [10, '#e8584f'], [20, '#c1121f'], [40, '#7d0b14']];
const SCALE_D = [[1, '#dbe6fb'], [3, '#a9c2f2'], [6, '#6f97e4'], [10, '#3466c9'], [20, '#1d3e8a']];
const DONE = '#9fd8b4';
const colorFor = (v, sc) => { let c = null; for (const s of sc) if (v >= s[0]) c = s[1]; return c; };

let MAPA = null, loading = null;
const VB = {};        // id mape -> [x, y, w, h]
let mode = 'fali';

async function load() {
  if (MAPA) return MAPA;
  if (!loading) {
    loading = fetch('/data/mapa.json').then(r => { if (!r.ok) throw new Error('Mapa nije učitana.'); return r.json(); }).then(M => {
      for (const m of M.m) {
        const n = m.d.match(/-?\d+(\.\d+)?/g).map(Number);
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (let i = 0; i < n.length; i += 2) { x0 = Math.min(x0, n[i]); x1 = Math.max(x1, n[i]); y0 = Math.min(y0, n[i + 1]); y1 = Math.max(y1, n[i + 1]); }
        m.bb = [x0, y0, x1, y1];
      }
      MAPA = M;
      return M;
    });
  }
  return loading;
}

/** Veza mape i baze: ime na mapi (map_name) -> opstina iz baze. Opstine bez para (KiM) nisu aktivne. */
function index() {
  const byMap = new Map();
  for (const r of S.me.opstine) for (const o of r.opstine) byMap.set(o.map || o.name, { id: o.id, name: o.name, regionId: r.id, region: r.name });
  return byMap;
}

function bboxOf(ms) {
  if (!ms.length) return null;
  const b = [1e9, 1e9, -1e9, -1e9];
  for (const m of ms) { b[0] = Math.min(b[0], m.bb[0]); b[1] = Math.min(b[1], m.bb[1]); b[2] = Math.max(b[2], m.bb[2]); b[3] = Math.max(b[3], m.bb[3]); }
  const pad = 30;
  return [b[0] - pad, b[1] - pad, b[2] - b[0] + 2 * pad, b[3] - b[1] + 2 * pad];
}

/** Pogled za izabrani region: '' cela Srbija, 'N' nadleznost koordinatora, ili id regiona. */
function regionVB(byMap) {
  if (!S.region) return [0, 0, MAPA.w, MAPA.h];
  const scope = S.region === 'N' ? scopeIds() : null;
  const ms = MAPA.m.filter(m => { const o = byMap.get(m.n); return o && (scope ? scope.has(o.id) : String(o.regionId) === String(S.region)); });
  return bboxOf(ms) || [0, 0, MAPA.w, MAPA.h];
}

export function mapBlock(id, title) {
  const sc = mode === 'fali' ? SCALE_F : SCALE_D;
  const legend = sc.map((s, i) => `<span><i style="background:${s[1]}"></i>${s[0]}${sc[i + 1] ? '–' + (sc[i + 1][0] - 1) : '+'}</span>`).join('');
  const rb = (v, t) => `<button type="button" class="chip-btn" data-act="map-region" data-r="${v}" aria-pressed="${String(S.region) === String(v)}">${esc(t)}</button>`;
  return `<section class="card section map-card" id="${esc(id)}" aria-label="${esc(title)}">
    <div class="hd"><h3>${icon('map')}${esc(title)}</h3><span class="sp"></span>
      <div class="seg" role="group" aria-label="Šta mapa prikazuje"><button type="button" data-act="map-mode" data-m="fali" aria-pressed="${mode === 'fali'}">Gde fali</button><button type="button" data-act="map-mode" data-m="daje" aria-pressed="${mode === 'daje'}">Ko daje</button></div></div>
    <div class="map-regs" role="group" aria-label="Region na mapi">${rb('', 'Cela Srbija')}${S.me.nadleznost ? rb('N', 'Moja nadležnost') : ''}${S.me.opstine.map(r => rb(r.id, r.name)).join('')}</div>
    <div class="map-wrap">
      <svg class="map-svg" role="img" aria-label="Mapa opština${regionLabel() ? ', ' + esc(regionLabel()) : ''}. Isti podaci su u tabeli pored."><text x="50%" y="50%" text-anchor="middle" class="map-loading">Učitavam mapu…</text></svg>
      <div class="map-zoom"><button type="button" class="map-zbtn" data-act="map-zoom" data-id="${esc(id)}" data-f="0.7" aria-label="Uvećaj mapu">+</button><button type="button" class="map-zbtn" data-act="map-zoom" data-id="${esc(id)}" data-f="1.4" aria-label="Umanji mapu">−</button></div>
      <div class="map-tip" role="tooltip" hidden></div>
    </div>
    <div class="map-leg">${mode === 'fali' ? 'Mesta koja još fale:' : 'Ljudi koje je opština dala:'} ${legend}<span><i class="base"></i>nema</span>${mode === 'fali' ? `<span><i style="background:${DONE}"></i>sve popunjeno</span>` : ''}</div>
  </section>`;
}

/**
 * Crta mapu u bloku id. onPick(ime opstine) na klik; isSel(ime) oznacava izabrane opstine.
 */
export async function drawMap(id, onPick, isSel) {
  let M;
  try { M = await load(); } catch (e) {
    const s = document.querySelector(`#${id} .map-svg`);
    if (s) s.innerHTML = `<text x="50%" y="50%" text-anchor="middle" class="map-loading">${esc(e.message)}</text>`;
    return;
  }
  const wrap = document.getElementById(id);
  if (!wrap) return; // ekran je u medjuvremenu promenjen
  const svg = wrap.querySelector('.map-svg'), tip = wrap.querySelector('.map-tip');
  const byMap = index(), st = statsByOp();
  if (!VB[id]) VB[id] = regionVB(byMap);

  let paths = '', labels = '';
  for (const m of M.m) {
    const o = byMap.get(m.n);
    const s = o ? st[o.name] : null;
    let fill = '';
    if (o && s) {
      if (mode === 'fali') fill = s.f ? colorFor(s.f, SCALE_F) : (s.t ? DONE : '');
      else fill = s.d ? colorFor(s.d, SCALE_D) : '';
    }
    const sel = o && isSel && isSel(o.name);
    paths += `<path class="m${o ? ' act' : ''}${sel ? ' sel' : ''}" data-n="${esc(m.n)}" d="${m.d}"${fill ? ` style="fill:${fill}"` : ''}/>`;
    const val = o && s ? (mode === 'fali' ? s.f : s.d) : 0;
    if (val) labels += `<g class="lab"><circle cx="${m.x}" cy="${m.y}"/><text x="${m.x}" y="${m.y}">${val}</text></g>`;
  }
  let regs = Object.values(M.reg).map(d => `<path class="reg" d="${d}"/>`).join('');
  if (M.kim) regs += `<path class="reg kim" d="${M.kim}"/>`;
  svg.innerHTML = `<g>${paths}</g><g>${regs}</g><g>${labels}</g>`;

  const apply = () => {
    const v = VB[id];
    svg.setAttribute('viewBox', v.map(x => x.toFixed(1)).join(' '));
    const ctm = svg.getScreenCTM();
    const u = ctm && ctm.a ? 1 / ctm.a : v[2] / (svg.clientWidth || 440); // jedinica mape po pikselu ekrana
    svg.querySelectorAll('.lab circle').forEach(c => c.setAttribute('r', (10 * u).toFixed(2)));
    svg.querySelectorAll('.lab text').forEach(t => t.setAttribute('font-size', (10.5 * u).toFixed(2)));
  };
  const toMap = (cx, cy) => {
    const p = svg.createSVGPoint();
    p.x = cx; p.y = cy;
    return p.matrixTransform(svg.getScreenCTM().inverse());
  };
  const zoomAt = (f, px, py) => {
    const v = VB[id];
    const w = Math.min(M.w * 1.3, Math.max(25, v[2] * f)), k = w / v[2], h = v[3] * k;
    VB[id] = [px - (px - v[0]) * k, py - (py - v[1]) * k, w, h];
    apply();
  };
  svg._zoom = f => { const v = VB[id]; zoomAt(f, v[0] + v[2] / 2, v[1] + v[3] / 2); };
  apply();

  // ---------- tooltip ----------
  const showTip = (e, path) => {
    const o = byMap.get(path.dataset.n);
    const s = o ? st[o.name] : null;
    let h = `<b>${esc(o ? o.name : path.dataset.n)}</b>${o ? ` <span class="t-mut">· ${esc(o.region)}</span>` : ''}<br>`;
    if (!o) h += '<span class="t-mut">Kosovo i Metohija</span>';
    else if (!s || (!s.t && !s.d)) h += '<span class="t-mut">Nema zahteva ni datih ljudi</span>';
    else {
      if (s.t) h += `Traženo ${s.t} · popunjeno ${s.p}<br><b class="t-red">Fali ${s.f}</b>${s.hi ? ` (visok prioritet ${s.hi})` : ''}<br>`;
      if (s.d) h += `Dala ljudi: ${s.d}`;
    }
    tip.innerHTML = h;
    tip.hidden = false;
    const rc = wrap.querySelector('.map-wrap').getBoundingClientRect();
    let x = e.clientX - rc.left + 14, y = e.clientY - rc.top + 14;
    if (x + tip.offsetWidth > rc.width - 8) x = e.clientX - rc.left - tip.offsetWidth - 14;
    if (y + tip.offsetHeight > rc.height - 8) y = e.clientY - rc.top - tip.offsetHeight - 14;
    tip.style.left = x + 'px';
    tip.style.top = y + 'px';
  };

  // ---------- prevlacenje, pinch, klik ----------
  const pts = new Map();
  let drag = null, pinch = null, moved = false;
  svg.onpointerdown = e => {
    svg.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { const ctm = svg.getScreenCTM(); drag = { x: e.clientX, y: e.clientY, vb: VB[id].slice(), k: ctm && ctm.a ? 1 / ctm.a : 1 }; moved = false; }
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), vb: VB[id].slice() };
      drag = null; moved = true;
    }
  };
  svg.onpointermove = e => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mid = toMap((a.x + b.x) / 2, (a.y + b.y) / 2);
      VB[id] = pinch.vb.slice();
      zoomAt(pinch.d / d, mid.x, mid.y);
      return;
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      moved = true;
      svg.classList.add('drag');
      tip.hidden = true;
      VB[id] = [drag.vb[0] - dx * drag.k, drag.vb[1] - dy * drag.k, drag.vb[2], drag.vb[3]];
      apply();
      return;
    }
    if (e.pointerType === 'mouse') {
      const p = e.target.closest && e.target.closest('path.m');
      if (p) showTip(e, p); else tip.hidden = true;
    }
  };
  const end = e => {
    pts.delete(e.pointerId);
    svg.classList.remove('drag');
    if (pts.size < 2) pinch = null;
    if (drag && !moved && e.type === 'pointerup') {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const p = el && el.closest && el.closest('path.m.act');
      if (p && onPick) onPick(byMap.get(p.dataset.n).name);
    }
    if (!pts.size) drag = null;
  };
  svg.onpointerup = end;
  svg.onpointercancel = end;
  svg.onpointerleave = e => { if (e.pointerType === 'mouse') tip.hidden = true; };
  svg.addEventListener('wheel', e => {
    e.preventDefault();
    const p = toMap(e.clientX, e.clientY);
    zoomAt(e.deltaY > 0 ? 1.2 : 1 / 1.2, p.x, p.y);
  }, { passive: false });
}

// Dugmad iznad i na mapi
export const actions = {
  'map-region': el => { S.region = el.dataset.r; S.f.op = ''; for (const k in VB) delete VB[k]; renderTab(); },
  'map-mode': el => { mode = el.dataset.m; renderTab(); },
  'map-zoom': el => { const s = document.querySelector(`#${el.dataset.id} .map-svg`); if (s && s._zoom) s._zoom(+el.dataset.f); },
};
/** Pri promeni regiona iz padajuceg menija mapa se vraca na pogled tog regiona. */
export const resetMapView = () => { for (const k in VB) delete VB[k]; };
