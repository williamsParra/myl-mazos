-- v11: Deck Snapshots (version history) and Maybeboard (side-pool)

CREATE TABLE IF NOT EXISTS deck_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id UUID NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL DEFAULT 'racial-edicion',
  total_cards INTEGER NOT NULL DEFAULT 0,
  cards_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deck_snapshots_deck_created
  ON deck_snapshots (deck_id, created_at DESC);

CREATE TABLE IF NOT EXISTS deck_maybeboard_cards (
  deck_id UUID NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1 AND quantity <= 50),
  variant_id INTEGER REFERENCES card_variants(id) ON DELETE SET NULL,
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (deck_id, card_id)
);

CREATE INDEX IF NOT EXISTS idx_deck_maybeboard_deck
  ON deck_maybeboard_cards (deck_id);
