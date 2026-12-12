import { Router } from "express";
import { z } from "zod";
import { getCatalogMeta, queryCards } from "../repositories/cardRepository.js";
import { syncEspadaSagradaCatalog } from "../services/syncService.js";

export const catalogRouter = Router();

const booleanQuerySchema = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
  .optional()
  .transform((val) => val === true || val === "true" || val === "1");

const cardQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  edition: z.string().trim().max(80).optional(),
  type: z.string().trim().max(40).optional(),
  race: z.string().trim().max(40).optional(),
  rarity: z.string().trim().max(40).optional(),
  cost: z
    .string()
    .trim()
    .regex(/^(?:\d{1,2}|6\+)$/, "El filtro cost debe ser un número entero o '6+'")
    .optional(),
  subtype: z.string().trim().max(40).optional(),
  banStatus: z.enum(["legal", "banned", "limited-1", "limited-2", "special-6"]).optional(),
  hideBanned: booleanQuerySchema,
  onlyReworks: booleanQuerySchema,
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
    const report = await syncEspadaSagradaCatalog({ preferSnapshot });
    res.json(report);
  } catch (err) {
    next(err);
  }
});
