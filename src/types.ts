import type { Context } from './lib/router';
import type { Env } from './env';
import type { AuthUser } from './authz/context';
import { fail } from './lib/errors';

export type AppEnv = { Bindings: Env; Variables: { user: AuthUser | null } };
export type Ctx = Context<AppEnv>;

/** JSON telo zahteva kao objekat; neispravan JSON daje 400. */
export async function readJson(c: Ctx): Promise<Record<string, unknown>> {
  try {
    const b = await c.req.json();
    if (b && typeof b === 'object' && !Array.isArray(b)) return b as Record<string, unknown>;
  } catch { /* pada na poruku ispod */ }
  return fail(400, 'Neispravan zahtev.');
}
