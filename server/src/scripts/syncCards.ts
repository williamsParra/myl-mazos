import { runMigrations } from "../db/migrate.js";
import { closePool } from "../db/pool.js";
import { ESPADA_SAGRADA_EDITION_SLUGS, syncEditionsToDatabase } from "../services/syncService.js";

async function main(): Promise<void> {
  const preferSnapshot = process.argv.includes("--offline");
  await runMigrations();

  console.log(
    `Sincronizando ediciones Primer Bloque (${ESPADA_SAGRADA_EDITION_SLUGS.join(", ")})...`,
  );
  const report = await syncEditionsToDatabase(ESPADA_SAGRADA_EDITION_SLUGS, { preferSnapshot });

  for (const ed of report.editions) {
    console.log(`  - [${ed.source}] ${ed.title} (${ed.slug}): ${ed.cardsSynced} cartas`);
  }
  console.log(`Total sincronizado: ${report.totalCardsSynced} cartas en PostgreSQL.`);
}

main()
  .catch((err) => {
    console.error("Error al sincronizar cartas:", err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
