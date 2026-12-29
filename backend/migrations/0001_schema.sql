-- Brasaferro: esquema do banco (Cloudflare D1 / SQLite).
-- Nenhum dado pessoal de visitante é guardado: só contagens e um código diário sem volta.

-- ---------- administração ----------
CREATE TABLE admins (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  totp_secret TEXT NOT NULL,                      -- cifrado (AES-GCM)
  totp_enabled INTEGER NOT NULL DEFAULT 0,
  totp_last_step INTEGER NOT NULL DEFAULT 0,      -- impede reusar um código
  role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
  failed_count INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  disabled INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_login_at INTEGER
);

CREATE TABLE recovery_codes (
  id INTEGER PRIMARY KEY,
  admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  used_at INTEGER
);

CREATE TABLE enrollments (
  token_hash TEXT PRIMARY KEY,
  admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE invites (
  token_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL COLLATE NOCASE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
  created_by INTEGER REFERENCES admins(id) ON DELETE SET NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,                    -- o cookie nunca é guardado em claro
  admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_admin ON sessions(admin_id);

-- ---------- conteúdo ----------
CREATE TABLE releases (
  version TEXT PRIMARY KEY,
  released_on TEXT NOT NULL,
  title TEXT NOT NULL,
  notes TEXT NOT NULL,                            -- lista JSON de frases
  published INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE release_files (
  id INTEGER PRIMARY KEY,
  version TEXT NOT NULL REFERENCES releases(version) ON DELETE CASCADE,
  name TEXT NOT NULL,
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  url TEXT NOT NULL,
  UNIQUE (version, name)
);

CREATE TABLE news (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 0,
  published_at INTEGER,
  created_by INTEGER REFERENCES admins(id) ON DELETE SET NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE catalog (                            -- copiado do próprio jogo
  kind TEXT NOT NULL CHECK (kind IN ('character', 'equipment', 'map', 'boss')),
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  data TEXT NOT NULL,
  game_version TEXT NOT NULL,
  PRIMARY KEY (kind, key)
);

CREATE TABLE media (
  id INTEGER PRIMARY KEY,
  file TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'video')),
  caption TEXT NOT NULL,
  categories TEXT NOT NULL DEFAULT '',
  hidden INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

-- ---------- estatísticas ----------
CREATE TABLE events (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  day TEXT NOT NULL,                              -- AAAA-MM-DD no fuso do projeto
  hour INTEGER NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('view', 'download')),
  page TEXT NOT NULL,
  referrer TEXT NOT NULL DEFAULT '',
  visitor TEXT NOT NULL                           -- muda todo dia
);
CREATE INDEX events_day ON events(day, type);
CREATE INDEX events_at ON events(at);

CREATE TABLE daily_stats (                        -- totais sem identificador
  day TEXT NOT NULL,
  metric TEXT NOT NULL,
  key TEXT NOT NULL DEFAULT '',
  value INTEGER NOT NULL,
  PRIMARY KEY (day, metric, key)
);

-- ---------- segurança e operação ----------
CREATE TABLE security_log (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  ip TEXT NOT NULL,                               -- já reduzido
  ip_hash TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT ''
);
CREATE INDEX security_at ON security_log(at);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  admin_id INTEGER REFERENCES admins(id) ON DELETE SET NULL,
  username TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT ''
);
CREATE INDEX audit_at ON audit_log(at);

CREATE TABLE errors (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  route TEXT NOT NULL,
  message TEXT NOT NULL
);

CREATE TABLE rate_limits (
  key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (key, window_start)
);

CREATE TABLE jobs (
  name TEXT PRIMARY KEY,
  last_run_at INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  detail TEXT NOT NULL DEFAULT ''
);
