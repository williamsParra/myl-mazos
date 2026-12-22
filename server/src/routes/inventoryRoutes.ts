import { Router } from "express";
import { z } from "zod";
import {
  buildInventorySummary,
  computeDeckCoverage,
  formatForSaleListText,
} from "../domain/inventoryService.js";
import { getCardsByIds, getVariantsByIds } from "../repositories/cardRepository.js";
import {
  deleteInventoryItem,
  getInventoryQtyMap,
  listInventoryItems,
  upsertInventoryItem,
} from "../repositories/inventoryRepository.js";
import type { DeckCardEntry } from "../types/domain.js";

export const inventoryRouter = Router();

const upsertInventorySchema = z
  .object({
    ownedQty: z.number().int().min(0).max(999),
    forSaleQty: z.number().int().min(0).max(999),
    unitPriceClp: z.number().int().min(0).max(10_000_000).nullable(),
    condition: z.enum(["NM", "LP", "MP", "HP"]),
    note: z.string().trim().max(240),
    variantId: z.number().int().positive().nullable(),
  })
  .refine((data) => data.forSaleQty <= data.ownedQty, {
    message: "La cantidad a la venta no puede superar la cantidad en inventario",
    path: ["forSaleQty"],
  });

const coverageCardSchema = z.object({
  cardId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(50),
});

const deckCoverageSchema = z.object({
  cards: z.array(coverageCardSchema).max(300),
});

function parseCardIdParam(raw: string | undefined): number | null {
  const cardId = Number.parseInt(raw ?? "", 10);
  return Number.isInteger(cardId) && cardId > 0 ? cardId : null;
}

inventoryRouter.get("/inventory", async (_req, res, next) => {
  try {
    const items = await listInventoryItems();
    res.json({ summary: buildInventorySummary(items), items });
  } catch (err) {
    next(err);
  }
});

inventoryRouter.get("/inventory/export-sale", async (_req, res, next) => {
  try {
    const items = await listInventoryItems();
    res.json(formatForSaleListText(items));
  } catch (err) {
    next(err);
  }
});

inventoryRouter.post("/inventory/deck-coverage", async (req, res, next) => {
  try {
    const parsed = deckCoverageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Payload de cobertura inválido", details: parsed.error.flatten() });
      return;
    }

    const [cardMap, inventoryByCardId] = await Promise.all([
      getCardsByIds(parsed.data.cards.map((item) => item.cardId)),
      getInventoryQtyMap(),
    ]);

    const entries: DeckCardEntry[] = [];
    const missingIds: number[] = [];
    for (const item of parsed.data.cards) {
      const card = cardMap.get(item.cardId);
      if (card) {
        entries.push({ card, quantity: item.quantity });
      } else {
        missingIds.push(item.cardId);
      }
    }
    if (missingIds.length > 0) {
      res.status(400).json({
        error: `Cartas no encontradas en el catálogo local: ${missingIds.join(", ")}`,
      });
      return;
    }

    res.json(computeDeckCoverage(entries, inventoryByCardId));
  } catch (err) {
    next(err);
  }
});

inventoryRouter.put("/inventory/:cardId", async (req, res, next) => {
  try {
    const cardId = parseCardIdParam(req.params.cardId);
    if (cardId === null) {
      res.status(400).json({ error: "ID de carta inválido" });
      return;
    }

    const parsed = upsertInventorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Payload de inventario inválido", details: parsed.error.flatten() });
      return;
    }

    const cardMap = await getCardsByIds([cardId]);
    if (!cardMap.has(cardId)) {
      res.status(404).json({ error: "Carta no encontrada en el catálogo" });
      return;
    }

    // El arte preferido debe ser una variante existente de la misma carta
    const { variantId } = parsed.data;
    if (variantId !== null) {
      const variants = await getVariantsByIds([variantId]);
      if (variants.get(variantId)?.cardId !== cardId) {
        res.status(400).json({ error: "El arte seleccionado no pertenece a esta carta" });
        return;
      }
    }

    const item = await upsertInventoryItem({ cardId, ...parsed.data });
    const items = await listInventoryItems();
    res.json({ item, summary: buildInventorySummary(items) });
  } catch (err) {
    next(err);
  }
});

inventoryRouter.delete("/inventory/:cardId", async (req, res, next) => {
  try {
    const cardId = parseCardIdParam(req.params.cardId);
    if (cardId === null) {
      res.status(400).json({ error: "ID de carta inválido" });
      return;
    }

    await deleteInventoryItem(cardId);
    const items = await listInventoryItems();
    res.json({ summary: buildInventorySummary(items) });
  } catch (err) {
    next(err);
  }
});
