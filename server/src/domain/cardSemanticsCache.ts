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
import type { CardSemantics, CardTypeScope, FunctionalRole } from "../types/domain.js";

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
  const mentionsControlledAlly = /\b(?:aliado(?:s)?[^.]{0,35}que\s+control(?:es|as)|uno\s+de\s+tus\s+aliados)\b/.test(
    normAbility,
  );

  // Filtrar falsos sacrificeOutlets (ej. Oros que se auto-pagan/auto-destierran a sí mismos,
  // o recicladores de cementerio como Diadema Feérica que no remueven Aliados del juego)
  const sacrificeOutlets = patch.sacrificeOutlets
    .map((so) => ({
      ...so,
      targetRaces: normalizeRaceList(so.targetRaces),
    }))
    .filter((so) => {
      if (card.typeSlug === "oro" && so.targetType === "oro") return false;
      if (
        (so.targetType === "aliado" || so.targetType === "any") &&
        so.action === "shuffle" &&
        !mentionsControlledAlly
      ) {
        return false;
      }
      return true;
    });

  const roles = new Set<FunctionalRole>(patch.roles);
  if (patch.rampSpecs.length > 0) roles.add("gold_ramp");
  if (sacrificeOutlets.length > 0) roles.add("sacrifice_outlet");
  else roles.delete("sacrifice_outlet");
  if (patch.hasPositiveLeaveTrigger) roles.add("leave_trigger");
  else roles.delete("leave_trigger");
  if (patch.grantsUnblockable || base.keywords.includes("imbloqueable")) {
    roles.add("evasion_unblockable");
  }

  const rampSpecs = patch.rampSpecs.map((rs) => ({
    ...rs,
    scope: {
      ...rs.scope,
      cardTypes:
        rs.scope.cardTypes.length > 0 ? rs.scope.cardTypes : (["any"] as CardTypeScope[]),
      races: normalizeRaceList(rs.scope.races),
    },
  }));

  const restrictions = {
    requiredRaces: normalizeRaceList(patch.requiredRaces),
    requiredSubtypes: patch.requiredSubtypes,
    requiresCardTypes: patch.requiresCardTypes,
  };

  // Recalcular produces/consumes desde la verdad enriquecida por LLM (sin heredar falsos positivos)
  const produces = new Set(base.produces);
  const consumes = new Set(base.consumes);

  if (patch.hasPositiveLeaveTrigger) {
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

  if (patch.reanimatesOtherAlly || sacrificeOutlets.some((s) => s.action === "bounce")) {
    produces.add("bounce_or_reanimate_ally");
    consumes.add("etb_value");
  } else {
    produces.delete("bounce_or_reanimate_ally");
    consumes.delete("etb_value");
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
    restrictions,
    rampSpecs,
    sacrificeOutlets,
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
