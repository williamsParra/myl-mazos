-- v8: Permitir feedback sobre motores multi-carta ('engine') en combo_feedback
ALTER TABLE combo_feedback
  DROP CONSTRAINT IF EXISTS combo_feedback_kind_check;

ALTER TABLE combo_feedback
  ADD CONSTRAINT combo_feedback_kind_check
  CHECK (kind IN ('internal_combo', 'recommendation', 'explorer_combo', 'card_note', 'engine'));
