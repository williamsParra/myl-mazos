/**
 * Tipos cliente del nuevo módulo de Analítica de Mazos (espejo de server/src/domain/analytics/types.ts).
 */
import type { CardDTO, DeckFormatMode, SynergyCategory } from "./myl";

export type DeckCardType = "aliado" | "talisman" | "arma" | "totem" | "oro";
export type MulliganPolicy = "none" | "basic";

export interface AnalyticsOptions {
  onThePlay: boolean;
  handSize: number;
  maxHandSize: number;
  maxTurns: number;
  simulations: number;
  seed: number;
  mulliganPolicy: MulliganPolicy;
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

export interface CardRef {
  cardId: number;
  name: string;
  quantity: number;
  typeSlug: string;
  cost: number | null;
}

export interface MetricCount {
  key: string;
  label: string;
  description: string;
  copies: number;
  uniqueCards: number;
  pctOfDeck: number;
  pInOpeningHand: number;
  cards: CardRef[];
}

export interface ProbabilityPoint {
  turn: number;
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

export type InteractionSpeed = "vigilia" | "respuesta" | "estatica";

export interface InteractionMetric extends MetricCount {
  byTargetType: Partial<Record<DeckCardType | "cualquiera", number>>;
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
  deadAbilityGolds: CardRef[];
}

export interface CompositionReport {
  totalCards: number;
  libraryCards: number;
  byType: MetricCount[];
  gold: GoldBreakdown;
  interaction: Record<InteractionKey, InteractionMetric>;
  advantage: Record<AdvantageKey, MetricCount>;
  proactive: Record<ProactiveKey, MetricCount>;
  totalRemovalCopies: number;
  interactionPer10Cards: number;
  responseShare: number;
  unclassified: CardRef[];
}

export interface CostCurveRow {
  cost: number;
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
  maxGoldIfPerfect: number;
  expectedGoldInPlay: number;
  pAtLeastGold: Array<{ gold: number; probability: number }>;
}

export interface OnCurveRow {
  card: CardRef;
  earliestTurn: number;
  pOnCurve: number;
  pOnCurvePlus2: number;
  pCastOnCurveWithCard: number;
}

export interface OpeningHandGold {
  distribution: Array<{ gold: number; probability: number }>;
  pScrew: number;
  pIdeal: number;
  pFlood: number;
}

export interface EconomyReport {
  goldCopiesInLibrary: number;
  goldRatio: number;
  averageCostNonGold: number;
  medianCostNonGold: number;
  totalCostNonGold: number;
  costCurve: CostCurveRow[];
  openingHand: OpeningHandGold;
  goldByTurn: GoldByTurnRow[];
  onCurve: OnCurveRow[];
  highRiskCards: CardRef[];
}

export interface CombatReport {
  allyCopies: number;
  averageStrength: number;
  medianStrength: number;
  totalStrength: number;
  strengthPerGold: number;
  strengthDistribution: Array<{ strength: number; label: string; copies: number }>;
  hasteAllies: MetricCount;
  unblockableAllies: MetricCount;
  cheapAllies: MetricCount;
  weapons: MetricCount;
  pPlayableAllyByTurn: ProbabilityPoint[];
}

export interface CardPlayRate {
  card: CardRef;
  playedRate: number;
  averageTurnPlayed: number | null;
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
  cumulativeDamageByTurn: TurnSeriesRow[];
  turnsToWin: DistributionStats | null;
  pWinByTurn: ProbabilityPoint[];
  mulliganRate: number;
  goldScrewRate: number;
  goldFloodRate: number;
  unspentGoldByTurn: TurnSeriesRow[];
  deadCardsInHandByTurn: TurnSeriesRow[];
  firstAllyTurn: DistributionStats | null;
  consistencyRate: number;
  cardPlayRates: CardPlayRate[];
}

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

export interface SmartSwapSuggestion {
  id: string;
  category: SwapCategory;
  priority: "alta" | "media" | "baja";
  title: string;
  reason: string;
  remove: { card: CardDTO; quantity: number };
  add: { card: CardDTO; quantity: number };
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
  detectedEditionSlug: string | null;
  summary: string;
  swaps: SmartSwapSuggestion[];
  autocomplete: DeckAutocompletePlan | null;
}

export type DeckNodeTier = "core" | "support" | "flex" | "basic_gold";

export interface DeckGraphRemovalImpact {
  brokenSynergies: number;
  orphanedCardIds: number[];
  affectedEngines: number;
}

export interface DeckGraphNode {
  card: CardDTO;
  quantity: number;
  tier: DeckNodeTier;
  degree: number;
  weightedDegree: number;
  centralityScore: number;
  engineRoles: string[];
  clusterId: number | null;
  removalImpact: DeckGraphRemovalImpact;
}

export interface DeckGraphEdge {
  id: string;
  sourceId: number;
  targetId: number;
  category: SynergyCategory;
  score: number;
  explanation: string;
}

export interface DeckGraphCluster {
  id: number;
  label: string;
  nodeIds: number[];
  totalEdges: number;
}

export interface DeckGraphSummary {
  totalNodes: number;
  activeNodes: number;
  totalEdges: number;
  coreCount: number;
  supportCount: number;
  flexCount: number;
  basicGoldCount: number;
  density: number;
  mostCriticalCardId: number | null;
}

export interface DeckGraphResult {
  format: DeckFormatMode;
  nodes: DeckGraphNode[];
  edges: DeckGraphEdge[];
  clusters: DeckGraphCluster[];
  summary: DeckGraphSummary;
}
