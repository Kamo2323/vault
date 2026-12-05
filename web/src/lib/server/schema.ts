// Idempotent schema. Runs on first connection (local PGlite and Neon alike).
// Postgres only; keep it portable between PGlite and Neon (no extensions).

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  world TEXT NOT NULL CHECK (world IN ('mine','saved')),
  kind TEXT NOT NULL CHECK (kind IN ('skill','repo','mcp','website','image','reel','post','video')),
  title TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  body_md TEXT NOT NULL DEFAULT '',
  cover_url TEXT,
  cover_alt TEXT NOT NULL DEFAULT '',
  source_url TEXT,
  source_platform TEXT,
  note TEXT NOT NULL DEFAULT '',
  tags TEXT[] NOT NULL DEFAULT '{}',
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  match_keys TEXT[] NOT NULL DEFAULT '{}',
  local_key TEXT UNIQUE,
  graduated_to TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS items_world_kind ON items (world, kind, created_at DESC);
CREATE INDEX IF NOT EXISTS items_match_keys ON items USING GIN (match_keys);
-- 2026-11-13 additions: his own labels, X posts + videos, the notebook. Each statement is
-- idempotent and on one line where it has inner semicolons (db.ts splits on ";" + newline).
ALTER TABLE items ADD COLUMN IF NOT EXISTS labels TEXT[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS items_labels ON items USING GIN (labels);
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'items_kind_check' AND pg_get_constraintdef(oid) LIKE '%video%') THEN ALTER TABLE items DROP CONSTRAINT IF EXISTS items_kind_check; ALTER TABLE items ADD CONSTRAINT items_kind_check CHECK (kind IN ('skill','repo','mcp','website','image','reel','post','video')); END IF; END $$;
CREATE TABLE IF NOT EXISTS notebook (
  id TEXT PRIMARY KEY,
  body_md TEXT NOT NULL DEFAULT '',
  version INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('add','question')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed')),
  input_url TEXT,
  input_text TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  result_item_ids TEXT[] NOT NULL DEFAULT '{}',
  answer_md TEXT,
  error TEXT,
  source TEXT NOT NULL DEFAULT 'web' CHECK (source IN ('web','shortcut')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  claimed_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS jobs_status ON jobs (status, created_at);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('user','agent')),
  body TEXT NOT NULL DEFAULT '',
  job_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_created ON messages (created_at);

CREATE TABLE IF NOT EXISTS credentials (
  id TEXT PRIMARY KEY,
  public_key TEXT NOT NULL,
  counter BIGINT NOT NULL DEFAULT 0,
  transports TEXT[] NOT NULL DEFAULT '{}',
  device_name TEXT NOT NULL DEFAULT 'Device',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  credential_id TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  purpose TEXT NOT NULL,
  context JSONB NOT NULL DEFAULT '{}'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS device_requests (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  device_name TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','denied','used','expired')),
  approved_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS setup_codes (
  code_hash TEXT PRIMARY KEY,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL DEFAULT 'add' CHECK (scope IN ('add')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS helper_status (
  id INT PRIMARY KEY DEFAULT 1,
  last_seen_at TIMESTAMPTZ,
  version TEXT NOT NULL DEFAULT '',
  host TEXT NOT NULL DEFAULT ''
);
`
