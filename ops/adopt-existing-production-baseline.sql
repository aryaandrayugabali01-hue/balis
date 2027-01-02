-- One-time operation for the existing production D1 only.
-- Execute only after a verified full export and schema comparison against staging.
-- This records the already-existing 0001 schema; it does not replay 0001 or touch application rows.
CREATE TABLE IF NOT EXISTS d1_migrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE,
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);
INSERT OR IGNORE INTO d1_migrations (name) VALUES ('0001_init.sql');
