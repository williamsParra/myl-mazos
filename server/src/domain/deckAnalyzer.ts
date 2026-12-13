import { FUNCTIONAL_ROLE_META } from "./cardSemanticsParser.js";
import { detectMultiCardEnginesForDeck } from "./multiCardEngine.js";
import {
  detectInternalSynergies,
  ensureCardSemantics,
  recommendSynergisticCards,
} from "./synergyEngine.js";
import type {
  CardDTO,
  CombatProfileMetrics,
  CostCurveSplitBucket,
  DeckCardEntry,
  DeckDeepAnalysisResult,
  DeckDiagnosticItem,
  DeckFormatMode,
  FunctionalRole,
  FunctionalRoleBreakdown,
  FunctionalRoleCardRef,
  GoldAnalysisBreakdown,
  OffensiveMetricsSummary,
  OpeningHandProbability,
  PrimerBloqueEditionSlug,
  TacticalArchetype,
  TacticalProfileResult,
} from "../types/domain.js";

const OPENING_HAND_SIZE = 8;
const MAX_CURVE_BUCKET = 6;

const RACE_TO_EDITION: Record<string, PrimerBloqueEditionSlug> = {
  caballero: "espada-sagrada",
  dragon: "espada-sagrada",
  faerie: "espada-sagrada",
  heroe: "helenica",
  olimpico: "helenica",
  titan: "helenica",
  defensor: "hijos-de-daana",
  desafiante: "hijos-de-daana",
  sombra: "hijos-de-daana",
  eterno: "dominios-de-ra",
  faraon: "dominios-de-ra",
  sacerdote: "dominios-de-ra",
};

const ALL_ROLES_ORDER: FunctionalRole[] = [
  // Bloque 1: Presión y Daño al Rival
  "evasion_unblockable",
  "haste_aggro",
  "buff",
  "mill_opponent",
  // Bloque 2: Control y Disrupción Real al Rival
  "destroy",
  "exile",
  "bounce_shuffle",
  "negate_cancel",
  "debuff",
  // Bloque 3: Motores y Recursos Propios
  "draw",
  "tutor",
  "gold_ramp",
  "protection",
  "graveyard_recursion",
  "recycle_deck",
  "sacrifice_outlet",
  "leave_trigger",
  "self_mill_discard",
];

// Cache de log-factoriales para cálculo hipergeométrico exacto sin overflow
const LOG_FACT_CACHE: number[] = [0, 0];
function logFactorial(n: number): number {
  if (n <= 1) return 0;
  for (let i = LOG_FACT_CACHE.length; i <= n; i++) {
    LOG_FACT_CACHE[i] = LOG_FACT_CACHE[i - 1]! + Math.log(i);
  }
  return LOG_FACT_CACHE[n]!;
}

function logChoose(n: number, k: number): number {
  if (k < 0 || k > n) return -Infinity;
  return logFactorial(n) - logFactorial(k) - logFactorial(n - k);
}

/**
 * Probabilidad hipergeométrica exacta P(X = k) al robar `draws` cartas sin reemplazo
 * desde un mazo de tamaño `population` con `successes` cartas objetivo.
 */
export function hypergeomExact(
  population: number,
  successes: number,
  draws: number,
  k: number,
): number {
  if (population <= 0 || draws <= 0) return k === 0 ? 1 : 0;
  const n = Math.min(draws, population);
  const K = Math.max(0, Math.min(successes, population));
  if (k < 0 || k > n || k > K || n - k > population - K) return 0;
  const logP = logChoose(K, k) + logChoose(population - K, n - k) - logChoose(population, n);
  return Math.exp(logP);
}

/**
 * Probabilidad hipergeométrica acumulada P(X >= minSuccesses).
 */
export function hypergeomAtLeast(
  population: number,
  successes: number,
  draws: number,
  minSuccesses: number,
): number {
  if (minSuccesses <= 0) return 1;
  if (population <= 0 || draws <= 0 || successes <= 0) return 0;
  const n = Math.min(draws, population);
  const K = Math.min(successes, population);
  const upper = Math.min(n, K);
  if (minSuccesses > upper) return 0;

  let sum = 0;
  for (let k = minSuccesses; k <= upper; k++) {
    sum += hypergeomExact(population, K, n, k);
  }
  return Math.max(0, Math.min(1, sum));
}

function round(val: number, decimals: number = 1): number {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

function isGold(card: CardDTO): boolean {
  return card.typeSlug === "oro" || card.typeId === 5;
}

function isAlly(card: CardDTO): boolean {
  return card.typeSlug === "aliado" || card.typeId === 1;
}

function isInitialGoldCard(card: CardDTO): boolean {
  return isGold(card) && (card.isOroInicial || /^oro\s+inicial\b/i.test(card.name));
}

const PRIMER_BLOQUE_EDITIONS = new Set<PrimerBloqueEditionSlug>([
  "espada-sagrada",
  "helenica",
  "hijos-de-daana",
  "dominios-de-ra",
]);

export function detectDeckPrimaryRaceAndEdition(entries: DeckCardEntry[]): {
  raceSlug: string | null;
  raceName: string | null;
  editionSlug: PrimerBloqueEditionSlug | null;
} {
  const raceCounts = new Map<string, { name: string; count: number }>();
  const edCounts = new Map<PrimerBloqueEditionSlug, number>();

  for (const e of entries) {
    if (e.quantity <= 0) continue;
    if (isAlly(e.card) && e.card.raceSlug && e.card.raceSlug !== "noraza") {
      const prev = raceCounts.get(e.card.raceSlug);
      if (prev) prev.count += e.quantity;
      else raceCounts.set(e.card.raceSlug, { name: e.card.raceName, count: e.quantity });
    }
    if (!e.card.isBasicGold && PRIMER_BLOQUE_EDITIONS.has(e.card.editionSlug as PrimerBloqueEditionSlug)) {
      const edSlug = e.card.editionSlug as PrimerBloqueEditionSlug;
      edCounts.set(edSlug, (edCounts.get(edSlug) ?? 0) + e.quantity);
    }
  }

  let bestRaceSlug: string | null = null;
  let bestRaceName: string | null = null;
  let bestRaceCount = 0;
  for (const [slug, info] of raceCounts.entries()) {
    if (info.count > bestRaceCount) {
      bestRaceCount = info.count;
      bestRaceSlug = slug;
      bestRaceName = info.name;
    }
  }

  let editionSlug: PrimerBloqueEditionSlug | null = bestRaceSlug
    ? (RACE_TO_EDITION[bestRaceSlug] ?? null)
    : null;

  if (!editionSlug) {
    let bestEdCount = 0;
    for (const [slug, cnt] of edCounts.entries()) {
      if (cnt > bestEdCount) {
        bestEdCount = cnt;
        editionSlug = slug;
      }
    }
  }

  return { raceSlug: bestRaceSlug, raceName: bestRaceName, editionSlug };
}

function buildFunctionalBreakdown(
  entries: DeckCardEntry[],
  totalCards: number,
): FunctionalRoleBreakdown[] {
  const roleMap = new Map<
    FunctionalRole,
    { copies: number; cards: FunctionalRoleCardRef[] }
  >();

  for (const role of ALL_ROLES_ORDER) {
    roleMap.set(role, { copies: 0, cards: [] });
  }

  for (const entry of entries) {
    if (entry.quantity <= 0) continue;
    const sem = ensureCardSemantics(entry.card);
    for (const role of sem.roles) {
      const bucket = roleMap.get(role);
      if (!bucket) continue;
      bucket.copies += entry.quantity;
      bucket.cards.push({
        cardId: entry.card.id,
        name: entry.card.name,
        quantity: entry.quantity,
        typeName: entry.card.typeName,
        cost: entry.card.cost,
      });
    }
  }

  return ALL_ROLES_ORDER.map((role) => {
    const meta = FUNCTIONAL_ROLE_META[role];
    const bucket = roleMap.get(role)!;
    bucket.cards.sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
    return {
      role,
      label: meta.label,
      category: meta.category,
      copies: bucket.copies,
      uniqueCards: bucket.cards.length,
      percentage: totalCards > 0 ? round((bucket.copies / totalCards) * 100, 1) : 0,
      cards: bucket.cards,
    };
  });
}

function buildCostCurveSplit(entries: DeckCardEntry[]): CostCurveSplitBucket[] {
  const buckets: CostCurveSplitBucket[] = Array.from({ length: MAX_CURVE_BUCKET + 1 }, (_, cost) => ({
    cost,
    label: cost === MAX_CURVE_BUCKET ? "6+" : String(cost),
    allies: 0,
    support: 0,
    total: 0,
  }));

  for (const entry of entries) {
    if (entry.quantity <= 0 || isGold(entry.card)) continue;
    const rawCost = entry.card.cost;
    if (rawCost === null || rawCost < 0) continue;
    const idx = Math.min(Math.floor(rawCost), MAX_CURVE_BUCKET);
    if (isAlly(entry.card)) {
      buckets[idx]!.allies += entry.quantity;
    } else {
      buckets[idx]!.support += entry.quantity;
    }
    buckets[idx]!.total += entry.quantity;
  }

  return buckets;
}

function buildGoldAnalysis(
  entries: DeckCardEntry[],
  totalCards: number,
  avgNonGoldCost: number,
): GoldAnalysisBreakdown {
  let totalGold = 0;
  let basicGold = 0;
  let abilityGold = 0;
  let oroInicialCount = 0;
  let rampGoldCount = 0;
  let drawGoldCount = 0;
  let controlGoldCount = 0;

  for (const entry of entries) {
    if (entry.quantity <= 0 || !isGold(entry.card)) continue;
    totalGold += entry.quantity;
    if (entry.card.isBasicGold) basicGold += entry.quantity;
    else abilityGold += entry.quantity;

    if (isInitialGoldCard(entry.card)) oroInicialCount += entry.quantity;

    const sem = ensureCardSemantics(entry.card);
    if (sem.roles.includes("gold_ramp")) rampGoldCount += entry.quantity;
    if (sem.roles.includes("draw") || sem.roles.includes("tutor")) drawGoldCount += entry.quantity;
    if (
      sem.roles.includes("destroy") ||
      sem.roles.includes("exile") ||
      sem.roles.includes("bounce_shuffle") ||
      sem.roles.includes("negate_cancel") ||
      sem.roles.includes("debuff")
    ) {
      controlGoldCount += entry.quantity;
    }
  }

  // Rango recomendado según curva promedio de costes del mazo
  const recommendedRange =
    avgNonGoldCost >= 3.4
      ? { min: 15, max: 18 }
      : avgNonGoldCost <= 2.3
        ? { min: 12, max: 15 }
        : { min: 14, max: 17 };

  return {
    totalGold,
    goldPercentage: totalCards > 0 ? round((totalGold / totalCards) * 100, 1) : 0,
    basicGold,
    abilityGold,
    oroInicialCount,
    rampGoldCount,
    drawGoldCount,
    controlGoldCount,
    recommendedRange,
  };
}

function buildOffensiveMetrics(entries: DeckCardEntry[]): OffensiveMetricsSummary {
  let totalAllyStrength = 0;
  let unblockableStrength = 0;
  let unblockableAllies = 0;
  let unblockableEnablers = 0;
  let hasteStrength = 0;
  let hasteAllies = 0;
  let buffCopies = 0;
  let directMillCopies = 0;
  let realOpponentRemovalCopies = 0;
  let realOpponentDestroyCopies = 0;
  let realOpponentExileCopies = 0;
  let realCounterShuffleCopies = 0;
  let realNegateCopies = 0;
  const selfExileExcludedCards: string[] = [];

  for (const entry of entries) {
    if (entry.quantity <= 0) continue;
    const { card, quantity } = entry;
    const sem = ensureCardSemantics(card);

    if (isAlly(card)) {
      const str = card.damage ?? 0;
      totalAllyStrength += str * quantity;
      if (sem.keywords.includes("imbloqueable")) {
        unblockableAllies += quantity;
        unblockableStrength += str * quantity;
      }
      if (sem.keywords.includes("furia") || sem.roles.includes("haste_aggro")) {
        hasteAllies += quantity;
        hasteStrength += str * quantity;
      }
    }

    if (sem.grantsUnblockable) {
      unblockableEnablers += quantity;
    }
    if (sem.roles.includes("buff")) buffCopies += quantity;
    if (sem.roles.includes("mill_opponent")) directMillCopies += quantity;

    const isDestroy = sem.roles.includes("destroy");
    const isExile = sem.roles.includes("exile");
    const isBounce = sem.roles.includes("bounce_shuffle");
    const isNegate = sem.roles.includes("negate_cancel");

    if (isDestroy) realOpponentDestroyCopies += quantity;
    if (isExile) realOpponentExileCopies += quantity;
    if (isBounce) realCounterShuffleCopies += quantity;
    if (isNegate) realNegateCopies += quantity;
    if (isDestroy || isExile || isBounce || isNegate) {
      realOpponentRemovalCopies += quantity;
    }

    if (sem.selfExileCost && !isExile) {
      selfExileExcludedCards.push(card.name);
    }
  }

  return {
    totalAllyStrength,
    unblockableStrength,
    unblockableAllies,
    unblockableEnablers,
    hasteStrength,
    hasteAllies,
    buffCopies,
    directMillCopies,
    realOpponentRemovalCopies,
    realOpponentDestroyCopies,
    realOpponentExileCopies,
    realCounterShuffleCopies,
    realNegateCopies,
    selfExileExcludedCards: [...new Set(selfExileExcludedCards)].sort((a, b) => a.localeCompare(b)),
  };
}

function buildCombatProfile(entries: DeckCardEntry[]): CombatProfileMetrics {
  let allyCount = 0;
  let allyCostSum = 0;
  let allyCostWeight = 0;
  let allyStrSum = 0;
  let allyStrWeight = 0;
  let unblockableCount = 0;
  let hasteCount = 0;
  let protectedCount = 0;
  let lowCostAllies = 0;
  let midCostAllies = 0;
  let highCostAllies = 0;

  for (const entry of entries) {
    if (entry.quantity <= 0 || !isAlly(entry.card)) continue;
    const { card, quantity } = entry;
    const sem = ensureCardSemantics(card);
    allyCount += quantity;

    if (card.cost !== null && card.cost >= 0) {
      allyCostSum += card.cost * quantity;
      allyCostWeight += quantity;
      if (card.cost <= 2) lowCostAllies += quantity;
      else if (card.cost <= 4) midCostAllies += quantity;
      else highCostAllies += quantity;
    }

    if (card.damage !== null && card.damage >= 0) {
      allyStrSum += card.damage * quantity;
      allyStrWeight += quantity;
    }

    if (sem.keywords.includes("imbloqueable")) unblockableCount += quantity;
    if (sem.keywords.includes("furia")) hasteCount += quantity;
    if (
      sem.keywords.includes("indestructible") ||
      sem.keywords.includes("indesterrable") ||
      sem.keywords.includes("inafectable")
    ) {
      protectedCount += quantity;
    }
  }

  const averageAllyCost = allyCostWeight > 0 ? round(allyCostSum / allyCostWeight, 2) : 0;
  const averageAllyStrength = allyStrWeight > 0 ? round(allyStrSum / allyStrWeight, 2) : 0;
  const strengthToCostRatio =
    averageAllyCost > 0 ? round(averageAllyStrength / averageAllyCost, 2) : 0;

  return {
    allyCount,
    averageAllyCost,
    averageAllyStrength,
    strengthToCostRatio,
    unblockableCount,
    hasteCount,
    protectedCount,
    lowCostAllies,
    midCostAllies,
    highCostAllies,
  };
}

function buildOpeningHandProbabilities(
  entries: DeckCardEntry[],
  totalCards: number,
  goldAnalysis: GoldAnalysisBreakdown,
): {
  effectiveLibrarySize: number;
  hasOroInicial: boolean;
  probabilities: OpeningHandProbability[];
} {
  // En MyL Primer Bloque, 1 Oro Inicial comienza en la Reserva y no se roba en la mano de 8 cartas
  const hasCandidateInitialGold = goldAnalysis.oroInicialCount > 0 || goldAnalysis.basicGold > 0;
  const oroInicialReserved = hasCandidateInitialGold && totalCards > OPENING_HAND_SIZE ? 1 : 0;
  const N = Math.max(0, totalCards - oroInicialReserved);
  const libraryGolds = Math.max(0, goldAnalysis.totalGold - oroInicialReserved);

  // Identificar qué carta concreta actúa como Oro Inicial reservado para no contar sus roles en los pools del Mazo Castillo
  let reservedCardId: number | null = null;
  if (oroInicialReserved === 1) {
    const explicitInitial = entries.find((e) => e.quantity > 0 && isInitialGoldCard(e.card));
    const basicFallback = entries.find((e) => e.quantity > 0 && isGold(e.card) && e.card.isBasicGold);
    reservedCardId = explicitInitial?.card.id ?? basicFallback?.card.id ?? null;
  }

  let earlyPlayC2 = 0;
  let earlyAllyC3 = 0;
  let cardAdvantagePool = 0;
  let removalPool = 0;
  let rampPool = 0;

  for (const entry of entries) {
    if (entry.quantity <= 0) continue;
    const { card } = entry;
    const effectiveQty =
      reservedCardId !== null && card.id === reservedCardId
        ? Math.max(0, entry.quantity - 1)
        : entry.quantity;
    if (effectiveQty <= 0) continue;

    const sem = ensureCardSemantics(card);

    if (!isGold(card) && card.cost !== null && card.cost <= 2) {
      earlyPlayC2 += effectiveQty;
    }
    if (isAlly(card) && card.cost !== null && card.cost <= 3) {
      earlyAllyC3 += effectiveQty;
    }
    if (sem.roles.includes("draw") || sem.roles.includes("tutor")) {
      cardAdvantagePool += effectiveQty;
    }
    if (
      sem.roles.includes("destroy") ||
      sem.roles.includes("exile") ||
      sem.roles.includes("bounce_shuffle") ||
      sem.roles.includes("negate_cancel")
    ) {
      removalPool += effectiveQty;
    }
    if (sem.roles.includes("gold_ramp")) {
      rampPool += effectiveQty;
    }
  }

  const pct = (p: number) => round(p * 100, 1);

  const p0Gold = N > 0 ? pct(hypergeomExact(N, libraryGolds, OPENING_HAND_SIZE, 0)) : totalCards > 0 ? 100 : 0;
  const p1Gold = N > 0 ? pct(hypergeomAtLeast(N, libraryGolds, OPENING_HAND_SIZE, 1)) : 0;
  const p2Gold = N > 0 ? pct(hypergeomAtLeast(N, libraryGolds, OPENING_HAND_SIZE, 2)) : 0;
  const p3Gold = N > 0 ? pct(hypergeomAtLeast(N, libraryGolds, OPENING_HAND_SIZE, 3)) : 0;
  const pEarlyC2 = N > 0 ? pct(hypergeomAtLeast(N, earlyPlayC2, OPENING_HAND_SIZE, 1)) : 0;
  const pEarlyAlly = N > 0 ? pct(hypergeomAtLeast(N, earlyAllyC3, OPENING_HAND_SIZE, 1)) : 0;
  const pDraw = N > 0 ? pct(hypergeomAtLeast(N, cardAdvantagePool, OPENING_HAND_SIZE, 1)) : 0;
  const pRemoval = N > 0 ? pct(hypergeomAtLeast(N, removalPool, OPENING_HAND_SIZE, 1)) : 0;
  const pRamp = N > 0 ? pct(hypergeomAtLeast(N, rampPool, OPENING_HAND_SIZE, 1)) : 0;

  const probabilities: OpeningHandProbability[] = [
    {
      id: "gold_0_brick",
      label: "0 Oros en mano (riesgo de atasco)",
      description: `Probabilidad de no robar ningún Oro adicional en las ${OPENING_HAND_SIZE} cartas iniciales.`,
      poolCount: libraryGolds,
      probability: p0Gold,
      status: p0Gold <= 7 ? "optimal" : p0Gold <= 14 ? "acceptable" : "warning",
    },
    {
      id: "gold_1_plus",
      label: "Al menos 1 Oro en mano",
      description: "Garantiza llegar a 2 Oros en turno 1 (contando tu Oro inicial).",
      poolCount: libraryGolds,
      probability: p1Gold,
      status: p1Gold >= 88 ? "optimal" : p1Gold >= 78 ? "acceptable" : "warning",
    },
    {
      id: "gold_2_plus",
      label: "Al menos 2 Oros en mano",
      description: "Curva fluida a 3 Oros en turno 2 sin depender de robo superior.",
      poolCount: libraryGolds,
      probability: p2Gold,
      status: p2Gold >= 65 ? "optimal" : p2Gold >= 50 ? "acceptable" : "warning",
    },
    {
      id: "gold_3_plus",
      label: "Al menos 3 Oros en mano",
      description: "Asegura aterrizar jugadas de coste 4+ en curva natural.",
      poolCount: libraryGolds,
      probability: p3Gold,
      status: p3Gold >= 35 ? "optimal" : p3Gold >= 22 ? "acceptable" : "warning",
    },
    {
      id: "early_play_c2",
      label: "Al menos 1 jugada temprana (Coste ≤ 2)",
      description: "Acción inmediata turno 1 con 2 Oros disponibles.",
      poolCount: earlyPlayC2,
      probability: pEarlyC2,
      status: pEarlyC2 >= 75 ? "optimal" : pEarlyC2 >= 55 ? "acceptable" : "warning",
    },
    {
      id: "early_ally_c3",
      label: "Al menos 1 Aliado temprano (Coste ≤ 3)",
      description: "Presencia en mesa garantizada entre turno 1 y turno 2.",
      poolCount: earlyAllyC3,
      probability: pEarlyAlly,
      status: pEarlyAlly >= 85 ? "optimal" : pEarlyAlly >= 70 ? "acceptable" : "warning",
    },
    {
      id: "card_advantage",
      label: "Al menos 1 motor de Robo o Tutor",
      description: "Consistencia para acelerar mano y encontrar piezas clave.",
      poolCount: cardAdvantagePool,
      probability: pDraw,
      status: pDraw >= 75 ? "optimal" : pDraw >= 55 ? "acceptable" : "warning",
    },
    {
      id: "removal_interaction",
      label: "Al menos 1 respuesta / Removal",
      description: "Destruir, desterrar, barajar o anular amenazas rivales.",
      poolCount: removalPool,
      probability: pRemoval,
      status: pRemoval >= 75 ? "optimal" : pRemoval >= 55 ? "acceptable" : "warning",
    },
    {
      id: "ramp_accel",
      label: "Al menos 1 carta de Ramp / Aceleración de Oro",
      description: "Probabilidad de acelerar tu curva de Oros desde el inicio.",
      poolCount: rampPool,
      probability: pRamp,
      status: pRamp >= 60 ? "optimal" : pRamp >= 35 ? "acceptable" : "warning",
    },
  ];

  return {
    effectiveLibrarySize: N,
    hasOroInicial: oroInicialReserved > 0,
    probabilities,
  };
}

function roleCopies(breakdown: FunctionalRoleBreakdown[], role: FunctionalRole): number {
  return breakdown.find((r) => r.role === role)?.copies ?? 0;
}

function countCopiesWithAnyRole(entries: DeckCardEntry[], roles: FunctionalRole[]): number {
  let sum = 0;
  for (const e of entries) {
    if (e.quantity <= 0) continue;
    const sem = ensureCardSemantics(e.card);
    if (roles.some((r) => sem.roles.includes(r))) {
      sum += e.quantity;
    }
  }
  return sum;
}

function countAggroAllies(entries: DeckCardEntry[]): number {
  let sum = 0;
  for (const e of entries) {
    if (e.quantity <= 0 || !isAlly(e.card)) continue;
    const sem = ensureCardSemantics(e.card);
    const isLow = e.card.cost !== null && e.card.cost <= 2;
    if (isLow || sem.keywords.includes("furia") || sem.keywords.includes("imbloqueable")) {
      sum += e.quantity;
    }
  }
  return sum;
}

function buildDiagnostics(
  entries: DeckCardEntry[],
  totalCards: number,
  gold: GoldAnalysisBreakdown,
  combat: CombatProfileMetrics,
  breakdown: FunctionalRoleBreakdown[],
  avgNonGoldCost: number,
): DeckDiagnosticItem[] {
  const diagnostics: DeckDiagnosticItem[] = [];
  if (totalCards === 0) return diagnostics;

  const removalTotal = countCopiesWithAnyRole(entries, ["destroy", "exile", "bounce_shuffle"]);
  const drawTutorTotal = countCopiesWithAnyRole(entries, ["draw", "tutor"]);
  const rampTotal = roleCopies(breakdown, "gold_ramp");
  const negateTotal = roleCopies(breakdown, "negate_cancel");
  const gyRecursionTotal = countCopiesWithAnyRole(entries, [
    "graveyard_recursion",
    "recycle_deck",
  ]);

  // 1. Oros vs curva
  if (gold.totalGold < gold.recommendedRange.min) {
    diagnostics.push({
      id: "gold_low",
      severity: "warning",
      title: `Oros ajustados (${gold.totalGold} vs ${gold.recommendedRange.min}–${gold.recommendedRange.max} recomendados)`,
      detail: `Con un coste promedio de ${avgNonGoldCost.toFixed(2)}, llevar menos de ${gold.recommendedRange.min} Oros eleva el riesgo de atasco inicial.`,
      targetRoles: ["gold_ramp"],
    });
  } else if (gold.totalGold > gold.recommendedRange.max + 2) {
    diagnostics.push({
      id: "gold_high",
      severity: "info",
      title: `Base de Oros elevada (${gold.totalGold} Oros)`,
      detail: `Tu curva admite recortar 1–2 Oros para sumar más interacción o aliados, salvo que tu plan dependa de jugar múltiples costes 6+.`,
    });
  } else {
    diagnostics.push({
      id: "gold_ok",
      severity: "ok",
      title: `Base de Oros saludable (${gold.totalGold} Oros · ${gold.goldPercentage}%)`,
      detail: `Bien equilibrada para un coste medio de ${avgNonGoldCost.toFixed(2)} (${gold.abilityGold} con habilidad y ${gold.basicGold} básicos).`,
    });
  }

  // 2. Robo / Aceleración
  if (drawTutorTotal < 6) {
    diagnostics.push({
      id: "draw_low",
      severity: "warning",
      title: `Poca aceleración de mano (${drawTutorTotal} cartas de Robo/Tutor)`,
      detail: "Recomendable llevar al menos 8–12 cartas entre robo y búsqueda para no quedarte sin gas en turno 4+.",
      targetRoles: ["draw", "tutor"],
    });
  } else if (drawTutorTotal >= 10) {
    diagnostics.push({
      id: "draw_strong",
      severity: "ok",
      title: `Sólida consistencia de mano (${drawTutorTotal} cartas de Robo/Tutor)`,
      detail: "Buen volumen para encontrar tus piezas clave y mantener ventaja de cartas.",
    });
  }

  // 3. Removal (Destruir + Desterrar + Barajar)
  if (removalTotal < 6) {
    diagnostics.push({
      id: "removal_low",
      severity: "warning",
      title: `Interacción de mesa baja (${removalTotal} cartas de Removal)`,
      detail: "Suma más opciones para destruir, desterrar o barajar amenazas oponentes (objetivo ideal: 8–14).",
      targetRoles: ["destroy", "exile", "bounce_shuffle"],
    });
  } else {
    diagnostics.push({
      id: "removal_ok",
      severity: "ok",
      title: `Buena densidad de Removal (${removalTotal} cartas de respuesta en mesa)`,
      detail: `Destruir: ${roleCopies(breakdown, "destroy")} · Desterrar: ${roleCopies(breakdown, "exile")} · Barajar/Subir: ${roleCopies(breakdown, "bounce_shuffle")}.`,
    });
  }

  // 4. Anulación / Respuesta en Guerra de Talismanes
  if (negateTotal < 2) {
    diagnostics.push({
      id: "negate_low",
      severity: "warning",
      title: `Sin/baja protección contra Talismanes (${negateTotal} anulaciones/cancelaciones)`,
      detail: "Incluir 2–4 cartas de anulación o cancelación te protege frente a limpiezas masivas o combos rivales.",
      targetRoles: ["negate_cancel"],
    });
  }

  // 5. Curva temprana y Ramp cuando hay muchos finishers C>=5
  if (combat.highCostAllies >= 5 && rampTotal < 5) {
    diagnostics.push({
      id: "ramp_for_finishers",
      severity: "warning",
      title: `Curva pesada (${combat.highCostAllies} Aliados de coste 5+) con poco Ramp (${rampTotal})`,
      detail: "Con tantos finishers caros conviene incorporar más aceleración de Oros o reductores de coste.",
      targetRoles: ["gold_ramp"],
    });
  } else if (combat.highCostAllies >= 5 && rampTotal >= 5) {
    diagnostics.push({
      id: "ramp_ok",
      severity: "ok",
      title: `Buen soporte de Ramp (${rampTotal} aceleradores) para tus ${combat.highCostAllies} finishers`,
      detail: "Tu plan de acelerar Oros respalda adecuadamente las amenazas de coste alto.",
    });
  }

  if (combat.lowCostAllies < 4 && combat.allyCount >= 16) {
    diagnostics.push({
      id: "early_allies_low",
      severity: "warning",
      title: `Pocos Aliados de coste ≤ 2 (${combat.lowCostAllies})`,
      detail: "Contra mazos Aggro podrías ceder los primeros turnos; considera sumar 2–4 aliados de coste 1–2.",
    });
  }

  if (gyRecursionTotal >= 4) {
    diagnostics.push({
      id: "gy_engine",
      severity: "ok",
      title: `Resiliencia de Cementerio activa (${gyRecursionTotal} cartas de recursión/reciclaje)`,
      detail: "El mazo puede recuperar piezas clave y sostener partidas largas.",
    });
  }

  return diagnostics;
}

function buildTacticalProfile(
  entries: DeckCardEntry[],
  avgNonGoldCost: number,
  combat: CombatProfileMetrics,
  breakdown: FunctionalRoleBreakdown[],
): TacticalProfileResult {
  const boardRemoval = countCopiesWithAnyRole(entries, ["destroy", "exile", "bounce_shuffle"]);
  const negate = roleCopies(breakdown, "negate_cancel");
  const totalInteraction = countCopiesWithAnyRole(entries, [
    "destroy",
    "exile",
    "bounce_shuffle",
    "negate_cancel",
  ]);
  const ramp = roleCopies(breakdown, "gold_ramp");
  const draw = countCopiesWithAnyRole(entries, ["draw", "tutor"]);
  const sacLeave = countCopiesWithAnyRole(entries, ["sacrifice_outlet", "leave_trigger"]);
  const gy = roleCopies(breakdown, "graveyard_recursion");
  const aggroTools = countAggroAllies(entries);

  const scores: Record<Exclude<TacticalArchetype, "Híbrido">, number> = {
    Aggro:
      (avgNonGoldCost <= 2.6 ? 35 : avgNonGoldCost <= 3.0 ? 15 : 0) +
      aggroTools * 2.5 +
      roleCopies(breakdown, "buff") * 2 +
      roleCopies(breakdown, "mill_opponent") * 1.5,
    Midrange:
      (avgNonGoldCost >= 2.6 && avgNonGoldCost <= 3.7 ? 32 : 12) +
      combat.midCostAllies * 2.2 +
      totalInteraction * 1.5 +
      draw * 1.2,
    Control:
      boardRemoval * 3 +
      negate * 4.5 +
      roleCopies(breakdown, "recycle_deck") * 2 +
      (combat.allyCount <= 20 ? 20 : 0),
    "Ramp / Combo":
      ramp * 4 +
      combat.highCostAllies * 3.5 +
      sacLeave * 4.5 +
      gy * 3.5 +
      (avgNonGoldCost >= 3.2 ? 15 : 0),
  };

  const ranked = (Object.entries(scores) as Array<[Exclude<TacticalArchetype, "Híbrido">, number]>).sort(
    (a, b) => b[1] - a[1],
  );
  const top = ranked[0]!;
  const second = ranked[1]!;

  const archetype: TacticalArchetype =
    top[1] - second[1] <= 5 && top[1] > 0 ? "Híbrido" : top[0];
  const confidence =
    top[1] > 0 ? Math.min(95, Math.max(45, Math.round((top[1] / (top[1] + second[1])) * 100))) : 50;

  const strengths: string[] = [];
  const weaknesses: string[] = [];

  if (draw >= 10) strengths.push(`Alta velocidad de robo/búsqueda (${draw} cartas)`);
  if (totalInteraction >= 10) strengths.push(`Fuerte control de mesa (${totalInteraction} respuestas)`);
  if (ramp >= 6) strengths.push(`Aceleración de Oros consistente (${ramp} cartas de ramp)`);
  if (sacLeave >= 4) strengths.push(`Motor de sacrificio/salida con valor incremental`);
  if (combat.unblockableCount >= 4) strengths.push(`Alta presión imbloqueable (${combat.unblockableCount} copias)`);
  if (combat.averageAllyStrength >= 3.2) {
    strengths.push(`Cuerpo promedio sólido (${combat.averageAllyStrength} fuerza media)`);
  }

  if (draw < 6) weaknesses.push("Bajo robo/tutor; propenso a perder fuelle en juego medio");
  if (totalInteraction < 6) weaknesses.push("Pocas respuestas directas a amenazas oponentes");
  if (negate < 2) weaknesses.push("Vulnerable a Talismanes clave del rival");
  if (combat.lowCostAllies < 4 && combat.allyCount >= 16) {
    weaknesses.push("Inicio lento frente a listas Aggro (pocos aliados coste ≤ 2)");
  }

  const summaries: Record<TacticalArchetype, string> = {
    Aggro: "Mazo agresivo de curva baja orientado a presionar el Mazo Castillo desde los primeros turnos.",
    Midrange: "Mazo equilibrado que combina presencia eficiente en mesa, interacción flexible y amenazas de turno medio.",
    Control: "Mazo reactivo enfocado en neutralizar amenazas rivales, generar ventaja de cartas y cerrar en juego tardío.",
    "Ramp / Combo": "Mazo de aceleración y motores de sinergia que escala rápidamente hacia finishers de alto impacto.",
    Híbrido: `Perfil híbrido entre ${top[0]} y ${second[0]} con múltiples líneas de juego adaptables.`,
  };

  return {
    archetype,
    confidence,
    summary: summaries[archetype],
    strengths: strengths.slice(0, 4),
    weaknesses: weaknesses.slice(0, 4),
  };
}

/**
 * Ejecuta el análisis profundo de un mazo Primer Bloque:
 * - Conteo semántico de los 16 roles funcionales
 * - Curva de Oros y curva de costes (Aliados vs Soporte)
 * - Perfil de combate y eficiencia Fuerza/Coste
 * - Probabilidades hipergeométricas exactas de mano inicial (8 cartas)
 * - Diagnóstico táctico y brechas
 * - Detección de combos internos y recomendaciones legales del catálogo
 */
export function analyzeDeckDeep(
  entries: DeckCardEntry[],
  format: DeckFormatMode,
  catalogCandidates: CardDTO[] = [],
): DeckDeepAnalysisResult {
  const activeEntries = entries.filter((e) => e.quantity > 0);
  const totalCards = activeEntries.reduce((sum, e) => sum + e.quantity, 0);

  let nonGoldCostSum = 0;
  let nonGoldCostWeight = 0;
  for (const e of activeEntries) {
    if (!isGold(e.card) && e.card.cost !== null && e.card.cost >= 0) {
      nonGoldCostSum += e.card.cost * e.quantity;
      nonGoldCostWeight += e.quantity;
    }
  }
  const avgNonGoldCost = nonGoldCostWeight > 0 ? nonGoldCostSum / nonGoldCostWeight : 0;

  const { raceSlug, raceName, editionSlug } = detectDeckPrimaryRaceAndEdition(activeEntries);
  const functionalBreakdown = buildFunctionalBreakdown(activeEntries, totalCards);
  const offensiveMetrics = buildOffensiveMetrics(activeEntries);
  const costCurveSplit = buildCostCurveSplit(activeEntries);
  const goldAnalysis = buildGoldAnalysis(activeEntries, totalCards, avgNonGoldCost);
  const combatProfile = buildCombatProfile(activeEntries);
  const { effectiveLibrarySize, hasOroInicial, probabilities } = buildOpeningHandProbabilities(
    activeEntries,
    totalCards,
    goldAnalysis,
  );
  const diagnostics = buildDiagnostics(
    activeEntries,
    totalCards,
    goldAnalysis,
    combatProfile,
    functionalBreakdown,
    avgNonGoldCost,
  );
  const tacticalProfile = buildTacticalProfile(
    activeEntries,
    avgNonGoldCost,
    combatProfile,
    functionalBreakdown,
  );
  const internalSynergies = detectInternalSynergies(activeEntries, 15);
  const multiCardEngines = detectMultiCardEnginesForDeck(
    activeEntries,
    catalogCandidates,
    format,
    raceSlug,
    editionSlug,
    8,
  );
  const recommendations = recommendSynergisticCards(
    activeEntries,
    catalogCandidates,
    format,
    diagnostics,
    raceSlug,
    12,
  );

  return {
    totalCards,
    effectiveLibrarySize,
    hasOroInicial,
    detectedRaceSlug: raceSlug,
    detectedRaceName: raceName,
    detectedEditionSlug: editionSlug,
    functionalBreakdown,
    offensiveMetrics,
    costCurveSplit,
    goldAnalysis,
    combatProfile,
    openingHandProbabilities: probabilities,
    tacticalProfile,
    diagnostics,
    internalSynergies,
    multiCardEngines,
    recommendations,
  };
}
