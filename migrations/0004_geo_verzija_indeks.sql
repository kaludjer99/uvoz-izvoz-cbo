-- Stednja citanja u D1, bez izmene podataka.
-- 1) Verzija spiska opstina: svaka izmena tabela municipalities ili regions (iz aplikacije, rucno ili migracijom)
--    upisuje novu vrednost kljuca _geo_verzija u app_settings. Aplikacija drzi spisak opstina u kesu
--    i ponovo ga cita samo kad se verzija promeni (vidi src/lib/geo.ts).
-- 2) Indeks za "kada je kome uklonjen pristup" (kartica Pristup), da se ne cita ceo dnevnik izmena.
CREATE TRIGGER geo_v_mun_ins AFTER INSERT ON municipalities BEGIN
  INSERT OR REPLACE INTO app_settings (key, value, updated_by, updated_at) VALUES ('_geo_verzija', json_quote(lower(hex(randomblob(8)))), 'baza', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
END;
CREATE TRIGGER geo_v_mun_upd AFTER UPDATE ON municipalities BEGIN
  INSERT OR REPLACE INTO app_settings (key, value, updated_by, updated_at) VALUES ('_geo_verzija', json_quote(lower(hex(randomblob(8)))), 'baza', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
END;
CREATE TRIGGER geo_v_mun_del AFTER DELETE ON municipalities BEGIN
  INSERT OR REPLACE INTO app_settings (key, value, updated_by, updated_at) VALUES ('_geo_verzija', json_quote(lower(hex(randomblob(8)))), 'baza', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
END;
CREATE TRIGGER geo_v_reg_ins AFTER INSERT ON regions BEGIN
  INSERT OR REPLACE INTO app_settings (key, value, updated_by, updated_at) VALUES ('_geo_verzija', json_quote(lower(hex(randomblob(8)))), 'baza', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
END;
CREATE TRIGGER geo_v_reg_upd AFTER UPDATE ON regions BEGIN
  INSERT OR REPLACE INTO app_settings (key, value, updated_by, updated_at) VALUES ('_geo_verzija', json_quote(lower(hex(randomblob(8)))), 'baza', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
END;
CREATE TRIGGER geo_v_reg_del AFTER DELETE ON regions BEGIN
  INSERT OR REPLACE INTO app_settings (key, value, updated_by, updated_at) VALUES ('_geo_verzija', json_quote(lower(hex(randomblob(8)))), 'baza', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
END;
CREATE INDEX IF NOT EXISTS audit_log_action ON audit_log(action, entity_id, at);
