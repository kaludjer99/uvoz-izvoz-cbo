// Ogranicenje broja dogadjaja po kljucu u vremenskom prozoru (brojac u D1, bez dodatnog bindinga).
import { agoMs, nowIso } from './util';

export async function countEvents(db: D1Database, key: string, windowMs: number): Promise<number> {
  const r = await db.prepare('SELECT COUNT(*) AS n FROM rate_events WHERE key = ? AND at > ?').bind(key, agoMs(windowMs)).first<{ n: number }>();
  return r?.n ?? 0;
}

/** Upis jednog dogadjaja (kao naredba za batch). Usput brise dogadjaje starije od 2 dana. */
export const recordEvent = (db: D1Database, key: string) =>
  db.prepare('INSERT INTO rate_events (key, at) VALUES (?, ?)').bind(key, nowIso());

export const pruneEvents = (db: D1Database) =>
  db.prepare('DELETE FROM rate_events WHERE at < ?').bind(agoMs(2 * 864e5));

/** Da li je bilo koji od kljuceva presao svoj limit. */
export async function overLimit(db: D1Database, rules: Array<[key: string, max: number, windowMs: number]>): Promise<boolean> {
  for (const [key, max, win] of rules) if ((await countEvents(db, key, win)) >= max) return true;
  return false;
}
