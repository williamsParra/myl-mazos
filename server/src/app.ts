import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { env } from "./config/env.js";
import { pool } from "./db/pool.js";
import { catalogRouter } from "./routes/catalogRoutes.js";
import { deckRouter } from "./routes/deckRoutes.js";
import { feedbackRouter } from "./routes/feedbackRoutes.js";
import { inventoryRouter } from "./routes/inventoryRoutes.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_ASSETS_DIR = path.resolve(__dirname, "../public/assets");

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: env.corsOrigin,
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(
    "/assets",
    express.static(PUBLIC_ASSETS_DIR, {
      maxAge: "7d",
      immutable: false,
    }),
  );

  app.get("/api/health", async (_req, res) => {
    try {
      await pool.query("SELECT 1");
      res.json({ status: "ok", database: "connected" });
    } catch (err) {
      console.error("Health check DB error:", err);
      res.status(503).json({
        status: "degraded",
        database: "disconnected",
      });
    }
  });

  app.use("/api", catalogRouter);
  app.use("/api", deckRouter);
  app.use("/api", feedbackRouter);
  app.use("/api", inventoryRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: "Ruta no encontrada" });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error("Error no controlado en Express:", err);
    res.status(500).json({ error: "Error interno del servidor" });
  });

  return app;
}
