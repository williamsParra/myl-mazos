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
  maybeboard: DeckCardEntry[];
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
    format:
      row.format === "libre" || row.format === "racial-libre"
        ? row.format
        : "racial-edicion",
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

  const [itemsRes, maybeRes] = await Promise.all([
    pool.query<{
      card_id: number;
      quantity: number;
      variant_id: number | null;
    }>(
      `SELECT card_id, quantity, variant_id FROM deck_cards WHERE deck_id = $1 ORDER BY card_id ASC`,
      [deckId],
    ),
    pool.query<{
      card_id: number;
      quantity: number;
      variant_id: number | null;
    }>(
      `SELECT card_id, quantity, variant_id FROM deck_maybeboard_cards WHERE deck_id = $1 ORDER BY added_at ASC, card_id ASC`,
      [deckId],
    ),
  ]);

  const allCardIds = [
    ...itemsRes.rows.map((r) => r.card_id),
    ...maybeRes.rows.map((r) => r.card_id),
  ];
  const cardMap = await getCardsByIds(allCardIds);
  const cards: DeckCardEntry[] = [];
  for (const item of itemsRes.rows) {
    const card = cardMap.get(item.card_id);
    if (card) {
      cards.push({ card, quantity: item.quantity, variantId: item.variant_id });
    }
  }
  const maybeboard: DeckCardEntry[] = [];
  for (const item of maybeRes.rows) {
    const card = cardMap.get(item.card_id);
    if (card) {
      maybeboard.push({ card, quantity: item.quantity, variantId: item.variant_id });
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
    maybeboard,
  };
}

export async function saveDeck(input: {
  id?: string;
  name: string;
  description: string;
  format?: string;
  cards: Array<{ cardId: number; quantity: number; variantId?: number | null }>;
  maybeboard?: Array<{ cardId: number; quantity: number; variantId?: number | null }>;
}): Promise<StoredDeckRecord | null> {
  const format = input.format ?? "racial-edicion";
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    let deckId = input.id;
    if (deckId) {
      const updated = await client.query<{ id: string }>(
        `UPDATE decks
         SET name = $2, description = $3, format = $4, updated_at = NOW()
         WHERE id = $1
         RETURNING id`,
        [deckId, input.name, input.description, format],
      );
      if (updated.rows.length === 0) {
        await client.query("ROLLBACK");
        return null;
      }
      await client.query("DELETE FROM deck_cards WHERE deck_id = $1", [deckId]);
    } else {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO decks (name, description, format)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [input.name, input.description, format],
      );
      deckId = inserted.rows[0]!.id;
    }

    // Agrega cantidades repetidas y ordena por cardId para evitar deadlocks en PUT concurrentes
    const merged = new Map<number, { quantity: number; variantId: number | null }>();
    for (const item of input.cards) {
      if (item.quantity <= 0) continue;
      const previous = merged.get(item.cardId);
      merged.set(item.cardId, {
        quantity: (previous?.quantity ?? 0) + item.quantity,
        variantId:
          item.variantId === undefined ? (previous?.variantId ?? null) : item.variantId,
      });
    }

    const sortedEntries = [...merged.entries()].sort((a, b) => a[0] - b[0]);
    if (sortedEntries.length > 0) {
      const cardIds = sortedEntries.map(([id]) => id);
      const quantities = sortedEntries.map(([, item]) => item.quantity);
      const variantIds = sortedEntries.map(([, item]) => item.variantId);
      await client.query(
        `INSERT INTO deck_cards (deck_id, card_id, quantity, variant_id)
         SELECT $1::uuid, u.card_id, u.quantity, u.variant_id
         FROM unnest($2::int[], $3::int[], $4::int[]) AS u(card_id, quantity, variant_id)`,
        [deckId, cardIds, quantities, variantIds],
      );
    }

    if (input.maybeboard !== undefined) {
      await client.query("DELETE FROM deck_maybeboard_cards WHERE deck_id = $1", [deckId]);
      const mergedMaybe = new Map<number, { quantity: number; variantId: number | null }>();
      for (const item of input.maybeboard) {
        if (item.quantity <= 0) continue;
        const previous = mergedMaybe.get(item.cardId);
        mergedMaybe.set(item.cardId, {
          quantity: (previous?.quantity ?? 0) + item.quantity,
          variantId:
            item.variantId === undefined ? (previous?.variantId ?? null) : item.variantId,
        });
      }
      const sortedMaybe = [...mergedMaybe.entries()].sort((a, b) => a[0] - b[0]);
      if (sortedMaybe.length > 0) {
        const cardIds = sortedMaybe.map(([id]) => id);
        const quantities = sortedMaybe.map(([, item]) => item.quantity);
        const variantIds = sortedMaybe.map(([, item]) => item.variantId);
        await client.query(
          `INSERT INTO deck_maybeboard_cards (deck_id, card_id, quantity, variant_id)
           SELECT $1::uuid, u.card_id, u.quantity, u.variant_id
           FROM unnest($2::int[], $3::int[], $4::int[]) AS u(card_id, quantity, variant_id)`,
          [deckId, cardIds, quantities, variantIds],
        );
      }
    }

    await client.query("COMMIT");
    return await getDeckById(deckId);
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // preservar error original
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteDeckById(deckId: string): Promise<boolean> {
  const res = await pool.query("DELETE FROM decks WHERE id = $1", [deckId]);
  return (res.rowCount ?? 0) > 0;
}
