-- v7: Registro persistente de evaluación de combos y recomendaciones (Bueno / Malo + nota opcional)
CREATE TABLE IF NOT EXISTS combo_feedback (
  feedback_key TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('internal_combo', 'recommendation', 'explorer_combo')),
  card_a_id INTEGER REFERENCES cards(id) ON DELETE SET NULL,
  card_b_id INTEGER REFERENCES cards(id) ON DELETE SET NULL,
  card_a_name TEXT NOT NULL,
  card_b_name TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  explanation TEXT NOT NULL DEFAULT '',
  verdict TEXT NOT NULL CHECK (verdict IN ('good', 'bad')),
  note TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL DEFAULT 'racial-edicion',
  deck_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_combo_feedback_verdict ON combo_feedback (verdict, updated_at DESC);
