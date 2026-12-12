-- v4: Estructura semántica JSONB para habilidades de cartas, motor de sinergias y analizador de mazos
ALTER TABLE cards
  ADD COLUMN IF NOT EXISTS semantics JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_cards_semantics_gin
  ON cards USING GIN (semantics);
