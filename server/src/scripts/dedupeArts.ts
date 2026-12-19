import { pool } from "../db/pool.js";
import { runVisualArtDedupe } from "../services/artDedupeService.js";

async function main() {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has("--dry-run");
  const hammingArg = process.argv.find((a) => a.startsWith("--max-hamming="));
  const maxHamming = hammingArg ? Number.parseInt(hammingArg.split("=")[1] ?? "6", 10) : 6;

  console.log(
    `Ejecutando deduplicación visual dHash (${dryRun ? "DRY-RUN" : "APLICANDO EN BD"}, maxHamming=${maxHamming})...`,
  );

  const report = await runVisualArtDedupe({ dryRun, maxHamming });
  console.log(JSON.stringify(report, null, 2));
}

main()
  .catch((err) => {
    console.error("Error en dedupe:arts:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
