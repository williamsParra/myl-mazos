import { pool } from "../db/pool.js";
import type { CardCondition, CardDTO, InventoryItemDTO } from "../types/domain.js";
import { getCardsByIds, getVariantsByIds } from "./cardRepository.js";

export interface UpsertInventoryItemInput {
  cardId: number;
  ownedQty: number;
  forSaleQty: number;
  unitPriceClp: number | null;
  condition: CardCondition;
  note: string;
  variantId: number | null;
}

interface InventoryRow {
  card_id: number;
  owned_qty: number;
  for_sale_qty: number;
  unit_price_clp: number | null;
  condition: CardCondition;
  note: string;
  variant_id: number | null;
  created_at: Date;
  updated_at: Date;
}

function toInventoryItem(row: InventoryRow, card: CardDTO): InventoryItemDTO {
  return {
    cardId: row.card_id,
    card,
    ownedQty: row.owned_qty,
    forSaleQty: row.for_sale_qty,
    unitPriceClp: row.unit_price_clp,
    condition: row.condition,
    note: row.note,
    variantId: row.variant_id,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

async function hydrateInventoryItems(rows: InventoryRow[]): Promise<InventoryItemDTO[]> {
  if (rows.length === 0) return [];

  const variantIds = rows
    .map((row) => row.variant_id)
    .filter((id): id is number => id !== null);

  const [cardMap, variants] = await Promise.all([
    getCardsByIds(rows.map((row) => row.card_id)),
    getVariantsByIds(variantIds),
  ]);

  const items: InventoryItemDTO[] = [];
  for (const row of rows) {
    const card = cardMap.get(row.card_id);
    if (!card) continue;

    // Aplica el arte preferido (variante) solo si pertenece a la misma carta
    const variant = row.variant_id === null ? undefined : variants.get(row.variant_id);
    const resolvedCard =
      variant && variant.cardId === card.id ? { ...card, imageUrl: variant.imageUrl } : card;

    items.push(toInventoryItem(row, resolvedCard));
  }
  return items;
}

export async function listInventoryItems(): Promise<InventoryItemDTO[]> {
  const res = await pool.query<InventoryRow>(
    `SELECT card_id, owned_qty, for_sale_qty, unit_price_clp, condition, note,
            variant_id, created_at, updated_at
     FROM inventory_items
     ORDER BY updated_at DESC, card_id ASC`,
  );
  return hydrateInventoryItems(res.rows);
}

export async function getInventoryQtyMap(): Promise<Map<number, number>> {
  const res = await pool.query<{ card_id: number; owned_qty: number }>(
    `SELECT card_id, owned_qty FROM inventory_items`,
  );

  const qtyMap = new Map<number, number>();
  for (const row of res.rows) {
    qtyMap.set(row.card_id, row.owned_qty);
  }
  return qtyMap;
}

export async function upsertInventoryItem(
  input: UpsertInventoryItemInput,
): Promise<InventoryItemDTO | null> {
  // Sin copias en inventario la fila no tiene sentido: se elimina
  if (input.ownedQty <= 0) {
    await pool.query(`DELETE FROM inventory_items WHERE card_id = $1`, [input.cardId]);
    return null;
  }

  // Respaldo de la restricción for_sale_qty <= owned_qty de la tabla
  const forSaleQty = Math.max(0, Math.min(input.forSaleQty, input.ownedQty));

  const res = await pool.query<InventoryRow>(
    `INSERT INTO inventory_items (
       card_id, owned_qty, for_sale_qty, unit_price_clp, condition, note, variant_id
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (card_id) DO UPDATE SET
       owned_qty = EXCLUDED.owned_qty,
       for_sale_qty = EXCLUDED.for_sale_qty,
       unit_price_clp = EXCLUDED.unit_price_clp,
       condition = EXCLUDED.condition,
       note = EXCLUDED.note,
       variant_id = EXCLUDED.variant_id,
       updated_at = NOW()
     RETURNING card_id, owned_qty, for_sale_qty, unit_price_clp, condition, note,
               variant_id, created_at, updated_at`,
    [
      input.cardId,
      input.ownedQty,
      forSaleQty,
      input.unitPriceClp,
      input.condition,
      input.note,
      input.variantId,
    ],
  );

  const [item] = await hydrateInventoryItems(res.rows);
  return item ?? null;
}

export async function deleteInventoryItem(cardId: number): Promise<boolean> {
  const res = await pool.query(`DELETE FROM inventory_items WHERE card_id = $1`, [cardId]);
  return (res.rowCount ?? 0) > 0;
}
