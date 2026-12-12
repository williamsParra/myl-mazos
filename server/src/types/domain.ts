export type BanStatus = "legal" | "banned" | "limited-1" | "limited-2" | "special-6";

export type DeckFormatMode = "racial-edicion" | "racial-libre" | "libre";

export type PrimerBloqueEditionSlug =
  | "espada-sagrada"
  | "helenica"
  | "hijos-de-daana"
  | "dominios-de-ra";

export interface EditionDTO {
  id: number;
  slug: string;
  title: string;
  imageUrl: string | null;
  releaseDate: string | null;
  syncedAt: string;
  cardCount?: number;
}

export interface LookupItem {
  id: number;
  slug: string;
  name: string;
  cardCount?: number;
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
}

export interface DeckCardEntry {
  card: CardDTO;
  quantity: number;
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

export interface DeckDetailDTO extends DeckSummaryDTO {
  cards: DeckCardEntry[];
  validation: DeckValidationResult;
  stats: DeckStatsResult;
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

export interface ParsedDeckLine {
  quantity: number;
  cardName: string;
  editionSlug?: string;
  rawLine: string;
  lineNumber: number;
}

export interface DeckTextParseResult {
  entries: ParsedDeckLine[];
  errors: Array<{ lineNumber: number; rawLine: string; reason: string }>;
}

export interface BanlistMetaDTO {
  updatedAt: string;
  sourceUrl: string;
  bannedCount: number;
  limited1Count: number;
  limited2Count: number;
}
