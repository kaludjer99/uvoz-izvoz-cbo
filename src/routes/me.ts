// GET /api/me: ko sam, u kom sam statusu i sta smem. Radi za svaki status (i za one koji jos nemaju pristup).
import { Router } from '../lib/router';
import type { AppEnv } from '../types';
import { requireLogin } from '../authz/context';
import { actorOf, canDecideFor, canSeeAccessPanel } from '../authz/policy';
import { activeMunicipalities } from '../lib/validate';
import { opstineList } from './access';
import { getSettings, publicConfig } from '../lib/settings';

export const me = new Router<AppEnv>();

me.get('/', async c => {
  const u = requireLogin(c.get('user'));
  const db = c.env.DB;
  const ms = await activeMunicipalities(db);
  const byId = new Map(ms.map(m => [m.id, m]));
  const mun = (id: number | null) => (id && byId.has(id) ? { id, name: byId.get(id)!.name, region: byId.get(id)!.region } : null);
  const cs = await getSettings(db, c.env);
  const base = { email: u.email, ime: u.name, status: u.status, uloga: u.role, opstina: mun(u.municipality_id), opstine: await opstineList(db), config: publicConfig(cs) };

  if (u.status !== 'active') {
    const row = await db.prepare('SELECT request_note, reject_reason, requested_at, decided_at FROM users WHERE email = ?').bind(u.email)
      .first<{ request_note: string; reject_reason: string; requested_at: string | null; decided_at: string | null }>();
    return c.json({
      ...base,
      zahtev: row ? { ime: u.name, opstina: mun(u.municipality_id), napomena: row.request_note, poslato: row.requested_at } : null,
      razlog: row?.reject_reason || '',
      odluceno: row?.decided_at ?? null,
    });
  }

  const a = await actorOf(db, u);
  const panel = canSeeAccessPanel(a);
  let naCekanju = 0;
  if (panel) {
    const { results } = await db.prepare("SELECT municipality_id FROM users WHERE status = 'pending'").all<{ municipality_id: number | null }>();
    naCekanju = results.filter(r => canDecideFor(cs.koordinatorOdobrava, a, r.municipality_id)).length;
  }
  const regionNames = new Map(ms.map(m => [m.region_id, m.region]));
  return c.json({
    ...base,
    stalniAdmin: u.bootstrap,
    // "Radim kao": opstine po regionima, redom kao u spisku
    radimKao: ms.filter(m => a.scope.actAs.has(m.id)).map(m => ({ id: m.id, name: m.name, region: m.region })),
    nadleznost: u.role === 'coordinator' ? {
      regioni: a.scope.items.regions.map(id => ({ id, name: regionNames.get(id) ?? '', opstina: ms.filter(m => m.region_id === id).length })),
      opstine: a.scope.items.municipalities.map(id => mun(id)).filter(Boolean),
      ukupno: a.scope.managed.size,
    } : null,
    pristup: panel,
    naCekanju,
  });
});
