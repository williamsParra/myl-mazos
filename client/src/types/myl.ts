export type BanStatus = "legal" | "banned" | "limited-1" | "limited-2" | "special-6";

export type DeckFormatMode = "racial-edicion" | "racial-libre" | "libre";

export interface EditionDTO {
  id: number;
  slug: string;
  title: string;
  imageUrl: string | null;
  releaseDate: string | null;
  syncedAt: string;
  cardCount: number;
}

export interface LookupItem {
  id: number;
  slug: string;
  name: string;
  cardCount?: number;
}

export interface BanlistMetaDTO {
  updatedAt: string;
  sourceUrl: string;
  bannedCount: number;
  limited1Count: number;
  limited2Count: number;
}

export type FunctionalRole =
  | "evasion_unblockable"
  | "haste_aggro"
  | "destroy"
  | "exile"
  | "bounce_shuffle"
  | "draw"
  | "tutor"
  | "gold_ramp"
  | "buff"
  | "debuff"
  | "negate_cancel"
  | "graveyard_recursion"
  | "recycle_deck"
  | "mill_opponent"
  | "self_mill_discard"
  | "sacrifice_outlet"
  | "leave_trigger"
  | "protection";

export type CardTypeScope = "aliado" | "talisman" | "arma" | "totem" | "oro" | "any";

export type LeaveEventType = "destroy" | "shuffle" | "exile" | "bounce" | "leave_any";

export interface TargetScope {
  cardTypes: CardTypeScope[];
  races: string[];
  subtypes: string[];
  minCost: number | null;
  maxCost: number | null;
  requiredNameToken?: string | null;
}

export interface DeckRestrictions {
  requiredRaces: string[];
  requiredSubtypes: string[];
  requiresCardTypes: CardTypeScope[];
  requiredNameToken?: string | null;
}

export interface RampEffectSpec {
  amount: number;
  kind: "generate_gold" | "put_gold_in_play" | "reduce_cost" | "play_free" | "untap_gold";
  scope: TargetScope;
}

export interface SacrificeOutletSpec {
  action: "destroy" | "exile" | "bounce" | "shuffle";
  targetType: CardTypeScope;
  targetRaces: string[];
  fromGraveyard: boolean;
  maxStrength?: number | null;
}

export interface RecursionOrTutorSpec {
  kind: "reanimate" | "tutor_to_hand" | "play_from_deck" | "bounce_own";
  fromZone: "cementerio" | "mazo_castillo" | "juego";
  scope: TargetScope;
}

export type TriggerType =
  | "on_enter"
  | "on_leave_or_destroy"
  | "on_attack"
  | "on_block_or_damage"
  | "vigilia_activated"
  | "response_war"
  | "final_phase"
  | "from_graveyard"
  | "static_aura";

export type ActivationCostType =
  | "sac_ally_own"
  | "exile_ally_own"
  | "bounce_ally_own"
  | "pay_gold"
  | "discard_hand"
  | "exile_graveyard"
  | "self_mill"
  | "exile_self"
  | "shuffle_self"
  | "require_tribal_only";

export type KeywordTag =
  | "imbloqueable"
  | "furia"
  | "indestructible"
  | "indesterrable"
  | "inafectable"
  | "unico"
  | "oro_inicial"
  | "exhumar_cementerio";

export type ZoneTag =
  | "mano"
  | "cementerio"
  | "mazo_castillo"
  | "destierro"
  | "reserva_oros"
  | "linea_ataque"
  | "linea_defensa";

export type SynergySignal =
  | "leave_or_death_value"
  | "sac_ally_outlet"
  | "graveyard_fuel"
  | "graveyard_payoff"
  | "gold_ramp"
  | "high_cost_finisher"
  | "etb_value"
  | "bounce_or_reanimate_ally"
  | "tribal_board"
  | "tribal_payoff"
  | "card_draw_engine"
  | "hand_discard_cost"
  | "combat_evasion_or_haste"
  | "combat_buff_or_attack_trigger"
  | "weapon_synergy"
  | "totem_synergy"
  | "gold_synergy";

export type AbilityTiming =
  | "static"
  | "on_enter"
  | "on_attack"
  | "on_damage"
  | "on_leave_destroy"
  | "on_leave_shuffle"
  | "on_leave_exile"
  | "on_leave_any"
  | "on_discard"
  | "vigilia_activated"
  | "war_response"
  | "final_phase"
  | "from_graveyard";

export interface AbilityCondition {
  onlyRace?: string | null;
  minAlliesOfRace?: { race: string; count: number } | null;
  minCardsOfType?: { type: CardTypeScope; count: number } | null;
  requiresSubtype?: string | null;
  requiresNameToken?: string | null;
  opponentMinAllies?: number | null;
}

export type AtomicCostKind =
  | "pay_gold"
  | "exile_self"
  | "destroy_self"
  | "shuffle_self"
  | "destroy_own"
  | "exile_own"
  | "shuffle_own"
  | "bounce_own"
  | "discard_hand"
  | "self_mill"
  | "exile_own_graveyard"
  | "recycle_own_graveyard";

export interface AtomicAbilityCost {
  kind: AtomicCostKind;
  target?: TargetScope | null;
  amount?: number | null;
}

export type AtomicEffectAction =
  | "destroy"
  | "exile"
  | "shuffle"
  | "bounce"
  | "negate"
  | "cancel_ability"
  | "draw"
  | "tutor_to_hand"
  | "play_from_deck"
  | "play_from_graveyard"
  | "return_from_graveyard_to_hand"
  | "recycle_gy_to_deck"
  | "generate_gold"
  | "put_gold_in_play"
  | "reduce_cost"
  | "untap_gold"
  | "buff_strength"
  | "debuff_strength"
  | "grant_unblockable"
  | "grant_haste"
  | "grant_protection"
  | "prevent_damage"
  | "prevent_leave"
  | "mill_opponent"
  | "discard_opponent"
  | "self_mill";

export type EffectScaleMode =
  | "per_copy_in_play"
  | "per_ally_race"
  | "per_ally_attacking"
  | "per_discarded_cost"
  | "per_gold";

export interface AtomicAbilityEffect {
  action: AtomicEffectAction;
  owner: "opponent" | "own" | "self" | "all";
  target?: TargetScope | null;
  entersAttacking?: boolean;
  costRelative?: "cost+1" | "cost-1" | "lte_cost" | null;
  amount?: number | null;
  scalesWith?: EffectScaleMode | null;
}

export type SideEffectKind =
  | "forced_exile_end_turn"
  | "forced_destroy_end_turn"
  | "forced_shuffle_end_turn"
  | "destroy_if_silenced";

export interface AtomicSideEffect {
  kind: SideEffectKind;
  appliesTo: "self" | "affected_target";
}

export interface AtomicAbility {
  timing: AbilityTiming;
  condition?: AbilityCondition;
  costs: AtomicAbilityCost[];
  effects: AtomicAbilityEffect[];
  sideEffects: AtomicSideEffect[];
}

export interface CardSemantics {
  schemaVersion?: number;
  source?: "llm" | "deterministic";
  roles: FunctionalRole[];
  triggers: TriggerType[];
  activationCosts: ActivationCostType[];
  keywords: KeywordTag[];
  zones: ZoneTag[];
  produces: SynergySignal[];
  consumes: SynergySignal[];
  referencedSubtypes: string[];
  restrictions?: DeckRestrictions;
  rampSpecs?: RampEffectSpec[];
  sacrificeOutlets?: SacrificeOutletSpec[];
  leaveTriggerEvents?: LeaveEventType[];
  recursionSpecs?: RecursionOrTutorSpec[];
  abilities?: AtomicAbility[];
  grantsUnblockable?: boolean;
  selfExileCost?: boolean;
  summary: string;
}

export interface CardDTO {
  id: number;
  edid: string;
  slug: string;
  name: string;
  normalizedName: string;
  editionId: number;
  editionSlug: string;
  editionTitle: string;
  typeId: number;
  typeSlug: string;
  typeName: string;
  raceId: number;
  raceSlug: string;
  raceName: string;
  rarityId: number;
  raritySlug: string;
  rarityName: string;
  cost: number | null;
  damage: number | null;
  ability: string;
  flavour: string;
  keywordsMask: number;
  isUnique: boolean;
  isBasicGold: boolean;
  isRework: boolean;
  isOroInicial: boolean;
  banStatus: BanStatus;
  banLimit: number | null;
  subtypes: string;
  sourceTag: string;
  printings: string[];
  maxCopies: number;
  imageUrl: string;
  powerScore?: number;
  semantics?: CardSemantics;
}

export interface CardVariantDTO {
  id: number;
  cardId: number;
  variantKey: string;
  source: string;
  printingLabel: string;
  imageUrl: string;
  isRework: boolean;
  cost: number | null;
  damage: number | null;
  ability: string;
  isDefault: boolean;
}

export interface CardVariantsResponse {
  cardId: number;
  variants: CardVariantDTO[];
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

export type PowerTier = "S" | "A" | "B" | "C" | "D";

export interface CardPowerBreakdown {
  cardId: number;
  editionSlug: string;
  typeSlug: string;
  raceSlug: string | null;
  tier: PowerTier;
  finalScore: number;
  rawScore: number;
  isNeutralBasicGold: boolean;
  baseline: {
    medianAllyEfficiency: number;
    medianNonGoldCost: number;
  };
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

export interface DeckCardEntry {
  card: CardDTO;
  quantity: number;
  variantId?: number | null;
}

export type CardCondition = "NM" | "LP" | "MP" | "HP";

export interface InventoryItemDTO {
  cardId: number;
  card: CardDTO;
  ownedQty: number;
  forSaleQty: number;
  unitPriceClp: number | null;
  condition: CardCondition;
  note: string;
  variantId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface InventorySummaryDTO {
  distinctCards: number;
  totalOwnedCopies: number;
  distinctForSaleCards: number;
  totalForSaleCopies: number;
  totalForSaleValueClp: number;
}

export interface InventoryListResponse {
  summary: InventorySummaryDTO;
  items: InventoryItemDTO[];
}

export interface InventoryMutationResponse {
  item: InventoryItemDTO | null;
  summary: InventorySummaryDTO;
}

export interface DeckCoverageItemDTO {
  card: CardDTO;
  requiredQty: number;
  ownedQty: number;
  missingQty: number;
}

export interface DeckCoverageResult {
  totalRequired: number;
  totalOwned: number;
  totalMissing: number;
  coveragePct: number;
  missingItems: DeckCoverageItemDTO[];
  missingText: string;
}

export interface ForSaleExportResponse {
  text: string;
  totalForSaleCopies: number;
  totalEstimatedClp: number;
}

export interface DeckSummaryDTO {
  id: string;
  name: string;
  description: string;
  format: string;
  totalCards: number;
  createdAt: string;
  updatedAt: string;
}

export type ValidationSeverity = "error" | "warning";

export interface DeckValidationIssue {
  code:
    | "DECK_SIZE_MISMATCH"
    | "COPY_LIMIT_EXCEEDED"
    | "BANNED_CARD"
    | "MIN_ALLIES_NOT_MET"
    | "MIXED_ALLY_RACES"
    | "SUPPORT_EDITION_MISMATCH"
    | "INVALID_QUANTITY"
    | "MISSING_GOLD"
    | "HIGH_GOLD_RATIO"
    | "LOW_GOLD_RATIO";
  severity: ValidationSeverity;
  message: string;
  cardName?: string;
  currentCount?: number;
  maxAllowed?: number;
}

export interface DeckValidationResult {
  isValid: boolean;
  format: DeckFormatMode;
  totalCards: number;
  requiredCards: number;
  allyCount: number;
  detectedRaces: string[];
  detectedEditionSlug?: string | null;
  issues: DeckValidationIssue[];
}

export interface CostBucket {
  cost: number;
  label: string;
  count: number;
}

export interface CategoryBucket {
  slug: string;
  name: string;
  count: number;
  percentage: number;
}

export interface DeckStatsResult {
  totalCards: number;
  uniqueCards: number;
  goldCount: number;
  basicGoldCount: number;
  abilityGoldCount: number;
  nonGoldCount: number;
  averageCost: number;
  averageAllyDamage: number;
  costCurve: CostBucket[];
  byType: CategoryBucket[];
  byRace: CategoryBucket[];
  byEdition: CategoryBucket[];
}

export interface DeckSnapshotCardEntry {
  cardId: number;
  quantity: number;
  variantId?: number | null;
  cardName: string;
  typeSlug: string;
  cost: number | null;
}

export interface DeckSnapshotDTO {
  id: string;
  deckId: string;
  label: string;
  notes: string;
  format: DeckFormatMode;
  totalCards: number;
  cards: DeckSnapshotCardEntry[];
  createdAt: string;
}

export interface DeckSnapshotRestoreResponse {
  snapshot: DeckSnapshotDTO;
  cards: DeckCardEntry[];
  missingCardIds: number[];
}

export interface DeckDetailDTO extends DeckSummaryDTO {
  cards: DeckCardEntry[];
  maybeboard?: DeckCardEntry[];
  validation: DeckValidationResult;
  stats: DeckStatsResult;
}

export interface CatalogMetaResponse {
  editions: EditionDTO[];
  types: LookupItem[];
  races: LookupItem[];
  rarities: LookupItem[];
  subtypes: string[];
  banlistMeta: BanlistMetaDTO | null;
}

export interface CardsPageResponse {
  items: CardDTO[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface SyncReport {
  editions: Array<{
    slug: string;
    editionId: number;
    title: string;
    cardsSynced: number;
    skippedCards: number;
    source: "remote" | "snapshot" | "embedded";
  }>;
  totalCardsSynced: number;
  banlist: {
    updatedAt: string;
    sourceUrl: string;
    source: string;
    rulesCount: number;
  };
  syncedAt: string;
}

export interface ImportTextResult {
  matched: DeckCardEntry[];
  unmatched: Array<{ lineNumber: number; rawLine: string; reason: string }>;
}

export interface FunctionalRoleCardRef {
  cardId: number;
  name: string;
  quantity: number;
  typeName: string;
  cost: number | null;
}

export interface FunctionalRoleBreakdown {
  role: FunctionalRole;
  label: string;
  category: "presion" | "control" | "motor";
  copies: number;
  uniqueCards: number;
  percentage: number;
  cards: FunctionalRoleCardRef[];
}

export interface OffensiveMetricsSummary {
  totalAllyStrength: number;
  unblockableStrength: number;
  unblockableAllies: number;
  unblockableEnablers: number;
  hasteStrength: number;
  hasteAllies: number;
  buffCopies: number;
  directMillCopies: number;
  realOpponentRemovalCopies: number;
  realOpponentDestroyCopies: number;
  realOpponentExileCopies: number;
  realCounterShuffleCopies: number;
  realNegateCopies: number;
  selfExileExcludedCards: string[];
}

export interface CostCurveSplitBucket {
  cost: number;
  label: string;
  allies: number;
  support: number;
  total: number;
}

export interface GoldAnalysisBreakdown {
  totalGold: number;
  goldPercentage: number;
  basicGold: number;
  abilityGold: number;
  oroInicialCount: number;
  rampGoldCount: number;
  drawGoldCount: number;
  controlGoldCount: number;
  recommendedRange: { min: number; max: number };
}

export interface CombatProfileMetrics {
  allyCount: number;
  averageAllyCost: number;
  averageAllyStrength: number;
  strengthToCostRatio: number;
  unblockableCount: number;
  hasteCount: number;
  protectedCount: number;
  lowCostAllies: number;
  midCostAllies: number;
  highCostAllies: number;
}

export interface OpeningHandProbability {
  id: string;
  label: string;
  description: string;
  poolCount: number;
  probability: number;
  status: "optimal" | "acceptable" | "warning";
}

export type TacticalArchetype = "Aggro" | "Midrange" | "Control" | "Ramp / Combo" | "Híbrido";

export interface TacticalProfileResult {
  archetype: TacticalArchetype;
  confidence: number;
  summary: string;
  strengths: string[];
  weaknesses: string[];
}

export interface DeckDiagnosticItem {
  id: string;
  severity: "ok" | "info" | "warning";
  title: string;
  detail: string;
  targetRoles?: FunctionalRole[];
}

export type SynergyCategory =
  | "Desventaja → Ventaja"
  | "Ciclo Auto-Alimentado"
  | "Proteger Motor de Ataque"
  | "Sacrificio + Salida"
  | "Motor de Cementerio"
  | "Escalera de Curva"
  | "Ramp + Finisher"
  | "Tutor / Reanimación"
  | "Repetir Entrada (ETB)"
  | "Sinergia Tribal / Subtipo"
  | "Combate y Evasión"
  | "Soporte Especializado";

export interface CardComboMatch {
  partner: CardDTO;
  category: SynergyCategory;
  score: number;
  explanation: string;
  signals: SynergySignal[];
}

export type EngineArchetype =
  | "Motor de Ataque Protegido + Ciclo"
  | "Cadena Cementerio → Sacrificio → Salida"
  | "Paquete Desventaja → Ventaja + Evasión"
  | "Motor Sacrificio + Salida"
  | "Paquete Finisher Acelerado"
  | "Paquete de Armas / Soporte"
  | "Paquete Tribal / Subtipo";

export type EnginePieceRole =
  | "Núcleo"
  | "Habilitador"
  | "Protección / Evasión"
  | "Objetivo de Ciclo"
  | "Sacrificio / Salida"
  | "Acelerador / Tutor"
  | "Payoff / Remate";

export interface EnginePieceDTO {
  card: CardDTO;
  role: EnginePieceRole;
  inDeck: boolean;
  reason: string;
}

export interface MultiCardEngine {
  id: string;
  title: string;
  archetype: EngineArchetype;
  score: number;
  inDeckCount: number;
  totalPieces: number;
  anchorCardId: number;
  pieces: EnginePieceDTO[];
  chainSteps: string[];
  summary: string;
}

export interface CardComboExplorerResponse {
  card: CardDTO;
  format: DeckFormatMode;
  totalFound: number;
  combos: CardComboMatch[];
  engines: MultiCardEngine[];
}

export type ComboFeedbackKind =
  | "internal_combo"
  | "recommendation"
  | "explorer_combo"
  | "card_note"
  | "engine";
export type ComboFeedbackVerdict = "good" | "bad" | "note";

export interface ComboFeedbackItem {
  feedbackKey: string;
  kind: ComboFeedbackKind;
  cardAId: number | null;
  cardBId: number | null;
  cardAName: string;
  cardBName: string;
  category: string;
  explanation: string;
  verdict: ComboFeedbackVerdict;
  note: string;
  format: string;
  deckName: string;
  createdAt: string;
  updatedAt: string;
}

export interface ComboFeedbackListResponse {
  total: number;
  goodCount: number;
  badCount: number;
  noteCount: number;
  items: ComboFeedbackItem[];
}

export interface InternalSynergyPair {
  cardA: { id: number; name: string; imageUrl: string; typeName: string; cost: number | null };
  cardB: { id: number; name: string; imageUrl: string; typeName: string; cost: number | null };
  category: SynergyCategory;
  score: number;
  signals: SynergySignal[];
  explanation: string;
}

export interface CatalogRecommendation {
  card: CardDTO;
  score: number;
  matchedDeckCards: string[];
  fillsRoles: FunctionalRole[];
  reasons: string[];
}

export interface DeckDeepAnalysisResult {
  totalCards: number;
  effectiveLibrarySize: number;
  hasOroInicial: boolean;
  detectedRaceSlug: string | null;
  detectedRaceName: string | null;
  detectedEditionSlug: string | null;
  functionalBreakdown: FunctionalRoleBreakdown[];
  offensiveMetrics: OffensiveMetricsSummary;
  costCurveSplit: CostCurveSplitBucket[];
  goldAnalysis: GoldAnalysisBreakdown;
  combatProfile: CombatProfileMetrics;
  openingHandProbabilities: OpeningHandProbability[];
  tacticalProfile: TacticalProfileResult;
  diagnostics: DeckDiagnosticItem[];
  internalSynergies: InternalSynergyPair[];
  multiCardEngines?: MultiCardEngine[];
  recommendations: CatalogRecommendation[];
}

export interface DeckDeepAnalyzeResponse {
  validation: DeckValidationResult;
  stats: DeckStatsResult;
  analysis: DeckDeepAnalysisResult;
}

export function isTarFormat(format: DeckFormatMode): boolean {
  return format === "racial-edicion" || format === "racial-libre";
}

export function getFormatLabel(format: DeckFormatMode): string {
  if (format === "racial-edicion") return "Racial Edición (TAR)";
  if (format === "racial-libre") return "Racial Libre (TAR)";
  return "Primer Bloque Libre";
}

const KEYWORD_MERCENARIO_FLAG = 65536;

export function getEffectiveMaxCopies(card: CardDTO, format: DeckFormatMode): number {
  if (isTarFormat(format)) {
    return card.maxCopies;
  }
  const isMercenary = (card.keywordsMask & KEYWORD_MERCENARIO_FLAG) === KEYWORD_MERCENARIO_FLAG;
  if (card.isBasicGold || isMercenary) return 50;
  if (card.banStatus === "special-6") return 6;
  if (card.isUnique) return 1;
  return 3;
}
