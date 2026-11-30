// API aplikacija (sopstveni mali ruter, src/lib/router.ts). Na Pages je pokrece functions/api/[[route]].ts, a testovi je zovu direktno.
// Svaki zahtev: bezbedno okruzenje → Origin → korisnik iz sesije → ruta (status, uloga, validacija, upis, audit).
import { Router } from './lib/router';
import type { AppEnv } from './types';
import { envFailure, originProblem, withSecurityHeaders } from './guard';
import { loadUser } from './authz/context';
import { HttpError } from './lib/errors';
import { overLimit, pruneEvents, recordEvent } from './lib/ratelimit';
import { auth } from './routes/auth';
import { me } from './routes/me';
import { access, opstineList } from './routes/access';
import { accessAdmin } from './routes/admin-users';
import { requests, slots, state } from './routes/requests';
import { backup, settings } from './routes/settings';
import { getSettings } from './lib/settings';

const app = new Router<AppEnv>().basePath('/api');

app.use('*', async (c, next) => {
  const bad = envFailure(c.env);
  if (bad) return withSecurityHeaders(bad, true);
  const o = originProblem(c.req.raw);
  if (o) return withSecurityHeaders(Response.json({ error: o }, { status: 403 }), true);
  const user = await loadUser(c.env, c.req.raw);
  c.set('user', user);
  // Opsti limit upisa po korisniku (prijava i zahtev za pristup imaju svoje, strozije limite).
  const path = new URL(c.req.url).pathname;
  if (user && c.req.raw.method === 'POST' && !path.startsWith('/api/auth/')) {
    const max = Number(c.env.WRITE_LIMIT_PER_MIN) > 0 ? Number(c.env.WRITE_LIMIT_PER_MIN) : 120;
    const key = 'write:' + user.email;
    if (await overLimit(c.env.DB, [[key, max, 60e3]])) {
      return withSecurityHeaders(Response.json({ error: 'Previše izmena u kratkom roku. Sačekaj minut pa pokušaj ponovo.' }, { status: 429 }), true);
    }
    const stmts = [recordEvent(c.env.DB, key)];
    if (Math.random() < 0.02) stmts.push(pruneEvents(c.env.DB));
    await c.env.DB.batch(stmts);
  }
  await next();
  if (c.res) c.res = withSecurityHeaders(c.res, true);
});

app.route('/auth', auth);
app.route('/me', me);
app.route('/access', access);
app.route('/access-admin', accessAdmin);
app.route('/state', state);
app.route('/requests', requests);
app.route('/slots', slots);
app.route('/settings', settings);
app.route('/backup', backup);

// Spisak opstina za formu zahteva za pristup (javno: nije licni podatak).
app.get('/opstine', async c => c.json({ regioni: await opstineList(c.env.DB), prijemOtvoren: (await getSettings(c.env.DB, c.env)).prijemOtvoren }));

app.notFound(c => c.json({ error: 'Nepostojeća adresa.' }, 404));

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message, ...err.extra }, err.status as 400);
  // U log ide samo poruka, bez tela zahteva (moze sadrzati licne podatke).
  console.error('Greška na serveru:', err instanceof Error ? err.message : String(err));
  return c.json({ error: 'Greška na serveru. Pokušaj ponovo.' }, 500);
});

export default app;
