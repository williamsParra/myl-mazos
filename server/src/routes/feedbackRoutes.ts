import { Router } from "express";
import { z } from "zod";
import {
  deleteComboFeedback,
  listComboFeedback,
  upsertComboFeedback,
} from "../repositories/feedbackRepository.js";

export const feedbackRouter = Router();

const upsertSchema = z.object({
  feedbackKey: z.string().trim().min(3).max(160),
  kind: z.enum(["internal_combo", "recommendation", "explorer_combo", "card_note", "engine"]),
  cardAId: z.number().int().positive().nullable().default(null),
  cardBId: z.number().int().positive().nullable().default(null),
  cardAName: z.string().trim().min(1).max(120),
  cardBName: z.string().trim().max(120).default(""),
  category: z.string().trim().max(80).default(""),
  explanation: z.string().trim().max(600).default(""),
  verdict: z.enum(["good", "bad", "note"]),
  note: z.string().trim().max(400).default(""),
  format: z.string().trim().max(40).default("racial-edicion"),
  deckName: z.string().trim().max(120).default(""),
});

feedbackRouter.get("/combo-feedback", async (_req, res, next) => {
  try {
    const items = await listComboFeedback();
    res.json({
      total: items.length,
      goodCount: items.filter((i) => i.verdict === "good").length,
      badCount: items.filter((i) => i.verdict === "bad").length,
      noteCount: items.filter((i) => i.verdict === "note").length,
      items,
    });
  } catch (err) {
    next(err);
  }
});

feedbackRouter.post("/combo-feedback", async (req, res, next) => {
  try {
    const parsed = upsertSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Payload de feedback inválido", details: parsed.error.flatten() });
      return;
    }
    const saved = await upsertComboFeedback(parsed.data);
    res.status(200).json(saved);
  } catch (err) {
    next(err);
  }
});

feedbackRouter.delete("/combo-feedback/:key", async (req, res, next) => {
  try {
    const key = req.params.key?.trim();
    if (!key || key.length > 160) {
      res.status(400).json({ error: "Clave de feedback inválida" });
      return;
    }
    await deleteComboFeedback(key);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
