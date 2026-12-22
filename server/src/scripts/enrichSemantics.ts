import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { closePool, pool } from "../db/pool.js";
import { computeEditionCalibratedPowerScores } from "../domain/cardPowerScore.js";
import {
  computeCardSemanticsHash,
  LLM_SEMANTICS_CACHE_PATH,
  llmCardPatchSchema,
  loadLlmSemanticsCache,
  resolveCardSemanticsWithCache,
  type LlmSemanticsCacheFile,
} from "../domain/cardSemanticsCache.js";
import type { BanStatus } from "../types/domain.js";

const execFileAsync = promisify(execFile);

type EnrichProvider = "dice-harness" | "gemini-free" | "ollama";

interface DbCardForEnrich {
  id: number;
  name: string;
  edition_slug: string;
  type_slug: string;
  race_slug: string;
  cost: number | null;
  damage: number | null;
  ability: string;
  subtypes: string;
  is_unique: boolean;
  is_basic_gold: boolean;
  is_rework: boolean;
  is_oro_inicial: boolean;
  ban_status: BanStatus;
}

function parseCliArgs(argv: string[]) {
  let edition = "espada-sagrada";
  let provider: EnrichProvider = "dice-harness";
  let modelOverride = "";
  let batchSize = 25;
  let delayMs = 1500;
  let limit = Infinity;
  let force = false;
  let recomputeOnly = false;

  for (const arg of argv) {
    if (arg.startsWith("--edition=")) edition = arg.slice("--edition=".length).trim();
    else if (arg.startsWith("--provider=")) {
      const val = arg.slice("--provider=".length).trim();
      if (val === "gemini-free" || val === "ollama" || val === "dice-harness") {
        provider = val;
      }
    } else if (arg.startsWith("--model=")) {
      modelOverride = arg.slice("--model=".length).trim();
    } else if (arg.startsWith("--batch-size=")) {
      batchSize = Math.max(1, Math.min(40, Number.parseInt(arg.slice("--batch-size=".length), 10) || 25));
    } else if (arg.startsWith("--delay-ms=")) {
      delayMs = Math.max(0, Number.parseInt(arg.slice("--delay-ms=".length), 10) || 1500);
    } else if (arg.startsWith("--limit=")) {
      limit = Math.max(1, Number.parseInt(arg.slice("--limit=".length), 10) || Infinity);
    } else if (arg === "--force") {
      force = true;
    } else if (arg === "--recompute-only") {
      recomputeOnly = true;
    }
  }
  return { edition, provider, modelOverride, batchSize, delayMs, limit, force, recomputeOnly };
}

function buildBatchPrompt(cards: Array<{ hash: string; card: DbCardForEnrich }>): string {
  const compactCards = cards.map(({ hash, card }) => ({
    hash,
    name: card.name,
    type: card.type_slug,
    race: card.race_slug,
    cost: card.cost,
    strength: card.damage,
    ability: card.ability,
  }));

  return `Eres un juez experto en reglas de Mitos y Leyendas Primer Bloque (Chile).
NO inspecciones ni leas ningún archivo del repositorio. NO uses herramientas. Responde DIRECTAMENTE con un único bloque JSON válido.

Tu tarea: clasificar semánticamente cada carta del siguiente lote separando ESTRICTAMENTE costes propios de efectos reales sobre el rival/mesa, y extrayendo las restricciones exactas de raza/tipo/coste.

VALORES PERMITIDOS:
- roles: lista de ["evasion_unblockable","haste_aggro","destroy","exile","bounce_shuffle","draw","tutor","gold_ramp","buff","debuff","negate_cancel","graveyard_recursion","recycle_deck","mill_opponent","self_mill_discard","sacrifice_outlet","leave_trigger","protection"]
  REGLAS CRÍTICAS DE ROLES:
  * "exile": SOLO si destierra cartas del OPONENTE, cementerio oponente o mesa global (ej. Lady Calvaur, Ma'arrat). NUNCA si la carta se destierra a sí misma como coste/protección (ej. Codex Arturicus, Cruz Templaria, Corona de Arturo, Dragón Demonio).
  * "destroy": SOLO si destruye cartas del OPONENTE o mesa global. NUNCA si sacrifica un aliado/arma propia como coste ni si es una penalización ("si pierde la habilidad es destruido" de Herrero).
  * "leave_trigger" y hasPositiveLeaveTrigger=true: SOLO si al ser destruida/barajada/salir del juego genera un BENEFICIO para ti (ej. Draig Ifanc, Draco Pútrido). NUNCA penalizaciones.
  * "evasion_unblockable": si es Imbloqueable o le da Imbloqueable a un Aliado (en este último caso grantsUnblockable=true, ej. Tesoro de Mowa).
  * "haste_aggro": si puede/debe atacar cuando entra en juego (Furia, ej. Dragón Demonio, Kilgharrah).
  * "bounce_shuffle": si baraja/sube/pone en el mazo una carta oponente o contrarresta una jugada rival (ej. Capa de Invisibilidad).
  * "protection": si previene daño ("reduce el daño a 0"), previene destrucción/salida, o da indestructible/inafectable.
- requiredRaces: razas obligatorias para que la carta funcione en un mazo (slugs en minúscula: caballero, dragon, faerie, heroe, olimpico, titan, defensor, desafiante, sombra, eterno, faraon, sacerdote). Ej: Bendición Siniestra -> ["faerie"]; Aliento de Luz -> ["dragon"]; Dragones -> ["dragon"]; cartas genéricas -> [].
- requiredSubtypes: ej. ["Draco"], ["Sir"], ["Sidhe"], ["Minotauro"] si exige ese subtipo, si no [].
- requiresCardTypes: ["arma"] o ["totem"] SOLO si la carta exige Armas o Tótems en el mazo para servir (ej. Herrero -> ["arma"], Wep Renpet -> ["totem"]), si no [].
- rampSpecs: [{ amount: number, kind: "generate_gold"|"put_gold_in_play"|"reduce_cost"|"play_free"|"untap_gold", scope: { cardTypes: ("aliado"|"talisman"|"arma"|"totem"|"oro"|"any")[], races: string[], subtypes: string[], minCost: number|null, maxCost: number|null } }]
  Ejemplos:
  * Herrero ("genera 2 oros para jugar armas"): [{ amount: 2, kind: "generate_gold", scope: { cardTypes: ["arma"], races: [], subtypes: [], minCost: null, maxCost: null } }]
  * Dragones ("genera 2 oros para pagar Aliados de raza Dragón de coste 4 o más"): [{ amount: 2, kind: "generate_gold", scope: { cardTypes: ["aliado"], races: ["dragon"], subtypes: [], minCost: 4, maxCost: null } }]
  * Draig Ifanc ("buscar 1 oro y ponerlo en juego"): [{ amount: 1, kind: "put_gold_in_play", scope: { cardTypes: ["any"], races: [], subtypes: [], minCost: null, maxCost: null } }]
- sacrificeOutlets: [{ action: "destroy"|"exile"|"bounce"|"shuffle", targetType: "aliado"|"arma"|"totem"|"oro"|"any", targetRaces: string[], fromGraveyard: boolean }]
  Ejemplos:
  * Lady Calvaur: [{ action: "destroy", targetType: "aliado", targetRaces: ["dragon"], fromGraveyard: true }]
  * Bendición Siniestra: [{ action: "shuffle", targetType: "aliado", targetRaces: ["faerie"], fromGraveyard: false }]
  * Cuna de Wurms: [{ action: "shuffle", targetType: "aliado", targetRaces: ["dragon"], fromGraveyard: false }]
- selfExileCost: true si la carta se destierra a sí misma (por coste, protección o fin de turno).
- reanimatesOtherAlly: true SOLO si devuelve a la mano o pone en juego OTRO aliado desde tu cementerio (false en Lady Calvaur que se devuelve a sí misma).
- recursionSpecs: [{ kind: "reanimate"|"tutor_to_hand"|"play_from_deck"|"bounce_own", fromZone: "cementerio"|"mazo_castillo"|"juego", scope: { cardTypes: ("aliado"|"talisman"|"arma"|"totem"|"oro"|"any")[], races: string[], subtypes: string[], minCost: number|null, maxCost: number|null } }] si busca/reanima/rebota otras cartas.
- comboEnables: lista de etiquetas que esta carta HABILITA/ALIMENTA de ["ally_enter_etb","ally_leave_value","ally_attack_trigger","graveyard_fill","graveyard_play","gold_acceleration","cost_reduction","weapon_equip","totem_board","hand_discard","card_draw_engine","bounce_own_ally","furia_extra_attack","unblockable_evasion"].
- comboPayoffs: lista del mismo vocabulario que esta carta NECESITA o PREMIA para brillar.
- utilityTier: entero 1..5 calibrado para Primer Bloque competitivo (1=Challa/Obsoleta coste alto sin impacto, 2=Situacional/Baja, 3=Jugable/Sólida, 4=Competitiva/Fuerte, 5=Staple/Meta).
- summary: resumen de 2 a 5 palabras en español (ej. "Ramp Armas", "Previene daño (auto-destierro)", "Counter · Baraja carta rival").

FORMATO DE RESPUESTA OBLIGATORIO (solo un array JSON sin explicaciones extra):
\`\`\`json
[
  {
    "hash": "abc123",
    "roles": ["protection"],
    "requiredRaces": [],
    "requiredSubtypes": [],
    "requiresCardTypes": [],
    "rampSpecs": [],
    "sacrificeOutlets": [],
    "recursionSpecs": [],
    "comboEnables": [],
    "comboPayoffs": [],
    "utilityTier": 3,
    "grantsUnblockable": false,
    "selfExileCost": true,
    "hasPositiveLeaveTrigger": false,
    "reanimatesOtherAlly": false,
    "summary": "Previene daño (auto-destierro)"
  }
]
\`\`\`

CARTAS A CLASIFICAR:
${JSON.stringify(compactCards)}`;
}

function extractJsonArrayFromOutput(output: string): unknown[] {
  // Intentar extraer el bloque ```json ... ``` o el primer/último arreglo JSON balanceado
  const fenceMatch = /```(?:json)?\s*(\[[\s\S]*?\])\s*```/i.exec(output);
  if (fenceMatch?.[1]) {
    const parsed = JSON.parse(fenceMatch[1]);
    if (Array.isArray(parsed)) return parsed;
  }

  const start = output.indexOf("[");
  const end = output.lastIndexOf("]");
  if (start !== -1 && end > start) {
    const parsed = JSON.parse(output.slice(start, end + 1));
    if (Array.isArray(parsed)) return parsed;
  }

  throw new Error("No se encontró un arreglo JSON válido en la salida del modelo.");
}

async function writeCacheAtomic(cache: LlmSemanticsCacheFile): Promise<void> {
  await fs.mkdir(path.dirname(LLM_SEMANTICS_CACHE_PATH), { recursive: true });
  const tmp = `${LLM_SEMANTICS_CACHE_PATH}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(cache, null, 2), "utf8");
  await fs.rename(tmp, LLM_SEMANTICS_CACHE_PATH);
}

async function runDiceHarnessBatch(
  repoRoot: string,
  prompt: string,
): Promise<{ rawOutput: string; model: string }> {
  const promptFile = path.join(
    os.tmpdir(),
    `myl-enrich-prompt-${process.pid}-${Date.now()}.txt`,
  );
  await fs.writeFile(promptFile, prompt, "utf8");
  try {
    const { stdout, stderr } = await execFileAsync(
      "dice-harness",
      [
        "review",
        "--workspace",
        repoRoot,
        "--profile",
        "fast",
        "--prompt-file",
        promptFile,
        "--timeout",
        "240",
      ],
      { maxBuffer: 12 * 1024 * 1024 },
    );
    const combined = `${stdout}\n${stderr}`;
    const modelMatch = /\(([^)\s]+)\s+via\s+git-worktree/.exec(combined);
    return { rawOutput: stdout, model: modelMatch?.[1] ?? "dice-harness/fast" };
  } finally {
    await fs.unlink(promptFile).catch(() => {});
  }
}

async function runGeminiFreeBatch(
  prompt: string,
  modelOverride: string,
): Promise<{ rawOutput: string; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Falta GEMINI_API_KEY en el entorno para usar --provider=gemini-free.");
  }
  const model = modelOverride || "gemini-2.5-flash-lite";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      },
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini API HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  return { rawOutput: text, model: `gemini-free/${model}` };
}

async function runOllamaBatch(
  prompt: string,
  modelOverride: string,
): Promise<{ rawOutput: string; model: string }> {
  const baseUrl = (process.env.OLLAMA_URL ?? "http://127.0.0.1:11434").replace(/\/$/, "");
  const model = modelOverride || "qwen2.5:7b";
  const res = await fetch(`${baseUrl}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      prompt,
      stream: false,
      format: "json",
      options: { temperature: 0.1 },
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Ollama HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }
  const data = (await res.json()) as { response?: string };
  return { rawOutput: data.response ?? "", model: `ollama/${model}` };
}

async function runProviderBatch(
  provider: EnrichProvider,
  repoRoot: string,
  prompt: string,
  modelOverride: string,
): Promise<{ rawOutput: string; model: string }> {
  if (provider === "gemini-free") return runGeminiFreeBatch(prompt, modelOverride);
  if (provider === "ollama") return runOllamaBatch(prompt, modelOverride);
  return runDiceHarnessBatch(repoRoot, prompt);
}

async function updateSemanticsInDb(cards: DbCardForEnrich[]): Promise<number> {
  loadLlmSemanticsCache(true);

  const resolved = cards.map((c) => {
    const sem = resolveCardSemanticsWithCache({
      name: c.name,
      typeSlug: c.type_slug,
      raceSlug: c.race_slug,
      cost: c.cost,
      damage: c.damage,
      ability: c.ability,
      subtypes: c.subtypes ?? "",
      isUnique: c.is_unique,
      isBasicGold: c.is_basic_gold,
      isOroInicial: c.is_oro_inicial,
    });
    return {
      card: c,
      sem,
      item: {
        id: c.id,
        editionSlug: c.edition_slug,
        typeSlug: c.type_slug,
        raceSlug: c.race_slug,
        cost: c.cost,
        damage: c.damage,
        ability: c.ability,
        isUnique: c.is_unique,
        isBasicGold: c.is_basic_gold,
        isRework: c.is_rework,
        isOroInicial: c.is_oro_inicial,
        banStatus: c.ban_status,
        semantics: sem,
      },
    };
  });

  const { scores, editionStats } = computeEditionCalibratedPowerScores(
    resolved.map((r) => r.item),
  );

  let updated = 0;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const { card, sem } of resolved) {
      const powerScore = scores.get(card.id) ?? 50;
      await client.query(
        "UPDATE cards SET semantics = $2::jsonb, power_score = $3, updated_at = NOW() WHERE id = $1",
        [card.id, JSON.stringify(sem), powerScore],
      );
      updated += 1;
    }
    await client.query("COMMIT");

    console.log("[enrich] Resumen de power_score calibrado por Edición + Tipo:");
    for (const st of editionStats) {
      console.log(
        `  - ${st.editionSlug}: ${st.count} cartas | min=${st.min} p50=${st.p50} avg=${st.avg} p90=${st.p90} max=${st.max}`,
      );
    }

    return updated;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const repoRoot = path.resolve(path.dirname(LLM_SEMANTICS_CACHE_PATH), "../..");

  const whereEdition = opts.edition === "all" ? "" : "AND e.slug = $1";
  const params = opts.edition === "all" ? [] : [opts.edition];

  const allRes = await pool.query<DbCardForEnrich>(
    `SELECT
       c.id, c.name, e.slug AS edition_slug, t.slug AS type_slug, r.slug AS race_slug,
       c.cost, c.damage, c.ability, c.subtypes, c.is_unique, c.is_basic_gold,
       c.is_rework, c.is_oro_inicial, c.ban_status
     FROM cards c
     JOIN editions e ON e.id = c.edition_id
     JOIN card_types t ON t.id = c.type_id
     JOIN races r ON r.id = c.race_id
     WHERE 1=1
     ${whereEdition}
     ORDER BY e.id ASC, c.type_id ASC, c.name ASC`,
    params,
  );

  if (opts.recomputeOnly) {
    const dbUpdated = await updateSemanticsInDb(allRes.rows);
    console.log(
      `[enrich] Recompute determinista v9 + power_score finalizado: ${dbUpdated} cartas actualizadas en PostgreSQL.`,
    );
    return;
  }

  const withAbility = allRes.rows.filter(
    (c) => !c.is_basic_gold && (c.ability ?? "").trim().length > 0,
  );

  const cache: LlmSemanticsCacheFile = { ...loadLlmSemanticsCache(true) };
  const pending: Array<{ hash: string; card: DbCardForEnrich }> = [];

  for (const card of withAbility) {
    const hash = computeCardSemanticsHash({
      name: card.name,
      typeSlug: card.type_slug,
      raceSlug: card.race_slug,
      cost: card.cost,
      damage: card.damage,
      ability: card.ability,
    });
    if (!opts.force && cache[hash]) continue;
    pending.push({ hash, card });
    if (pending.length >= opts.limit) break;
  }

  console.log(
    `[enrich] Proveedor: ${opts.provider} | Edición: ${opts.edition} | Total con habilidad: ${withAbility.length} | Pendientes: ${pending.length} | Ya cacheadas: ${withAbility.length - pending.length}`,
  );

  const totalBatches = Math.ceil(pending.length / opts.batchSize);
  let enrichedCount = 0;
  let failedBatches = 0;

  for (let b = 0; b < totalBatches; b++) {
    const slice = pending.slice(b * opts.batchSize, (b + 1) * opts.batchSize);
    const byHash = new Map(slice.map((s) => [s.hash, s.card]));
    console.log(
      `[enrich] Lote ${b + 1}/${totalBatches} (${slice.length} cartas: ${slice[0]!.card.name} ... ${slice[slice.length - 1]!.card.name})...`,
    );

    try {
      const prompt = buildBatchPrompt(slice);
      const { rawOutput, model } = await runProviderBatch(
        opts.provider,
        repoRoot,
        prompt,
        opts.modelOverride,
      );
      const items = extractJsonArrayFromOutput(rawOutput);
      let validInBatch = 0;

      for (const rawItem of items) {
        if (!rawItem || typeof rawItem !== "object") continue;
        const obj = rawItem as Record<string, unknown>;
        const hash = String(obj.hash ?? "").trim();
        const card = byHash.get(hash);
        if (!card) continue;

        const parsed = llmCardPatchSchema.safeParse(obj);
        if (!parsed.success) {
          console.warn(`[enrich] Carta "${card.name}" con JSON inválido, se omite del lote.`);
          continue;
        }

        cache[hash] = {
          cardName: card.name,
          editionSlug: card.edition_slug,
          model,
          enrichedAt: new Date().toISOString(),
          patch: parsed.data,
        };
        validInBatch += 1;
        enrichedCount += 1;
      }

      await writeCacheAtomic(cache);
      console.log(
        `[enrich] Lote ${b + 1}/${totalBatches} guardado (${validInBatch}/${slice.length} cartas vía ${model}).`,
      );
    } catch (err) {
      failedBatches += 1;
      console.error(
        `[enrich] Error en lote ${b + 1}/${totalBatches}:`,
        err instanceof Error ? err.message : String(err),
      );
    }

    if (b < totalBatches - 1 && opts.delayMs > 0) {
      await new Promise((r) => setTimeout(r, opts.delayMs));
    }
  }

  const dbUpdated = await updateSemanticsInDb(allRes.rows);
  console.log(
    `[enrich] Finalizado. Nuevas enriquecidas: ${enrichedCount} | Lotes fallidos: ${failedBatches} | Filas actualizadas en PostgreSQL: ${dbUpdated}.`,
  );
}

main()
  .catch((err) => {
    console.error("[enrich] Error fatal:", err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
