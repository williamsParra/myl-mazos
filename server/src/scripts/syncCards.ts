import { runMigrations } from "../db/migrate.js";
import { closePool } from "../db/pool.js";
import { syncPrimerBloqueCatalog } from "../services/syncService.js";

async function main(): Promise<void> {
  const preferSnapshot = process.argv.includes("--offline");
  await runMigrations();

  console.log(
    "Sincronizando catálogo completo Primer Bloque Dic 2026 (Reiko PBX + LPB 4.0 + ElMeta 2025/2026 + CRPB26 + Banlist TAR/DAR 4 ediciones)...",
  );
  const report = await syncPrimerBloqueCatalog({ preferSnapshot });

  for (const ed of report.editions) {
    console.log(`  - [${ed.source}] ${ed.title} (${ed.slug}): ${ed.cardsSynced} cartas`);
  }
  console.log(
    `Banlist oficial TAR/DAR [${report.banlist.source}] (${report.banlist.updatedAt}): ${report.banlist.rulesCount} reglas`,
  );
  console.log(`Total canónico deduplicado en PostgreSQL: ${report.totalCardsSynced} cartas.`);
}

main()
  .catch((err) => {
    console.error("Error al sincronizar cartas:", err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
