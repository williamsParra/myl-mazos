import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { normalizeCardName } from "./cardClassifier.js";
import {
  FUNCTIONAL_ROLE_META,
  parseCardSemantics,
  SEMANTICS_SCHEMA_VERSION,
  type SemanticCardInput,
} from "./cardSemanticsParser.js";
import type { CardSemantics, CardTypeScope, ComboTag, FunctionalRole } from "../types/domain.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const LLM_SEMANTICS_CACHE_PATH = path.resolve(
  __dirname,
  "../../data/card-semantics-llm.json",
);

const cardTypeScopeSchema = z.enum(["aliado", "talisman", "arma", "totem", "oro", "any"]);

const functionalRoleSchema = z.enum([
  "evasion_unblockable",
  "haste_aggro",
  "destroy",
  "exile",
  "bounce_shuffle",
  "draw",
  "tutor",
  "gold_ramp",
  "buff",
  "debuff",
  "negate_cancel",
  "graveyard_recursion",
  "recycle_deck",
  "mill_opponent",
  "self_mill_discard",
  "sacrifice_outlet",
  "leave_trigger",
  "protection",
]);

const targetScopeSchema = z.object({
  cardTypes: z.array(cardTypeScopeSchema).default(["any"]),
  races: z.array(z.string()).default([]),
  subtypes: z.array(z.string()).default([]),
  minCost: z.number().int().nullable().default(null),
  maxCost: z.number().int().nullable().default(null),
  requiredNameToken: z.string().nullable().optional().default(null),
});

const comboTagSchema = z.enum([
  "ally_enter_etb",
  "ally_leave_value",
  "ally_attack_trigger",
  "graveyard_fill",
  "graveyard_play",
  "gold_acceleration",
  "cost_reduction",
  "weapon_equip",
  "totem_board",
  "hand_discard",
  "card_draw_engine",
  "bounce_own_ally",
  "furia_extra_attack",
  "unblockable_evasion",
]);

const recursionSpecPatchSchema = z.object({
  kind: z.enum(["reanimate", "tutor_to_hand", "play_from_deck", "bounce_own"]),
  fromZone: z.enum(["cementerio", "mazo_castillo", "juego"]),
  scope: targetScopeSchema,
});

export const llmCardPatchSchema = z.object({
  roles: z.array(functionalRoleSchema),
  requiredRaces: z.array(z.string()).default([]),
  requiredSubtypes: z.array(z.string()).default([]),
  requiresCardTypes: z.array(cardTypeScopeSchema).default([]),
  rampSpecs: z
    .array(
      z.object({
        amount: z.number().int().min(1).max(10).default(1),
        kind: z.enum([
          "generate_gold",
          "put_gold_in_play",
          "reduce_cost",
          "play_free",
          "untap_gold",
        ]),
        scope: targetScopeSchema,
      }),
    )
    .default([]),
  sacrificeOutlets: z
    .array(
      z.object({
        action: z.enum(["destroy", "exile", "bounce", "shuffle"]),
        targetType: cardTypeScopeSchema.default("aliado"),
        targetRaces: z.array(z.string()).default([]),
        fromGraveyard: z.boolean().default(false),
      }),
    )
    .default([]),
  recursionSpecs: z.array(recursionSpecPatchSchema).default([]),
  comboEnables: z.array(comboTagSchema).default([]),
  comboPayoffs: z.array(comboTagSchema).default([]),
  utilityTier: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional(),
  grantsUnblockable: z.boolean().default(false),
  selfExileCost: z.boolean().default(false),
  hasPositiveLeaveTrigger: z.boolean().default(false),
  reanimatesOtherAlly: z.boolean().default(false),
  summary: z.string().max(120).optional(),
});

export type LlmCardPatch = z.infer<typeof llmCardPatchSchema>;

export interface LlmSemanticsCacheEntry {
  cardName: string;
  editionSlug?: string;
  model: string;
  enrichedAt: string;
  patch: LlmCardPatch;
}

export type LlmSemanticsCacheFile = Record<string, LlmSemanticsCacheEntry>;

let cachedMap: LlmSemanticsCacheFile | null = null;
let cachedMtimeMs = -1;

export function computeCardSemanticsHash(card: SemanticCardInput): string {
  const payload = [
    normalizeCardName(card.name),
    card.typeSlug,
    card.raceSlug,
    card.cost ?? "",
    card.damage ?? "",
    normalizeCardName(card.ability ?? ""),
  ].join("|");
  return crypto.createHash("sha256").update(payload).digest("hex").slice(0, 16);
}

export function loadLlmSemanticsCache(forceReload = false): LlmSemanticsCacheFile {
  try {
    const stat = fs.statSync(LLM_SEMANTICS_CACHE_PATH);
    if (!forceReload && cachedMap && stat.mtimeMs === cachedMtimeMs) {
      return cachedMap;
    }
    const raw = JSON.parse(fs.readFileSync(LLM_SEMANTICS_CACHE_PATH, "utf8")) as Record<
      string,
      unknown
    >;
    const valid: LlmSemanticsCacheFile = {};
    for (const [hash, val] of Object.entries(raw)) {
      if (!val || typeof val !== "object") continue;
      const obj = val as Record<string, unknown>;
      const parsedPatch = llmCardPatchSchema.safeParse(obj.patch);
      if (!parsedPatch.success) continue;
      valid[hash] = {
        cardName: String(obj.cardName ?? ""),
        editionSlug: typeof obj.editionSlug === "string" ? obj.editionSlug : undefined,
        model: String(obj.model ?? "llm"),
        enrichedAt: String(obj.enrichedAt ?? ""),
        patch: parsedPatch.data,
      };
    }
    cachedMap = valid;
    cachedMtimeMs = stat.mtimeMs;
    return valid;
  } catch {
    cachedMap = {};
    cachedMtimeMs = -1;
    return {};
  }
}

function normalizeRaceList(races: string[]): string[] {
  const valid = new Set([
    "caballero",
    "dragon",
    "faerie",
    "heroe",
    "olimpico",
    "titan",
    "defensor",
    "desafiante",
    "sombra",
    "eterno",
    "faraon",
    "sacerdote",
  ]);
  const out = new Set<string>();
  for (const r of races) {
    const n = normalizeCardName(r);
    if (valid.has(n)) out.add(n);
    else if (n === "dragones") out.add("dragon");
    else if (n === "caballeros") out.add("caballero");
    else if (n === "faeries" || n === "fairy") out.add("faerie");
    else if (n === "heroes") out.add("heroe");
    else if (n === "olimpicos") out.add("olimpico");
    else if (n === "titanes") out.add("titan");
    else if (n === "defensores") out.add("defensor");
    else if (n === "desafiantes") out.add("desafiante");
    else if (n === "sombras") out.add("sombra");
    else if (n === "eternos") out.add("eterno");
    else if (n === "faraones") out.add("faraon");
    else if (n === "sacerdotes") out.add("sacerdote");
  }
  return [...out];
}

function mergeLlmPatchIntoSemantics(
  base: CardSemantics,
  card: SemanticCardInput,
  patch: LlmCardPatch,
): CardSemantics {
  const normAbility = normalizeCardName(card.ability ?? "");
  const normName = normalizeCardName(card.name);
  const mentionsControlledAlly = /\b(?:aliado(?:s)?[^.]{0,35}que\s+control(?:es|as)|uno\s+de\s+tus\s+aliados)\b/.test(
    normAbility,
  );
  const nameTokens = normName
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !/^(para|como|este|esta|los|las|del|con)$/.test(w));
  const selfDestroyOnly =
    nameTokens.length > 0 &&
    new RegExp(`\\bpuedes\\s+destruir\\s+(?:a\\s+)?${nameTokens[0]!.slice(0, 6)}`).test(
      normAbility,
    ) &&
    !mentionsControlledAlly;

  // Filtrar falsos sacrificeOutlets (Oros auto-activados, recicladores de cementerio como Diadema Feérica,
  // o auto-sacrificios por nombre propio como Cultistas del Dragón que no sacrifican otros aliados)
  // y propagar maxStrength (ej. Cruzada de los Pobres -> "fuerza 2 o menos")
  const globalMaxStrMatch =
    /\btus\s+aliados[^,.]{0,25}fuerza\s+(\d+)\s+o\s+menos\b/.exec(normAbility);
  const globalMaxStrength = globalMaxStrMatch ? Number.parseInt(globalMaxStrMatch[1]!, 10) : null;

  const sacrificeOutlets = patch.sacrificeOutlets
    .map((so) => {
      const baseMatch = (base.sacrificeOutlets ?? []).find(
        (b) => b.action === so.action && b.targetType === so.targetType,
      );
      return {
        ...so,
        targetRaces: normalizeRaceList(so.targetRaces),
        maxStrength: baseMatch?.maxStrength ?? globalMaxStrength ?? null,
      };
    })
    .filter((so) => {
      if (card.typeSlug === "oro" && so.targetType === "oro") return false;
      if (selfDestroyOnly) return false;
      if (
        (so.targetType === "aliado" || so.targetType === "any") &&
        so.action === "shuffle" &&
        !mentionsControlledAlly
      ) {
        return false;
      }
      return true;
    });

  // Eventos exactos de salida (distingue destroy/shuffle en Draig Ifanc vs leave_any en Draco Pútrido,
  // y descarta auto-sacrificios activados como Cultistas del Dragón)
  const leaveTriggerEvents = base.leaveTriggerEvents ?? [];
  const hasRealLeaveTrigger = leaveTriggerEvents.length > 0;

  // Especificaciones de recursión/tutor con TargetScope literal + las extraídas por el LLM v9
  const baseRecursion = base.recursionSpecs ?? [];
  const llmRecursion = (patch.recursionSpecs ?? []).map((rs) => ({
    ...rs,
    scope: {
      ...rs.scope,
      cardTypes: rs.scope.cardTypes.length > 0 ? rs.scope.cardTypes : (["any"] as CardTypeScope[]),
      races: normalizeRaceList(rs.scope.races),
      requiredNameToken: base.restrictions?.requiredNameToken ?? rs.scope.requiredNameToken ?? null,
    },
  }));
  const recursionSpecs = baseRecursion.length > 0 ? baseRecursion : llmRecursion;

  const comboEnables = [
    ...new Set<ComboTag>([...(base.comboEnables ?? []), ...(patch.comboEnables ?? [])]),
  ];
  const comboPayoffs = [
    ...new Set<ComboTag>([...(base.comboPayoffs ?? []), ...(patch.comboPayoffs ?? [])]),
  ];

  const roles = new Set<FunctionalRole>(patch.roles);
  // Sanitizar falsos self_mill_discard generados por el LLM sobre cartas de mill oponente
  // (ej. Dragón Nube, Dragón de Plata, Draco Águila: "tu oponente bota X")
  if (
    roles.has("self_mill_discard") &&
    !base.roles.includes("self_mill_discard") &&
    !base.activationCosts.includes("discard_hand") &&
    !base.activationCosts.includes("self_mill")
  ) {
    roles.delete("self_mill_discard");
  }
  if (base.roles.includes("mill_opponent")) {
    roles.add("mill_opponent");
  }
  if (patch.rampSpecs.length > 0) roles.add("gold_ramp");
  if (sacrificeOutlets.length > 0) roles.add("sacrifice_outlet");
  else roles.delete("sacrifice_outlet");
  if (hasRealLeaveTrigger) roles.add("leave_trigger");
  else roles.delete("leave_trigger");
  if (patch.grantsUnblockable || base.keywords.includes("imbloqueable")) {
    roles.add("evasion_unblockable");
  }
  // Si la carta solo baraja del cementerio al mazo (ej. Kilgharrah), clasificar como recycle_deck y no graveyard_recursion
  if (
    base.roles.includes("recycle_deck") &&
    !base.keywords.includes("exhumar_cementerio") &&
    !recursionSpecs.some((r) => r.fromZone === "cementerio")
  ) {
    roles.add("recycle_deck");
    roles.delete("graveyard_recursion");
  }

  // Preservar requiredNameToken (ej. "fiesta" en Fiesta de Mayo) tanto en restrictions como en rampSpecs
  const requiredNameToken = base.restrictions?.requiredNameToken ?? null;
  const searchesWeaponForAlly = /\bbusca(?:r)?\s+(?:un|una)\s+arma\b/.test(normAbility);

  const rampSpecs = patch.rampSpecs.map((rs) => {
    let cardTypes =
      rs.scope.cardTypes.length > 0 ? rs.scope.cardTypes : (["any"] as CardTypeScope[]);
    // Si la carta busca/reduce coste de un Arma jugada en un Aliado (ej. Juramento Feérico),
    // corregir el scope del LLM de "aliado" a "arma"
    if (
      searchesWeaponForAlly &&
      rs.kind === "reduce_cost" &&
      cardTypes.includes("aliado") &&
      !cardTypes.includes("arma")
    ) {
      cardTypes = ["arma"];
    }
    return {
      ...rs,
      scope: {
        ...rs.scope,
        cardTypes,
        races: normalizeRaceList(rs.scope.races),
        requiredNameToken: requiredNameToken ?? rs.scope.requiredNameToken ?? null,
      },
    };
  });

  const mergedRequiredRaces = normalizeRaceList([
    ...(patch.requiredRaces ?? []),
    ...(base.restrictions?.requiredRaces ?? []),
  ]);

  const restrictions = {
    requiredRaces: mergedRequiredRaces,
    requiredSubtypes: patch.requiredSubtypes,
    requiresCardTypes: patch.requiresCardTypes,
    requiredNameToken,
  };

  // Recalcular produces/consumes con contratos estrictos (cero señales genéricas sueltas)
  const produces = new Set(base.produces);
  const consumes = new Set(base.consumes);

  if (hasRealLeaveTrigger) {
    produces.add("leave_or_death_value");
  } else {
    produces.delete("leave_or_death_value");
  }

  if (sacrificeOutlets.some((s) => s.targetType === "aliado" || s.targetType === "any")) {
    produces.add("sac_ally_outlet");
    consumes.add("leave_or_death_value");
  } else {
    produces.delete("sac_ally_outlet");
    consumes.delete("leave_or_death_value");
  }

  if (rampSpecs.length > 0) {
    produces.add("gold_ramp");
  } else {
    produces.delete("gold_ramp");
  }

  if (recursionSpecs.length > 0) {
    produces.add("bounce_or_reanimate_ally");
    consumes.add("etb_value");
  } else {
    produces.delete("bounce_or_reanimate_ally");
    consumes.delete("etb_value");
  }

  // Motor de cementerio estricto: fuel = self_mill_discard/descarte; payoff = exhumar o reanimación dirigida
  const isRealGyFuel =
    roles.has("self_mill_discard") ||
    base.activationCosts.includes("discard_hand") ||
    base.activationCosts.includes("self_mill");
  if (isRealGyFuel) produces.add("graveyard_fuel");
  else produces.delete("graveyard_fuel");

  const isRealGyPayoff =
    base.keywords.includes("exhumar_cementerio") ||
    recursionSpecs.some((r) => r.fromZone === "cementerio") ||
    base.activationCosts.includes("exile_graveyard");
  if (isRealGyPayoff) {
    produces.add("graveyard_payoff");
    consumes.add("graveyard_fuel");
  } else {
    produces.delete("graveyard_payoff");
    consumes.delete("graveyard_fuel");
  }

  if (patch.grantsUnblockable || roles.has("buff")) {
    produces.add("combat_buff_or_attack_trigger");
  }

  const rolesList = [...roles];
  const summary =
    patch.summary && patch.summary.trim().length > 0
      ? patch.summary.trim()
      : rolesList.length > 0
        ? rolesList
            .slice(0, 4)
            .map((r) => FUNCTIONAL_ROLE_META[r].shortLabel)
            .join(" · ")
        : base.summary;

  return {
    ...base,
    schemaVersion: SEMANTICS_SCHEMA_VERSION,
    source: "llm",
    roles: rolesList,
    produces: [...produces],
    consumes: [...consumes],
    comboEnables,
    comboPayoffs,
    utilityTier: patch.utilityTier,
    restrictions,
    rampSpecs,
    sacrificeOutlets,
    leaveTriggerEvents,
    recursionSpecs,
    abilities: base.abilities ?? [],
    grantsUnblockable: patch.grantsUnblockable,
    selfExileCost: patch.selfExileCost,
    summary: card.isBasicGold ? "Oro básico sin habilidad" : summary,
  };
}

/**
 * Resuelve la semántica v5 de una carta: aplica el enriquecimiento LLM cacheado por hash
 * cuando está disponible y cae limpiamente al parser determinista v5 en caso contrario.
 */
export function resolveCardSemanticsWithCache(card: SemanticCardInput): CardSemantics {
  const base = parseCardSemantics(card);
  if (card.isBasicGold || !card.ability?.trim()) return base;

  const cache = loadLlmSemanticsCache();
  const hash = computeCardSemanticsHash(card);
  const hit = cache[hash];
  if (!hit) return base;

  return mergeLlmPatchIntoSemantics(base, card, hit.patch);
}
