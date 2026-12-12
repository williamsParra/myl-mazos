import { Router } from "express";
import { z } from "zod";
import { getCatalogMeta, queryCards } from "../repositories/cardRepository.js";
import { ESPADA_SAGRADA_EDITION_SLUGS, syncEditionsToDatabase } from "../services/syncService.js";

export const catalogRouter = Router();

const cardQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  edition: z.string().trim().max(80).optional(),
  type: z.string().trim().max(40).optional(),
  race: z.string().trim().max(40).optional(),
  rarity: z.string().trim().max(40).optional(),
  cost: z.string().trim().max(10).optional(),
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

catalogRouter.post("/sync", async (req, res, next) => {
  try {
    const preferSnapshot = Boolean(req.body?.offline);
    const report = await syncEditionsToDatabase(ESPADA_SAGRADA_EDITION_SLUGS, {
      preferSnapshot,
    });
    res.json(report);
  } catch (err) {
    next(err);
  }
});
