import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closePool, pool } from "../db/pool.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_DIR = path.resolve(__dirname, "../db/migrations");

interface CheckResult {
  key: string;
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

async function runVerification(): Promise<{
  ok: boolean;
  checkedAt: string;
  summary: { pass: number; warn: number; fail: number };
  checks: CheckResult[];
}> {
  const checks: CheckResult[] = [];

  // 1. Migraciones aplicadas vs archivos locales
  const localMigrations = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const appliedRes = await pool.query<{ version: string }>(
    "SELECT version FROM schema_migrations ORDER BY version ASC",
  );
  const appliedSet = new Set(appliedRes.rows.map((r) => r.version));
  const pendingMigrations = localMigrations.filter((m) => !appliedSet.has(m));
  checks.push({
    key: "migrations",
    label: "Migraciones SQL al día",
    status: pendingMigrations.length === 0 ? "pass" : "fail",
    detail:
      pendingMigrations.length === 0
        ? `${appliedSet.size}/${localMigrations.length} migraciones aplicadas`
        : `Faltan aplicar: ${pendingMigrations.join(", ")}`,
  });

  // 2. Catálogo y 4 ediciones oficiales de Primer Bloque
  const catalogRes = await pool.query<{
    total_cards: string;
    editions_count: string;
    empty_search_text: string;
    empty_semantics: string;
    default_50_non_basic: string;
    non_basic_total: string;
  }>(`
    SELECT
      COUNT(*)::text AS total_cards,
      COUNT(DISTINCT edition_id)::text AS editions_count,
      COUNT(*) FILTER (WHERE COALESCE(TRIM(search_text), '') = '')::text AS empty_search_text,
      COUNT(*) FILTER (WHERE semantics = '{}'::jsonb OR NOT (semantics ? 'schemaVersion'))::text AS empty_semantics,
      COUNT(*) FILTER (WHERE NOT is_basic_gold AND power_score = 50)::text AS default_50_non_basic,
      COUNT(*) FILTER (WHERE NOT is_basic_gold)::text AS non_basic_total
    FROM cards
  `);
  const cat = catalogRes.rows[0];
  const totalCards = Number(cat?.total_cards ?? 0);
  const editionsCount = Number(cat?.editions_count ?? 0);
  const emptySearch = Number(cat?.empty_search_text ?? 0);
  const emptySemantics = Number(cat?.empty_semantics ?? 0);
  const default50 = Number(cat?.default_50_non_basic ?? 0);
  const nonBasicTotal = Number(cat?.non_basic_total ?? 0);

  checks.push({
    key: "catalog_volume",
    label: "Volumen canónico del catálogo",
    status: totalCards >= 1500 && editionsCount >= 4 ? "pass" : "fail",
    detail: `${totalCards} cartas en ${editionsCount} ediciones`,
  });

  checks.push({
    key: "search_index_fields",
    label: "Campos de búsqueda normalizados (search_text)",
    status: emptySearch === 0 ? "pass" : "fail",
    detail:
      emptySearch === 0
        ? "100% de cartas con search_text poblado"
        : `${emptySearch} cartas con search_text vacío`,
  });

  checks.push({
    key: "semantics_coverage",
    label: "Cobertura semántica determinista",
    status: emptySemantics === 0 ? "pass" : "fail",
    detail:
      emptySemantics === 0
        ? "100% de cartas con semantics + schemaVersion"
        : `${emptySemantics} cartas sin semántica poblada`,
  });

  const pctAt50 = nonBasicTotal > 0 ? (default50 / nonBasicTotal) * 100 : 100;
  checks.push({
    key: "power_score_calibration",
    label: "Calibración de power_score",
    status: pctAt50 < 25 ? "pass" : "fail",
    detail: `${default50}/${nonBasicTotal} cartas no-oro-básico en valor 50 (${pctAt50.toFixed(1)}%)`,
  });

  // 3. Variantes multi-arte e invariante de 1 default por carta
  const variantRes = await pool.query<{
    total_variants: string;
    visible_variants: string;
    hashed_variants: string;
    cards_bad_default: string;
  }>(`
    WITH per_card AS (
      SELECT
        c.id,
        COUNT(v.id) AS total_v,
        COUNT(v.id) FILTER (WHERE v.is_default) AS default_v
      FROM cards c
      LEFT JOIN card_variants v ON v.card_id = c.id
      GROUP BY c.id
    )
    SELECT
      (SELECT COUNT(*)::text FROM card_variants) AS total_variants,
      (SELECT COUNT(*)::text FROM card_variants WHERE NOT is_visual_duplicate) AS visible_variants,
      (SELECT COUNT(*)::text FROM card_variants WHERE art_dhash IS NOT NULL) AS hashed_variants,
      (SELECT COUNT(*)::text FROM per_card WHERE total_v = 0 OR default_v <> 1) AS cards_bad_default
  `);
  const vr = variantRes.rows[0];
  const totalVariants = Number(vr?.total_variants ?? 0);
  const visibleVariants = Number(vr?.visible_variants ?? 0);
  const hashedVariants = Number(vr?.hashed_variants ?? 0);
  const badDefaultCards = Number(vr?.cards_bad_default ?? 0);

  checks.push({
    key: "card_variants_default",
    label: "Invariante de variante por defecto (1 por carta)",
    status: badDefaultCards === 0 ? "pass" : "fail",
    detail:
      badDefaultCards === 0
        ? `${visibleVariants}/${totalVariants} variantes visibles (todas las cartas con 1 default)`
        : `${badDefaultCards} cartas sin variante o con != 1 default`,
  });

  const hashCoverage = totalVariants > 0 ? (hashedVariants / totalVariants) * 100 : 0;
  checks.push({
    key: "variant_dhash_coverage",
    label: "Cobertura de deduplicación visual (art_dhash)",
    status: hashCoverage >= 80 ? "pass" : "warn",
    detail: `${hashedVariants}/${totalVariants} variantes con dHash (${hashCoverage.toFixed(1)}%)`,
  });

  // 4. Banlist TAR/DAR
  const banRes = await pool.query<{ rules_count: string; has_meta: boolean }>(`
    SELECT
      (SELECT COUNT(*)::text FROM banlist_rules) AS rules_count,
      EXISTS (SELECT 1 FROM sync_metadata WHERE key = 'banlist_meta') AS has_meta
  `);
  const rulesCount = Number(banRes.rows[0]?.rules_count ?? 0);
  const hasMeta = Boolean(banRes.rows[0]?.has_meta);
  checks.push({
    key: "banlist_tar_dar",
    label: "Banlist oficial TAR/DAR",
    status: rulesCount > 0 && hasMeta ? "pass" : "fail",
    detail: `${rulesCount} reglas cargadas · metadata=${hasMeta ? "ok" : "faltante"}`,
  });

  // 5. Integridad de datos del usuario (formatos e inventario)
  const userIntegrityRes = await pool.query<{
    invalid_deck_formats: string;
    invalid_snapshot_formats: string;
    invalid_inventory_sale: string;
  }>(`
    SELECT
      (SELECT COUNT(*)::text FROM decks WHERE format NOT IN ('racial-edicion', 'racial-libre', 'libre')) AS invalid_deck_formats,
      (SELECT COUNT(*)::text FROM deck_snapshots WHERE format NOT IN ('racial-edicion', 'racial-libre', 'libre')) AS invalid_snapshot_formats,
      (SELECT COUNT(*)::text FROM inventory_items WHERE for_sale_qty > owned_qty) AS invalid_inventory_sale
  `);
  const ui = userIntegrityRes.rows[0];
  const badFormats = Number(ui?.invalid_deck_formats ?? 0) + Number(ui?.invalid_snapshot_formats ?? 0);
  const badInv = Number(ui?.invalid_inventory_sale ?? 0);

  checks.push({
    key: "user_data_integrity",
    label: "Integridad de datos personales (mazos, snapshots, inventario)",
    status: badFormats === 0 && badInv === 0 ? "pass" : "fail",
    detail:
      badFormats === 0 && badInv === 0
        ? "0 formatos inválidos · 0 inconsistencias de stock/venta"
        : `formatos_inválidos=${badFormats}, inventario_inválido=${badInv}`,
  });

  const summary = {
    pass: checks.filter((c) => c.status === "pass").length,
    warn: checks.filter((c) => c.status === "warn").length,
    fail: checks.filter((c) => c.status === "fail").length,
  };

  return {
    ok: summary.fail === 0,
    checkedAt: new Date().toISOString(),
    summary,
    checks,
  };
}

async function main() {
  const asJson = process.argv.includes("--json");
  const report = await runVerification();

  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log("\n=== Verificación Determinista de Base de Datos (db:verify) ===");
    for (const c of report.checks) {
      const icon = c.status === "pass" ? "[OK]  " : c.status === "warn" ? "[WARN]" : "[FAIL]";
      console.log(`${icon} ${c.label}: ${c.detail}`);
    }
    console.log(
      `\nResumen: ${report.summary.pass} pass · ${report.summary.warn} warn · ${report.summary.fail} fail\n`,
    );
  }

  if (!report.ok) {
    process.exitCode = 1;
  }
}

main()
  .catch((err) => {
    console.error("Error ejecutando db:verify:", err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
