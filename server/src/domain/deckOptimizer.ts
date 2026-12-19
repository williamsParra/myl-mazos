/**
 * Optimizador de mazos (MyL Primer Bloque).
 *
 * A partir de la analítica real del mazo (sin simulación Monte Carlo) produce:
 *  1. `swaps`: hasta `maxSwaps` sugerencias de intercambio priorizadas
 *     (alta → legalidad, Oros con habilidad muerta y base de Oros fuera de 14–17;
 *      media → curva de alto riesgo e interacción insuficiente; baja → sinergia).
 *  2. `autocomplete`: si el mazo tiene entre 1 y 49 cartas, un plan de adiciones legales
 *     para llegar a 50 (Oros hacia 15, Aliados hacia 18, interacción y soporte/sinergia).
 *
 * Ningún impacto es inventado: cada `SwapImpactMetric` sale de `compareDecksAnalytics`
 * entre el mazo original y el mazo con el cambio aplicado, o de conteos reales de la
 * validación/analítica (copias ilegales, Oros con habilidad sin soporte).
 */
import type {
  CardDTO,
  CatalogRecommendation,
  DeckCardEntry,
  DeckDiagnosticItem,
  DeckFormatMode,
  DeckValidationResult,
  FunctionalRole,
  PrimerBloqueEditionSlug,
} from "../types/domain.js";
import { classifyCard } from "./analytics/abilityClassifier.js";
import {
  cardTypeOf,
  effectiveCost,
  isAlly,
  isGold,
  isOroInicial,
  totalCopies,
} from "./analytics/cardPredicates.js";
import { analyzeDeckAnalytics, compareDecksAnalytics } from "./analytics/index.js";
import type {
  BetterWhen,
  CardRef,
  ComparisonDelta,
  DeckAnalyticsReport,
  DiagnosticItem,
} from "./analytics/types.js";
import {
  DEFAULT_MAX_COPIES,
  KEYWORD_MERCENARIO_FLAG,
  normalizeCardName,
  PRIMER_BLOQUE_DECK_SIZE,
  UNIQUE_MAX_COPIES,
  UNLIMITED_MAX_COPIES,
} from "./cardClassifier.js";
import { detectDeckPrimaryRaceAndEdition } from "./deckAnalyzer.js";
import { MIN_ALLIES_RACIAL_EDICION, validatePrimerBloqueDeck } from "./deckValidator.js";
import {
  detectInternalSynergies,
  ensureCardSemantics,
  evaluateCardPair,
  recommendSynergisticCards,
} from "./synergyEngine.js";

// ---------------------------------------------------------------------------
// Contrato público
// ---------------------------------------------------------------------------

export type SwapCategory = "legalidad" | "economia" | "curva" | "interaccion" | "sinergia";

export interface SwapImpactMetric {
  key: string;
  label: string;
  unit: string;
  before: number;
  after: number;
  delta: number;
  betterWhen: BetterWhen;
}

interface SwapSide {
  card: CardDTO;
  quantity: number;
}

export interface SmartSwapSuggestion {
  id: string;
  category: SwapCategory;
  priority: "alta" | "media" | "baja";
  title: string;
  reason: string;
  remove: SwapSide;
  add: SwapSide;
  impacts: SwapImpactMetric[];
}

export interface AutocompleteAddition {
  card: CardDTO;
  quantity: number;
  role: "oro" | "aliado" | "interaccion" | "soporte";
  reason: string;
}

export interface DeckAutocompletePlan {
  missingCards: number;
  additions: AutocompleteAddition[];
  projectedImpacts: SwapImpactMetric[];
}

export interface DeckOptimizationResult {
  format: DeckFormatMode;
  deckCardCount: number;
  targetDeckSize: 50;
  detectedRaceSlug: string | null;
  detectedEditionSlug: PrimerBloqueEditionSlug | null;
  summary: string;
  swaps: SmartSwapSuggestion[];
  autocomplete: DeckAutocompletePlan | null;
}

interface OptimizeDeckParams {
  entries: DeckCardEntry[];
  format: DeckFormatMode;
  candidates: CardDTO[];
  maxSwaps?: number;
}

// ---------------------------------------------------------------------------
// Constantes
// ---------------------------------------------------------------------------

/** Rango saludable de Oros (incluye el Oro Inicial); coincide con PRIMER_BLOQUE_BENCHMARKS.totalGolds. */
const GOLD_RANGE = { min: 14, max: 17 } as const;
const AUTOCOMPLETE_GOLD_TARGET = 15;
const AUTOCOMPLETE_ALLY_TARGET = 18;
/** Umbrales mínimos de interacción que disparan una sugerencia de prioridad media. */
const MIN_REMOVAL_COPIES = 6;
const MIN_NEGATE_COPIES = 2;
/** Coste máximo de la carta entrante en un cambio de curva. */
const CHEAP_CARD_MAX_COST = 2;
/** Coste máximo de curva baja/media para los Aliados del autocompletado. */
const MID_CURVE_MAX_COST = 4;
const MAX_IMPACTS_PER_SWAP = 4;
/** Mismo umbral que la analítica (cardOnCurvePlus2Min): por debajo la carta es de alto riesgo. */
const HIGH_RISK_THRESHOLD = 0.5;
const SPECIAL_SIX_MAX_COPIES = 6;
const RECOMMENDATION_LIMIT = 12;

const PRIMER_BLOQUE_EDITIONS: ReadonlySet<string> = new Set<PrimerBloqueEditionSlug>([
  "espada-sagrada",
  "helenica",
  "hijos-de-daana",
  "dominios-de-ra",
]);

const EDITION_LABEL: Record<PrimerBloqueEditionSlug, string> = {
  "espada-sagrada": "Espada Sagrada",
  helenica: "Helénica",
  "hijos-de-daana": "Hijos de Daana",
  "dominios-de-ra": "Dominios de Ra",
};

const DEAD_WITHOUT_LABEL: Record<string, string> = {
  arma: "Armas",
  totem: "Tótems",
  talisman: "Talismanes",
};

/** Mismas claves que composition.ts para `totalRemovalCopies`. */
const REMOVAL_KEYS: ReadonlySet<string> = new Set([
  "destroy_opponent",
  "exile_opponent",
  "shuffle_or_bounce_opponent",
]);
const NEGATE_KEY = "negate_talisman";

/** Interacción mínima buscada por los cambios y por el autocompletado. */
const INTERACTION_NEEDS: ReadonlyArray<{ kind: InteractionKind; target: number }> = [
  { kind: "removal", target: MIN_REMOVAL_COPIES },
  { kind: "negate", target: MIN_NEGATE_COPIES },
];

/** Grupos de la analítica más relacionados con cada categoría de cambio (para ordenar impactos). */
const CATEGORY_GROUPS: Record<SwapCategory, ReadonlySet<string>> = {
  legalidad: new Set(["estructura", "cartas"]),
  economia: new Set(["economia"]),
  curva: new Set(["economia", "combate"]),
  interaccion: new Set(["interaccion"]),
  sinergia: new Set(["combate", "interaccion", "estructura"]),
};

/** Roles que el recomendador de sinergia debe reforzar según el diagnóstico de la analítica. */
const DIAGNOSTIC_TARGET_ROLES: Record<string, FunctionalRole[]> = {
  "removal-balance": ["destroy", "exile", "bounce_shuffle"],
  "no-negate-talisman": ["negate_cancel"],
  "low-negate-talisman": ["negate_cancel"],
};

// ---------------------------------------------------------------------------
// Estado interno
// ---------------------------------------------------------------------------

type SwapPriority = SmartSwapSuggestion["priority"];
type SwapIntent = "legalidad" | "oro-muerto" | "base-oros" | "curva" | "interaccion" | "sinergia";
type InteractionKind = "removal" | "negate";

interface SwapDraft {
  intent: SwapIntent;
  category: SwapCategory;
  priority: SwapPriority;
  title: string;
  reason: string;
  remove: SwapSide;
  add: SwapSide;
  /** Métrica de intención ya calculada por el generador (p. ej. sinergias ganadas). */
  leading?: SwapImpactMetric;
}

interface DeckMeasure {
  goldTotal: number;
  oroInicial: number;
  allies: number;
  removal: number;
  negate: number;
  deadGoldCopies: number;
}

interface OptimizerContext {
  /** Entradas originales con cantidad positiva. */
  entries: DeckCardEntry[];
  format: DeckFormatMode;
  raceSlug: string | null;
  editionSlug: PrimerBloqueEditionSlug | null;
  base: DeckAnalyticsReport;
  validation: DeckValidationResult;
  /** Candidatos legales para el formato, sin duplicados por carta. */
  pool: CardDTO[];
  poolByKey: Map<string, CardDTO>;
  /** Copias proyectadas por carta: mazo original + cambios aceptados. */
  ledger: Map<string, number>;
  /** Mazo original + cambios aceptados. */
  projected: DeckCardEntry[];
  measure: DeckMeasure;
  outgoingKeys: Set<string>;
  incomingKeys: Set<string>;
  unresolvedIllegal: number;
  recommendations: CatalogRecommendation[] | null;
}

interface CutRequest {
  kind: "nonGold" | "ally" | "support" | "gold";
  /** Aliados que deben permanecer en el mazo tras el recorte. */
  minAllies: number;
  /** No retirar cartas que aportan removal o anulación. */
  preserveInteraction: boolean;
  /** Nombres de cartas que no deben retirarse (p. ej. con las que sinergiza la entrada). */
  excludedNames?: ReadonlySet<string>;
  /** Si se informa, prioriza retirar cartas que no aparecen en ninguna sinergia interna. */
  synergyCardIds?: ReadonlySet<number>;
}

// ---------------------------------------------------------------------------
// Helpers de bajo nivel
// ---------------------------------------------------------------------------

function isTarFormat(format: DeckFormatMode): boolean {
  return format === "racial-edicion" || format === "racial-libre";
}

function formatLabel(format: DeckFormatMode): string {
  if (format === "racial-edicion") return "Racial Edición";
  if (format === "racial-libre") return "Racial Libre";
  return "Libre";
}

function cardKey(card: CardDTO): string {
  return card.normalizedName || normalizeCardName(card.name);
}

function compareByName(a: CardDTO, b: CardDTO): number {
  return a.name.localeCompare(b.name);
}

function copiesLabel(quantity: number): string {
  return `${quantity} ${quantity === 1 ? "copia" : "copias"}`;
}

function cardsLabel(quantity: number): string {
  return `${quantity} ${quantity === 1 ? "carta" : "cartas"}`;
}

function allyFloor(format: DeckFormatMode): number {
  return isTarFormat(format) ? MIN_ALLIES_RACIAL_EDICION : 0;
}

/** Máximo de copias permitidas para una carta nueva, con las mismas reglas que deckValidator. */
function effectiveMaxCopies(card: CardDTO, format: DeckFormatMode): number {
  if (isTarFormat(format)) return card.maxCopies;
  const isMercenary = (card.keywordsMask & KEYWORD_MERCENARIO_FLAG) === KEYWORD_MERCENARIO_FLAG;
  if (card.isBasicGold || isMercenary) return UNLIMITED_MAX_COPIES;
  if (card.banStatus === "special-6") return SPECIAL_SIX_MAX_COPIES;
  if (card.isUnique) return UNIQUE_MAX_COPIES;
  return DEFAULT_MAX_COPIES;
}

function isRemovalCard(card: CardDTO): boolean {
  return classifyCard(card).keys.some((key) => REMOVAL_KEYS.has(key));
}

function isNegateCard(card: CardDTO): boolean {
  return classifyCard(card).keys.includes(NEGATE_KEY);
}

function isDeadGoldCard(card: CardDTO): boolean {
  return isGold(card) && classifyCard(card).deadWithout !== null;
}

/** "Sólo puedes tener un X en juego": una segunda copia en mano es una carta muerta. */
function isSingleInPlayCard(card: CardDTO): boolean {
  const text = card.ability
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return /solo\s+puedes\s+tener\s+un/.test(text);
}

/**
 * P(on curve + 2 turnos) de una carta cualquiera usando la curva de Oros del mazo original.
 * Reproduce `economy.onCurve`: mismo turno y misma P(oros en juego >= coste) de `goldByTurn`.
 */
function estimateOnCurvePlus2(ctx: OptimizerContext, card: CardDTO): number {
  const cost = effectiveCost(card);
  if (isGold(card) || cost === 0) return 1;
  const initialGold = ctx.base.composition.gold.oroInicial;
  const maxTurns = ctx.base.options.maxTurns;
  const earliestTurn = Math.min(maxTurns, Math.max(1, cost - initialGold));
  const row = ctx.base.economy.goldByTurn[Math.min(earliestTurn + 2, maxTurns) - 1];
  return row?.pAtLeastGold.find((point) => point.gold === cost)?.probability ?? 0;
}

function isHighRiskCard(ctx: OptimizerContext, card: CardDTO): boolean {
  return estimateOnCurvePlus2(ctx, card) < HIGH_RISK_THRESHOLD;
}

/** Una carta puede añadirse si es legal para el formato (banlist, raza y edición) y no exige otra raza. */
function isLegalAddition(
  card: CardDTO,
  format: DeckFormatMode,
  raceSlug: string | null,
  editionSlug: PrimerBloqueEditionSlug | null,
): boolean {
  if (cardTypeOf(card) === null) return false;
  if (isTarFormat(format) && (card.banStatus === "banned" || card.maxCopies <= 0)) return false;
  if (effectiveMaxCopies(card, format) <= 0) return false;
  if (isTarFormat(format) && isAlly(card) && (raceSlug === null || card.raceSlug !== raceSlug)) {
    return false;
  }
  // Racial Edición: el soporte (no-Aliado y no-Oro básico) debe ser de la edición de la raza.
  if (format === "racial-edicion" && !isAlly(card) && !card.isBasicGold) {
    if (editionSlug === null) return false;
    if (PRIMER_BLOQUE_EDITIONS.has(card.editionSlug) && card.editionSlug !== editionSlug) return false;
  }
  const requiredRaces = ensureCardSemantics(card).restrictions?.requiredRaces ?? [];
  if (requiredRaces.length > 0 && (raceSlug === null || !requiredRaces.includes(raceSlug))) {
    return false;
  }
  return true;
}

function buildLegalPool(
  candidates: CardDTO[],
  format: DeckFormatMode,
  raceSlug: string | null,
  editionSlug: PrimerBloqueEditionSlug | null,
): CardDTO[] {
  const pool: CardDTO[] = [];
  const seen = new Set<string>();
  for (const card of candidates) {
    if (!card || typeof card.typeSlug !== "string") continue;
    const key = cardKey(card);
    if (seen.has(key) || !isLegalAddition(card, format, raceSlug, editionSlug)) continue;
    seen.add(key);
    pool.push(card);
  }
  return pool;
}

function copiesLedger(entries: DeckCardEntry[]): Map<string, number> {
  const ledger = new Map<string, number>();
  for (const entry of entries) {
    if (entry.quantity <= 0) continue;
    const key = cardKey(entry.card);
    ledger.set(key, (ledger.get(key) ?? 0) + entry.quantity);
  }
  return ledger;
}

/** Conteos de un mazo con las mismas definiciones que la analítica (oros, aliados, removal, anulación). */
function measureDeck(entries: DeckCardEntry[]): DeckMeasure {
  const typeCounts = new Map<string, number>();
  for (const entry of entries) {
    if (entry.quantity <= 0) continue;
    const type = cardTypeOf(entry.card);
    if (type !== null) typeCounts.set(type, (typeCounts.get(type) ?? 0) + entry.quantity);
  }

  const measure: DeckMeasure = {
    goldTotal: 0,
    oroInicial: 0,
    allies: 0,
    removal: 0,
    negate: 0,
    deadGoldCopies: 0,
  };
  for (const entry of entries) {
    if (entry.quantity <= 0) continue;
    const { card, quantity } = entry;
    const cls = classifyCard(card);
    if (isGold(card)) {
      measure.goldTotal += quantity;
      if (isOroInicial(card)) measure.oroInicial += quantity;
      if (cls.deadWithout !== null && (typeCounts.get(cls.deadWithout) ?? 0) === 0) {
        measure.deadGoldCopies += quantity;
      }
    }
    if (isAlly(card)) measure.allies += quantity;
    if (cls.keys.some((key) => REMOVAL_KEYS.has(key))) measure.removal += quantity;
    if (cls.keys.includes(NEGATE_KEY)) measure.negate += quantity;
  }
  return measure;
}

function illegalCopies(validation: DeckValidationResult): number {
  let total = 0;
  for (const issue of validation.issues) {
    if (issue.code === "BANNED_CARD") {
      total += issue.currentCount ?? 0;
    } else if (issue.code === "COPY_LIMIT_EXCEEDED") {
      total += Math.max(0, (issue.currentCount ?? 0) - (issue.maxAllowed ?? 0));
    }
  }
  return total;
}

function deadGoldCopies(report: DeckAnalyticsReport): number {
  return report.composition.gold.deadAbilityGolds.reduce((sum, ref) => sum + ref.quantity, 0);
}

function removeCopies(entries: DeckCardEntry[], card: CardDTO, quantity: number): DeckCardEntry[] {
  const key = cardKey(card);
  const out: DeckCardEntry[] = [];
  let remaining = quantity;
  for (const entry of entries) {
    if (remaining > 0 && cardKey(entry.card) === key) {
      const removed = Math.min(entry.quantity, remaining);
      remaining -= removed;
      if (entry.quantity - removed > 0) {
        out.push({ card: entry.card, quantity: entry.quantity - removed });
      }
      continue;
    }
    out.push(entry);
  }
  return out;
}

function addCopies(entries: DeckCardEntry[], card: CardDTO, quantity: number): DeckCardEntry[] {
  const key = cardKey(card);
  const out: DeckCardEntry[] = [];
  let merged = false;
  for (const entry of entries) {
    if (!merged && cardKey(entry.card) === key) {
      out.push({ card: entry.card, quantity: entry.quantity + quantity });
      merged = true;
    } else {
      out.push(entry);
    }
  }
  if (!merged) out.push({ card, quantity });
  return out;
}

function applySwap(entries: DeckCardEntry[], remove: SwapSide, add: SwapSide): DeckCardEntry[] {
  return addCopies(removeCopies(entries, remove.card, remove.quantity), add.card, add.quantity);
}

function createContext(params: {
  entries: DeckCardEntry[];
  format: DeckFormatMode;
  raceSlug: string | null;
  editionSlug: PrimerBloqueEditionSlug | null;
  base: DeckAnalyticsReport;
  validation: DeckValidationResult;
  candidates: CardDTO[];
}): OptimizerContext {
  const pool = buildLegalPool(
    params.candidates,
    params.format,
    params.raceSlug,
    params.editionSlug,
  );
  return {
    entries: params.entries,
    format: params.format,
    raceSlug: params.raceSlug,
    editionSlug: params.editionSlug,
    base: params.base,
    validation: params.validation,
    pool,
    poolByKey: new Map(pool.map((card) => [cardKey(card), card])),
    ledger: copiesLedger(params.entries),
    projected: [...params.entries],
    measure: measureDeck(params.entries),
    outgoingKeys: new Set<string>(),
    incomingKeys: new Set<string>(),
    unresolvedIllegal: 0,
    recommendations: null,
  };
}

// ---------------------------------------------------------------------------
// Búsqueda de cartas en el catálogo legal
// ---------------------------------------------------------------------------

/** Copias que aún pueden añadirse de una carta: límite de copias del formato y regla "sólo una en juego". */
function addableCopies(
  card: CardDTO,
  format: DeckFormatMode,
  ledger: ReadonlyMap<string, number>,
): number {
  const current = ledger.get(cardKey(card)) ?? 0;
  if (current > 0 && isSingleInPlayCard(card)) return 0;
  return Math.max(0, effectiveMaxCopies(card, format) - current);
}

function capacityOf(ctx: OptimizerContext, card: CardDTO): number {
  return addableCopies(card, ctx.format, ctx.ledger);
}

/** Candidatos con hueco de copias que no entran ni salen en otro cambio. */
function availableCards(ctx: OptimizerContext, cards: CardDTO[]): CardDTO[] {
  return cards.filter((card) => {
    const key = cardKey(card);
    return !ctx.incomingKeys.has(key) && !ctx.outgoingKeys.has(key) && capacityOf(ctx, card) > 0;
  });
}

function allyEfficiency(card: CardDTO): number {
  const strength = typeof card.damage === "number" && card.damage > 0 ? card.damage : 0;
  return strength / Math.max(effectiveCost(card), 1);
}

/** Aliados por eficiencia Fuerza/Oro y luego por coste (curva más baja primero). */
function sortAllies(cards: CardDTO[]): CardDTO[] {
  return [...cards].sort((a, b) => {
    const efficiency = allyEfficiency(b) - allyEfficiency(a);
    if (efficiency !== 0) return efficiency;
    const cost = effectiveCost(a) - effectiveCost(b);
    return cost !== 0 ? cost : compareByName(a, b);
  });
}

function sortSupport(cards: CardDTO[]): CardDTO[] {
  return [...cards].sort(
    (a, b) => effectiveCost(a) - effectiveCost(b) || compareByName(a, b),
  );
}

function allyCandidates(ctx: OptimizerContext, maxCost: number | null): CardDTO[] {
  return sortAllies(
    availableCards(
      ctx,
      ctx.pool.filter(
        (card) => isAlly(card) && (maxCost === null || effectiveCost(card) <= maxCost),
      ),
    ),
  );
}

function supportCandidates(ctx: OptimizerContext, maxCost: number | null): CardDTO[] {
  return sortSupport(
    availableCards(
      ctx,
      ctx.pool.filter(
        (card) =>
          !isAlly(card) &&
          !isGold(card) &&
          (maxCost === null || effectiveCost(card) <= maxCost),
      ),
    ),
  );
}

/** Talismanes/soporte antes que Aliados con removal, y luego por coste. */
function interactionCandidates(ctx: OptimizerContext, kind: InteractionKind): CardDTO[] {
  const matchesKind = (card: CardDTO) =>
    kind === "removal" ? isRemovalCard(card) : isNegateCard(card);
  return availableCards(ctx, ctx.pool.filter((card) => !isGold(card) && matchesKind(card))).sort(
    (a, b) =>
      Number(isAlly(a)) - Number(isAlly(b)) ||
      effectiveCost(a) - effectiveCost(b) ||
      compareByName(a, b),
  );
}

function healthyGoldRank(card: CardDTO): number {
  if (card.isBasicGold) return isOroInicial(card) ? 1 : 0;
  return 2;
}

/** Oro sin dependencia muerta: básico o con habilidad que no exige un tipo de carta ausente. */
function isHealthyGoldCard(card: CardDTO): boolean {
  return isGold(card) && (card.isBasicGold || classifyCard(card).deadWithout === null);
}

/** Oros sanos legales: básicos primero y nunca un segundo Oro Inicial. */
function healthyGoldCandidates(ctx: OptimizerContext): CardDTO[] {
  const allowOroInicial = ctx.measure.oroInicial === 0;
  return availableCards(
    ctx,
    ctx.pool.filter((card) => isHealthyGoldCard(card) && (!isOroInicial(card) || allowOroInicial)),
  ).sort((a, b) => healthyGoldRank(a) - healthyGoldRank(b) || compareByName(a, b));
}

function pickWithCapacity(
  candidates: CardDTO[],
  ctx: OptimizerContext,
  quantity: number,
): CardDTO | null {
  return candidates.find((card) => capacityOf(ctx, card) >= quantity) ?? candidates[0] ?? null;
}

/**
 * Carta no-oro de coste bajo para sustituir una carta cara o un Oro sobrante.
 * Si falta interacción, prioriza una respuesta barata del tipo que falta; si no, un Aliado eficiente.
 * Entre las opciones preferidas elige una con hueco para las `quantity` copias del cambio.
 */
function pickCheapAddition(
  ctx: OptimizerContext,
  maxCost: number,
  quantity: number,
): CardDTO | null {
  const lacking: InteractionKind[] = [];
  if (ctx.measure.removal < MIN_REMOVAL_COPIES) lacking.push("removal");
  if (ctx.measure.negate < MIN_NEGATE_COPIES) lacking.push("negate");
  for (const kind of lacking) {
    const response = pickWithCapacity(
      interactionCandidates(ctx, kind).filter((card) => effectiveCost(card) <= maxCost),
      ctx,
      quantity,
    );
    if (response) return response;
  }
  const ally = pickWithCapacity(allyCandidates(ctx, maxCost), ctx, quantity);
  if (ally) return ally;
  const support = pickWithCapacity(supportCandidates(ctx, maxCost), ctx, quantity);
  if (support) return support;
  const anyAlly = pickWithCapacity(allyCandidates(ctx, null), ctx, quantity);
  return anyAlly ?? pickWithCapacity(supportCandidates(ctx, null), ctx, quantity) ?? null;
}

// ---------------------------------------------------------------------------
// Selección de la carta saliente
// ---------------------------------------------------------------------------

function maxRemovable(ctx: OptimizerContext, entry: DeckCardEntry, minAllies: number): number {
  if (!isAlly(entry.card) || minAllies <= 0) return entry.quantity;
  return Math.min(entry.quantity, Math.max(0, ctx.measure.allies - minAllies));
}

/** Puntuación de "a quién retirar primero" (mayor = se retira antes); null = no se puede retirar. */
function cutScore(ctx: OptimizerContext, entry: DeckCardEntry, request: CutRequest): number | null {
  const { card } = entry;
  const key = cardKey(card);
  if (entry.quantity <= 0 || ctx.outgoingKeys.has(key) || ctx.incomingKeys.has(key)) return null;

  if (request.kind === "gold") {
    if (!isGold(card) || isOroInicial(card)) return null;
    if (isDeadGoldCard(card)) return 3;
    if (card.isBasicGold) return 2;
    return ensureCardSemantics(card).roles.length === 0 ? 1 : 0;
  }

  if (isGold(card)) return null;
  if (request.kind === "ally" && !isAlly(card)) return null;
  if (request.kind === "support" && isAlly(card)) return null;
  if (request.preserveInteraction && (isRemovalCard(card) || isNegateCard(card))) return null;
  if (request.excludedNames?.has(card.name)) return null;
  if (maxRemovable(ctx, entry, request.minAllies) <= 0) return null;

  let score = effectiveCost(card) * 2 + (isHighRiskCard(ctx, card) ? 3 : 0);
  if (ensureCardSemantics(card).roles.length === 0) score += 1;
  if (request.synergyCardIds && !request.synergyCardIds.has(card.id)) score += 5;
  return score;
}

function pickCuttableEntry(ctx: OptimizerContext, request: CutRequest): DeckCardEntry | null {
  let best: DeckCardEntry | null = null;
  let bestScore = -Infinity;
  for (const entry of ctx.entries) {
    const score = cutScore(ctx, entry, request);
    if (score === null) continue;
    const wins =
      score > bestScore || (score === bestScore && best !== null && compareByName(entry.card, best.card) < 0);
    if (wins) {
      best = entry;
      bestScore = score;
    }
  }
  return best;
}

function findEntry(ctx: OptimizerContext, ref: CardRef): DeckCardEntry | null {
  return (
    ctx.entries.find((entry) => entry.card.id === ref.cardId) ??
    ctx.entries.find((entry) => cardKey(entry.card) === normalizeCardName(ref.name)) ??
    null
  );
}

/** Entrada aún disponible como carta saliente de un cambio. */
function claimableEntry(
  ctx: OptimizerContext,
  entry: DeckCardEntry | null | undefined,
): entry is DeckCardEntry {
  if (!entry || entry.quantity <= 0) return false;
  const key = cardKey(entry.card);
  return !ctx.outgoingKeys.has(key) && !ctx.incomingKeys.has(key);
}

// ---------------------------------------------------------------------------
// Recomendaciones de sinergia
// ---------------------------------------------------------------------------

/**
 * Recomendaciones del motor de sinergia para el mazo, adaptando los diagnósticos de la analítica
 * al contrato legacy (`DeckDiagnosticItem`) para que el motor sepa qué roles faltan.
 */
function recommendCardsForDeck(ctx: OptimizerContext): CatalogRecommendation[] {
  const diagnostics: DeckDiagnosticItem[] = ctx.base.diagnostics.map((item) => {
    let targetRoles = DIAGNOSTIC_TARGET_ROLES[item.id] ?? [];
    if (item.id === "gold-count-out-of-range" && (item.metric?.value ?? 0) < GOLD_RANGE.min) {
      targetRoles = ["gold_ramp"];
    }
    return {
      id: item.id,
      severity: item.severity === "info" ? "info" : item.severity === "good" ? "ok" : "warning",
      title: item.title,
      detail: item.detail,
      ...(targetRoles.length > 0 ? { targetRoles } : {}),
    };
  });

  // El motor recomienda a partir de las cartas del mazo y del catálogo legal ya filtrado.
  const catalog: CardDTO[] = [...ctx.entries.map((entry) => entry.card), ...ctx.pool];
  return recommendSynergisticCards(
    ctx.entries,
    catalog,
    ctx.format,
    diagnostics,
    ctx.raceSlug,
    RECOMMENDATION_LIMIT,
  );
}

function getRecommendations(ctx: OptimizerContext): CatalogRecommendation[] {
  if (ctx.recommendations === null) ctx.recommendations = recommendCardsForDeck(ctx);
  return ctx.recommendations;
}

// ---------------------------------------------------------------------------
// Impactos
// ---------------------------------------------------------------------------

function countMetric(
  key: string,
  label: string,
  unit: string,
  before: number,
  after: number,
  betterWhen: BetterWhen,
): SwapImpactMetric | null {
  const delta = after - before;
  if (delta === 0) return null;
  return { key, label, unit, before, after, delta, betterWhen };
}

function relevanceOf(delta: ComparisonDelta, category: SwapCategory | null): number {
  const scale = delta.unit === "%" ? 100 : Math.max(1, Math.abs(delta.a));
  const relative = Math.abs(delta.delta) / scale;
  const boost = category !== null && CATEGORY_GROUPS[category].has(delta.group) ? 1.5 : 1;
  return relative * boost;
}

function improvementOf(delta: ComparisonDelta): number {
  if (delta.betterWhen === "higher") return delta.delta > 0 ? 1 : 0;
  if (delta.betterWhen === "lower") return delta.delta < 0 ? 1 : 0;
  return 0;
}

/**
 * Convierte los deltas de la comparación en impactos: descarta los que no cambian, ordena por
 * relevancia (cambio relativo, con prioridad a las métricas ligadas a la categoría del cambio)
 * y se queda con los `limit` primeros, detrás de las métricas de intención (`leading`).
 */
function buildImpacts(
  deltas: ComparisonDelta[],
  category: SwapCategory | null,
  limit: number | null,
  leading: SwapImpactMetric[],
): SwapImpactMetric[] {
  const leadingKeys = new Set(leading.map((metric) => metric.key));
  const ranked = deltas
    .filter(
      (delta) =>
        delta.delta !== 0 &&
        Number.isFinite(delta.delta) &&
        Number.isFinite(delta.a) &&
        Number.isFinite(delta.b) &&
        !leadingKeys.has(delta.key),
    )
    .map((delta, index) => ({
      delta,
      index,
      relevance: relevanceOf(delta, category),
      improvement: improvementOf(delta),
    }))
    .sort((x, y) => y.relevance - x.relevance || y.improvement - x.improvement || x.index - y.index)
    .map(({ delta }) => ({
      key: delta.key,
      label: delta.label,
      unit: delta.unit,
      before: delta.a,
      after: delta.b,
      delta: delta.delta,
      betterWhen: delta.betterWhen,
    }));

  const impacts = [...leading, ...ranked];
  return limit === null ? impacts : impacts.slice(0, limit);
}

function finalizeSwap(ctx: OptimizerContext, draft: SwapDraft): SmartSwapSuggestion {
  // El impacto de cada cambio se mide de forma independiente: mazo original vs. original + este cambio.
  const mutated = applySwap(ctx.entries, draft.remove, draft.add);
  const comparison = compareDecksAnalytics({
    a: { entries: ctx.entries, format: ctx.format, name: "Mazo actual" },
    b: { entries: mutated, format: ctx.format, name: "Mazo con el cambio" },
    includeSimulation: false,
  });

  const leading: SwapImpactMetric[] = [];
  if (draft.leading) leading.push(draft.leading);
  if (draft.intent === "legalidad") {
    const metric = countMetric(
      "illegal_copies",
      "Copias ilegales (prohibidas o sobre el límite)",
      "copias",
      illegalCopies(ctx.validation),
      illegalCopies(validatePrimerBloqueDeck(mutated, ctx.format)),
      "lower",
    );
    if (metric) leading.push(metric);
  } else if (draft.intent === "oro-muerto") {
    const metric = countMetric(
      "dead_ability_golds",
      "Oros con habilidad sin soporte en el mazo",
      "oros",
      deadGoldCopies(comparison.a),
      deadGoldCopies(comparison.b),
      "lower",
    );
    if (metric) leading.push(metric);
  }

  const removeKey = cardKey(draft.remove.card);
  const addKey = cardKey(draft.add.card);
  ctx.outgoingKeys.add(removeKey);
  ctx.incomingKeys.add(addKey);
  ctx.ledger.set(removeKey, (ctx.ledger.get(removeKey) ?? 0) - draft.remove.quantity);
  ctx.ledger.set(addKey, (ctx.ledger.get(addKey) ?? 0) + draft.add.quantity);
  ctx.projected = applySwap(ctx.projected, draft.remove, draft.add);
  ctx.measure = measureDeck(ctx.projected);

  return {
    id: `${draft.category}:${removeKey}>${addKey}`,
    category: draft.category,
    priority: draft.priority,
    title: draft.title,
    reason: draft.reason,
    remove: draft.remove,
    add: draft.add,
    impacts: buildImpacts(comparison.deltas, draft.category, MAX_IMPACTS_PER_SWAP, leading),
  };
}

// ---------------------------------------------------------------------------
// Generadores de cambios (orden de prioridad: alta → media → baja)
// ---------------------------------------------------------------------------

function pickLegalReplacement(ctx: OptimizerContext, removed: CardDTO): CardDTO | null {
  const removedCost = effectiveCost(removed);
  const byCostProximity = (cards: CardDTO[]) =>
    [...cards].sort(
      (a, b) =>
        Math.abs(effectiveCost(a) - removedCost) - Math.abs(effectiveCost(b) - removedCost) ||
        compareByName(a, b),
    );

  const ordered = isAlly(removed)
    ? allyCandidates(ctx, null)
    : isGold(removed)
      ? healthyGoldCandidates(ctx)
      : supportCandidates(ctx, null);
  const sameType = ordered.filter((card) => card.typeSlug === removed.typeSlug);
  const preferred = byCostProximity(sameType)[0] ?? byCostProximity(ordered)[0];
  if (preferred) return preferred;

  // Último recurso: cualquier carta legal no-oro y, si no la hay, un Oro sano.
  return (
    allyCandidates(ctx, null)[0] ??
    supportCandidates(ctx, null)[0] ??
    healthyGoldCandidates(ctx)[0] ??
    null
  );
}

/** Alta: cartas prohibidas o por encima de su límite de copias. */
function* legalitySwaps(ctx: OptimizerContext): Generator<SwapDraft> {
  for (const issue of ctx.validation.issues) {
    if (issue.code !== "BANNED_CARD" && issue.code !== "COPY_LIMIT_EXCEEDED") continue;
    const entry = ctx.entries.find((candidate) => candidate.card.name === issue.cardName);
    if (!claimableEntry(ctx, entry)) continue;

    const currentCount = issue.currentCount ?? entry.quantity;
    const illegalCopiesToRemove =
      issue.code === "BANNED_CARD"
        ? currentCount
        : Math.max(0, currentCount - (issue.maxAllowed ?? 0));
    const removeQuantity = Math.min(illegalCopiesToRemove, entry.quantity);
    if (removeQuantity <= 0) continue;

    const replacement = pickLegalReplacement(ctx, entry.card);
    if (!replacement) {
      ctx.unresolvedIllegal += 1;
      continue;
    }
    // Se retiran todas las copias ilegales; si el reemplazo no tiene hueco suficiente, el
    // autocompletado (o el jugador) debe cubrir la diferencia.
    const addQuantity = Math.min(removeQuantity, capacityOf(ctx, replacement));
    const shortage = removeQuantity - addQuantity;

    yield {
      intent: "legalidad",
      category: "legalidad",
      priority: "alta",
      title:
        issue.code === "BANNED_CARD"
          ? `Sustituir carta prohibida: ${entry.card.name}`
          : `Ajustar "${entry.card.name}" al límite de ${issue.maxAllowed} copias`,
      reason: `${issue.message} Se propone retirar ${copiesLabel(removeQuantity)} y añadir ${copiesLabel(addQuantity)} de "${replacement.name}"${
        shortage > 0 ? `; quedan ${copiesLabel(shortage)} por reponer para volver a 50 cartas` : ""
      }.`,
      remove: { card: entry.card, quantity: removeQuantity },
      add: { card: replacement, quantity: addQuantity },
    };
  }
}

/** Alta: Oros con habilidad que depende de un tipo de carta que el mazo no incluye. */
function* deadGoldSwaps(ctx: OptimizerContext): Generator<SwapDraft> {
  for (const ref of ctx.base.composition.gold.deadAbilityGolds) {
    const entry = findEntry(ctx, ref);
    if (!claimableEntry(ctx, entry)) continue;

    // Con exceso de Oros el Oro muerto se cambia por una carta jugable; si no, por un Oro sano.
    const goldInExcess = ctx.measure.goldTotal > GOLD_RANGE.max;
    const healthyGolds = healthyGoldCandidates(ctx);
    const replacement = goldInExcess
      ? (pickCheapAddition(ctx, MID_CURVE_MAX_COST, entry.quantity) ??
        pickWithCapacity(healthyGolds, ctx, entry.quantity))
      : pickWithCapacity(healthyGolds, ctx, entry.quantity);
    if (!replacement) continue;
    const quantity = Math.min(entry.quantity, capacityOf(ctx, replacement));
    if (quantity <= 0) continue;

    const deadWithout = classifyCard(entry.card).deadWithout;
    const missingType = deadWithout ? (DEAD_WITHOUT_LABEL[deadWithout] ?? deadWithout) : "otros tipos de carta";
    const base = `"${entry.card.name}" genera Oro para jugar ${missingType}, pero el mazo no incluye ninguno: funciona como un Oro básico con riesgo adicional.`;
    yield {
      intent: "oro-muerto",
      category: "economia",
      priority: "alta",
      title: `Reemplazar Oro con habilidad sin soporte: ${entry.card.name}`,
      reason: `${base} Se sustituye por ${copiesLabel(quantity)} de "${replacement.name}"${
        goldInExcess ? ", aprovechando para reducir el exceso de Oros." : ", manteniendo la base de Oros."
      }`,
      remove: { card: entry.card, quantity },
      add: { card: replacement, quantity },
    };
  }
}

/** Alta: base de Oros por debajo o por encima del rango 14–17. */
function* goldBaseSwaps(ctx: OptimizerContext): Generator<SwapDraft> {
  const minAllies = allyFloor(ctx.format);

  while (ctx.measure.goldTotal < GOLD_RANGE.min) {
    const outgoing = pickCuttableEntry(ctx, {
      kind: "nonGold",
      minAllies,
      preserveInteraction: true,
    });
    const deficit = GOLD_RANGE.min - ctx.measure.goldTotal;
    const replacement = outgoing
      ? pickWithCapacity(healthyGoldCandidates(ctx), ctx, deficit)
      : null;
    if (!outgoing || !replacement) break;
    const quantity = Math.min(
      deficit,
      maxRemovable(ctx, outgoing, minAllies),
      capacityOf(ctx, replacement),
    );
    if (quantity <= 0) break;

    // Una sola carta saliente no siempre cubre el déficit (máx. 3 copias en TAR); se informa lo alcanzado.
    const goldBefore = ctx.measure.goldTotal;
    const goldAfter = goldBefore + quantity;
    const remaining = GOLD_RANGE.min - goldAfter;
    yield {
      intent: "base-oros",
      category: "economia",
      priority: "alta",
      title: `Ampliar la base de Oros: ${goldBefore} → ${goldAfter}`,
      reason: `El mazo lleva ${goldBefore} Oros (rango recomendado ${GOLD_RANGE.min}–${GOLD_RANGE.max}). Retirar ${copiesLabel(quantity)} de "${outgoing.card.name}" y añadir ${copiesLabel(quantity)} de "${replacement.name}" acerca la base de Oros a ${goldAfter}${
        remaining > 0 ? `, aún ${remaining} por debajo del mínimo de ${GOLD_RANGE.min}` : ""
      }.`,
      remove: { card: outgoing.card, quantity },
      add: { card: replacement, quantity },
    };
  }

  while (ctx.measure.goldTotal > GOLD_RANGE.max) {
    const outgoing = pickCuttableEntry(ctx, {
      kind: "gold",
      minAllies: 0,
      preserveInteraction: false,
    });
    const excess = Math.min(ctx.measure.goldTotal - GOLD_RANGE.max, outgoing?.quantity ?? 0);
    const replacement = outgoing ? pickCheapAddition(ctx, MID_CURVE_MAX_COST, excess) : null;
    if (!outgoing || !replacement) break;
    const quantity = Math.min(
      ctx.measure.goldTotal - GOLD_RANGE.max,
      outgoing.quantity,
      capacityOf(ctx, replacement),
    );
    if (quantity <= 0) break;

    yield {
      intent: "base-oros",
      category: "economia",
      priority: "alta",
      title: "Recortar el exceso de Oros",
      reason: `El mazo lleva ${ctx.measure.goldTotal} Oros, por encima del rango recomendado ${GOLD_RANGE.min}–${GOLD_RANGE.max}. Retirar ${copiesLabel(quantity)} de "${outgoing.card.name}" y añadir ${copiesLabel(quantity)} de "${replacement.name}" deja la base en ${ctx.measure.goldTotal - quantity} Oros.`,
      remove: { card: outgoing.card, quantity },
      add: { card: replacement, quantity },
    };
  }
}

/** Media: cartas con baja probabilidad de jugarse a tiempo, cambiadas por cartas de coste ≤ 2. */
function* curveSwaps(ctx: OptimizerContext): Generator<SwapDraft> {
  const minAllies = allyFloor(ctx.format);

  for (const ref of ctx.base.economy.highRiskCards) {
    const entry = findEntry(ctx, ref);
    if (!claimableEntry(ctx, entry)) continue;

    // De un finisher repetido se conserva 1 copia; de una carta única se retira la única copia.
    const wanted = entry.quantity > 1 ? entry.quantity - 1 : 1;
    const removable = Math.min(wanted, maxRemovable(ctx, entry, minAllies));
    if (removable <= 0) continue;

    const replacement = pickCheapAddition(ctx, CHEAP_CARD_MAX_COST, removable);
    if (!replacement) continue;
    const quantity = Math.min(removable, capacityOf(ctx, replacement));
    if (quantity <= 0) continue;

    const onCurve = ctx.base.economy.onCurve.find((row) => row.card.cardId === entry.card.id);
    const pPlus2 = onCurve ? Math.round(onCurve.pOnCurvePlus2 * 100) : null;
    yield {
      intent: "curva",
      category: "curva",
      priority: "media",
      title: `Bajar la curva: ${entry.card.name} (coste ${entry.card.cost ?? 0})`,
      reason: `"${entry.card.name}" tiene baja probabilidad de jugarse a tiempo${
        pPlus2 === null ? "" : ` (${pPlus2}% de jugarse dos turnos después de lo ideal)`
      }. Cambiar ${copiesLabel(quantity)} por "${replacement.name}" (coste ${replacement.cost ?? 0}) aligera la curva y mejora las jugadas tempranas.`,
      remove: { card: entry.card, quantity },
      add: { card: replacement, quantity },
    };
  }
}

/** Media: falta de removal real (< 6 copias) o de anulaciones de talismán (< 2 copias). */
function* interactionSwaps(ctx: OptimizerContext): Generator<SwapDraft> {
  const minAllies = allyFloor(ctx.format);

  for (const need of INTERACTION_NEEDS) {
    const current = () => (need.kind === "removal" ? ctx.measure.removal : ctx.measure.negate);
    let guard = 0;
    while (current() < need.target && guard < 10) {
      guard += 1;
      const outgoing = pickCuttableEntry(ctx, {
        kind: "nonGold",
        minAllies,
        preserveInteraction: true,
      });
      const replacement = interactionCandidates(ctx, need.kind)[0] ?? null;
      if (!outgoing || !replacement) break;
      const quantity = Math.min(
        need.target - current(),
        maxRemovable(ctx, outgoing, minAllies),
        capacityOf(ctx, replacement),
      );
      if (quantity <= 0) break;

      const label =
        need.kind === "removal"
          ? `El mazo lleva ${current()} copias de removal real (destruir, desterrar o barajar cartas del oponente) y se recomiendan al menos ${need.target}.`
          : `El mazo lleva ${current()} anulación(es) de talismán y se recomiendan al menos ${need.target} para responder en la Guerra de Talismanes.`;
      yield {
        intent: "interaccion",
        category: "interaccion",
        priority: "media",
        title:
          need.kind === "removal"
            ? `Añadir removal real (${current()}/${need.target} copias)`
            : `Añadir anulaciones de talismán (${current()}/${need.target} copias)`,
        reason: `${label} Cambiar ${copiesLabel(quantity)} de "${outgoing.card.name}" por "${replacement.name}" refuerza la interacción.`,
        remove: { card: outgoing.card, quantity },
        add: { card: replacement, quantity },
      };
    }
  }
}

/** Número de cartas distintas del mazo con las que una carta forma una sinergia detectada. */
function countSynergyPartners(card: CardDTO, entries: DeckCardEntry[]): number {
  const key = cardKey(card);
  const semantics = ensureCardSemantics(card);
  let count = 0;
  for (const entry of entries) {
    if (entry.quantity <= 0 || cardKey(entry.card) === key) continue;
    if (evaluateCardPair(card, semantics, entry.card, ensureCardSemantics(entry.card))) count += 1;
  }
  return count;
}

/**
 * Baja: sustituir cartas sin sinergias detectadas por recomendaciones del motor de sinergia.
 * Solo se propone si la entrada gana sinergias reales respecto de la carta que sustituye.
 */
function* synergySwaps(ctx: OptimizerContext): Generator<SwapDraft> {
  const minAllies = allyFloor(ctx.format);
  const synergyCardIds = new Set<number>();
  // Con el límite máximo de parejas se obtienen todas las sinergías internas del mazo.
  const internalPairs = detectInternalSynergies(ctx.entries, ctx.entries.length ** 2);
  for (const pair of internalPairs) {
    synergyCardIds.add(pair.cardA.id);
    synergyCardIds.add(pair.cardB.id);
  }

  for (const recommendation of getRecommendations(ctx)) {
    // La base de Oros se ajusta con cambios propios; aquí solo entran cartas jugables y de curva sana.
    const card = ctx.poolByKey.get(cardKey(recommendation.card));
    if (!card || isGold(card) || isHighRiskCard(ctx, card)) continue;
    if (ctx.incomingKeys.has(cardKey(card)) || ctx.outgoingKeys.has(cardKey(card))) continue;
    const capacity = capacityOf(ctx, card);
    if (capacity <= 0) continue;

    const kind: CutRequest["kind"] = isAlly(card) ? "ally" : "support";
    const outgoing = pickCuttableEntry(ctx, {
      kind,
      minAllies,
      preserveInteraction: true,
      excludedNames: new Set(recommendation.matchedDeckCards),
      synergyCardIds,
    });
    if (!outgoing) continue;
    const quantity = Math.min(outgoing.quantity, maxRemovable(ctx, outgoing, minAllies), capacity);
    if (quantity <= 0) continue;

    const mutated = applySwap(ctx.entries, { card: outgoing.card, quantity }, { card, quantity });
    const partnersBefore = countSynergyPartners(outgoing.card, ctx.entries);
    const partnersAfter = countSynergyPartners(card, mutated);
    if (partnersAfter <= partnersBefore) continue;

    const synergyReason = recommendation.reasons[0] ?? "Carta recomendada por su compatibilidad con el mazo.";
    const replaced =
      partnersBefore === 0
        ? "que no tiene sinergias detectadas con el resto del mazo"
        : `que solo tiene sinergia detectada con ${cardsLabel(partnersBefore)} del mazo, frente a ${partnersAfter} de "${card.name}"`;
    yield {
      intent: "sinergia",
      category: "sinergia",
      priority: "baja",
      title: `Mejora de sinergia: ${card.name}`,
      reason: `${synergyReason} Sustituye a ${copiesLabel(quantity)} de "${outgoing.card.name}", ${replaced}.`,
      remove: { card: outgoing.card, quantity },
      add: { card, quantity },
      leading: {
        key: "synergy_partners",
        label: "Cartas del mazo con sinergia detectada",
        unit: "cartas",
        before: partnersBefore,
        after: partnersAfter,
        delta: partnersAfter - partnersBefore,
        betterWhen: "higher",
      },
    };
  }
}

// ---------------------------------------------------------------------------
// Autocompletado
// ---------------------------------------------------------------------------

function buildAutocompletePlan(ctx: OptimizerContext): DeckAutocompletePlan {
  const missingCards = PRIMER_BLOQUE_DECK_SIZE - totalCopies(ctx.entries);
  const additions: AutocompleteAddition[] = [];
  // Las cartas que un cambio retira no se vuelven a proponer.
  const excludedKeys = new Set(ctx.outgoingKeys);
  const ledger = copiesLedger(ctx.entries);
  let projected: DeckCardEntry[] = [...ctx.entries];
  let measure = measureDeck(projected);
  let remaining = missingCards;

  const capacity = (card: CardDTO) => addableCopies(card, ctx.format, ledger);
  const poolBy = (predicate: (card: CardDTO) => boolean) =>
    ctx.pool.filter(
      (card) => !excludedKeys.has(cardKey(card)) && predicate(card) && capacity(card) > 0,
    );
  const byCost = (a: CardDTO, b: CardDTO) =>
    effectiveCost(a) - effectiveCost(b) || compareByName(a, b);
  const alliesUpTo = (maxCost: number) =>
    sortAllies(poolBy((card) => isAlly(card) && effectiveCost(card) <= maxCost));
  const interactionPool = (kind: InteractionKind) =>
    poolBy(
      (card) => !isGold(card) && (kind === "removal" ? isRemovalCard(card) : isNegateCard(card)),
    ).sort((a, b) => Number(isAlly(a)) - Number(isAlly(b)) || byCost(a, b));
  const interactionCount = (kind: InteractionKind) =>
    kind === "removal" ? measure.removal : measure.negate;

  const add = (
    card: CardDTO,
    quantity: number,
    role: AutocompleteAddition["role"],
    reason: string,
  ): number => {
    const added = Math.min(quantity, remaining, capacity(card));
    if (added <= 0) return 0;
    ledger.set(cardKey(card), (ledger.get(cardKey(card)) ?? 0) + added);
    additions.push({ card, quantity: added, role, reason });
    projected = addCopies(projected, card, added);
    remaining -= added;
    measure = measureDeck(projected);
    return added;
  };

  // 1) Oro Inicial si falta (sin superar el máximo de Oros recomendado).
  if (measure.oroInicial === 0 && measure.goldTotal < GOLD_RANGE.max) {
    const oroInicial = poolBy((card) => isOroInicial(card))[0];
    if (oroInicial) {
      add(
        oroInicial,
        1,
        "oro",
        "El mazo no tiene Oro Inicial: 1 copia empieza en juego antes del robo inicial.",
      );
    }
  }

  // 2) Oros hacia 15, reservando hueco para alcanzar el mínimo de Aliados del formato.
  const golds = poolBy((card) => isHealthyGoldCard(card) && !isOroInicial(card)).sort(
    (a, b) => healthyGoldRank(a) - healthyGoldRank(b) || compareByName(a, b),
  );
  const reservable = Math.min(
    Math.max(0, allyFloor(ctx.format) - measure.allies),
    alliesUpTo(MID_CURVE_MAX_COST).reduce((sum, card) => sum + capacity(card), 0),
  );
  while (measure.goldTotal < AUTOCOMPLETE_GOLD_TARGET && remaining > reservable) {
    const next = golds.find((card) => capacity(card) > 0);
    if (!next) break;
    const before = measure.goldTotal;
    const added = add(
      next,
      Math.min(AUTOCOMPLETE_GOLD_TARGET - before, remaining - reservable),
      "oro",
      `Completa la base de Oros hacia ${AUTOCOMPLETE_GOLD_TARGET} (el mazo lleva ${before}).`,
    );
    if (added === 0) break;
  }

  // 3) Aliados hacia 18 de curva baja/media.
  while (measure.allies < AUTOCOMPLETE_ALLY_TARGET && remaining > 0) {
    const next = alliesUpTo(MID_CURVE_MAX_COST)[0];
    if (!next) break;
    const before = measure.allies;
    const added = add(
      next,
      Math.min(AUTOCOMPLETE_ALLY_TARGET - before, remaining),
      "aliado",
      `Refuerza los Aliados hacia ${AUTOCOMPLETE_ALLY_TARGET} con curva baja/media: fuerza ${next.damage ?? 0} por coste ${next.cost ?? 0}.`,
    );
    if (added === 0) break;
  }

  // 4) Interacción: removal hacia 6 copias y anulaciones hacia 2.
  for (const need of INTERACTION_NEEDS) {
    while (interactionCount(need.kind) < need.target && remaining > 0) {
      const next = interactionPool(need.kind)[0];
      if (!next) break;
      const before = interactionCount(need.kind);
      const what = need.kind === "removal" ? "removal real" : "anulaciones de talismán";
      const added = add(
        next,
        Math.min(need.target - before, remaining),
        "interaccion",
        `Añade ${what} hasta ${need.target} copias (el mazo lleva ${before}).`,
      );
      if (added === 0) break;
    }
  }

  // 5) Soporte y sinergia según el motor de recomendación (sin alterar la base de Oros).
  for (const recommendation of getRecommendations(ctx)) {
    if (remaining <= 0) break;
    const key = cardKey(recommendation.card);
    const card = poolBy((candidate) => cardKey(candidate) === key && !isGold(candidate))[0];
    if (!card) continue;
    const reason = recommendation.reasons[0] ?? "Carta compatible con la raza y el plan del mazo.";
    add(card, remaining, isAlly(card) ? "aliado" : "soporte", `Soporte con sinergia: ${reason}`);
  }

  // 6) Relleno final: Aliados de curva baja, curva media, soporte y por último Aliados caros.
  const fills: Array<{ cards: CardDTO[]; reason: string }> = [
    {
      cards: alliesUpTo(CHEAP_CARD_MAX_COST),
      reason: "Rellena con Aliados de curva baja para tener jugadas en los primeros turnos.",
    },
    {
      cards: alliesUpTo(MID_CURVE_MAX_COST),
      reason: "Rellena con Aliados de curva media sin subir el coste medio.",
    },
    {
      cards: sortSupport(poolBy((card) => !isAlly(card) && !isGold(card))),
      reason: "Soporte legal para completar el mazo.",
    },
    {
      cards: alliesUpTo(Number.POSITIVE_INFINITY),
      reason: "Aliado legal para completar el mazo.",
    },
  ];
  for (const { cards, reason } of fills) {
    for (const card of cards) {
      if (remaining <= 0) break;
      add(card, remaining, isAlly(card) ? "aliado" : "soporte", reason);
    }
  }

  const comparison = compareDecksAnalytics({
    a: { entries: ctx.entries, format: ctx.format, name: "Mazo actual" },
    b: { entries: projected, format: ctx.format, name: "Mazo autocompletado" },
    includeSimulation: false,
  });

  return {
    missingCards,
    additions,
    projectedImpacts: buildImpacts(comparison.deltas, null, null, []),
  };
}

// ---------------------------------------------------------------------------
// Resumen
// ---------------------------------------------------------------------------

function buildSummary(params: {
  deckCardCount: number;
  format: DeckFormatMode;
  raceName: string | null;
  editionSlug: PrimerBloqueEditionSlug | null;
  swaps: SmartSwapSuggestion[];
  autocomplete: DeckAutocompletePlan | null;
  unresolvedIllegal: number;
}): string {
  const { deckCardCount, format, raceName, editionSlug, swaps, autocomplete, unresolvedIllegal } = params;
  const identity = raceName
    ? `raza ${raceName}${editionSlug ? ` · ${EDITION_LABEL[editionSlug]}` : ""}`
    : "sin raza detectada";
  const parts = [
    `Mazo de ${deckCardCount}/${PRIMER_BLOQUE_DECK_SIZE} cartas en ${formatLabel(format)} (${identity}).`,
  ];

  if (swaps.length === 0) {
    parts.push("No hay cambios sugeridos con el catálogo de candidatos disponible.");
  } else {
    const count = (priority: SwapPriority) => swaps.filter((swap) => swap.priority === priority).length;
    parts.push(
      `${swaps.length} ${swaps.length === 1 ? "cambio sugerido" : "cambios sugeridos"}: ${count("alta")} de prioridad alta, ${count("media")} media y ${count("baja")} baja.`,
    );
  }

  if (unresolvedIllegal > 0) {
    parts.push(
      `${unresolvedIllegal} ${unresolvedIllegal === 1 ? "carta ilegal no tiene" : "cartas ilegales no tienen"} reemplazo legal en el catálogo de candidatos.`,
    );
  }

  if (autocomplete) {
    const proposed = autocomplete.additions.reduce((sum, addition) => sum + addition.quantity, 0);
    parts.push(
      proposed === autocomplete.missingCards
        ? `Autocompletado: ${proposed} cartas propuestas para llegar a ${PRIMER_BLOQUE_DECK_SIZE}.`
        : `Autocompletado: solo ${proposed} de ${autocomplete.missingCards} cartas pudieron proponerse con el catálogo disponible.`,
    );
  }

  return parts.join(" ");
}

// ---------------------------------------------------------------------------
// Punto de entrada
// ---------------------------------------------------------------------------

/**
 * Optimiza un mazo: sugiere hasta `maxSwaps` intercambios únicos (sin repetir carta saliente ni
 * entrante) con sus impactos reales, y autocompleta a 50 cartas cuando el mazo está incompleto.
 */
export function optimizeDeck({
  entries,
  format,
  candidates,
  maxSwaps = 6,
}: OptimizeDeckParams): DeckOptimizationResult {
  const swapLimit = Number.isFinite(maxSwaps) ? Math.max(0, Math.floor(maxSwaps)) : 0;
  const activeEntries = entries.filter((entry) => entry.quantity > 0);
  const deckCardCount = totalCopies(activeEntries);

  const base = analyzeDeckAnalytics({ entries: activeEntries, format, includeSimulation: false });
  const validation = validatePrimerBloqueDeck(activeEntries, format);
  const { raceSlug, raceName, editionSlug } = detectDeckPrimaryRaceAndEdition(activeEntries);
  const ctx = createContext({
    entries: activeEntries,
    format,
    raceSlug,
    editionSlug,
    base,
    validation,
    candidates,
  });

  const swaps: SmartSwapSuggestion[] = [];
  if (swapLimit > 0 && activeEntries.length > 0) {
    const generators: Array<(context: OptimizerContext) => Generator<SwapDraft>> = [
      legalitySwaps,
      deadGoldSwaps,
      goldBaseSwaps,
      curveSwaps,
      interactionSwaps,
      synergySwaps,
    ];
    for (const generate of generators) {
      for (const draft of generate(ctx)) {
        swaps.push(finalizeSwap(ctx, draft));
        if (swaps.length >= swapLimit) break;
      }
      if (swaps.length >= swapLimit) break;
    }
  }

  const autocomplete =
    deckCardCount > 0 && deckCardCount < PRIMER_BLOQUE_DECK_SIZE ? buildAutocompletePlan(ctx) : null;

  return {
    format,
    deckCardCount,
    targetDeckSize: PRIMER_BLOQUE_DECK_SIZE,
    detectedRaceSlug: raceSlug,
    detectedEditionSlug: editionSlug,
    summary: buildSummary({
      deckCardCount,
      format,
      raceName,
      editionSlug,
      swaps,
      autocomplete,
      unresolvedIllegal: ctx.unresolvedIllegal,
    }),
    swaps,
    autocomplete,
  };
}
