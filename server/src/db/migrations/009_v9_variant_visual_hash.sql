-- v9: Hash perceptual (dHash 64-bit) y deduplicación visual de artes en card_variants
ALTER TABLE card_variants
  ADD COLUMN IF NOT EXISTS art_dhash TEXT,
  ADD COLUMN IF NOT EXISTS is_visual_duplicate BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS merged_printings TEXT[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_card_variants_visible
  ON card_variants (card_id, is_visual_duplicate, is_default DESC, is_rework DESC, id ASC);
