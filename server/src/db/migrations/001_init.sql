CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS editions (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  image_url TEXT,
  release_date TEXT,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS card_types (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS races (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rarities (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cards (
  id INTEGER PRIMARY KEY,
  edid TEXT NOT NULL,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  edition_id INTEGER NOT NULL REFERENCES editions(id) ON DELETE CASCADE,
  type_id INTEGER NOT NULL REFERENCES card_types(id),
  race_id INTEGER NOT NULL REFERENCES races(id),
  rarity_id INTEGER NOT NULL REFERENCES rarities(id),
  cost INTEGER,
  damage INTEGER,
  ability TEXT NOT NULL DEFAULT '',
  flavour TEXT NOT NULL DEFAULT '',
  keywords_mask INTEGER NOT NULL DEFAULT 0,
  is_unique BOOLEAN NOT NULL DEFAULT FALSE,
  is_basic_gold BOOLEAN NOT NULL DEFAULT FALSE,
  max_copies INTEGER NOT NULL DEFAULT 3,
  image_url TEXT NOT NULL,
  raw_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (edition_id, edid)
);

CREATE INDEX IF NOT EXISTS idx_cards_edition_id ON cards(edition_id);
CREATE INDEX IF NOT EXISTS idx_cards_type_id ON cards(type_id);
CREATE INDEX IF NOT EXISTS idx_cards_race_id ON cards(race_id);
CREATE INDEX IF NOT EXISTS idx_cards_normalized_name ON cards(normalized_name);
CREATE INDEX IF NOT EXISTS idx_cards_cost ON cards(cost);

CREATE TABLE IF NOT EXISTS decks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL DEFAULT 'primer-bloque',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS deck_cards (
  deck_id UUID NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (deck_id, card_id)
);

CREATE INDEX IF NOT EXISTS idx_deck_cards_deck_id ON deck_cards(deck_id);
