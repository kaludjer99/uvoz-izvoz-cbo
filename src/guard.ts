// Provere koje vaze za SVE zahteve (i stranice i API): bezbedno okruzenje, Origin, bezbednosna zaglavlja.
// Koriste ih i Pages middleware (functions/_middleware.ts) i Hono aplikacija (src/app.ts).
import { envProblem, type Env } from './env';

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/**
 * Zahtevi koji menjaju podatke moraju doci sa iste adrese (Origin) i kao JSON.
 * Bez Origin zaglavlja zahtev se odbija (mapa-trenera ga je pustala).
 */
export function originProblem(request: Request): string | null {
  if (SAFE_METHODS.includes(request.method)) return null;
  const origin = request.headers.get('Origin');
  if (!origin || origin !== new URL(request.url).origin) return 'Zahtev odbijen (pogrešan izvor).';
  if (!(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) return 'Zahtev odbijen (očekuje se JSON).';
  return null;
}

// Bez inline skripti. Inline stilovi su dozvoljeni (atributi style u prikazu); sav tekst korisnika se escape-uje.
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow',
};

/** Vraca odgovor sa bezbednosnim zaglavljima. noStore: odgovor se ne kesira (API i HTML). */
export function withSecurityHeaders(res: Response, noStore: boolean): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  if (noStore) out.headers.set('Cache-Control', 'no-store');
  return out;
}

/** Odgovor ako okruzenje nije bezbedno (DEV_AUTH_EMAIL van developmenta), inace null. Problem se upisuje u log. */
export function envFailure(env: Env): Response | null {
  const p = envProblem(env);
  if (!p) return null;
  console.error('[BEZBEDNOST] ' + p);
  return Response.json({ error: 'Server nije bezbedno podešen. Javi se administratoru.' }, { status: 500 });
}
