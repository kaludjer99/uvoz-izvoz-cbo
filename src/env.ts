// Promenljive okruzenja i provera da li je okruzenje bezbedno podeseno.

export interface Env {
  DB: D1Database;
  /** 'development' (lokalno), 'preview' (pregledne grane), 'production'. */
  ENVIRONMENT?: string;
  /** Samo lokalno: preskace prijavu i radi kao ovaj nalog. Van developmenta server odbija da radi. */
  DEV_AUTH_EMAIL?: string;
  /** Tajna: mejlovi (zarezom odvojeni) koji su uvek aktivni admini. */
  BOOTSTRAP_ADMINS?: string;
  /** 'true' ili 'false': da li koordinatori smeju da odobravaju zahteve za pristup. Podrazumevano 'true'. */
  COORDINATOR_CAN_APPROVE?: string;
  /** Najvise izmena u minuti po korisniku (podrazumevano 120). */
  WRITE_LIMIT_PER_MIN?: string;
}

export const isDevelopment = (env: Env) => env.ENVIRONMENT === 'development';

/**
 * Vraca opis problema ako je okruzenje opasno podeseno, inace null.
 * DEV_AUTH_EMAIL van developmenta bi znacio da svako ulazi bez prijave, pa tada server odbija sve zahteve.
 */
export function envProblem(env: Env): string | null {
  if (env.DEV_AUTH_EMAIL && !isDevelopment(env)) {
    return `DEV_AUTH_EMAIL je postavljen, a ENVIRONMENT je "${env.ENVIRONMENT ?? ''}". Server odbija da radi dok se DEV_AUTH_EMAIL ne ukloni.`;
  }
  return null;
}

export const bootstrapAdmins = (env: Env): string[] =>
  String(env.BOOTSTRAP_ADMINS || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);

export const coordinatorCanApprove = (env: Env) => String(env.COORDINATOR_CAN_APPROVE ?? 'true').toLowerCase() !== 'false';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
export const isLocalRequest = (request: Request) => LOCAL_HOSTS.includes(new URL(request.url).hostname);

/** Dev zaobilazenje prijave: samo uz ENVIRONMENT=development i samo na localhost-u. */
export function devAuthEmail(env: Env, request: Request): string | null {
  if (!env.DEV_AUTH_EMAIL || !isDevelopment(env) || !isLocalRequest(request)) return null;
  return env.DEV_AUTH_EMAIL.trim().toLowerCase();
}
