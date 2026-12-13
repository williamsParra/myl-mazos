-- v7: Permitir notas/reportes en cartas individuales ('card_note') y veredicto 'note' (solo nota)
ALTER TABLE combo_feedback
  DROP CONSTRAINT IF EXISTS combo_feedback_kind_check;

ALTER TABLE combo_feedback
  ADD CONSTRAINT combo_feedback_kind_check
  CHECK (kind IN ('internal_combo', 'recommendation', 'explorer_combo', 'card_note'));

ALTER TABLE combo_feedback
  DROP CONSTRAINT IF EXISTS combo_feedback_verdict_check;

ALTER TABLE combo_feedback
  ADD CONSTRAINT combo_feedback_verdict_check
  CHECK (verdict IN ('good', 'bad', 'note'));
