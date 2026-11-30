// Predlog dizajna: crta ekrane "Moji zahtevi" i "Zatrazi pristup" od izmisljenih podataka.
const S = {
  screen: 'zahtevi',
  theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  device: innerWidth < 700 ? 'phone' : 'desktop',
  sent: false,
  opstine: null,
};

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICONS = {
  check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>',
  minus: '<path d="M5 12h14"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6 6 0 0 1 3.5 5.5"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  note: '<path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4M8 9h8M8 13h5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  pin: '<path d="M12 21s7-6 7-11.5A7 7 0 0 0 5 9.5C5 15 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  inbox: '<path d="M4 13l2.5-8h11L20 13v6H4zM4 13h5l1 2h4l1-2h5"/>',
  send: '<path d="M4 12l16-8-6 16-2-7z"/>',
};
const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

// ---------- izmisljeni podaci ----------
const P = (ime, prezime, jmbg, tel, mejl, mesto, obuka, sm, pr, daje, kont, kom, probs) => ({ ime, prezime, jmbg, tel, mejl, mesto, obuka, sm, pr, daje, kont, kom, probs });
const REQS = [
  {
    funkcija: 'ČBO', prioritet: 'Visok', glasanje: 'Glasaju pa putuju', trazeno: 10, autor: 'Jelena Jović', kad: '28.11.',
    napomena: 'Potrebni za biračka mesta u selima. Smeštaj je obezbeđen u Žabarima.',
    ljudi: [
      P('Milan', 'Petrović', '0306992710048', '+381 64 123 4567', 'milan.p@gmail.com', 'Kladovo', 'Online i Malverzacije', 'Da', 'Ne', 'Kladovo', true, 'Dolazi u 6:30, javio se', []),
      P('Ivana', 'Stojanović', '1411995715022', '+381 63 555 0102', 'ivana.s@gmail.com', 'Bor', 'Malverzacije', 'Ne', 'Da', 'Bor', true, '', []),
      P('Nikola', 'Ilić', '', '+381 65 220 3344', '', 'Negotin', 'Online', '', '', 'Negotin', false, '', [['Nema JMBG', 'amber']]),
      P('Jelena', 'Marković', '2902001715011', '064 12', 'jelena.m@yahoo.com', 'Bor', 'Online', 'Da', 'Da', 'Bor', true, 'Proveriti broj telefona', [['Proveri telefon', 'amber']]),
      P('Stefan', 'Pavlović', '1234567890123', '+381 60 700 8090', '', 'Senta', '', '', 'Ne', 'Senta', false, '', [['Neispravan JMBG', 'red']]),
      P('Ana', 'Đorđević', '0708990735017', '+381 62 410 2020', 'ana.dj@gmail.com', 'Kladovo', 'Online i Malverzacije', 'Ne', 'Ne', 'Kladovo', false, '', []),
    ],
  },
  {
    funkcija: 'Uzorak', prioritet: 'Srednji', glasanje: 'Žrtvuju glasove', trazeno: 3, napomena: '', autor: 'Petar Simić', kad: '29.11.',
    ljudi: [
      P('Marko', 'Jovanović', '1003988710031', '+381 64 901 2233', 'marko.j@gmail.com', 'Požarevac', 'Malverzacije', 'Da', 'Da', 'Požarevac', true, '', []),
      P('Sara', 'Nikolić', '2108997725046', '+381 66 334 5566', 'sara.n@gmail.com', 'Zaječar', 'Online', 'Ne', 'Da', 'Zaječar', true, 'Ima auto, vozi još dvoje', []),
      P('Luka', 'Popović', '0512993710055', '+381 69 112 7788', 'luka.p@outlook.com', 'Paraćin', 'Online', 'Da', 'Ne', 'Paraćin', false, '', []),
    ],
  },
  { funkcija: 'ČBO', prioritet: 'Nizak', glasanje: 'Prebacuju glasanje', trazeno: 5, napomena: 'Rezerva ako neko otkaže.', autor: 'Marija Lukić', kad: '30.11.', ljudi: [] },
];
const PRI = { Visok: 'chip-red', Srednji: 'chip-amber', Nizak: '' };

// ---------- zaglavlje ----------
function header() {
  const fali = REQS.reduce((a, r) => a + r.trazeno - r.ljudi.length, 0);
  const tabs = [['Moji zahtevi', fali, 'red', true], ['Kome trebaju ljudi', 37, '', false], ['Ljudi koje dajemo', 12, '', false], ['Pregled i mapa', null, '', false], ['Pristup', 2, 'red', false]];
  return `<header class="hdr"><div class="hdr-in">
    <div class="hdr-row">
      <a class="brand" href="#" aria-label="Uvoz/izvoz kontrolora, početna"><span class="mark">${icon('check')}</span><span><b>Uvoz/izvoz kontrolora</b><small>razmena kontrolora između opština</small></span></a>
      <div class="hdr-right">
        <button class="actas" aria-haspopup="listbox" aria-label="Radim kao: Žabari. Promeni opštinu"><span class="txt"><span class="lbl">Radim kao</span><span class="val">Žabari <small>· Istok</small></span></span>${icon('chevron')}</button>
        <span class="role koord" title="Nadležnost: Istok (22 opštine), Zemun, Pančevo · ukupno 24 opštine">KOORDINATOR<small>Istok + 2 opštine</small></span>
        <button class="icon-btn" aria-label="Osveži podatke">${icon('refresh')}</button>
        <button class="avatar" aria-label="Nalog: Jelena Jović (odjava)">JJ</button>
      </div>
    </div>
    <nav class="tabs" role="tablist" aria-label="Kartice">${tabs.map(([t, n, cls, on]) => `<button class="tab" role="tab" aria-selected="${on}">${t}${n != null ? `<span class="n ${cls}">${n}</span>` : ''}</button>`).join('')}</nav>
  </div></header>`;
}

// ---------- Moji zahtevi ----------
function stats(r) {
  const pop = r.ljudi.length;
  const komp = r.ljudi.filter(p => !p.probs.length && p.jmbg).length;
  const kont = r.ljudi.filter(p => p.kont).length;
  return { pop, komp, kont, fali: r.trazeno - pop };
}

function kpis() {
  const t = REQS.reduce((a, r) => { const s = stats(r); a.t += r.trazeno; a.p += s.pop; a.k += s.komp; a.c += s.kont; return a; }, { t: 0, p: 0, k: 0, c: 0 });
  const k = (cls, ic, v, l, s) => `<div class="kpi ${cls}"><span class="kic">${icon(ic)}</span><div><div class="v">${v}</div><div class="l">${l}</div><div class="s">${s}</div></div></div>`;
  return `<section class="kpis" aria-label="Brojevi">
    ${k('', 'users', t.t, 'traženo ukupno', `u ${REQS.length} zahteva`)}
    ${k('red', 'alert', t.t - t.p, 'još fali', 'čeka da ih neka opština popuni')}
    ${k('green', 'shield', t.k, 'kompletno i ispravno', `od ${t.p} popunjenih`)}
    ${k('amber', 'phone', t.p - t.c, 'čeka da ih kontaktirate', 'štiklirajte kad se javite')}
  </section>`;
}

function personRow(p, ri, i) {
  const id = `k${ri}-${i}`;
  const probs = p.probs.length ? p.probs.map(([t, c]) => `<span class="chip chip-${c}"><span class="dot"></span>${t}</span>`).join('') : '<span class="chip chip-green">U redu</span>';
  const yn = v => (v === 'Da' ? '<span class="yes">Da</span>' : v === 'Ne' ? '<span class="no">Ne</span>' : '<span class="no">nije uneto</span>');
  return `<tr class="${p.kont ? 'is-contacted' : ''}">
    <td class="c-check"><label class="sr-only" for="${id}">Kontaktiran: ${esc(p.ime)} ${esc(p.prezime)}</label><input type="checkbox" class="check" id="${id}" ${p.kont ? 'checked' : ''}></td>
    <td class="name"><b>${esc(p.ime)} ${esc(p.prezime)}</b><small>daje ${esc(p.daje)}</small></td>
    <td class="probs-cell"><div class="probs">${probs}</div></td>
    <td data-label="JMBG" class="mono">${p.jmbg ? esc(p.jmbg) : '<span class="no">nema</span>'}</td>
    <td data-label="Telefon" class="mono">${esc(p.tel)}</td>
    <td data-label="Mejl" class="wide trunc" title="${esc(p.mejl)}">${p.mejl ? esc(p.mejl) : '<span class="no">nema</span>'}</td>
    <td data-label="Mesto">${esc(p.mesto)}</td>
    <td data-label="Obuka" class="wrapc">${p.obuka ? esc(p.obuka) : '<span class="no">nije uneto</span>'}</td>
    <td data-label="Lični smeštaj">${yn(p.sm)}</td>
    <td data-label="Lični prevoz">${yn(p.pr)}</td>
    <td data-label="Opština koja daje" class="giver hide-sm">${esc(p.daje)}</td>
    <td data-label="Komentar" class="comment wide">${p.kom ? esc(p.kom) + ' ' : ''}<button class="link-btn">${p.kom ? 'izmeni' : 'dodaj'}</button></td>
  </tr>`;
}

function requestCard(r, ri) {
  const s = stats(r);
  const pd = 100 * s.komp / r.trazeno, pp = 100 * (s.pop - s.komp) / r.trazeno;
  let h = `<article class="req${r.prioritet === 'Visok' && s.fali ? ' urgent' : ''}" aria-label="Zahtev ${r.funkcija}, prioritet ${r.prioritet}">
    <div class="req-hd">
      <div>
        <div class="req-tags"><span class="chip chip-violet">${r.funkcija}</span><span class="chip ${PRI[r.prioritet]}"><span class="dot"></span>${r.prioritet} prioritet</span><span class="chip">${r.glasanje}</span><span class="author">napravio/la ${esc(r.autor)}, ${r.kad}</span></div>
        <div class="req-title"><span class="big">${s.pop}<span class="of"> / ${r.trazeno} popunjeno</span></span>
          <span class="stats">kompletno <b>${s.komp}</b> · kontaktirano <b>${s.kont}</b>${s.fali ? ` · <b style="color:var(--red-ink)">fali ${s.fali}</b>` : ''}</span></div>
      </div>
      <div class="req-actions">
        <button class="btn btn-ghost btn-sm">${icon('edit')}Izmeni</button>
        <button class="btn btn-ghost btn-sm">${icon('plus')}Dodaj mesta</button>
        ${s.fali ? `<button class="btn btn-ghost btn-sm">${icon('minus')}Smanji broj</button>` : ''}
        ${s.pop ? `<button class="btn btn-ghost btn-sm">${icon('download')}Izvezi</button>` : ''}
      </div>
      <div class="progress" role="img" aria-label="${s.komp} kompletno, ${s.pop} popunjeno od ${r.trazeno}"><i class="done" style="width:${pd}%"></i><i class="part" style="width:${pp}%"></i></div>
      <div class="legend"><span><i style="background:var(--fill-done)"></i>kompletno i ispravno</span><span><i style="background:var(--fill-part)"></i>popunjeno, treba dopuniti</span><span><i style="background:var(--fill-track)"></i>slobodno</span></div>
    </div>
    ${r.napomena ? `<div class="req-note">${icon('note')}<span>${esc(r.napomena)}</span></div>` : ''}`;
  if (r.ljudi.length) {
    h += `<div class="tw"><table class="people"><thead><tr>
      <th scope="col" class="c-check" title="Kontaktiran">Kontaktiran</th><th scope="col">Ime i prezime</th><th scope="col">Provera</th><th scope="col">JMBG</th><th scope="col">Telefon</th><th scope="col">Mejl</th>
      <th scope="col">Mesto</th><th scope="col">Obuka</th><th scope="col">Lični smeštaj</th><th scope="col">Lični prevoz</th><th scope="col" class="hide-sm">Opština koja daje</th><th scope="col">Komentar</th>
    </tr></thead><tbody>${r.ljudi.map((p, i) => personRow(p, ri, i)).join('')}</tbody></table></div>`;
  } else {
    h += `<div class="req-empty">${icon('inbox')}<div><b>Još niko nije dodeljen.</b><br><span class="muted">Zahtev vide sve opštine na kartici "Kome trebaju ljudi".</span></div></div>`;
  }
  if (s.fali) {
    const n = s.fali, w = n % 10 === 1 && n % 100 !== 11 ? 'mesto čeka' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'mesta čekaju' : 'mesta čeka';
    h += `<div class="req-ft"><span class="slots" aria-hidden="true">${'<i></i>'.repeat(Math.min(n, 10))}</span><span>Još <b>${n}</b> ${w} da ih neka opština popuni.</span></div>`;
  }
  return h + '</article>';
}

function screenZahtevi() {
  return header() + `<main class="page">
    <div class="page-head">
      <div><div class="eyebrow">${icon('pin')}Opština Žabari · region Istok</div><h1>Moji zahtevi</h1><p class="lead">Svi zahtevi opštine Žabari, bez obzira ko ih je napravio. Vidi ih i menja svako ko radi za Žabari.</p></div>
      <div class="actions"><button class="btn btn-secondary">${icon('download')}Izvezi sve dobijene</button><button class="btn btn-primary">${icon('plus')}Novi zahtev</button></div>
    </div>
    ${kpis()}
    <div class="list-head"><span>${REQS.length} zahteva, sortirano po prioritetu</span><span class="sp"></span><span>Štikla u prvoj koloni čuva se odmah.</span></div>
    ${REQS.map(requestCard).join('')}
  </main>`;
}

// ---------- Zatrazi pristup ----------
function authSide() {
  return `<aside class="auth-side">
    <a class="brand" href="#"><span class="mark">${icon('check')}</span><span><b>Uvoz/izvoz kontrolora</b><small>razmena kontrolora između opština</small></span></a>
    <div><h2>Opštine šalju kontrolore tamo gde fale.</h2><p class="sub">Opština kojoj trebaju ljudi pravi zahtev, druge opštine popunjavaju mesta. Pristup dobijaju samo odobreni ljudi iz mreže.</p></div>
    <ol class="steps">
      <li><span class="num">1</span><span><b>Pošalji zahtev</b><small>Mejl, lozinka, ime i opština u čije ime radiš.</small></span></li>
      <li><span class="num">2</span><span><b>Koordinator ili admin te odobri</b><small>Vidi tvoj zahtev odmah. Dok čekaš, možeš da pratiš status.</small></span></li>
      <li><span class="num">3</span><span><b>Uđi i radi</b><small>Pravi zahteve svoje opštine i šalji ljude drugima.</small></span></li>
    </ol>
    <div class="trust">${icon('lock')}<span>Lozinka se nikad ne čuva, samo njen heš. Lični podaci kontrolora vide se tek posle odobrenja.</span></div>
  </aside>`;
}

function authForm() {
  return `<form class="auth-card" id="reqForm" novalidate>
    <div><h1>Zatraži pristup</h1><p class="lead">Popuni kratak zahtev. Traje manje od minuta.</p></div>
    <div class="field"><label for="f-mail">Mejl <span class="req-mark" aria-hidden="true">*</span></label>
      <div class="with-icon">${icon('mail')}<input class="input" id="f-mail" type="email" autocomplete="username" placeholder="ime@gmail.com" required></div></div>
    <div class="row2">
      <div class="field"><label for="f-pw">Lozinka <span class="req-mark" aria-hidden="true">*</span></label>
        <div class="with-icon">${icon('lock')}<input class="input" id="f-pw" type="password" autocomplete="new-password" required aria-describedby="pw-h"></div>
        <div class="pw-meter" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="hint" id="pw-h">Najmanje 10 znakova</div></div>
      <div class="field"><label for="f-pw2">Ponovi lozinku <span class="req-mark" aria-hidden="true">*</span></label>
        <div class="with-icon">${icon('lock')}<input class="input" id="f-pw2" type="password" autocomplete="new-password" required></div></div>
    </div>
    <div class="field"><label for="f-ime">Ime i prezime <span class="req-mark" aria-hidden="true">*</span></label>
      <div class="with-icon">${icon('user')}<input class="input" id="f-ime" autocomplete="name" required maxlength="100"></div></div>
    <div class="field combo"><label for="f-op" id="f-op-l">Opština u čije ime radiš <span class="req-mark" aria-hidden="true">*</span></label>
      <div class="with-icon">${icon('search')}<input class="input" id="f-op" role="combobox" aria-expanded="false" aria-controls="f-op-list" aria-autocomplete="list" placeholder="Počni da kucaš, npr. Žabari" autocomplete="off"></div>
      <div class="combo-list" id="f-op-list" role="listbox" aria-labelledby="f-op-l" hidden></div>
      <div id="f-op-picked"></div></div>
    <div class="field"><label for="f-note">Napomena</label>
      <textarea class="input" id="f-note" maxlength="300" placeholder="npr. koordinator za BM u Bloku 45, ili: uputio me Marko"></textarea>
      <div class="hint"><span>Nije obavezno. Pomaže da te prepoznaju.</span><span id="note-n">0 / 300</span></div></div>
    <button class="btn btn-primary" type="submit">${icon('send')}Pošalji zahtev</button>
    <p class="foot">Već imaš nalog? <a href="#">Prijavi se</a></p>
  </form>`;
}

function authSent() {
  const op = S.picked || { name: 'Žabari', region: 'Istok' };
  return `<div class="auth-card" role="status">
    <span class="sent-icon">${icon('clock')}</span>
    <div><h1>Zahtev je poslat</h1><p class="lead">Admin ili koordinator tvoje opštine će ga pregledati. Kad te odobri, samo ponovo otvori aplikaciju.</p></div>
    <div class="timeline" aria-label="Status zahteva"><span class="st done"><i></i>Poslat</span><span class="ln"></span><span class="st now"><i></i>Čeka odobrenje</span><span class="ln"></span><span class="st"><i></i>Pristup</span></div>
    <dl class="kv"><dt>Mejl</dt><dd>${esc(S.mail || 'jelena.j@gmail.com')}</dd><dt>Ime</dt><dd>${esc(S.ime || 'Jelena Jović')}</dd><dt>Opština</dt><dd>${esc(op.name)} · ${esc(op.region)}</dd><dt>Poslato</dt><dd>30.11.2026. 15:40</dd></dl>
    <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn btn-primary" style="flex:1">${icon('edit')}Izmeni zahtev</button><button class="btn btn-danger" data-back>Povuci zahtev</button></div>
  </div>`;
}

function screenPristup() {
  return `<div class="auth">${authSide()}<div class="auth-main">${S.sent ? authSent() : authForm()}</div></div>`;
}

// ---------- izbor opstine ----------
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj');
async function loadOpstine() {
  try {
    const r = await fetch('/api/opstine');
    if (r.ok) return (await r.json()).regioni;
  } catch { /* van servera: uzorak */ }
  return [
    { name: 'Beograd', opstine: [{ id: 6, name: 'Zemun' }, { id: 3, name: 'Vračar' }, { id: 19, name: 'Pančevo' }] },
    { name: 'Istok', opstine: [{ id: 116, name: 'Bor' }, { id: 121, name: 'Žabari' }, { id: 123, name: 'Zaječar' }] },
  ];
}
function comboRender(q) {
  const list = document.getElementById('f-op-list');
  const n = norm(q.trim());
  let h = '', count = 0;
  for (const r of S.opstine) {
    const ops = r.opstine.filter(o => !n || norm(o.name).includes(n));
    if (!ops.length) continue;
    h += `<div class="combo-group" role="presentation">${esc(r.name)}</div>`;
    for (const o of ops.slice(0, 8)) {
      const name = n ? esc(o.name).replace(new RegExp('(' + q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'i'), '<mark>$1</mark>') : esc(o.name);
      h += `<button type="button" class="combo-opt" role="option" aria-selected="false" data-id="${o.id}" data-name="${esc(o.name)}" data-region="${esc(r.name)}"><span>${name}</span><span class="muted" style="font-size:12px">${esc(r.name)}</span></button>`;
      count++;
    }
  }
  list.innerHTML = h || '<div class="combo-group">Nema opštine za tu pretragu</div>';
  list.hidden = false;
  document.getElementById('f-op').setAttribute('aria-expanded', 'true');
  return count;
}

// ---------- crtanje i dogadjaji ----------
function render() {
  document.documentElement.dataset.theme = S.theme;
  document.documentElement.style.setProperty('--demo-h', document.querySelector('.demo-bar').offsetHeight + 'px');
  document.getElementById('stage').className = 'stage' + (S.device === 'phone' ? ' phone' : '');
  document.getElementById('app').innerHTML = S.screen === 'zahtevi' ? screenZahtevi() : screenPristup();
  document.querySelectorAll('.demo-bar .seg').forEach(seg => {
    seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(S[seg.dataset.ctl] === b.dataset.v)));
  });
}

document.addEventListener('click', async e => {
  const ctl = e.target.closest('.demo-bar .seg button');
  if (ctl) { S[ctl.parentElement.dataset.ctl] = ctl.dataset.v; if (ctl.parentElement.dataset.ctl === 'screen') S.sent = false; render(); return; }
  const opt = e.target.closest('.combo-opt');
  if (opt) {
    S.picked = { id: opt.dataset.id, name: opt.dataset.name, region: opt.dataset.region };
    document.getElementById('f-op').value = opt.dataset.name;
    document.getElementById('f-op-list').hidden = true;
    document.getElementById('f-op-picked').innerHTML = `<span class="combo-picked chip chip-violet">${icon('pin')}${esc(opt.dataset.name)} · ${esc(opt.dataset.region)}</span>`;
    return;
  }
  if (e.target.closest('[data-back]')) { S.sent = false; render(); return; }
  if (!e.target.closest('.combo')) { const l = document.getElementById('f-op-list'); if (l) l.hidden = true; }
});

document.addEventListener('focusin', async e => {
  if (e.target.id === 'f-op') { if (!S.opstine) S.opstine = await loadOpstine(); comboRender(e.target.value); }
});
document.addEventListener('input', async e => {
  if (e.target.id === 'f-op') { if (!S.opstine) S.opstine = await loadOpstine(); comboRender(e.target.value); }
  if (e.target.id === 'f-note') document.getElementById('note-n').textContent = `${e.target.value.length} / 300`;
  if (e.target.id === 'f-pw') {
    const v = e.target.value, score = (v.length >= 10) + (v.length >= 14) + /\d/.test(v) + /[^\w\s]|\s/.test(v);
    document.querySelectorAll('.pw-meter i').forEach((i, k) => i.classList.toggle('on', k < score));
  }
});
document.addEventListener('change', e => {
  if (e.target.classList.contains('check')) e.target.closest('tr').classList.toggle('is-contacted', e.target.checked);
});
document.addEventListener('submit', e => {
  if (e.target.id === 'reqForm') {
    e.preventDefault();
    S.mail = document.getElementById('f-mail').value.trim();
    S.ime = document.getElementById('f-ime').value.trim();
    S.sent = true;
    render();
  }
});

render();
