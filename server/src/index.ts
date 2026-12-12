import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { runMigrations } from "./db/migrate.js";
import { closePool } from "./db/pool.js";

async function bootstrap(): Promise<void> {
  try {
    const applied = await runMigrations();
    if (applied.length > 0) {
      console.log(`Migraciones aplicadas al iniciar: ${applied.join(", ")}`);
    }
  } catch (err) {
    console.warn(
      "Advertencia: no se pudo conectar a PostgreSQL al arrancar (verifica `docker compose up -d`).",
      err instanceof Error ? err.message : err,
    );
  }

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`API MyL Primer Bloque escuchando en http://localhost:${env.port}`);
  });

  const shutdown = async () => {
    server.close();
    await closePool();
    process.exit(0);
  };

  process.on("SIGINT", () => {
    void shutdown();
  });
  process.on("SIGTERM", () => {
    void shutdown();
  });
}

void bootstrap();
