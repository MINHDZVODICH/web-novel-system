CREATE TABLE IF NOT EXISTS import_sources (
  name text PRIMARY KEY,
  checksum text NOT NULL,
  payload jsonb NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS catalog_works (
  id uuid PRIMARY KEY,
  source_key text NOT NULL UNIQUE,
  slug text NOT NULL,
  medium text NOT NULL CHECK (medium IN ('novel','comic')),
  title text NOT NULL,
  metadata jsonb NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (medium, slug)
);
