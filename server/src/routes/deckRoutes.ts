import { Router } from "express";
import { z } from "zod";
import { normalizeCardName } from "../domain/cardClassifier.js";
import { analyzeDeckAnalytics, compareDecksAnalytics } from "../domain/analytics/index.js";
import { analyzeDeckDeep, detectDeckPrimaryRaceAndEdition } from "../domain/deckAnalyzer.js";
import { buildDeckSynergyGraph } from "../domain/deckGraph.js";
import { optimizeDeck } from "../domain/deckOptimizer.js";
import { calculateDeckStats } from "../domain/deckStats.js";
import { exportDeckToText, parseDeckText } from "../domain/deckTextCodec.js";
import { validatePrimerBloqueDeck } from "../domain/deckValidator.js";
import {
  findCardsByNormalizedNames,
  getCandidateCardsForRecommendations,
  getCardsByIds,
  getVariantsByIds,
} from "../repositories/cardRepository.js";
import {
  deleteDeckById,
  getDeckById,
  listDecks,
  saveDeck,
  type StoredDeckRecord,
} from "../repositories/deckRepository.js";
import {
  createDeckSnapshot,
  deleteDeckSnapshot,
  getDeckSnapshotById,
  listDeckSnapshots,
} from "../repositories/deckSnapshotRepository.js";
import { getBadFeedbackFilter, makeCanonicalPairKey } from "../repositories/feedbackRepository.js";
import type {
  DeckCardEntry,
  DeckDetailDTO,
  DeckFormatMode,
  DeckSnapshotCardEntry,
} from "../types/domain.js";

export const deckRouter = Router();

const uuidSchema = z.string().uuid();
const formatSchema = z.enum(["racial-edicion", "racial-libre", "libre"]).default("racial-edicion");

const cardItemSchema = z.object({
  cardId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(50),
  variantId: z.number().int().positive().nullable().optional(),
});

const saveDeckSchema = z.object({
  name: z.string().trim().min(1, "El nombre del mazo es obligatorio").max(120),
  description: z.string().trim().max(500).default(""),
  format: formatSchema,
  cards: z.array(cardItemSchema).max(300),
  maybeboard: z.array(cardItemSchema).max(200).optional(),
});

const createSnapshotSchema = z.object({
  label: z.string().trim().min(1, "La etiqueta del snapshot es obligatoria").max(80),
  notes: z.string().trim().max(300).default(""),
  format: formatSchema.optional(),
  cards: z.array(cardItemSchema).max(300).optional(),
});

const analyzeSchema = z.object({
  format: formatSchema,
  cards: z.array(cardItemSchema).max(300),
});

const optimizeSchema = z.object({
  format: formatSchema,
  cards: z.array(cardItemSchema).max(300),
  maxSwaps: z.number().int().min(1).max(12).optional(),
});

const analyticsOptionsSchema = z
  .object({
    onThePlay: z.boolean().optional(),
    handSize: z.number().int().min(1).max(12).optional(),
    maxHandSize: z.number().int().min(1).max(15).optional(),
    maxTurns: z.number().int().min(1).max(20).optional(),
    simulations: z.number().int().min(100).max(20_000).optional(),
    seed: z.number().int().min(0).max(2_147_483_647).optional(),
    mulliganPolicy: z.enum(["none", "basic"]).optional(),
    opponentCastleSize: z.number().int().min(10).max(60).optional(),
  })
  .optional();

const analyticsDeckRequestSchema = z.object({
  name: z.string().trim().max(120).optional(),
  format: formatSchema,
  cards: z.array(cardItemSchema).max(300),
  options: analyticsOptionsSchema,
  includeSimulation: z.boolean().optional(),
});

const compareDecksRequestSchema = z.object({
  a: z.object({
    name: z.string().trim().max(120).optional(),
    format: formatSchema,
    cards: z.array(cardItemSchema).max(300),
  }),
  b: z.object({
    name: z.string().trim().max(120).optional(),
    format: formatSchema,
    cards: z.array(cardItemSchema).max(300),
  }),
  options: analyticsOptionsSchema,
  includeSimulation: z.boolean().optional(),
});

const exportTextSchema = z.object({
  name: z.string().trim().min(1).max(120).default("Mazo Primer Bloque"),
  cards: z.array(cardItemSchema).max(300),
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

async function hydrateDeckDetail(record: StoredDeckRecord): Promise<DeckDetailDTO> {
  const variantIds = [...record.cards, ...record.maybeboard]
    .map((entry) => entry.variantId)
    .filter((id): id is number => id !== null && id !== undefined);
  const variants = await getVariantsByIds(variantIds);
  const applyVariant = (entry: DeckCardEntry): DeckCardEntry => {
    const variant = entry.variantId == null ? undefined : variants.get(entry.variantId);
    const card =
      variant && variant.cardId === entry.card.id
        ? { ...entry.card, imageUrl: variant.imageUrl }
        : entry.card;
    return { ...entry, card, variantId: entry.variantId ?? null };
  };
  const cards = record.cards.map(applyVariant);
  const maybeboard = record.maybeboard.map(applyVariant);
  const totalCards = cards.reduce((sum, entry) => sum + entry.quantity, 0);
  const format = normalizeFormat(record.format);
  return {
    id: record.id,
    name: record.name,
    description: record.description,
    format,
    totalCards,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    cards,
    maybeboard,
    validation: validatePrimerBloqueDeck(cards, format),
    stats: calculateDeckStats(cards),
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

    const rawAnalysis = analyzeDeckDeep(entries, parsed.data.format, candidates);
    const badFeedback = await getBadFeedbackFilter().catch(() => ({
      pairKeys: new Set<string>(),
      engineKeys: new Set<string>(),
    }));
    const filteredAnalysis = {
      ...rawAnalysis,
      internalSynergies: rawAnalysis.internalSynergies.filter(
        (pair) => !badFeedback.pairKeys.has(makeCanonicalPairKey(pair.cardA.id, pair.cardB.id)),
      ),
      multiCardEngines: rawAnalysis.multiCardEngines.filter(
        (engine) => !badFeedback.engineKeys.has(`engine:${engine.id}`),
      ),
    };

    res.json({
      validation: validatePrimerBloqueDeck(entries, parsed.data.format),
      stats: calculateDeckStats(entries),
      analysis: filteredAnalysis,
    });
  } catch (err) {
    next(err);
  }
});

deckRouter.post("/decks/graph", async (req, res, next) => {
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

    const badFeedback = await getBadFeedbackFilter().catch(() => ({
      pairKeys: new Set<string>(),
      engineKeys: new Set<string>(),
    }));
    res.json(
      buildDeckSynergyGraph({
        entries,
        format: parsed.data.format,
        badPairKeys: badFeedback.pairKeys,
      }),
    );
  } catch (err) {
    next(err);
  }
});

deckRouter.post("/decks/optimize", async (req, res, next) => {
  try {
    const parsed = optimizeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Payload de optimización inválido", details: parsed.error.flatten() });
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

    const result = optimizeDeck({
      entries,
      format: parsed.data.format,
      candidates,
      maxSwaps: parsed.data.maxSwaps ?? 6,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

deckRouter.post("/decks/analytics", async (req, res, next) => {
  try {
    const parsed = analyticsDeckRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Payload de analítica inválido", details: parsed.error.flatten() });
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

    const report = analyzeDeckAnalytics({
      entries,
      format: parsed.data.format,
      name: parsed.data.name ?? null,
      options: parsed.data.options,
      includeSimulation: parsed.data.includeSimulation ?? true,
    });
    res.json(report);
  } catch (err) {
    next(err);
  }
});

deckRouter.post("/decks/compare", async (req, res, next) => {
  try {
    const parsed = compareDecksRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Payload de comparación inválido", details: parsed.error.flatten() });
      return;
    }

    const [resolvedA, resolvedB] = await Promise.all([
      resolveCardEntries(parsed.data.a.cards),
      resolveCardEntries(parsed.data.b.cards),
    ]);

    if (resolvedA.overflowCardIds.length > 0 || resolvedB.overflowCardIds.length > 0) {
      res.status(400).json({ error: "Cantidad acumulada excede el máximo permitido (50)." });
      return;
    }
    if (resolvedA.missingIds.length > 0 || resolvedB.missingIds.length > 0) {
      res.status(400).json({ error: "Una o más cartas no existen en el catálogo local." });
      return;
    }

    const comparison = compareDecksAnalytics({
      a: {
        entries: resolvedA.entries,
        format: parsed.data.a.format,
        name: parsed.data.a.name ?? "Mazo A",
      },
      b: {
        entries: resolvedB.entries,
        format: parsed.data.b.format,
        name: parsed.data.b.name ?? "Mazo B",
      },
      options: parsed.data.options,
      includeSimulation: parsed.data.includeSimulation ?? true,
    });
    res.json(comparison);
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

    res.json(await hydrateDeckDetail(record));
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

    res.status(201).json(await hydrateDeckDetail(saved));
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

    res.json(await hydrateDeckDetail(saved));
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

deckRouter.get("/decks/:id/snapshots", async (req, res, next) => {
  try {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: "ID de mazo inválido" });
      return;
    }

    const snapshots = await listDeckSnapshots(idCheck.data);
    res.json(snapshots);
  } catch (err) {
    next(err);
  }
});

deckRouter.post("/decks/:id/snapshots", async (req, res, next) => {
  try {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: "ID de mazo inválido" });
      return;
    }

    const parsed = createSnapshotSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Datos de snapshot inválidos", details: parsed.error.flatten() });
      return;
    }

    const deck = await getDeckById(idCheck.data);
    if (!deck) {
      res.status(404).json({ error: "Mazo no encontrado" });
      return;
    }

    let snapshotCards: DeckSnapshotCardEntry[] = [];
    if (parsed.data.cards && parsed.data.cards.length > 0) {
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
      const variantByCardId = new Map<number, number | null>();
      for (const item of parsed.data.cards) {
        variantByCardId.set(item.cardId, item.variantId ?? null);
      }
      snapshotCards = entries.map((entry) => ({
        cardId: entry.card.id,
        quantity: entry.quantity,
        variantId: variantByCardId.get(entry.card.id) ?? null,
        cardName: entry.card.name,
        typeSlug: entry.card.typeSlug,
        cost: entry.card.cost,
      }));
    } else {
      snapshotCards = deck.cards.map((entry) => ({
        cardId: entry.card.id,
        quantity: entry.quantity,
        variantId: entry.variantId ?? null,
        cardName: entry.card.name,
        typeSlug: entry.card.typeSlug,
        cost: entry.card.cost,
      }));
    }

    const snapshot = await createDeckSnapshot({
      deckId: idCheck.data,
      label: parsed.data.label,
      notes: parsed.data.notes,
      format: parsed.data.format ?? normalizeFormat(deck.format),
      cards: snapshotCards,
    });
    res.status(201).json(snapshot);
  } catch (err) {
    next(err);
  }
});

deckRouter.post("/decks/:id/snapshots/:snapshotId/restore", async (req, res, next) => {
  try {
    const idCheck = uuidSchema.safeParse(req.params.id);
    const snapCheck = uuidSchema.safeParse(req.params.snapshotId);
    if (!idCheck.success || !snapCheck.success) {
      res.status(400).json({ error: "ID de mazo o snapshot inválido" });
      return;
    }

    const snapshot = await getDeckSnapshotById(idCheck.data, snapCheck.data);
    if (!snapshot) {
      res.status(404).json({ error: "Snapshot no encontrado" });
      return;
    }

    const cardMap = await getCardsByIds(snapshot.cards.map((c) => c.cardId));
    const variantIds = snapshot.cards
      .map((c) => c.variantId)
      .filter((id): id is number => id !== null && id !== undefined);
    const variants = await getVariantsByIds(variantIds);

    const cards: DeckCardEntry[] = [];
    const missingCardIds: number[] = [];
    for (const item of snapshot.cards) {
      const baseCard = cardMap.get(item.cardId);
      if (!baseCard) {
        missingCardIds.push(item.cardId);
        continue;
      }
      const variant = item.variantId == null ? undefined : variants.get(item.variantId);
      const card =
        variant && variant.cardId === baseCard.id
          ? { ...baseCard, imageUrl: variant.imageUrl }
          : baseCard;
      cards.push({ card, quantity: item.quantity, variantId: item.variantId ?? null });
    }

    res.json({
      snapshot,
      cards,
      missingCardIds,
    });
  } catch (err) {
    next(err);
  }
});

deckRouter.delete("/decks/:id/snapshots/:snapshotId", async (req, res, next) => {
  try {
    const idCheck = uuidSchema.safeParse(req.params.id);
    const snapCheck = uuidSchema.safeParse(req.params.snapshotId);
    if (!idCheck.success || !snapCheck.success) {
      res.status(400).json({ error: "ID de mazo o snapshot inválido" });
      return;
    }

    const deleted = await deleteDeckSnapshot(idCheck.data, snapCheck.data);
    if (!deleted) {
      res.status(404).json({ error: "Snapshot no encontrado" });
      return;
    }

    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
