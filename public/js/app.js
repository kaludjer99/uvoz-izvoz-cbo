// Faza 2: privremeni prikaz posle prijave (ko sam, status, odjava). Pravi ekrani dolaze u fazama 3 i 5.
import { get, post } from './api.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS = { active: 'Aktivan nalog', pending: 'Zahtev čeka odobrenje', rejected: 'Zahtev je odbijen', disabled: 'Pristup je uklonjen', none: 'Nema naloga' };
const ULOGA = { admin: 'Admin', coordinator: 'Koordinator', user: 'Korisnik' };

async function start() {
  const el = document.getElementById('app');
  try {
    const me = await get('/api/me');
    el.innerHTML = `<div><h1>Prijavljen si</h1><p class="muted">${esc(me.email)}</p></div>
      <p><b>${esc(STATUS[me.status] || me.status)}</b> · ${esc(ULOGA[me.uloga] || me.uloga)}${me.opstina ? ' · ' + esc(me.opstina.name) : ''}</p>
      <button class="btn line auth-btn" id="logout" type="button">Odjavi se</button>`;
    document.getElementById('logout').addEventListener('click', async () => {
      await post('/api/auth/logout', {});
      location.replace('/prijava');
    });
  } catch (e) {
    if (e.status === 401) location.replace('/prijava');
    else el.innerHTML = `<div class="alert err">${esc(e.message)}</div>`;
  }
}
start();
