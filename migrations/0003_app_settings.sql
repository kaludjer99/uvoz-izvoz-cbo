-- Podesavanja aplikacije koja admin menja u Podesavanjima (pravila i liste vrednosti).
-- Ako kljuc ne postoji, vazi podrazumevana vrednost (public/shared/config.js ili promenljiva okruzenja).
CREATE TABLE app_settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,          -- JSON
  updated_by  TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL
);
