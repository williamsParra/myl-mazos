import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { env } from "./config/env.js";
import { pool } from "./db/pool.js";
import { catalogRouter } from "./routes/catalogRoutes.js";
import { deckRouter } from "./routes/deckRoutes.js";

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: env.corsOrigin,
    }),
  );
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", async (_req, res) => {
    try {
      await pool.query("SELECT 1");
      res.json({ status: "ok", database: "connected" });
    } catch (err) {
      res.status(503).json({
        status: "degraded",
        database: "disconnected",
        error: err instanceof Error ? err.message : "Database error",
      });
    }
  });

  app.use("/api", catalogRouter);
  app.use("/api", deckRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: "Ruta no encontrada" });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error("Error no controlado en Express:", err);
    const message = err instanceof Error ? err.message : "Error interno del servidor";
    res.status(500).json({ error: message });
  });

  return app;
}
