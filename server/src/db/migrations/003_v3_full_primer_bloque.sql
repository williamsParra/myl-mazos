DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_cards_ban_status'
  ) THEN
    ALTER TABLE cards
      ADD CONSTRAINT chk_cards_ban_status
      CHECK (ban_status IN ('legal', 'banned', 'limited-1', 'limited-2', 'special-6'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_banlist_rules_ban_status'
  ) THEN
    ALTER TABLE banlist_rules
      ADD CONSTRAINT chk_banlist_rules_ban_status
      CHECK (ban_status IN ('legal', 'banned', 'limited-1', 'limited-2', 'special-6'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_cards_edition_type ON cards(edition_id, type_id);
CREATE INDEX IF NOT EXISTS idx_cards_edition_race ON cards(edition_id, race_id);
CREATE INDEX IF NOT EXISTS idx_deck_cards_card_id ON deck_cards(card_id);
