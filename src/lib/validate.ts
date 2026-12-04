// Provera ulaza za naloge (duzine, opstina, uloga).
import { MAX } from '../../public/shared/config.js';
import { fail } from './errors';
import { text } from './util';
import type { Role } from '../authz/context';
import { activeMunicipalitiesCached } from './geo';

export const ROLES: Role[] = ['user', 'coordinator', 'admin'];

export function cleanName(v: unknown): string {
  const s = text(v, 1000);
  if (!s) fail(400, 'Upiši ime i prezime.');
  if (s.length > MAX.ime) fail(400, `Ime je predugačko (najviše ${MAX.ime} znakova).`);
  return s;
}

export function cleanNote(v: unknown, max = MAX.napomenaPristupa): string {
  const s = text(v, 5000);
  if (s.length > max) fail(400, `Napomena je predugačka (najviše ${max} znakova).`);
  return s;
}

export function cleanRole(v: unknown): Role {
  const r = String(v ?? 'user') as Role;
  if (!ROLES.includes(r)) fail(400, 'Nepoznata uloga.');
  return r;
}

export interface MunicipalityRow {
  id: number; name: string; region_id: number; region: string; active: number; map_name?: string | null;
  /** Analiticki prioritet 1 (najvisi) do 5, ponderisan prosek i ukupno BM (PRIORITIZACIJA 2026). */
  analytic_priority?: number | null; analytic_score?: number | null; analytic_bm?: number | null;
}

export async function municipality(db: D1Database, id: unknown): Promise<MunicipalityRow> {
  const n = Number(id);
  const m = Number.isInteger(n) && n > 0
    ? await db.prepare(`SELECT m.id, m.name, m.region_id, r.name AS region, m.active FROM municipalities m JOIN regions r ON r.id = m.region_id WHERE m.id = ?`).bind(n).first<MunicipalityRow>()
    : null;
  if (!m || !m.active) fail(400, 'Izaberi opštinu sa spiska.');
  return m!;
}

/** Aktivne opstine u aktivnim regionima (iz kesa, vidi lib/geo.ts). */
export async function activeMunicipalities(db: D1Database): Promise<MunicipalityRow[]> {
  return activeMunicipalitiesCached(db);
}
