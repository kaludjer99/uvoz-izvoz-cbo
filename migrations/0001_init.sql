-- Uvoz/izvoz kontrolora: osnovna sema.
-- Vremena su ISO 8601 u UTC (npr. 2026-11-30T12:00:00.000Z).

-- ===================== Regioni i opstine =====================

CREATE TABLE regions (
  id      INTEGER PRIMARY KEY,
  name    TEXT NOT NULL UNIQUE,
  sort    INTEGER NOT NULL DEFAULT 0,
  active  INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);

-- map_name: ime opstine u public/data/mapa.json. Odvojeno od name, da preimenovanje ne pokvari mapu.
CREATE TABLE municipalities (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  region_id  INTEGER NOT NULL REFERENCES regions(id),
  map_name   TEXT,
  sort       INTEGER NOT NULL DEFAULT 0,
  active     INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);
CREATE INDEX municipalities_region ON municipalities(region_id);

-- ===================== Nalozi =====================

-- password_hash: PBKDF2-SHA256 ('pbkdf2$<iteracije>$<so>$<hes>'). Prazno = nalog jos nema lozinku (ceka pozivni link).
-- Lozinka se nikad ne cuva, samo hes.
CREATE TABLE users (
  email            TEXT PRIMARY KEY CHECK (email = lower(email)),
  password_hash    TEXT NOT NULL DEFAULT '',
  name             TEXT NOT NULL DEFAULT '',
  municipality_id  INTEGER REFERENCES municipalities(id),
  role             TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'coordinator', 'admin')),
  status           TEXT NOT NULL CHECK (status IN ('pending', 'active', 'rejected', 'disabled')),
  request_note     TEXT NOT NULL DEFAULT '',
  reject_reason    TEXT NOT NULL DEFAULT '',
  requested_at     TEXT,
  decided_by       TEXT,
  decided_at       TEXT,
  created_by       TEXT NOT NULL DEFAULT '',
  created_at       TEXT NOT NULL,
  last_login_at    TEXT
);
CREATE INDEX users_status ON users(status);
CREATE INDEX users_municipality ON users(municipality_id);

-- Nadleznost koordinatora: ceo region ILI jedna opstina po redu.
CREATE TABLE user_scopes (
  email            TEXT NOT NULL REFERENCES users(email) ON DELETE CASCADE,
  region_id        INTEGER REFERENCES regions(id),
  municipality_id  INTEGER REFERENCES municipalities(id),
  CHECK ((region_id IS NULL) <> (municipality_id IS NULL))
);
CREATE UNIQUE INDEX user_scopes_uniq ON user_scopes(email, ifnull(region_id, 0), ifnull(municipality_id, 0));

-- Istorija svih zahteva za pristup (za oznake "ranije odbijen" i za ogranicenje broja zahteva).
CREATE TABLE access_requests (
  id                 INTEGER PRIMARY KEY,
  email              TEXT NOT NULL,
  name               TEXT NOT NULL,
  municipality_text  TEXT NOT NULL DEFAULT '',
  municipality_id    INTEGER REFERENCES municipalities(id),
  note               TEXT NOT NULL DEFAULT '',
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  decided_by         TEXT,
  decided_at         TEXT,
  reason             TEXT NOT NULL DEFAULT ''
);
CREATE INDEX access_requests_email ON access_requests(email, created_at);
CREATE INDEX access_requests_status ON access_requests(status);

-- ===================== Prijava =====================

-- Sesije: u kolacicu je nasumican token, ovde samo njegov SHA-256.
CREATE TABLE sessions (
  token_hash  TEXT PRIMARY KEY,
  email       TEXT NOT NULL REFERENCES users(email) ON DELETE CASCADE,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  ip          TEXT NOT NULL DEFAULT '',
  user_agent  TEXT NOT NULL DEFAULT ''
);
CREATE INDEX sessions_email ON sessions(email);
CREATE INDEX sessions_expires ON sessions(expires_at);

-- Jednokratni linkovi za postavljanje lozinke (novi nalog ili zaboravljena lozinka). Samo SHA-256 tokena.
CREATE TABLE invites (
  token_hash  TEXT PRIMARY KEY,
  email       TEXT NOT NULL REFERENCES users(email) ON DELETE CASCADE,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  created_by  TEXT NOT NULL DEFAULT '',
  used_at     TEXT
);
CREATE INDEX invites_email ON invites(email);

-- Zahtevi "Zaboravljena lozinka?". Admin (ili koordinator) ih vidi na kartici Pristup.
CREATE TABLE password_resets (
  email  TEXT PRIMARY KEY REFERENCES users(email) ON DELETE CASCADE,
  at     TEXT NOT NULL,
  ip     TEXT NOT NULL DEFAULT ''
);

-- Brojac za ogranicenja (pogresne lozinke, zahtevi za pristup, upisi). key npr. 'login-email:x@y.rs'.
CREATE TABLE rate_events (
  key  TEXT NOT NULL,
  at   TEXT NOT NULL
);
CREATE INDEX rate_events_key ON rate_events(key, at);

-- ===================== Zahtevi i mesta =====================

CREATE TABLE requests (
  id               TEXT PRIMARY KEY,
  municipality_id  INTEGER NOT NULL REFERENCES municipalities(id),
  function         TEXT NOT NULL,
  priority         TEXT NOT NULL,
  voting           TEXT NOT NULL,
  note             TEXT NOT NULL DEFAULT '',
  created_by       TEXT NOT NULL,
  created_at       TEXT NOT NULL,
  updated_by       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  legacy_group     TEXT UNIQUE
);
CREATE INDEX requests_municipality ON requests(municipality_id);

-- Jedno mesto = jedan kontrolor. seq odredjuje redosled (prvo slobodno se popunjava, poslednja otvorena se otkazuju).
CREATE TABLE slots (
  id                     TEXT PRIMARY KEY,
  request_id             TEXT NOT NULL REFERENCES requests(id),
  seq                    INTEGER NOT NULL,
  status                 TEXT NOT NULL DEFAULT 'Otvoren' CHECK (status IN ('Otvoren', 'Popunjen', 'Otkazan')),
  giver_municipality_id  INTEGER REFERENCES municipalities(id),
  filled_by              TEXT,
  filled_at              TEXT,
  first_name             TEXT,
  last_name              TEXT,
  jmbg                   TEXT,
  residence_place        TEXT,
  residence_address      TEXT,
  phone                  TEXT,
  email                  TEXT,
  training               TEXT,
  own_accommodation      TEXT CHECK (own_accommodation IN ('Da', 'Ne')),
  own_transport          TEXT CHECK (own_transport IN ('Da', 'Ne')),
  contacted              INTEGER NOT NULL DEFAULT 0 CHECK (contacted IN (0, 1)),
  comment                TEXT NOT NULL DEFAULT '',
  updated_by             TEXT NOT NULL,
  updated_at             TEXT NOT NULL,
  legacy_id              TEXT UNIQUE
);
CREATE INDEX slots_request ON slots(request_id, status, seq);
CREATE INDEX slots_giver ON slots(giver_municipality_id);
-- Isti JMBG ne sme biti na dva mesta koja nisu otkazana.
CREATE UNIQUE INDEX slots_jmbg ON slots(jmbg) WHERE jmbg IS NOT NULL AND status <> 'Otkazan';

-- ===================== Dnevnik izmena =====================

-- Bez JMBG-a, telefona i adrese u details_json.
CREATE TABLE audit_log (
  id                      INTEGER PRIMARY KEY,
  at                      TEXT NOT NULL,
  actor_email             TEXT NOT NULL,
  acting_as_municipality  INTEGER,
  action                  TEXT NOT NULL,
  entity                  TEXT NOT NULL,
  entity_id               TEXT NOT NULL DEFAULT '',
  details_json            TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX audit_log_at ON audit_log(at);
CREATE INDEX audit_log_entity ON audit_log(entity, entity_id);
