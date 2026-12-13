/**
 * Contrato del módulo de Analítica de Mazos (reemplaza al antiguo "Analizador Táctico").
 *
 * Principios:
 *  - Ningún score inventado: todo número es un conteo, una probabilidad exacta
 *    (hipergeométrica) o una estadística de simulación Monte Carlo reproducible (seed).
 *  - Toda métrica que agrupa cartas expone las cartas concretas (CardRef[]) para auditarla.
 *  - Los umbrales de referencia viven en un único archivo (benchmarks.ts) y se devuelven
 *    junto al resultado para que la UI pueda mostrarlos.
 */
import type { CardTypeScope, DeckFormatMode } from "../../types/domain.js";

// ---------------------------------------------------------------------------
// Opciones
// ---------------------------------------------------------------------------

export type MulliganPolicy = "none" | "basic";

export interface AnalyticsOptions {
  /** true = el jugador empieza (no roba en su primer turno). Default true. */
  onThePlay: boolean;
  /** Tamaño de mano inicial. Default 8. */
  handSize: number;
  /** Máximo de cartas en mano al final del turno. Default 8. */
  maxHandSize: number;
  /** Turnos a modelar en probabilidades y simulación. Default 10. */
  maxTurns: number;
  /** Partidas Monte Carlo. Default 5000. Máx 20000. */
  simulations: number;
  /** Semilla del RNG para reproducibilidad. Default 1337. */
  seed: number;
  /** "basic": mulligan si la mano tiene 0-1 oros o >= 6 oros (8→7→6 como mínimo). */
  mulliganPolicy: MulliganPolicy;
  /** Cartas del castillo rival a botar para considerar "partida ganada" en goldfish. Default 41 (50 - 8 mano - 1 oro inicial). */
  opponentCastleSize: number;
}

export const DEFAULT_ANALYTICS_OPTIONS: AnalyticsOptions = {
  onThePlay: true,
  handSize: 8,
  maxHandSize: 8,
  maxTurns: 10,
  simulations: 5000,
  seed: 1337,
  mulliganPolicy: "basic",
  opponentCastleSize: 41,
};

// ---------------------------------------------------------------------------
// Primitivas compartidas
// ---------------------------------------------------------------------------

export type DeckCardType = Exclude<CardTypeScope, "any">;

export interface CardRef {
  cardId: number;
  name: string;
  quantity: number;
  typeSlug: string;
  cost: number | null;
}

/** Conteo de una categoría con sus cartas. `copies` cuenta copias; `uniqueCards` cartas distintas. */
export interface MetricCount {
  key: string;
  label: string;
  description: string;
  copies: number;
  uniqueCards: number;
  /** copies / totalCards * 100, redondeado a 1 decimal. */
  pctOfDeck: number;
  /** P(ver >= 1 copia en la mano inicial) en [0,1]. */
  pInOpeningHand: number;
  cards: CardRef[];
}

export interface ProbabilityPoint {
  turn: number;
  /** Cartas vistas al inicio de la fase de vigilia de ese turno. */
  cardsSeen: number;
  probability: number;
}

export interface DistributionStats {
  mean: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
}

// ---------------------------------------------------------------------------
// 1. Composición e interacción
// ---------------------------------------------------------------------------

export type InteractionSpeed = "vigilia" | "respuesta" | "estatica";

export interface InteractionMetric extends MetricCount {
  /** Copias que afectan a cada tipo de carta objetivo. */
  byTargetType: Partial<Record<DeckCardType | "cualquiera", number>>;
  /** Copias según cuándo se puede usar el efecto. "respuesta" = Guerra de Talismanes / en respuesta. */
  bySpeed: Partial<Record<InteractionSpeed, number>>;
}

export type InteractionKey =
  | "destroy_opponent"
  | "exile_opponent"
  | "shuffle_or_bounce_opponent"
  | "negate_talisman"
  | "cancel_attack_or_ability"
  | "debuff_opponent"
  | "board_wipe"
  | "mill_opponent"
  | "discard_opponent";

export type AdvantageKey =
  | "draw"
  | "tutor"
  | "graveyard_recursion"
  | "recycle_deck"
  | "gold_ramp";

export type ProactiveKey =
  | "haste"
  | "unblockable"
  | "buff"
  | "protection"
  | "prevent_damage";

export interface GoldBreakdown {
  total: number;
  oroInicial: number;
  basic: number;
  withAbility: number;
  /** Oros con habilidad cuyo efecto depende de algo que el mazo no tiene (p. ej. Herrero sin armas). */
  deadAbilityGolds: CardRef[];
}

export interface CompositionReport {
  totalCards: number;
  /** Cartas en el mazo barajado (total - oros iniciales). */
  libraryCards: number;
  byType: MetricCount[];
  gold: GoldBreakdown;
  interaction: Record<InteractionKey, InteractionMetric>;
  advantage: Record<AdvantageKey, MetricCount>;
  proactive: Record<ProactiveKey, MetricCount>;
  /** Copias únicas que eliminan una carta rival de juego (destroy ∪ exile ∪ shuffle/bounce), sin doble conteo. */
  totalRemovalCopies: number;
  /** Copias de interacción (removal ∪ negate ∪ cancel) por cada 10 cartas del mazo. */
  interactionPer10Cards: number;
  /** Fracción de la interacción usable en respuesta [0,1]. */
  responseShare: number;
  /** Cartas sin rol detectado (para auditoría de la clasificación). */
  unclassified: CardRef[];
}

// ---------------------------------------------------------------------------
// 2. Economía de oro y curva
// ---------------------------------------------------------------------------

export interface CostCurveRow {
  cost: number; // 0..6 (6 = 6+)
  label: string;
  aliado: number;
  talisman: number;
  arma: number;
  totem: number;
  total: number;
}

export interface GoldByTurnRow {
  turn: number;
  cardsSeen: number;
  /** Oro máximo teórico ese turno: oros iniciales + min(turn, oros vistos). */
  maxGoldIfPerfect: number;
  /** Valor esperado de oros en juego asumiendo 1 oro por turno si hay en mano. */
  expectedGoldInPlay: number;
  /** P(tener >= g oros en juego) para g = 1..maxGoldIfPerfect. */
  pAtLeastGold: Array<{ gold: number; probability: number }>;
}

export interface OnCurveRow {
  card: CardRef;
  /** Turno más temprano en que el oro alcanza su coste (coste - oros iniciales, mínimo 1). */
  earliestTurn: number;
  /** P(tener oro suficiente en earliestTurn). */
  pOnCurve: number;
  /** P(tener oro suficiente en earliestTurn + 2). */
  pOnCurvePlus2: number;
  /** P(tener oro suficiente Y la carta en mano en earliestTurn). */
  pCastOnCurveWithCard: number;
}

export interface OpeningHandGold {
  /** Distribución exacta de oros en la mano inicial: gold → probabilidad. */
  distribution: Array<{ gold: number; probability: number }>;
  pScrew: number; // <= 1 oro
  pIdeal: number; // 2..4 oros
  pFlood: number; // >= 5 oros
}

export interface EconomyReport {
  goldCopiesInLibrary: number;
  goldRatio: number; // oros en biblioteca / cartas en biblioteca
  averageCostNonGold: number;
  medianCostNonGold: number;
  /** Oro total necesario para jugar todas las cartas no-oro. */
  totalCostNonGold: number;
  costCurve: CostCurveRow[];
  openingHand: OpeningHandGold;
  goldByTurn: GoldByTurnRow[];
  onCurve: OnCurveRow[];
  /** Cartas cuyo pOnCurve < benchmark (alto riesgo de quedar muertas en mano). */
  highRiskCards: CardRef[];
}

// ---------------------------------------------------------------------------
// 3. Combate
// ---------------------------------------------------------------------------

export interface CombatReport {
  allyCopies: number;
  averageStrength: number;
  medianStrength: number;
  totalStrength: number;
  /** Media de (fuerza / max(coste,1)) por copia de aliado. */
  strengthPerGold: number;
  strengthDistribution: Array<{ strength: number; label: string; copies: number }>;
  hasteAllies: MetricCount;
  unblockableAllies: MetricCount;
  cheapAllies: MetricCount; // coste <= 2
  weapons: MetricCount;
  /** P(tener >= 1 aliado jugable en turno t) por turno (aliado en mano y coste <= oro). */
  pPlayableAllyByTurn: ProbabilityPoint[];
}

// ---------------------------------------------------------------------------
// 4. Simulación goldfish (sin oponente)
// ---------------------------------------------------------------------------

export interface CardPlayRate {
  card: CardRef;
  /** Fracción de partidas en que se jugó al menos una copia antes del turno maxTurns. */
  playedRate: number;
  /** Turno medio en que se jugó la primera copia (solo partidas donde se jugó). */
  averageTurnPlayed: number | null;
  /** Promedio de turnos que una copia pasó en mano sin poder pagarse. */
  averageTurnsStuckInHand: number;
}

export interface TurnSeriesRow {
  turn: number;
  stats: DistributionStats;
}

export interface SimulationReport {
  games: number;
  seed: number;
  assumptions: string[];
  /** Daño acumulado (cartas botadas al rival) al final de cada turno. */
  cumulativeDamageByTurn: TurnSeriesRow[];
  /** Turno en que se alcanza opponentCastleSize. null si no se alcanzó en maxTurns. */
  turnsToWin: DistributionStats | null;
  pWinByTurn: ProbabilityPoint[];
  mulliganRate: number;
  /** Fracción de partidas con < 3 oros en juego en el turno 4. */
  goldScrewRate: number;
  /** Fracción de partidas con >= 3 oros sin jugar en mano en el turno 5. */
  goldFloodRate: number;
  /** Oro sin gastar al final de la vigilia por turno. */
  unspentGoldByTurn: TurnSeriesRow[];
  /** Cartas no-oro en mano que no se pueden pagar, por turno. */
  deadCardsInHandByTurn: TurnSeriesRow[];
  firstAllyTurn: DistributionStats | null;
  /** % de partidas con aliado jugado en turno <= 2 y >= 3 oros en juego en turno 4. */
  consistencyRate: number;
  cardPlayRates: CardPlayRate[];
}

// ---------------------------------------------------------------------------
// 5. Diagnóstico y checklist de balance
// ---------------------------------------------------------------------------

export type DiagnosticSeverity = "critical" | "warning" | "info" | "good";

export type DiagnosticCategory =
  | "estructura"
  | "economia"
  | "interaccion"
  | "combate"
  | "consistencia"
  | "cartas";

export interface DiagnosticItem {
  id: string;
  severity: DiagnosticSeverity;
  category: DiagnosticCategory;
  title: string;
  detail: string;
  /** Regla del juego o razonamiento matemático que justifica el diagnóstico. */
  rule: string;
  metric?: { value: number; benchmark: string; unit: string };
  cards: CardRef[];
}

export type ChecklistStatus = "pass" | "warn" | "fail";

export interface BalanceChecklistItem {
  id: string;
  label: string;
  value: number;
  unit: string;
  target: { min?: number; max?: number };
  status: ChecklistStatus;
  explanation: string;
}

export interface BalanceSummary {
  passed: number;
  warned: number;
  failed: number;
  items: BalanceChecklistItem[];
}

// ---------------------------------------------------------------------------
// Reporte completo
// ---------------------------------------------------------------------------

export interface DeckIdentity {
  name: string | null;
  format: DeckFormatMode;
  totalCards: number;
  isComplete: boolean;
  primaryRace: string | null;
  editions: string[];
}

export interface DeckAnalyticsReport {
  version: 1;
  generatedAt: string;
  options: AnalyticsOptions;
  deck: DeckIdentity;
  composition: CompositionReport;
  economy: EconomyReport;
  combat: CombatReport;
  simulation: SimulationReport | null;
  diagnostics: DiagnosticItem[];
  balance: BalanceSummary;
}

// ---------------------------------------------------------------------------
// Comparación A/B
// ---------------------------------------------------------------------------

export type BetterWhen = "higher" | "lower" | "neutral";

export interface ComparisonDelta {
  key: string;
  label: string;
  group: DiagnosticCategory;
  unit: string;
  a: number;
  b: number;
  delta: number;
  betterWhen: BetterWhen;
}

export interface CardListDiff {
  onlyInA: CardRef[];
  onlyInB: CardRef[];
  quantityChanged: Array<{ card: CardRef; quantityA: number; quantityB: number }>;
}

export interface DeckComparisonReport {
  a: DeckAnalyticsReport;
  b: DeckAnalyticsReport;
  cardDiff: CardListDiff;
  deltas: ComparisonDelta[];
}
