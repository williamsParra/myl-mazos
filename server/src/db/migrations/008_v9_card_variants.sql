-- v9: Soporte multi-arte y versiones (Clásica vs Rework) por carta + arte preferido por mazo
CREATE TABLE IF NOT EXISTS card_variants (
  id SERIAL PRIMARY KEY,
  card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  variant_key TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL,
  printing_label TEXT NOT NULL,
  image_url TEXT NOT NULL,
  is_rework BOOLEAN NOT NULL DEFAULT FALSE,
  cost INTEGER,
  damage INTEGER,
  ability TEXT NOT NULL DEFAULT '',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_card_variants_card_id ON card_variants (card_id);
CREATE INDEX IF NOT EXISTS idx_card_variants_card_default ON card_variants (card_id, is_default DESC);

ALTER TABLE deck_cards
  ADD COLUMN IF NOT EXISTS variant_id INTEGER REFERENCES card_variants(id) ON DELETE SET NULL;
