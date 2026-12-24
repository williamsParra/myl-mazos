-- v14: Endurecimiento determinista de esquema, formatos válidos e índices de integridad/inventario

-- 1. Normalizar formatos legacy en decks y deck_snapshots antes de aplicar CHECK constraints
UPDATE decks
SET format = 'racial-edicion'
WHERE format IS NULL
   OR format NOT IN ('racial-edicion', 'racial-libre', 'libre');

ALTER TABLE decks
  ALTER COLUMN format SET DEFAULT 'racial-edicion';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_decks_format'
  ) THEN
    ALTER TABLE decks
      ADD CONSTRAINT chk_decks_format
      CHECK (format IN ('racial-edicion', 'racial-libre', 'libre'));
  END IF;
END $$;

UPDATE deck_snapshots
SET format = 'racial-edicion'
WHERE format IS NULL
   OR format NOT IN ('racial-edicion', 'racial-libre', 'libre');

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_deck_snapshots_format'
  ) THEN
    ALTER TABLE deck_snapshots
      ADD CONSTRAINT chk_deck_snapshots_format
      CHECK (format IN ('racial-edicion', 'racial-libre', 'libre'));
  END IF;
END $$;

-- 2. Índices parciales para joins de variantes y filtro server-side de inventario
CREATE INDEX IF NOT EXISTS idx_deck_cards_variant_id
  ON deck_cards (variant_id)
  WHERE variant_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_deck_maybeboard_variant_id
  ON deck_maybeboard_cards (variant_id)
  WHERE variant_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_inventory_items_variant_id
  ON inventory_items (variant_id)
  WHERE variant_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_inventory_items_owned_positive
  ON inventory_items (card_id)
  WHERE owned_qty > 0;
