import { pool } from "../db/pool.js";

export type ComboFeedbackKind =
  | "internal_combo"
  | "recommendation"
  | "explorer_combo"
  | "card_note"
  | "engine";
export type ComboFeedbackVerdict = "good" | "bad" | "note";

export interface ComboFeedbackRecord {
  feedbackKey: string;
  kind: ComboFeedbackKind;
  cardAId: number | null;
  cardBId: number | null;
  cardAName: string;
  cardBName: string;
  category: string;
  explanation: string;
  verdict: ComboFeedbackVerdict;
  note: string;
  format: string;
  deckName: string;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertComboFeedbackInput {
  feedbackKey: string;
  kind: ComboFeedbackKind;
  cardAId: number | null;
  cardBId: number | null;
  cardAName: string;
  cardBName: string;
  category: string;
  explanation: string;
  verdict: ComboFeedbackVerdict;
  note: string;
  format: string;
  deckName: string;
}

interface FeedbackRow {
  feedback_key: string;
  kind: ComboFeedbackKind;
  card_a_id: number | null;
  card_b_id: number | null;
  card_a_name: string;
  card_b_name: string;
  category: string;
  explanation: string;
  verdict: ComboFeedbackVerdict;
  note: string;
  format: string;
  deck_name: string;
  created_at: Date;
  updated_at: Date;
}

function mapRow(r: FeedbackRow): ComboFeedbackRecord {
  return {
    feedbackKey: r.feedback_key,
    kind: r.kind,
    cardAId: r.card_a_id,
    cardBId: r.card_b_id,
    cardAName: r.card_a_name,
    cardBName: r.card_b_name,
    category: r.category,
    explanation: r.explanation,
    verdict: r.verdict,
    note: r.note,
    format: r.format,
    deckName: r.deck_name,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
  };
}

export async function listComboFeedback(): Promise<ComboFeedbackRecord[]> {
  const res = await pool.query<FeedbackRow>(
    `SELECT * FROM combo_feedback ORDER BY updated_at DESC`,
  );
  return res.rows.map(mapRow);
}

export async function upsertComboFeedback(
  input: UpsertComboFeedbackInput,
): Promise<ComboFeedbackRecord> {
  const res = await pool.query<FeedbackRow>(
    `INSERT INTO combo_feedback (
       feedback_key, kind, card_a_id, card_b_id,
       card_a_name, card_b_name, category, explanation,
       verdict, note, format, deck_name, updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
     ON CONFLICT (feedback_key) DO UPDATE SET
       kind = EXCLUDED.kind,
       card_a_id = EXCLUDED.card_a_id,
       card_b_id = EXCLUDED.card_b_id,
       card_a_name = EXCLUDED.card_a_name,
       card_b_name = EXCLUDED.card_b_name,
       category = EXCLUDED.category,
       explanation = EXCLUDED.explanation,
       verdict = EXCLUDED.verdict,
       note = EXCLUDED.note,
       format = EXCLUDED.format,
       deck_name = EXCLUDED.deck_name,
       updated_at = NOW()
     RETURNING *`,
    [
      input.feedbackKey,
      input.kind,
      input.cardAId,
      input.cardBId,
      input.cardAName,
      input.cardBName,
      input.category,
      input.explanation,
      input.verdict,
      input.note,
      input.format,
      input.deckName,
    ],
  );
  return mapRow(res.rows[0]!);
}

export async function deleteComboFeedback(feedbackKey: string): Promise<boolean> {
  const res = await pool.query(`DELETE FROM combo_feedback WHERE feedback_key = $1`, [feedbackKey]);
  return (res.rowCount ?? 0) > 0;
}

export interface BadFeedbackFilter {
  pairKeys: Set<string>;
  engineKeys: Set<string>;
}

export function makeCanonicalPairKey(cardAId: number, cardBId: number): string {
  const minId = Math.min(cardAId, cardBId);
  const maxId = Math.max(cardAId, cardBId);
  return `${minId}:${maxId}`;
}

export async function getBadFeedbackFilter(): Promise<BadFeedbackFilter> {
  const res = await pool.query<{
    feedback_key: string;
    kind: ComboFeedbackKind;
    card_a_id: number | null;
    card_b_id: number | null;
  }>(
    `SELECT feedback_key, kind, card_a_id, card_b_id
     FROM combo_feedback
     WHERE verdict = 'bad'`,
  );

  const pairKeys = new Set<string>();
  const engineKeys = new Set<string>();

  for (const row of res.rows) {
    if (row.kind === "engine") {
      engineKeys.add(row.feedback_key);
    } else if (
      (row.kind === "explorer_combo" ||
        row.kind === "internal_combo" ||
        row.kind === "recommendation") &&
      row.card_a_id !== null &&
      row.card_b_id !== null
    ) {
      pairKeys.add(makeCanonicalPairKey(row.card_a_id, row.card_b_id));
    }
  }

  return { pairKeys, engineKeys };
}
