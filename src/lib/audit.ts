// Dnevnik izmena. Nikad ne upisivati JMBG, telefon ni adresu u details.
import { nowIso } from './util';

export interface AuditEntry {
  actor: string;
  actingAs?: number | null;
  action: string;
  entity: string;
  entityId?: string | number;
  details?: Record<string, unknown>;
}

export const audit = (db: D1Database, e: AuditEntry) =>
  db.prepare(`INSERT INTO audit_log (at, actor_email, acting_as_municipality, action, entity, entity_id, details_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(nowIso(), e.actor, e.actingAs ?? null, e.action, e.entity, String(e.entityId ?? ''), JSON.stringify(e.details ?? {}));
