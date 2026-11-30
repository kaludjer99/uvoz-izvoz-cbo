// Stranica za prijavu: prijava, zaboravljena lozinka, postavljanje lozinke iz pozivnog linka (#poziv=<token>).
import { post } from './api.js';

const $ = id => document.getElementById(id);
const views = ['login', 'forgot', 'invite', 'bad'];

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
  history.replaceState(null, '', a.dataset.go === 'forgot' ? '#zaboravljena' : location.pathname);
  if (a.dataset.go === 'forgot') $('fEmail').value = $('lEmail').value;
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
  show(location.hash === '#zaboravljena' ? 'forgot' : 'login');
}
start();
