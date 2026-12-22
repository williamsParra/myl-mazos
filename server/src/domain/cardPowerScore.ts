import type { BanStatus, CardSemantics, FunctionalRole } from "../types/domain.js";

export type PowerTier = "S" | "A" | "B" | "C" | "D";

export interface PowerScoreInput {
  typeSlug: string;
  raceSlug?: string | null;
  cost: number | null;
  damage: number | null;
  ability: string;
  isUnique: boolean;
  isBasicGold: boolean;
  isRework: boolean;
  isOroInicial: boolean;
  banStatus: BanStatus;
  semantics: CardSemantics;
}

export interface EditionPowerScoreItem extends PowerScoreInput {
  id: number;
  editionSlug: string;
}

export interface EditionBaseline {
  medianAllyEfficiency: number;
  medianNonGoldCost: number;
}

export interface EditionPowerStats {
  editionSlug: string;
  count: number;
  avg: number;
  min: number;
  max: number;
  p50: number;
  p90: number;
}

export type PowerFactorCategory =
  | "base"
  | "cost"
  | "stats"
  | "ability"
  | "meta"
  | "penalty";

export interface PowerBreakdownFactor {
  key: string;
  label: string;
  detail: string;
  delta: number;
  category: PowerFactorCategory;
}

export interface CardPowerBreakdown {
  cardId: number;
  editionSlug: string;
  typeSlug: string;
  raceSlug: string | null;
  tier: PowerTier;
  finalScore: number;
  rawScore: number;
  isNeutralBasicGold: boolean;
  baseline: EditionBaseline;
  ranking: {
    position: number;
    totalInBucket: number;
    bucketScope: "edition_race" | "edition_type" | "edition";
    percentile: number;
    pLow: number;
    pHigh: number;
  } | null;
  factors: PowerBreakdownFactor[];
  guardrailsApplied: string[];
}

export function getPowerTier(score: number): PowerTier {
  if (score >= 88) return "S";
  if (score >= 72) return "A";
  if (score >= 55) return "B";
  if (score >= 38) return "C";
  return "D";
}

const ROLE_WEIGHTS: Partial<Record<FunctionalRole, number>> = {
  negate_cancel: 15,
  tutor: 14,
  gold_ramp: 13,
  draw: 12,
  exile: 11,
  destroy: 10,
  graveyard_recursion: 10,
  bounce_shuffle: 9,
  evasion_unblockable: 8,
  haste_aggro: 7,
  protection: 7,
  leave_trigger: 7,
  buff: 6,
  recycle_deck: 6,
  debuff: 5,
  mill_opponent: 5,
  sacrifice_outlet: 5,
  self_mill_discard: 4,
};

const ROLE_LABELS: Partial<Record<FunctionalRole, string>> = {
  negate_cancel: "Anulación / Counter",
  tutor: "Tutor / Búsqueda",
  gold_ramp: "Aceleración de Oros",
  draw: "Robo de cartas",
  exile: "Destierro oponente",
  destroy: "Destrucción oponente",
  graveyard_recursion: "Recursión de Cementerio",
  bounce_shuffle: "Barajar / Devolver",
  evasion_unblockable: "Evasión / Imbloqueable",
  haste_aggro: "Furia / Presión inmediata",
  protection: "Protección / Prevención",
  leave_trigger: "Beneficio al salir del juego",
  buff: "Bonificador de fuerza",
  recycle_deck: "Reciclaje de mazo",
  debuff: "Debilitador",
  mill_opponent: "Daño al mazo (Mill)",
  sacrifice_outlet: "Motor de sacrificio",
  self_mill_discard: "Auto-descarte / Cementerio",
};

const REACTIVE_TALISMAN_ROLES = new Set<FunctionalRole>([
  "negate_cancel",
  "destroy",
  "exile",
  "bounce_shuffle",
  "protection",
]);

const HIGH_VALUE_WEAPON_ROLES = new Set<FunctionalRole>([
  "draw",
  "tutor",
  "protection",
  "evasion_unblockable",
  "destroy",
  "exile",
  "gold_ramp",
]);

const CONTINUOUS_TOTEM_ROLES = new Set<FunctionalRole>([
  "gold_ramp",
  "draw",
  "tutor",
  "protection",
  "buff",
  "debuff",
  "graveyard_recursion",
  "recycle_deck",
  "mill_opponent",
]);

const UTILITY_TIER_DELTA: Record<1 | 2 | 3 | 4 | 5, number> = {
  1: -16, // Challa / Obsoleta
  2: -7,  // Situacional / Baja
  3: 0,   // Jugable / Sólida
  4: 10,  // Competitiva / Fuerte
  5: 18,  // Staple / Meta
};

const UTILITY_TIER_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: "Tier 1 (Challa / Obsoleta)",
  2: "Tier 2 (Situacional)",
  3: "Tier 3 (Sólida / Jugable)",
  4: "Tier 4 (Competitiva)",
  5: "Tier 5 (Staple / Meta)",
};

const DEFAULT_BASELINE: EditionBaseline = {
  medianAllyEfficiency: 1.0,
  medianNonGoldCost: 2.0,
};

const MIN_TYPE_BUCKET_SIZE = 6;

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function normalizeRaceSlug(raceSlug?: string | null): string | null {
  if (!raceSlug) return null;
  const clean = raceSlug.trim().toLowerCase();
  if (!clean || clean === "noraza" || clean === "sin-raza") return null;
  return clean;
}

function median(values: number[], fallback: number): number {
  if (values.length === 0) return fallback;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function percentile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0]!;
  const idx = clamp01(p) * (sortedAsc.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedAsc[lo]!;
  const frac = idx - lo;
  return sortedAsc[lo]! * (1 - frac) + sortedAsc[hi]! * frac;
}

function isNeutralBasicGold(input: PowerScoreInput): boolean {
  const hasAbility = (input.ability ?? "").trim().length >= 12;
  return input.typeSlug === "oro" && input.isBasicGold && !hasAbility;
}

function evaluateCardPowerRaw(
  input: PowerScoreInput,
  baseline: EditionBaseline = DEFAULT_BASELINE,
): { rawScore: number; factors: PowerBreakdownFactor[] } {
  const { semantics } = input;
  const trimmedAbility = (input.ability ?? "").trim();
  const hasAbility = trimmedAbility.length >= 12;
  const factors: PowerBreakdownFactor[] = [];

  // 1. Oros
  if (input.typeSlug === "oro") {
    if (input.isBasicGold && !hasAbility) {
      factors.push({
        key: "basic_gold",
        label: "Oro básico sin habilidad",
        detail: "Recurso base estable: se mantiene neutro en 48 para no distorsionar el ranking.",
        delta: 48,
        category: "base",
      });
      return { rawScore: 48, factors };
    }

    let score = 50;
    factors.push({
      key: "base_gold",
      label: "Base de Oro",
      detail: "Los Oros entran sin coste y generan recurso inmediato.",
      delta: 50,
      category: "base",
    });

    if (input.isOroInicial) {
      score += 16;
      factors.push({
        key: "oro_inicial",
        label: "Oro Inicial",
        detail: "Comienza en juego desde el Turno 1 garantizando consistencia.",
        delta: 16,
        category: "ability",
      });
    }
    if (hasAbility) {
      score += 8;
      factors.push({
        key: "gold_ability",
        label: "Habilidad activa",
        detail: "Aporta efecto adicional además de generar oro.",
        delta: 8,
        category: "ability",
      });
    }

    let roleBonus = 0;
    const roleNames: string[] = [];
    for (const role of semantics.roles) {
      roleBonus += Math.round((ROLE_WEIGHTS[role] ?? 4) * 0.9);
      roleNames.push(ROLE_LABELS[role] ?? role);
    }
    const cappedRoleBonus = Math.min(26, roleBonus);
    if (cappedRoleBonus > 0) {
      score += cappedRoleBonus;
      factors.push({
        key: "gold_roles",
        label: "Roles funcionales en Oro",
        detail: roleNames.join(" · "),
        delta: cappedRoleBonus,
        category: "ability",
      });
    }

    if (semantics.rampSpecs && semantics.rampSpecs.length > 0) {
      score += 6;
      factors.push({
        key: "gold_ramp_spec",
        label: "Aceleración de recursos",
        detail: "Genera oro extra o reduce costes activamente.",
        delta: 6,
        category: "ability",
      });
    }

    if (semantics.restrictions && semantics.restrictions.requiresCardTypes.length > 0) {
      score -= 6;
      factors.push({
        key: "gold_restriction",
        label: "Restricción de uso",
        detail: `Depende de tipos específicos (${semantics.restrictions.requiresCardTypes.join(", ")}).`,
        delta: -6,
        category: "penalty",
      });
    }

    if (input.isRework) {
      score += 4;
      factors.push({
        key: "rework",
        label: "Carta Rework",
        detail: "Versión modernizada con mayor impacto competitivo.",
        delta: 4,
        category: "meta",
      });
    }

    const banBonus = getBanStatusBonus(input.banStatus);
    if (banBonus > 0) {
      score += banBonus;
      factors.push({
        key: "banlist",
        label: `Señal de Banlist (${input.banStatus})`,
        detail: "Su restricción oficial refleja alto impacto en el formato.",
        delta: banBonus,
        category: "meta",
      });
    }

    const tierDelta = getUtilityTierDelta(semantics.utilityTier);
    if (tierDelta !== 0 && semantics.utilityTier) {
      score += tierDelta;
      factors.push({
        key: "utility_tier",
        label: UTILITY_TIER_LABELS[semantics.utilityTier] ?? "Calibración semántica",
        detail: "Ajuste por evaluación de utilidad real en mesa.",
        delta: tierDelta,
        category: tierDelta > 0 ? "meta" : "penalty",
      });
    }

    return { rawScore: clampScore(score), factors };
  }

  // 2. Cartas no-Oro (Aliado, Talismán, Arma, Tótem)
  const cost = input.cost ?? 0;
  let score = 38;
  factors.push({
    key: "base_non_gold",
    label: "Base de carta",
    detail: "Punto de partida antes de evaluar curva, stats y habilidades.",
    delta: 38,
    category: "base",
  });

  // Eficiencia de coste relativa a la curva mediana de su propia edición
  const relativeCost = cost - baseline.medianNonGoldCost;
  let costDelta = 0;
  let costLabel = "Curva de coste";
  if (cost === 0) {
    costDelta = 16;
    costLabel = "Coste 0 (jugable gratis)";
  } else if (relativeCost <= -1) {
    costDelta = 13;
    costLabel = "Coste muy ágil en su edición";
  } else if (relativeCost <= 0) {
    costDelta = 9;
    costLabel = "Coste en curva óptima";
  } else if (relativeCost <= 1) {
    costDelta = 4;
    costLabel = "Coste medio";
  } else if (relativeCost <= 2) {
    costDelta = -2;
    costLabel = "Coste exigente";
  } else if (relativeCost <= 3) {
    costDelta = -9;
    costLabel = "Coste pesado";
  } else {
    costDelta = -16;
    costLabel = "Coste muy alto";
  }
  score += costDelta;
  factors.push({
    key: "cost_curve",
    label: costLabel,
    detail: `Coste ${cost} frente a la mediana de coste ${baseline.medianNonGoldCost} de esta edición.`,
    delta: costDelta,
    category: costDelta >= 0 ? "cost" : "penalty",
  });

  const triggers = new Set(semantics.triggers);

  // Relación Fuerza/Coste para Aliados o perfil específico por Tipo de Soporte
  if (input.typeSlug === "aliado") {
    const dmg = input.damage ?? 0;
    const expectedDmg = Math.max(1, cost);
    const ratio = dmg / expectedDmg;
    const baseEff = Math.max(0.5, baseline.medianAllyEfficiency);
    const relativeEff = ratio / baseEff;

    let statDelta = 0;
    if (relativeEff >= 1.45) statDelta = 10;
    else if (relativeEff >= 1.0) statDelta = 6;
    else if (relativeEff >= 0.75) statDelta = 2;
    else if (cost >= 3 && dmg <= 1 && !hasAbility) statDelta = -10;

    if (statDelta !== 0) {
      score += statDelta;
      factors.push({
        key: "ally_stats",
        label: statDelta > 0 ? "Buena relación Fuerza/Coste" : "Baja relación Fuerza/Coste",
        detail: `Fuerza ${dmg} por coste ${cost} (eficiencia ${ratio.toFixed(2)} vs mediana ${baseEff.toFixed(2)} de referencia).`,
        delta: statDelta,
        category: statDelta > 0 ? "stats" : "penalty",
      });
    }

    if (!hasAbility) {
      const vanillaPen = cost >= 3 ? -18 : -10;
      score += vanillaPen;
      factors.push({
        key: "no_ability",
        label: "Aliado sin habilidad (Vanilla)",
        detail: "No genera ventaja de cartas ni interacción al entrar.",
        delta: vanillaPen,
        category: "penalty",
      });
    }
  } else {
    if (!hasAbility) {
      score -= 18;
      factors.push({
        key: "no_ability",
        label: "Sin habilidad activa",
        detail: "Soporte sin texto funcional relevante.",
        delta: -18,
        category: "penalty",
      });
    } else if (input.typeSlug === "talisman") {
      // Perfil específico de Talismán: interacción barata / respuesta en guerra brilla en PB
      const hasReactiveRole = semantics.roles.some((r) => REACTIVE_TALISMAN_ROLES.has(r));
      if (cost <= 2 && (triggers.has("response_war") || hasReactiveRole)) {
        score += 6;
        factors.push({
          key: "talisman_reactive",
          label: "Talismán reactivo eficiente",
          detail: "Interacción o respuesta de coste ≤ 2 clave para controlar el tempo.",
          delta: 6,
          category: "stats",
        });
      } else if (cost <= 1) {
        score += 3;
        factors.push({
          key: "talisman_agile",
          label: "Talismán muy ágil",
          detail: "Coste ≤ 1 que facilita múltiples jugadas en el mismo turno.",
          delta: 3,
          category: "cost",
        });
      }
    } else if (input.typeSlug === "arma") {
      // Perfil específico de Arma: depende de portador en mesa, premiar armas baratas o con impacto inmediato
      score -= 4;
      factors.push({
        key: "weapon_bearer_dep",
        label: "Dependencia de portador",
        detail: "Requiere controlar un Aliado en mesa para jugarse.",
        delta: -4,
        category: "penalty",
      });
      const hasHighValueWeaponRole = semantics.roles.some((r) => HIGH_VALUE_WEAPON_ROLES.has(r));
      if (cost <= 1 || triggers.has("on_enter") || hasHighValueWeaponRole) {
        score += 5;
        factors.push({
          key: "weapon_impact",
          label: "Arma de alto impacto / bajo coste",
          detail: "Compensa el riesgo de portador con coste ≤ 1 o ventaja inmediata.",
          delta: 5,
          category: "stats",
        });
      }
    } else if (input.typeSlug === "totem") {
      // Perfil específico de Tótem: premiar motores continuos baratos y castigar tótems lentos
      const hasContinuousRole = semantics.roles.some((r) => CONTINUOUS_TOTEM_ROLES.has(r));
      if (cost <= 3 && hasContinuousRole) {
        score += 5;
        factors.push({
          key: "totem_engine",
          label: "Tótem de valor continuo",
          detail: "Permanente de coste ≤ 3 que genera ventaja sostenida cada turno.",
          delta: 5,
          category: "stats",
        });
      } else if (cost >= 4 && !triggers.has("on_enter")) {
        score -= 4;
        factors.push({
          key: "totem_slow",
          label: "Tótem lento en curva",
          detail: "Coste ≥ 4 sin impacto inmediato al entrar en juego.",
          delta: -4,
          category: "penalty",
        });
      }
    }
  }

  // Valor por roles funcionales (con rendimiento decreciente)
  const roleEntries = semantics.roles
    .map((r) => ({ role: r, weight: ROLE_WEIGHTS[r] ?? 4 }))
    .sort((a, b) => b.weight - a.weight);

  let rolePoints = 0;
  roleEntries.forEach((entry, idx) => {
    const factor = idx === 0 ? 1.0 : idx === 1 ? 0.65 : 0.35;
    rolePoints += entry.weight * factor;
  });
  const cappedRolePoints = Math.round(Math.min(28, rolePoints));
  if (cappedRolePoints > 0) {
    score += Math.min(28, rolePoints);
    factors.push({
      key: "roles",
      label: `Roles de habilidad (${roleEntries.length})`,
      detail: roleEntries.map((e) => ROLE_LABELS[e.role] ?? e.role).join(" · "),
      delta: cappedRolePoints,
      category: "ability",
    });
  }

  // Keywords premium
  const kw = new Set(semantics.keywords);
  const kwList: Array<{ name: string; pts: number }> = [];
  if (kw.has("imbloqueable")) kwList.push({ name: "Imbloqueable", pts: 6 });
  if (kw.has("furia")) kwList.push({ name: "Furia", pts: 6 });
  if (kw.has("indestructible")) kwList.push({ name: "Indestructible", pts: 5 });
  if (kw.has("inafectable")) kwList.push({ name: "Inafectable", pts: 6 });
  if (kw.has("indesterrable")) kwList.push({ name: "Indesterrable", pts: 4 });
  if (kw.has("exhumar_cementerio")) kwList.push({ name: "Exhumar", pts: 7 });

  if (kwList.length > 0) {
    const kwPts = kwList.reduce((acc, k) => acc + k.pts, 0);
    score += kwPts;
    factors.push({
      key: "keywords",
      label: "Keywords clave",
      detail: kwList.map((k) => `${k.name} (+${k.pts})`).join(" · "),
      delta: kwPts,
      category: "ability",
    });
  }

  // Triggers inmediatos
  const trigList: Array<{ name: string; pts: number }> = [];
  if (triggers.has("on_enter")) trigList.push({ name: "Al entrar en juego", pts: 6 });
  if (triggers.has("from_graveyard")) trigList.push({ name: "Desde Cementerio", pts: 6 });
  if (triggers.has("response_war")) trigList.push({ name: "En Respuesta / Guerra", pts: 4 });

  if (trigList.length > 0) {
    const trigPts = trigList.reduce((acc, t) => acc + t.pts, 0);
    score += trigPts;
    factors.push({
      key: "triggers",
      label: "Impacto inmediato / Timing",
      detail: trigList.map((t) => `${t.name} (+${t.pts})`).join(" · "),
      delta: trigPts,
      category: "ability",
    });
  }

  // Penalización a cartas caras (>= 5) sin impacto inmediato ni evasión/furia
  if (
    cost >= 5 &&
    !triggers.has("on_enter") &&
    !triggers.has("from_graveyard") &&
    !kw.has("furia") &&
    !kw.has("imbloqueable") &&
    roleEntries.length === 0
  ) {
    score -= 12;
    factors.push({
      key: "slow_expensive",
      label: "Coste alto sin impacto inmediato",
      detail: "Cuesta 5 o más sin generar valor inmediato al entrar ni presión directa.",
      delta: -12,
      category: "penalty",
    });
  }

  // Etiquetas de combo v9
  const comboSignalCount =
    (semantics.comboEnables?.length ?? 0) + (semantics.comboPayoffs?.length ?? 0);
  if (comboSignalCount > 0) {
    const comboPts = Math.min(8, comboSignalCount * 3);
    score += comboPts;
    factors.push({
      key: "combo_signals",
      label: "Potencial de sinergia / combo",
      detail: `${comboSignalCount} señal(es) detectada(s) de habilitador o payoff de motor.`,
      delta: comboPts,
      category: "ability",
    });
  }

  // Señal de metajuego (banlist y rework)
  const banBonus = getBanStatusBonus(input.banStatus);
  if (banBonus > 0) {
    score += banBonus;
    factors.push({
      key: "banlist",
      label: `Señal de Banlist (${input.banStatus})`,
      detail: "Su restricción oficial refleja alto impacto en el formato.",
      delta: banBonus,
      category: "meta",
    });
  }

  if (input.isRework) {
    score += 4;
    factors.push({
      key: "rework",
      label: "Carta Rework",
      detail: "Versión modernizada con mayor impacto competitivo.",
      delta: 4,
      category: "meta",
    });
  }

  // Calibración opcional del LLM (utilityTier 1..5)
  const tierDelta = getUtilityTierDelta(semantics.utilityTier);
  if (tierDelta !== 0 && semantics.utilityTier) {
    score += tierDelta;
    factors.push({
      key: "utility_tier",
      label: UTILITY_TIER_LABELS[semantics.utilityTier] ?? "Calibración semántica",
      detail: "Ajuste por evaluación de utilidad real en mesa.",
      delta: tierDelta,
      category: tierDelta > 0 ? "meta" : "penalty",
    });
  }

  return { rawScore: clampScore(score), factors };
}

/**
 * Calcula un puntaje bruto determinista (0-100) para una carta de Mitos y Leyendas
 * Primer Bloque. Si se pasa `baseline`, ajusta la evaluación de curva y fuerza/coste
 * contra la mediana real de la propia edición (ideal para Racial Edición).
 */
export function computeCardPowerScore(
  input: PowerScoreInput,
  baseline: EditionBaseline = DEFAULT_BASELINE,
): number {
  return evaluateCardPowerRaw(input, baseline).rawScore;
}

function buildBaselines(items: EditionPowerScoreItem[]): {
  byEdition: Map<string, EditionBaseline>;
  byEditionRace: Map<string, EditionBaseline>;
} {
  const allyEffByEdition = new Map<string, number[]>();
  const allyEffByEditionRace = new Map<string, number[]>();
  const nonGoldCostByEdition = new Map<string, number[]>();

  for (const item of items) {
    if (item.typeSlug !== "oro" && item.cost !== null) {
      const list = nonGoldCostByEdition.get(item.editionSlug) ?? [];
      list.push(item.cost);
      nonGoldCostByEdition.set(item.editionSlug, list);
    }
    if (item.typeSlug === "aliado") {
      const eff = (item.damage ?? 0) / Math.max(1, item.cost ?? 0);
      const edList = allyEffByEdition.get(item.editionSlug) ?? [];
      edList.push(eff);
      allyEffByEdition.set(item.editionSlug, edList);

      const race = normalizeRaceSlug(item.raceSlug);
      if (race) {
        const key = `${item.editionSlug}::${race}`;
        const raceList = allyEffByEditionRace.get(key) ?? [];
        raceList.push(eff);
        allyEffByEditionRace.set(key, raceList);
      }
    }
  }

  const byEdition = new Map<string, EditionBaseline>();
  const editions = new Set(items.map((item) => item.editionSlug));
  for (const editionSlug of editions) {
    byEdition.set(editionSlug, {
      medianAllyEfficiency: Number(
        median(
          allyEffByEdition.get(editionSlug) ?? [],
          DEFAULT_BASELINE.medianAllyEfficiency,
        ).toFixed(2),
      ),
      medianNonGoldCost: Number(
        median(
          nonGoldCostByEdition.get(editionSlug) ?? [],
          DEFAULT_BASELINE.medianNonGoldCost,
        ).toFixed(2),
      ),
    });
  }

  const byEditionRace = new Map<string, EditionBaseline>();
  for (const [key, effs] of allyEffByEditionRace) {
    if (effs.length < MIN_TYPE_BUCKET_SIZE) continue;
    const editionSlug = key.split("::")[0]!;
    const edBase = byEdition.get(editionSlug) ?? DEFAULT_BASELINE;
    byEditionRace.set(key, {
      medianAllyEfficiency: Number(median(effs, edBase.medianAllyEfficiency).toFixed(2)),
      medianNonGoldCost: edBase.medianNonGoldCost,
    });
  }

  return { byEdition, byEditionRace };
}

function getBaselineForItem(
  item: EditionPowerScoreItem,
  baselines: {
    byEdition: Map<string, EditionBaseline>;
    byEditionRace: Map<string, EditionBaseline>;
  },
): EditionBaseline {
  if (item.typeSlug === "aliado") {
    const race = normalizeRaceSlug(item.raceSlug);
    if (race) {
      const raceBase = baselines.byEditionRace.get(`${item.editionSlug}::${race}`);
      if (raceBase) return raceBase;
    }
  }
  return baselines.byEdition.get(item.editionSlug) ?? DEFAULT_BASELINE;
}

function calibrateSingleFromBucket(
  item: EditionPowerScoreItem,
  raw: number,
  reference: number[],
): {
  finalScore: number;
  percentileValue: number;
  position: number;
  pLow: number;
  pHigh: number;
  guardrailsApplied: string[];
} {
  let calibrated: number;
  let rankPct = 0.5;
  let position = 1;
  const pLow = Math.round(percentile(reference, 0.05));
  const pHigh = Math.round(percentile(reference, 0.98));

  if (reference.length <= 1) {
    calibrated = raw;
  } else {
    let lessCount = 0;
    let equalCount = 0;
    let greaterCount = 0;
    for (const value of reference) {
      if (value < raw) lessCount += 1;
      else if (value === raw) equalCount += 1;
      else greaterCount += 1;
    }
    rankPct = (lessCount + (equalCount - 1) / 2) / (reference.length - 1);
    position = greaterCount + 1;

    const pLowExact = percentile(reference, 0.05);
    const pHighExact = percentile(reference, 0.98);
    const spread = Math.max(8, pHighExact - pLowExact);
    const spreadPct = clamp01((raw - pLowExact) / spread);

    const combined = 0.55 * rankPct + 0.45 * spreadPct;
    calibrated = 14 + combined * 84;
  }

  const guardrailsApplied: string[] = [];
  const hasAbility = (item.ability ?? "").trim().length >= 12;
  if (!hasAbility && item.banStatus === "legal" && calibrated > 55) {
    calibrated = 55;
    guardrailsApplied.push("Techo para cartas sin habilidad (máx. 55)");
  }

  if (item.banStatus === "banned" && calibrated < 92) {
    calibrated = 92;
    guardrailsApplied.push("Piso de carta Prohibida en banlist (mín. 92)");
  } else if (item.banStatus === "limited-1" && calibrated < 88) {
    calibrated = 88;
    guardrailsApplied.push("Piso de carta Limitada a 1 en banlist (mín. 88)");
  } else if (item.banStatus === "limited-2" && calibrated < 82) {
    calibrated = 82;
    guardrailsApplied.push("Piso de carta Limitada a 2 en banlist (mín. 82)");
  }

  return {
    finalScore: clampScore(calibrated),
    percentileValue: Math.round(rankPct * 100),
    position,
    pLow,
    pHigh,
    guardrailsApplied,
  };
}

/**
 * Calcula `power_score` (0-100) calibrado de forma independiente por Edición + Raza
 * (para Aliados) y por Edición + Tipo (para Talismanes, Armas, Tótems y Oros con habilidad).
 */
export function computeEditionCalibratedPowerScores(
  items: EditionPowerScoreItem[],
): {
  scores: Map<number, number>;
  editionStats: EditionPowerStats[];
} {
  const scores = new Map<number, number>();
  if (items.length === 0) {
    return { scores, editionStats: [] };
  }

  const baselines = buildBaselines(items);
  const rawById = new Map<number, number>();
  const editionBuckets = new Map<string, number[]>();
  const editionTypeBuckets = new Map<string, number[]>();
  const editionRaceBuckets = new Map<string, number[]>();

  for (const item of items) {
    if (isNeutralBasicGold(item)) {
      scores.set(item.id, 48);
      continue;
    }

    const baseline = getBaselineForItem(item, baselines);
    const raw = computeCardPowerScore(item, baseline);
    rawById.set(item.id, raw);

    const edList = editionBuckets.get(item.editionSlug) ?? [];
    edList.push(raw);
    editionBuckets.set(item.editionSlug, edList);

    const typeKey = `${item.editionSlug}::${item.typeSlug}`;
    const typeList = editionTypeBuckets.get(typeKey) ?? [];
    typeList.push(raw);
    editionTypeBuckets.set(typeKey, typeList);

    if (item.typeSlug === "aliado") {
      const race = normalizeRaceSlug(item.raceSlug);
      if (race) {
        const raceKey = `${item.editionSlug}::${race}`;
        const raceList = editionRaceBuckets.get(raceKey) ?? [];
        raceList.push(raw);
        editionRaceBuckets.set(raceKey, raceList);
      }
    }
  }

  const sortedEditionBuckets = new Map<string, number[]>();
  for (const [k, list] of editionBuckets) {
    sortedEditionBuckets.set(k, [...list].sort((a, b) => a - b));
  }
  const sortedEditionTypeBuckets = new Map<string, number[]>();
  for (const [k, list] of editionTypeBuckets) {
    sortedEditionTypeBuckets.set(k, [...list].sort((a, b) => a - b));
  }
  const sortedEditionRaceBuckets = new Map<string, number[]>();
  for (const [k, list] of editionRaceBuckets) {
    sortedEditionRaceBuckets.set(k, [...list].sort((a, b) => a - b));
  }

  for (const item of items) {
    if (scores.has(item.id)) continue;

    const raw = rawById.get(item.id) ?? 50;
    const race = item.typeSlug === "aliado" ? normalizeRaceSlug(item.raceSlug) : null;
    const raceSorted = race
      ? (sortedEditionRaceBuckets.get(`${item.editionSlug}::${race}`) ?? [])
      : [];
    const typeSorted = sortedEditionTypeBuckets.get(`${item.editionSlug}::${item.typeSlug}`) ?? [];

    const reference =
      raceSorted.length >= MIN_TYPE_BUCKET_SIZE
        ? raceSorted
        : typeSorted.length >= MIN_TYPE_BUCKET_SIZE
          ? typeSorted
          : (sortedEditionBuckets.get(item.editionSlug) ?? [raw]);

    const { finalScore } = calibrateSingleFromBucket(item, raw, reference);
    scores.set(item.id, finalScore);
  }

  const editionFinalValues = new Map<string, number[]>();
  for (const item of items) {
    const val = scores.get(item.id);
    if (val === undefined) continue;
    const list = editionFinalValues.get(item.editionSlug) ?? [];
    list.push(val);
    editionFinalValues.set(item.editionSlug, list);
  }

  const editionStats: EditionPowerStats[] = [...editionFinalValues.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([editionSlug, values]) => {
      const sorted = [...values].sort((a, b) => a - b);
      const sum = sorted.reduce((acc, v) => acc + v, 0);
      return {
        editionSlug,
        count: sorted.length,
        avg: Number((sum / sorted.length).toFixed(1)),
        min: sorted[0] ?? 0,
        max: sorted[sorted.length - 1] ?? 0,
        p50: Math.round(percentile(sorted, 0.5)),
        p90: Math.round(percentile(sorted, 0.9)),
      };
    });

  return { scores, editionStats };
}

/**
 * Explica paso a paso cómo se obtuvo el `power_score` de una carta específica
 * dentro de su propia Edición + Raza (Aliados) o Edición + Tipo (Soporte/Oros).
 */
export function explainCardPowerScore(
  targetId: number,
  editionItems: EditionPowerScoreItem[],
): CardPowerBreakdown | null {
  const target = editionItems.find((item) => item.id === targetId);
  if (!target) return null;

  const sameEdition = editionItems.filter((item) => item.editionSlug === target.editionSlug);
  const baselines = buildBaselines(sameEdition);
  const baseline = getBaselineForItem(target, baselines);
  const targetRace = target.typeSlug === "aliado" ? normalizeRaceSlug(target.raceSlug) : null;

  const { rawScore, factors } = evaluateCardPowerRaw(target, baseline);

  if (isNeutralBasicGold(target)) {
    return {
      cardId: target.id,
      editionSlug: target.editionSlug,
      typeSlug: target.typeSlug,
      raceSlug: targetRace,
      tier: getPowerTier(48),
      finalScore: 48,
      rawScore: 48,
      isNeutralBasicGold: true,
      baseline,
      ranking: null,
      factors,
      guardrailsApplied: [],
    };
  }

  const editionRaws: number[] = [];
  const typeRaws: number[] = [];
  const raceRaws: number[] = [];
  for (const item of sameEdition) {
    if (isNeutralBasicGold(item)) continue;
    const itemBaseline = getBaselineForItem(item, baselines);
    const raw =
      item.id === target.id ? rawScore : computeCardPowerScore(item, itemBaseline);
    editionRaws.push(raw);
    if (item.typeSlug === target.typeSlug) {
      typeRaws.push(raw);
    }
    if (
      targetRace &&
      item.typeSlug === "aliado" &&
      normalizeRaceSlug(item.raceSlug) === targetRace
    ) {
      raceRaws.push(raw);
    }
  }

  const bucketScope: "edition_race" | "edition_type" | "edition" =
    targetRace && raceRaws.length >= MIN_TYPE_BUCKET_SIZE
      ? "edition_race"
      : typeRaws.length >= MIN_TYPE_BUCKET_SIZE
        ? "edition_type"
        : "edition";

  const chosen =
    bucketScope === "edition_race"
      ? raceRaws
      : bucketScope === "edition_type"
        ? typeRaws
        : editionRaws;
  const reference = [...chosen].sort((a, b) => a - b);

  const { finalScore, percentileValue, position, pLow, pHigh, guardrailsApplied } =
    calibrateSingleFromBucket(target, rawScore, reference);

  return {
    cardId: target.id,
    editionSlug: target.editionSlug,
    typeSlug: target.typeSlug,
    raceSlug: targetRace,
    tier: getPowerTier(finalScore),
    finalScore,
    rawScore,
    isNeutralBasicGold: false,
    baseline,
    ranking: {
      position,
      totalInBucket: reference.length,
      bucketScope,
      percentile: percentileValue,
      pLow,
      pHigh,
    },
    factors,
    guardrailsApplied,
  };
}

function getBanStatusBonus(status: BanStatus): number {
  if (status === "banned") return 18;
  if (status === "limited-1") return 16;
  if (status === "limited-2") return 11;
  return 0;
}

function getUtilityTierDelta(tier?: number): number {
  if (tier === 1 || tier === 2 || tier === 3 || tier === 4 || tier === 5) {
    return UTILITY_TIER_DELTA[tier];
  }
  return 0;
}
