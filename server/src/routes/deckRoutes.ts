import { Router } from "express";
import { z } from "zod";
import { normalizeCardName } from "../domain/cardClassifier.js";
import { analyzeDeckDeep, detectDeckPrimaryRaceAndEdition } from "../domain/deckAnalyzer.js";
import { calculateDeckStats } from "../domain/deckStats.js";
import { exportDeckToText, parseDeckText } from "../domain/deckTextCodec.js";
import { validatePrimerBloqueDeck } from "../domain/deckValidator.js";
import {
  findCardsByNormalizedNames,
  getCandidateCardsForRecommendations,
  getCardsByIds,
} from "../repositories/cardRepository.js";
import {
  deleteDeckById,
  getDeckById,
  listDecks,
  saveDeck,
  type StoredDeckRecord,
} from "../repositories/deckRepository.js";
import type { DeckCardEntry, DeckDetailDTO, DeckFormatMode } from "../types/domain.js";

export const deckRouter = Router();

const uuidSchema = z.string().uuid();
const formatSchema = z.enum(["racial-edicion", "racial-libre", "libre"]).default("racial-edicion");

const cardItemSchema = z.object({
  cardId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(50),
});

const saveDeckSchema = z.object({
  name: z.string().trim().min(1, "El nombre del mazo es obligatorio").max(120),
  description: z.string().trim().max(500).default(""),
  format: formatSchema,
  cards: z.array(cardItemSchema).max(200),
});

const analyzeSchema = z.object({
  format: formatSchema,
  cards: z.array(cardItemSchema).max(200),
});

const exportTextSchema = z.object({
  name: z.string().trim().min(1).max(120).default("Mazo Primer Bloque"),
  cards: z.array(cardItemSchema).max(200),
});

const importTextSchema = z.object({
  text: z.string().min(1, "El texto del mazo está vacío").max(20_000),
});

async function resolveCardEntries(
  items: Array<{ cardId: number; quantity: number }>,
): Promise<{ entries: DeckCardEntry[]; missingIds: number[]; overflowCardIds: number[] }> {
  const merged = new Map<number, number>();
  for (const item of items) {
    merged.set(item.cardId, (merged.get(item.cardId) ?? 0) + item.quantity);
  }

  const ids = [...merged.keys()];
  const cardMap = await getCardsByIds(ids);
  const entries: DeckCardEntry[] = [];
  const missingIds: number[] = [];
  const overflowCardIds: number[] = [];

  for (const [cardId, quantity] of merged.entries()) {
    if (quantity > 50) {
      overflowCardIds.push(cardId);
    }
    const card = cardMap.get(cardId);
    if (!card) {
      missingIds.push(cardId);
    } else {
      entries.push({ card, quantity });
    }
  }

  return { entries, missingIds, overflowCardIds };
}

function normalizeFormat(raw: string): DeckFormatMode {
  if (raw === "libre" || raw === "racial-libre") return raw;
  return "racial-edicion";
}

function enrichDeckRecord(record: StoredDeckRecord): DeckDetailDTO {
  const totalCards = record.cards.reduce((sum, e) => sum + e.quantity, 0);
  const format = normalizeFormat(record.format);
  return {
    id: record.id,
    name: record.name,
    description: record.description,
    format,
    totalCards,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    cards: record.cards,
    validation: validatePrimerBloqueDeck(record.cards, format),
    stats: calculateDeckStats(record.cards),
  };
}

deckRouter.get("/decks", async (_req, res, next) => {
  try {
    const decks = await listDecks();
    res.json(decks);
  } catch (err) {
    next(err);
  }
});

deckRouter.post("/decks/analyze", async (req, res, next) => {
  try {
    const parsed = analyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Payload de mazo inválido", details: parsed.error.flatten() });
      return;
    }

    const { entries, missingIds, overflowCardIds } = await resolveCardEntries(parsed.data.cards);
    if (overflowCardIds.length > 0) {
      res.status(400).json({
        error: `Cantidad acumulada excede el máximo permitido (50) para carta(s): ${overflowCardIds.join(", ")}`,
      });
      return;
    }
    if (missingIds.length > 0) {
      res.status(400).json({
        error: `Cartas no encontradas en el catálogo local: ${missingIds.join(", ")}`,
      });
      return;
    }

    res.json({
      validation: validatePrimerBloqueDeck(entries, parsed.data.format),
      stats: calculateDeckStats(entries),
    });
  } catch (err) {
    next(err);
  }
});

deckRouter.post("/decks/deep-analyze", async (req, res, next) => {
  try {
    const parsed = analyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Payload de mazo inválido", details: parsed.error.flatten() });
      return;
    }

    const { entries, missingIds, overflowCardIds } = await resolveCardEntries(parsed.data.cards);
    if (overflowCardIds.length > 0) {
      res.status(400).json({
        error: `Cantidad acumulada excede el máximo permitido (50) para carta(s): ${overflowCardIds.join(", ")}`,
      });
      return;
    }
    if (missingIds.length > 0) {
      res.status(400).json({
        error: `Cartas no encontradas en el catálogo local: ${missingIds.join(", ")}`,
      });
      return;
    }

    const { raceSlug, editionSlug } = detectDeckPrimaryRaceAndEdition(entries);
    const candidates =
      entries.length > 0
        ? await getCandidateCardsForRecommendations({
            format: parsed.data.format,
            raceSlug,
            editionSlug,
          })
        : [];

    res.json({
      validation: validatePrimerBloqueDeck(entries, parsed.data.format),
      stats: calculateDeckStats(entries),
      analysis: analyzeDeckDeep(entries, parsed.data.format, candidates),
    });
  } catch (err) {
    next(err);
  }
});

deckRouter.post("/decks/export-text", async (req, res, next) => {
  try {
    const parsed = exportTextSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Payload inválido para exportar", details: parsed.error.flatten() });
      return;
    }
    const { entries, missingIds, overflowCardIds } = await resolveCardEntries(parsed.data.cards);
    if (overflowCardIds.length > 0) {
      res.status(400).json({
        error: `Cantidad acumulada excede el máximo permitido (50) para carta(s): ${overflowCardIds.join(", ")}`,
      });
      return;
    }
    if (missingIds.length > 0) {
      res.status(400).json({
        error: `Cartas no encontradas en el catálogo local: ${missingIds.join(", ")}`,
      });
      return;
    }
    const text = exportDeckToText(parsed.data.name, entries);
    res.json({ text });
  } catch (err) {
    next(err);
  }
});

deckRouter.post("/decks/import-text", async (req, res, next) => {
  try {
    const parsed = importTextSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Texto de importación inválido", details: parsed.error.flatten() });
      return;
    }

    const decoded = parseDeckText(parsed.data.text);
    const matchedById = new Map<number, DeckCardEntry>();
    const unmatched = [...decoded.errors];

    const normalizedNames = decoded.entries.map((line) => normalizeCardName(line.cardName));
    const candidatesByName = await findCardsByNormalizedNames(normalizedNames);

    for (const line of decoded.entries) {
      const normalized = normalizeCardName(line.cardName);
      const candidates = candidatesByName.get(normalized) ?? [];
      const card =
        (line.editionSlug
          ? candidates.find((c) => c.editionSlug === line.editionSlug)
          : undefined) ?? candidates[0];

      if (!card) {
        unmatched.push({
          lineNumber: line.lineNumber,
          rawLine: line.rawLine,
          reason: `Carta no encontrada en PostgreSQL: "${line.cardName}"`,
        });
        continue;
      }

      const existing = matchedById.get(card.id);
      if (existing) {
        existing.quantity = Math.min(50, existing.quantity + line.quantity);
      } else {
        matchedById.set(card.id, { card, quantity: Math.min(50, line.quantity) });
      }
    }

    res.json({
      matched: [...matchedById.values()],
      unmatched,
    });
  } catch (err) {
    next(err);
  }
});

deckRouter.get("/decks/:id", async (req, res, next) => {
  try {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: "ID de mazo inválido" });
      return;
    }

    const record = await getDeckById(idCheck.data);
    if (!record) {
      res.status(404).json({ error: "Mazo no encontrado" });
      return;
    }

    res.json(enrichDeckRecord(record));
  } catch (err) {
    next(err);
  }
});

deckRouter.post("/decks", async (req, res, next) => {
  try {
    const parsed = saveDeckSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Datos de mazo inválidos", details: parsed.error.flatten() });
      return;
    }

    const { missingIds, overflowCardIds } = await resolveCardEntries(parsed.data.cards);
    if (overflowCardIds.length > 0) {
      res.status(400).json({
        error: `Cantidad acumulada excede el máximo permitido (50) para carta(s): ${overflowCardIds.join(", ")}`,
      });
      return;
    }
    if (missingIds.length > 0) {
      res.status(400).json({
        error: `Cartas inexistentes en la base local: ${missingIds.join(", ")}`,
      });
      return;
    }

    const saved = await saveDeck(parsed.data);
    if (!saved) {
      res.status(500).json({ error: "No se pudo crear el mazo" });
      return;
    }

    res.status(201).json(enrichDeckRecord(saved));
  } catch (err) {
    next(err);
  }
});

deckRouter.put("/decks/:id", async (req, res, next) => {
  try {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: "ID de mazo inválido" });
      return;
    }

    const parsed = saveDeckSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Datos de mazo inválidos", details: parsed.error.flatten() });
      return;
    }

    const { missingIds, overflowCardIds } = await resolveCardEntries(parsed.data.cards);
    if (overflowCardIds.length > 0) {
      res.status(400).json({
        error: `Cantidad acumulada excede el máximo permitido (50) para carta(s): ${overflowCardIds.join(", ")}`,
      });
      return;
    }
    if (missingIds.length > 0) {
      res.status(400).json({
        error: `Cartas inexistentes en la base local: ${missingIds.join(", ")}`,
      });
      return;
    }

    const saved = await saveDeck({ id: idCheck.data, ...parsed.data });
    if (!saved) {
      res.status(404).json({ error: "Mazo no encontrado" });
      return;
    }

    res.json(enrichDeckRecord(saved));
  } catch (err) {
    next(err);
  }
});

deckRouter.delete("/decks/:id", async (req, res, next) => {
  try {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: "ID de mazo inválido" });
      return;
    }

    const deleted = await deleteDeckById(idCheck.data);
    if (!deleted) {
      res.status(404).json({ error: "Mazo no encontrado" });
      return;
    }

    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
