-- v12: Índices de búsqueda avanzada sin acentos (pg_trgm + unaccent), subtypes_arr GIN e índice de damage

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

ALTER TABLE cards
  ADD COLUMN IF NOT EXISTS subtypes_arr TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS search_text TEXT NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION myl_sync_card_search_fields()
RETURNS TRIGGER AS $$
BEGIN
  NEW.subtypes_arr := COALESCE(
    ARRAY(
      SELECT DISTINCT LOWER(TRIM(st))
      FROM unnest(string_to_array(COALESCE(NEW.subtypes, ''), ',')) AS st
      WHERE TRIM(st) <> ''
      ORDER BY 1
    ),
    '{}'::text[]
  );

  NEW.search_text := LOWER(
    unaccent(
      CONCAT_WS(
        ' ',
        COALESCE(NEW.name, ''),
        COALESCE(NEW.normalized_name, ''),
        COALESCE(NEW.subtypes, ''),
        COALESCE(NEW.ability, '')
      )
    )
  );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_cards_sync_search_fields ON cards;

CREATE TRIGGER trg_cards_sync_search_fields
  BEFORE INSERT OR UPDATE OF name, normalized_name, ability, subtypes
  ON cards
  FOR EACH ROW
  EXECUTE FUNCTION myl_sync_card_search_fields();

-- Backfill de todas las cartas existentes
UPDATE cards
SET
  subtypes_arr = COALESCE(
    ARRAY(
      SELECT DISTINCT LOWER(TRIM(st))
      FROM unnest(string_to_array(COALESCE(subtypes, ''), ',')) AS st
      WHERE TRIM(st) <> ''
      ORDER BY 1
    ),
    '{}'::text[]
  ),
  search_text = LOWER(
    unaccent(
      CONCAT_WS(
        ' ',
        COALESCE(name, ''),
        COALESCE(normalized_name, ''),
        COALESCE(subtypes, ''),
        COALESCE(ability, '')
      )
    )
  );

CREATE INDEX IF NOT EXISTS idx_cards_subtypes_arr_gin
  ON cards USING GIN (subtypes_arr);

CREATE INDEX IF NOT EXISTS idx_cards_search_text_trgm
  ON cards USING GIN (search_text gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_cards_damage
  ON cards (damage);
