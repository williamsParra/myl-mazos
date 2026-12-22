import { pool } from "../db/pool.js";
import type {
  DeckFormatMode,
  DeckSnapshotCardEntry,
  DeckSnapshotDTO,
} from "../types/domain.js";

function normalizeFormat(raw: string): DeckFormatMode {
  if (raw === "libre" || raw === "racial-libre") return raw;
  return "racial-edicion";
}

function parseSnapshotCards(raw: unknown): DeckSnapshotCardEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: DeckSnapshotCardEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const cardId = Number(obj.cardId);
    const quantity = Number(obj.quantity);
    if (!Number.isInteger(cardId) || cardId <= 0) continue;
    if (!Number.isInteger(quantity) || quantity <= 0) continue;
    entries.push({
      cardId,
      quantity,
      variantId: typeof obj.variantId === "number" ? obj.variantId : null,
      cardName: typeof obj.cardName === "string" ? obj.cardName : `Carta #${cardId}`,
      typeSlug: typeof obj.typeSlug === "string" ? obj.typeSlug : "aliado",
      cost: typeof obj.cost === "number" ? obj.cost : null,
    });
  }
  return entries;
}

interface SnapshotRow {
  id: string;
  deck_id: string;
  label: string;
  notes: string;
  format: string;
  total_cards: number;
  cards_json: unknown;
  created_at: Date;
}

function mapRow(row: SnapshotRow): DeckSnapshotDTO {
  return {
    id: row.id,
    deckId: row.deck_id,
    label: row.label,
    notes: row.notes,
    format: normalizeFormat(row.format),
    totalCards: row.total_cards,
    cards: parseSnapshotCards(row.cards_json),
    createdAt: row.created_at.toISOString(),
  };
}

export async function listDeckSnapshots(deckId: string): Promise<DeckSnapshotDTO[]> {
  const res = await pool.query<SnapshotRow>(
    `SELECT id, deck_id, label, notes, format, total_cards, cards_json, created_at
     FROM deck_snapshots
     WHERE deck_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [deckId],
  );
  return res.rows.map(mapRow);
}

export async function getDeckSnapshotById(
  deckId: string,
  snapshotId: string,
): Promise<DeckSnapshotDTO | null> {
  const res = await pool.query<SnapshotRow>(
    `SELECT id, deck_id, label, notes, format, total_cards, cards_json, created_at
     FROM deck_snapshots
     WHERE id = $1 AND deck_id = $2`,
    [snapshotId, deckId],
  );
  const row = res.rows[0];
  return row ? mapRow(row) : null;
}

export async function createDeckSnapshot(input: {
  deckId: string;
  label: string;
  notes: string;
  format: DeckFormatMode;
  cards: DeckSnapshotCardEntry[];
}): Promise<DeckSnapshotDTO> {
  const totalCards = input.cards.reduce((sum, item) => sum + item.quantity, 0);
  const res = await pool.query<SnapshotRow>(
    `INSERT INTO deck_snapshots (deck_id, label, notes, format, total_cards, cards_json)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)
     RETURNING id, deck_id, label, notes, format, total_cards, cards_json, created_at`,
    [
      input.deckId,
      input.label,
      input.notes,
      input.format,
      totalCards,
      JSON.stringify(input.cards),
    ],
  );
  return mapRow(res.rows[0]!);
}

export async function deleteDeckSnapshot(
  deckId: string,
  snapshotId: string,
): Promise<boolean> {
  const res = await pool.query(
    `DELETE FROM deck_snapshots WHERE id = $1 AND deck_id = $2`,
    [snapshotId, deckId],
  );
  return (res.rowCount ?? 0) > 0;
}
