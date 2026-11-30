// Pages middleware za SVE zahteve (stranice, statiku i API):
// bezbedno okruzenje, Origin provera, bezbednosna zaglavlja, i preusmerenje na /prijava za aplikaciju bez sesije.
// Ovlascenja za podatke proverava API (src/app.ts) na svakoj ruti; ova stranica sama ne sadrzi podatke.
import type { Env } from '../src/env';
import { envFailure, originProblem, withSecurityHeaders } from '../src/guard';
import { loadUser } from '../src/authz/context';

const APP_PAGES = ['/', '/index', '/index.html'];

export const onRequest: PagesFunction<Env> = async ctx => {
  const { request, env } = ctx;
  const bad = envFailure(env);
  if (bad) return withSecurityHeaders(bad, true);
  const o = originProblem(request);
  if (o) return withSecurityHeaders(Response.json({ error: o }, { status: 403 }), true);

  const url = new URL(request.url);
  const page = APP_PAGES.includes(url.pathname);
  if (page && !(await loadUser(env, request))) {
    return withSecurityHeaders(new Response(null, { status: 302, headers: { Location: '/prijava' } }), true);
  }
  const res = await ctx.next();
  const html = (res.headers.get('Content-Type') || '').includes('text/html');
  return withSecurityHeaders(res, html || url.pathname.startsWith('/api/'));
};
