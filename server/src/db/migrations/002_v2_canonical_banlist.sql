ALTER TABLE cards
  ADD COLUMN IF NOT EXISTS is_rework BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_oro_inicial BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS ban_status TEXT NOT NULL DEFAULT 'legal',
  ADD COLUMN IF NOT EXISTS ban_limit INTEGER,
  ADD COLUMN IF NOT EXISTS subtypes TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS source_tag TEXT NOT NULL DEFAULT 'canonical',
  ADD COLUMN IF NOT EXISTS printings JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_cards_ban_status ON cards(ban_status);
CREATE INDEX IF NOT EXISTS idx_cards_subtypes ON cards(subtypes);
CREATE INDEX IF NOT EXISTS idx_cards_is_rework ON cards(is_rework);

CREATE TABLE IF NOT EXISTS banlist_rules (
  normalized_name TEXT PRIMARY KEY,
  card_name TEXT NOT NULL,
  edition_scope TEXT NOT NULL DEFAULT 'espada-sagrada',
  ban_status TEXT NOT NULL,
  max_copies INTEGER NOT NULL,
  source_url TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sync_metadata (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
