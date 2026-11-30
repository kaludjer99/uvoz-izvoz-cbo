// Stranica za prijavu: prijava, zaboravljena lozinka, postavljanje lozinke iz pozivnog linka (#poziv=<token>).
import { get, post } from './api.js';
import { esc, opstinaPicker } from './ui.js';

const $ = id => document.getElementById(id);
const views = ['login', 'forgot', 'register', 'invite', 'bad'];

function show(id) {
  views.forEach(v => { $(v).hidden = v !== id; });
  const first = $(id).querySelector('input:not([hidden]):not([readonly])');
  if (first) first.focus();
}
function err(el, msg) { el.textContent = msg || ''; el.hidden = !msg; }
function busy(form, on) { form.querySelectorAll('button[type=submit]').forEach(b => { b.disabled = on; }); }

// Prikazi/sakrij lozinku
document.addEventListener('click', e => {
  const eye = e.target.closest('.eye');
  if (!eye) return;
  const wrap = eye.closest('.pw'), input = wrap.querySelector('input');
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  wrap.classList.toggle('show', show);
  eye.setAttribute('aria-label', show ? 'Sakrij lozinku' : 'Prikaži lozinku');
});

document.addEventListener('click', e => {
  const a = e.target.closest('[data-go]');
  if (!a) return;
  e.preventDefault();
  const hash = { forgot: '#zaboravljena', register: '#zahtev' }[a.dataset.go];
  history.replaceState(null, '', hash || location.pathname);
  if (a.dataset.go === 'forgot') $('fEmail').value = $('lEmail').value;
  if (a.dataset.go === 'register') { $('rEmail').value = $('rEmail').value || $('lEmail').value; loadOpstine(); }
  show(a.dataset.go);
});

$('login').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.currentTarget;
  err($('lErr'));
  busy(f, true);
  try {
    await post('/api/auth/login', { email: $('lEmail').value, lozinka: $('lPass').value });
    location.replace('/');
  } catch (x) {
    err($('lErr'), x.message);
    $('lPass').select();
  } finally { busy(f, false); }
});

$('forgot').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.currentTarget;
  err($('fErr')); $('fOk').hidden = true;
  busy(f, true);
  try {
    const r = await post('/api/auth/forgot', { email: $('fEmail').value });
    $('fOk').textContent = r.poruka; $('fOk').hidden = false;
  } catch (x) { err($('fErr'), x.message); } finally { busy(f, false); }
});

// jacina lozinke i brojac znakova napomene
document.addEventListener('input', e => {
  if (e.target.id === 'rPass') {
    const v = e.target.value, score = (v.length >= 10) + (v.length >= 14) + /\d/.test(v) + /[^\w\s]|\s/.test(v);
    document.querySelectorAll('#register .pw-meter i').forEach((i, k) => i.classList.toggle('on', k < score));
  }
  if (e.target.id === 'rNote') $('rNoteN').textContent = `${e.target.value.length} / 300`;
});

let opstineLoaded = false;
async function loadOpstine() {
  if (opstineLoaded) return;
  try {
    const r = await get('/api/opstine');
    $('rOpstina').innerHTML = opstinaPicker('rOp', r.regioni, '', { label: 'Opština u čije ime radiš' });
    opstineLoaded = true;
  } catch (x) { $('rOpstina').innerHTML = `<div class="alert err">${esc(x.message)}</div>`; }
}

$('register').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.currentTarget;
  err($('rErr'));
  const op = $('rOp') ? $('rOp').value : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test($('rEmail').value.trim())) return err($('rErr'), 'Unesi ispravan mejl.');
  if ($('rPass').value.length < 10) return err($('rErr'), 'Lozinka mora imati bar 10 znakova.');
  if ($('rPass').value !== $('rPass2').value) return err($('rErr'), 'Lozinke se ne poklapaju.');
  if (!$('rIme').value.trim()) return err($('rErr'), 'Upiši ime i prezime.');
  if (!op) return err($('rErr'), 'Izaberi opštinu.');
  busy(f, true);
  try {
    await post('/api/access/register', { email: $('rEmail').value, lozinka: $('rPass').value, ime: $('rIme').value, opstinaId: +op, napomena: $('rNote').value });
    location.replace('/');
  } catch (x) { err($('rErr'), x.message); } finally { busy(f, false); }
});

let inviteToken = '';
$('invite').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.currentTarget;
  err($('iErr'));
  if ($('iPass').value.length < 10) return err($('iErr'), 'Lozinka mora imati bar 10 znakova.');
  if ($('iPass').value !== $('iPass2').value) return err($('iErr'), 'Lozinke se ne poklapaju.');
  busy(f, true);
  try {
    await post('/api/auth/invite/accept', { token: inviteToken, lozinka: $('iPass').value });
    history.replaceState(null, '', '/prijava');
    location.replace('/');
  } catch (x) { err($('iErr'), x.message); } finally { busy(f, false); }
});

// Prijem zahteva za pristup moze biti zatvoren (Podesavanja → Pravila): tada se dugme sakriva.
async function checkOpen() {
  try {
    const r = await get('/api/opstine');
    if (r.prijemOtvoren === false) {
      document.querySelectorAll('.auth-sep, [data-go="register"]').forEach(el => { el.hidden = true; });
      $('register').innerHTML = '<div><h1>Prijem zahteva je zatvoren</h1><p class="muted">Novi nalozi se trenutno dodaju samo ručno. Javi se koordinatoru svoje opštine.</p></div><a class="btn line auth-btn" href="/prijava" data-go="login">Nazad na prijavu</a>';
    }
  } catch { /* ako ne uspe, dugme ostaje; server ionako odbija zahtev */ }
}
checkOpen();

async function start() {
  const m = location.hash.match(/^#poziv=([\w-]{20,100})$/);
  if (m) {
    inviteToken = m[1];
    // token se sklanja iz adrese, da ne ostane u istoriji pregledaca
    history.replaceState(null, '', '/prijava');
    try {
      const r = await post('/api/auth/invite/check', { token: inviteToken });
      $('iTitle').textContent = r.nova ? 'Dobrodošao' : 'Nova lozinka';
      $('iSub').textContent = (r.nova ? 'Postavi lozinku za nalog ' : 'Postavi novu lozinku za nalog ') + r.email + '.';
      $('iEmail').value = r.email;
      show('invite');
    } catch (x) {
      $('badMsg').textContent = x.message;
      show('bad');
    }
    return;
  }
  if (location.hash === '#zahtev') { loadOpstine(); show('register'); return; }
  show(location.hash === '#zaboravljena' ? 'forgot' : 'login');
}
start();
