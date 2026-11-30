// Nadleznost: JEDINO mesto gde se racuna koje opstine korisnik pokriva.
// Koriste je "Radim kao", kartica Pristup, izvoz i podrazumevani prikaz mape.
import type { AuthUser } from './context';

export interface ScopeItems { regions: number[]; municipalities: number[] }

export interface Scope {
  /** Admin: sve aktivne opstine. */
  all: boolean;
  /**
   * Nadleznost N: za koordinatora opstine izabranih regiona ∪ izabrane pojedinacne opstine (samo aktivne).
   * Za admina sve aktivne, za korisnika prazno. Koristi se za upravljanje nalozima (Pristup).
   */
  managed: Set<number>;
  /** U cije ime sme da radi ("Radim kao"): N ∪ sopstvena opstina. */
  actAs: Set<number>;
  /** Sacuvane stavke nadleznosti (region se cuva kao region). */
  items: ScopeItems;
}

export async function scopeItems(db: D1Database, email: string): Promise<ScopeItems> {
  const { results } = await db.prepare('SELECT region_id, municipality_id FROM user_scopes WHERE email = ?').bind(email).all<{ region_id: number | null; municipality_id: number | null }>();
  return {
    regions: results.filter(r => r.region_id != null).map(r => r.region_id!),
    municipalities: results.filter(r => r.municipality_id != null).map(r => r.municipality_id!),
  };
}

export async function effectiveScope(db: D1Database, user: AuthUser): Promise<Scope> {
  const own = user.municipality_id;
  if (user.status !== 'active') return { all: false, managed: new Set(), actAs: new Set(), items: { regions: [], municipalities: [] } };
  if (user.role === 'admin') {
    const { results } = await db.prepare('SELECT m.id FROM municipalities m JOIN regions r ON r.id = m.region_id WHERE m.active = 1 AND r.active = 1').all<{ id: number }>();
    const ids = new Set(results.map(r => r.id));
    return { all: true, managed: ids, actAs: ids, items: { regions: [], municipalities: [] } };
  }
  if (user.role === 'coordinator') {
    // Region se cuva kao region, pa opstina kasnije dodata u region automatski ulazi u nadleznost.
    const { results } = await db.prepare(`SELECT m.id FROM municipalities m JOIN regions rg ON rg.id = m.region_id WHERE m.active = 1 AND rg.active = 1 AND (
        m.region_id IN (SELECT region_id FROM user_scopes WHERE email = ?1 AND region_id IS NOT NULL)
        OR m.id IN (SELECT municipality_id FROM user_scopes WHERE email = ?1 AND municipality_id IS NOT NULL))`)
      .bind(user.email).all<{ id: number }>();
    const managed = new Set(results.map(r => r.id));
    const actAs = new Set(managed);
    if (own) actAs.add(own);
    return { all: false, managed, actAs, items: await scopeItems(db, user.email) };
  }
  return { all: false, managed: new Set(), actAs: new Set(own ? [own] : []), items: { regions: [], municipalities: [] } };
}

/**
 * Proverava i sredjuje stavke nadleznosti iz zahteva: postojeci aktivni regioni i opstine,
 * bez duplikata, bez opstina koje vec pokriva izabran region. Prazna nadleznost se odbija.
 */
export async function normalizeScope(db: D1Database, raw: unknown): Promise<ScopeItems | string> {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const ids = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter(n => Number.isInteger(n) && n > 0))];
  const reqR = ids(o.regions), reqM = ids(o.municipalities);
  if (reqR.length > 50 || reqM.length > 500) return 'Previše stavki u nadležnosti.';
  const { results: regs } = await db.prepare('SELECT id FROM regions WHERE active = 1').all<{ id: number }>();
  const { results: muns } = await db.prepare('SELECT id, region_id FROM municipalities WHERE active = 1').all<{ id: number; region_id: number }>();
  const regSet = new Set(regs.map(r => r.id));
  const munRegion = new Map(muns.map(m => [m.id, m.region_id]));
  if (reqR.some(r => !regSet.has(r))) return 'Nepoznat region u nadležnosti.';
  if (reqM.some(m => !munRegion.has(m))) return 'Nepoznata opština u nadležnosti.';
  const regions = reqR.sort((a, b) => a - b);
  const municipalities = reqM.filter(m => !regions.includes(munRegion.get(m)!)).sort((a, b) => a - b);
  if (!regions.length && !municipalities.length) return 'Koordinator mora imati bar jednu stavku u nadležnosti.';
  return { regions, municipalities };
}

/** Naredbe koje zamenjuju nadleznost korisnika (za batch). */
export function replaceScopeStatements(db: D1Database, email: string, items: ScopeItems | null): D1PreparedStatement[] {
  const out = [db.prepare('DELETE FROM user_scopes WHERE email = ?').bind(email)];
  if (!items) return out;
  for (const r of items.regions) out.push(db.prepare('INSERT INTO user_scopes (email, region_id) VALUES (?, ?)').bind(email, r));
  for (const m of items.municipalities) out.push(db.prepare('INSERT INTO user_scopes (email, municipality_id) VALUES (?, ?)').bind(email, m));
  return out;
}
