import { Router } from "express";
import { z } from "zod";
import { explainCardPowerScore } from "../domain/cardPowerScore.js";
import { exploreEnginesForCard } from "../domain/multiCardEngine.js";
import { ensureCardSemantics, exploreCombosForCard } from "../domain/synergyEngine.js";
import {
  getCandidateCardsForRecommendations,
  getCardsByIds,
  getCatalogMeta,
  getEditionCardsByCardId,
  getVariantsByCardId,
  queryCards,
} from "../repositories/cardRepository.js";
import { getBadFeedbackFilter, makeCanonicalPairKey } from "../repositories/feedbackRepository.js";
import { syncPrimerBloqueCatalog } from "../services/syncService.js";
import type { DeckFormatMode } from "../types/domain.js";

export const catalogRouter = Router();

const booleanQuerySchema = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
  .optional()
  .transform((val) => val === true || val === "true" || val === "1");

const functionalRoleSchema = z.enum([
  "evasion_unblockable",
  "haste_aggro",
  "destroy",
  "exile",
  "bounce_shuffle",
  "draw",
  "tutor",
  "gold_ramp",
  "buff",
  "debuff",
  "negate_cancel",
  "graveyard_recursion",
  "recycle_deck",
  "mill_opponent",
  "self_mill_discard",
  "sacrifice_outlet",
  "leave_trigger",
  "protection",
]);

const keywordTagSchema = z.enum([
  "imbloqueable",
  "furia",
  "indestructible",
  "indesterrable",
  "inafectable",
  "unico",
  "oro_inicial",
  "exhumar_cementerio",
]);

const cardQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  searchIn: z.enum(["all", "name", "ability"]).optional(),
  edition: z.string().trim().max(80).optional(),
  type: z.string().trim().max(40).optional(),
  race: z.string().trim().max(40).optional(),
  rarity: z.string().trim().max(40).optional(),
  cost: z
    .string()
    .trim()
    .regex(/^(?:\d{1,2}|6\+)$/, "El filtro cost debe ser un número entero o '6+'")
    .optional(),
  damage: z
    .string()
    .trim()
    .regex(/^(?:\d{1,2}|6\+)$/, "El filtro damage debe ser un número entero o '6+'")
    .optional(),
  subtype: z.string().trim().max(40).optional(),
  role: functionalRoleSchema.optional(),
  keyword: keywordTagSchema.optional(),
  sort: z.enum(["default", "power_desc", "power_asc", "cost_asc", "name_asc"]).optional(),
  banStatus: z.enum(["legal", "banned", "limited-1", "limited-2", "special-6"]).optional(),
  hideBanned: booleanQuerySchema,
  onlyReworks: booleanQuerySchema,
  inInventory: booleanQuerySchema,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

catalogRouter.get("/catalog/meta", async (_req, res, next) => {
  try {
    const meta = await getCatalogMeta();
    res.json(meta);
  } catch (err) {
    next(err);
  }
});

catalogRouter.get("/cards", async (req, res, next) => {
  try {
    const parsed = cardQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: "Parámetros de búsqueda inválidos", details: parsed.error.flatten() });
      return;
    }
    const page = await queryCards(parsed.data);
    res.json(page);
  } catch (err) {
    next(err);
  }
});

catalogRouter.get("/cards/:id/variants", async (req, res, next) => {
  try {
    const cardId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(cardId) || cardId <= 0) {
      res.status(400).json({ error: "ID de carta inválido" });
      return;
    }
    const variants = await getVariantsByCardId(cardId);
    res.json({ cardId, variants });
  } catch (err) {
    next(err);
  }
});

catalogRouter.get("/cards/:id/power-breakdown", async (req, res, next) => {
  try {
    const cardId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(cardId) || cardId <= 0) {
      res.status(400).json({ error: "ID de carta inválido" });
      return;
    }
    const editionCards = await getEditionCardsByCardId(cardId);
    if (editionCards.length === 0) {
      res.status(404).json({ error: "Carta no encontrada" });
      return;
    }
    const items = editionCards.map((c) => ({
      id: c.id,
      editionSlug: c.editionSlug,
      typeSlug: c.typeSlug,
      raceSlug: c.raceSlug,
      cost: c.cost,
      damage: c.damage,
      ability: c.ability,
      isUnique: c.isUnique,
      isBasicGold: c.isBasicGold,
      isRework: c.isRework,
      isOroInicial: c.isOroInicial,
      banStatus: c.banStatus,
      semantics: ensureCardSemantics(c),
    }));
    const breakdown = explainCardPowerScore(cardId, items);
    if (!breakdown) {
      res.status(404).json({ error: "No se pudo calcular el desglose de poder" });
      return;
    }
    res.json(breakdown);
  } catch (err) {
    next(err);
  }
});

const combosQuerySchema = z.object({
  format: z.enum(["racial-edicion", "racial-libre", "libre"]).default("racial-edicion"),
});

catalogRouter.get("/cards/:id/combos", async (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "ID de carta inválido" });
      return;
    }
    const qParsed = combosQuerySchema.safeParse(req.query);
    const format: DeckFormatMode = qParsed.success ? qParsed.data.format : "racial-edicion";

    const foundMap = await getCardsByIds([id]);
    const card = foundMap.get(id);
    if (!card) {
      res.status(404).json({ error: "Carta no encontrada en el catálogo" });
      return;
    }

    const sem = ensureCardSemantics(card);
    const raceSlug =
      card.typeSlug === "aliado" && card.raceSlug !== "noraza"
        ? card.raceSlug
        : (sem.restrictions?.requiredRaces?.[0] ?? null);

    const candidates = await getCandidateCardsForRecommendations({
      format,
      raceSlug,
      editionSlug: card.editionSlug,
    });

    const [rawCombos, rawEngines, badFeedback] = await Promise.all([
      Promise.resolve(exploreCombosForCard(card, candidates, format, 32)),
      Promise.resolve(exploreEnginesForCard(card, candidates, format, 6)),
      getBadFeedbackFilter().catch(() => ({ pairKeys: new Set<string>(), engineKeys: new Set<string>() })),
    ]);

    const combos = rawCombos
      .filter((c) => !badFeedback.pairKeys.has(makeCanonicalPairKey(card.id, c.partner.id)))
      .slice(0, 24);
    const engines = rawEngines
      .filter((e) => !badFeedback.engineKeys.has(`engine:${e.id}`))
      .slice(0, 4);
    res.json({
      card,
      format,
      totalFound: combos.length,
      combos,
      engines,
    });
  } catch (err) {
    next(err);
  }
});

const syncBodySchema = z
  .object({
    offline: z.boolean().optional().default(false),
  })
  .default({ offline: false });

catalogRouter.post("/sync", async (req, res, next) => {
  try {
    // Bloquear formularios HTML cross-site (CSRF simple sin preflight)
    if (req.headers["content-type"] && !req.is("application/json")) {
      res.status(415).json({ error: "Content-Type debe ser application/json" });
      return;
    }
    const parsed = syncBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "Parámetros de sincronización inválidos" });
      return;
    }
    const report = await syncPrimerBloqueCatalog({ preferSnapshot: parsed.data.offline });
    res.json(report);
  } catch (err) {
    next(err);
  }
});
