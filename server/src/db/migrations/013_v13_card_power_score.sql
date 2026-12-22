-- v13: Nivel interno de poder/calidad de carta (0-100) para ranking y filtrado anti-challa en combos

ALTER TABLE cards
  ADD COLUMN IF NOT EXISTS power_score SMALLINT NOT NULL DEFAULT 50
    CHECK (power_score >= 0 AND power_score <= 100);

CREATE INDEX IF NOT EXISTS idx_cards_power_score
  ON cards (power_score DESC);
