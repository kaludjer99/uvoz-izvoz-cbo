// GET /api/me: ko sam i u kom sam statusu. Radi za svaki status (i za one koji jos nemaju pristup).
import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { requireLogin } from '../authz/context';

export const me = new Hono<AppEnv>();

me.get('/', async c => {
  const u = requireLogin(c.get('user'));
  const db = c.env.DB;
  const mun = u.municipality_id
    ? await db.prepare(`SELECT m.id, m.name, r.name AS region FROM municipalities m JOIN regions r ON r.id = m.region_id WHERE m.id = ?`)
      .bind(u.municipality_id).first<{ id: number; name: string; region: string }>()
    : null;
  return c.json({
    email: u.email,
    ime: u.name,
    status: u.status,
    uloga: u.role,
    opstina: mun,
  });
});
