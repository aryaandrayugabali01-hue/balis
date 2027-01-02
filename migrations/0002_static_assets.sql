-- Preserve the legacy Pages asset archive in the managed migration sequence.
-- This is intentionally idempotent because the existing production D1 already contains it.
CREATE TABLE IF NOT EXISTS static_assets (
  path TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  chunk_data TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  PRIMARY KEY (path, chunk_index)
);
