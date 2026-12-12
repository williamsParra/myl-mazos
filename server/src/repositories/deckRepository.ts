import { pool } from "../db/pool.js";
import type { DeckCardEntry, DeckSummaryDTO } from "../types/domain.js";
import { getCardsByIds } from "./cardRepository.js";

export interface StoredDeckRecord {
  id: string;
  name: string;
  description: string;
  format: string;
  createdAt: string;
  updatedAt: string;
  cards: DeckCardEntry[];
}

export async function listDecks(): Promise<DeckSummaryDTO[]> {
  const res = await pool.query<{
    id: string;
    name: string;
    description: string;
    format: string;
    total_cards: string;
    created_at: Date;
    updated_at: Date;
  }>(`
    SELECT
      d.id,
      d.name,
      d.description,
      d.format,
      COALESCE(SUM(dc.quantity), 0)::text AS total_cards,
      d.created_at,
      d.updated_at
    FROM decks d
    LEFT JOIN deck_cards dc ON dc.deck_id = d.id
    GROUP BY d.id
    ORDER BY d.updated_at DESC
  `);

  return res.rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    format: row.format,
    totalCards: Number.parseInt(row.total_cards, 10),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  }));
}

export async function getDeckById(deckId: string): Promise<StoredDeckRecord | null> {
  const deckRes = await pool.query<{
    id: string;
    name: string;
    description: string;
    format: string;
    created_at: Date;
    updated_at: Date;
  }>(
    `SELECT id, name, description, format, created_at, updated_at
     FROM decks
     WHERE id = $1`,
    [deckId],
  );

  const deck = deckRes.rows[0];
  if (!deck) return null;

  const itemsRes = await pool.query<{ card_id: number; quantity: number }>(
    `SELECT card_id, quantity FROM deck_cards WHERE deck_id = $1 ORDER BY card_id ASC`,
    [deckId],
  );

  const cardMap = await getCardsByIds(itemsRes.rows.map((r) => r.card_id));
  const cards: DeckCardEntry[] = [];
  for (const item of itemsRes.rows) {
    const card = cardMap.get(item.card_id);
    if (card) {
      cards.push({ card, quantity: item.quantity });
    }
  }

  return {
    id: deck.id,
    name: deck.name,
    description: deck.description,
    format: deck.format,
    createdAt: deck.created_at.toISOString(),
    updatedAt: deck.updated_at.toISOString(),
    cards,
  };
}

export async function saveDeck(input: {
  id?: string;
  name: string;
  description: string;
  cards: Array<{ cardId: number; quantity: number }>;
}): Promise<StoredDeckRecord | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    let deckId = input.id;
    if (deckId) {
      const updated = await client.query<{ id: string }>(
        `UPDATE decks
         SET name = $2, description = $3, updated_at = NOW()
         WHERE id = $1
         RETURNING id`,
        [deckId, input.name, input.description],
      );
      if (updated.rows.length === 0) {
        await client.query("ROLLBACK");
        return null;
      }
      await client.query("DELETE FROM deck_cards WHERE deck_id = $1", [deckId]);
    } else {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO decks (name, description, format)
         VALUES ($1, $2, 'primer-bloque')
         RETURNING id`,
        [input.name, input.description],
      );
      deckId = inserted.rows[0]!.id;
    }

    // Agrega cantidades repetidas por si el cliente envía el mismo cardId dos veces
    const merged = new Map<number, number>();
    for (const item of input.cards) {
      if (item.quantity <= 0) continue;
      merged.set(item.cardId, (merged.get(item.cardId) ?? 0) + item.quantity);
    }

    for (const [cardId, quantity] of merged.entries()) {
      await client.query(
        `INSERT INTO deck_cards (deck_id, card_id, quantity)
         VALUES ($1, $2, $3)`,
        [deckId, cardId, quantity],
      );
    }

    await client.query("COMMIT");
    return await getDeckById(deckId);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteDeckById(deckId: string): Promise<boolean> {
  const res = await pool.query("DELETE FROM decks WHERE id = $1", [deckId]);
  return (res.rowCount ?? 0) > 0;
}
