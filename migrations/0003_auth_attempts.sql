-- Rate-limit authentication attempts for registration and login.
CREATE TABLE IF NOT EXISTS auth_attempts (
  key TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_auth_attempts_key ON auth_attempts(key, created_at);
