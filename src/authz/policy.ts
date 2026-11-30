// Pravila "ko sme sta" nad nalozima i "Radim kao". Sve odluke donosi server; frontend samo sakriva dugmad.
import type { AuthUser, Role } from './context';
import { effectiveScope, type Scope } from './scope';
import { fail } from '../lib/errors';

export interface Actor { user: AuthUser; scope: Scope }

export async function actorOf(db: D1Database, user: AuthUser): Promise<Actor> {
  return { user, scope: await effectiveScope(db, user) };
}

/** Moze li da vidi karticu Pristup (admin, ili koordinator u svojoj nadleznosti). */
export const canSeeAccessPanel = (a: Actor) => a.user.role === 'admin' || a.user.role === 'coordinator';

export function requirePanel(a: Actor) {
  if (!canSeeAccessPanel(a)) fail(403, 'Ovo mogu samo admin i koordinatori.');
}

/** Moze li da odobri ili odbije zahtev za pristup za opstinu (id iz zahteva). */
/** canApprove: podesavanje "koordinatori odobravaju" (src/lib/settings.ts). */
export function canDecideFor(canApprove: boolean, a: Actor, municipalityId: number | null): boolean {
  if (a.user.role === 'admin') return true;
  if (a.user.role !== 'coordinator' || !canApprove) return false;
  return municipalityId != null && a.scope.managed.has(municipalityId);
}

/** Moze li da upravlja postojecim nalogom (izmena, uklanjanje pristupa, link za lozinku). */
export function canManage(a: Actor, target: { role: Role; municipality_id: number | null }): boolean {
  if (a.user.role === 'admin') return true;
  if (a.user.role !== 'coordinator') return false;
  // Koordinator: samo obicni korisnici cija je opstina u njegovoj nadleznosti.
  return target.role === 'user' && target.municipality_id != null && a.scope.managed.has(target.municipality_id);
}

/** Koju ulogu i opstinu sme da dodeli. Koordinator: samo 'user' i samo opstinu iz nadleznosti. */
export function checkAssign(a: Actor, role: Role, municipalityId: number | null) {
  if (a.user.role === 'admin') return;
  if (role !== 'user') fail(403, 'Koordinator može da dodeli samo ulogu korisnika.');
  if (municipalityId == null || !a.scope.managed.has(municipalityId)) fail(403, 'Ta opština nije u tvojoj nadležnosti.');
}

/**
 * "Radim kao": opstina iz zaglavlja X-Act-As, ili sopstvena. Server uvek proverava pravo.
 * Vraca id opstine ili baca gresku (403 bez prava, 400 ako opstina nije izabrana).
 */
export function resolveActAs(a: Actor, header: string | undefined | null): number {
  const raw = (header || '').trim();
  if (raw) {
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0 || !a.scope.actAs.has(id)) fail(403, 'Nemaš pravo da radiš u ime te opštine.');
    return id;
  }
  if (a.user.municipality_id && a.scope.actAs.has(a.user.municipality_id)) return a.user.municipality_id;
  return fail(400, 'Izaberi opštinu u polju "Radim kao".');
}
