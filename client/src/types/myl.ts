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

export type ValidationSeverity = "error" | "warning";

export interface DeckValidationIssue {
  code:
    | "DECK_SIZE_MISMATCH"
    | "COPY_LIMIT_EXCEEDED"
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
  totalCards: number;
  requiredCards: number;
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

export interface DeckDetailDTO extends DeckSummaryDTO {
  cards: DeckCardEntry[];
  validation: DeckValidationResult;
  stats: DeckStatsResult;
}

export interface CatalogMetaResponse {
  editions: EditionDTO[];
  types: LookupItem[];
  races: LookupItem[];
  rarities: LookupItem[];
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
    source: "remote" | "snapshot";
  }>;
  totalCardsSynced: number;
  syncedAt: string;
}

export interface ImportTextResult {
  matched: DeckCardEntry[];
  unmatched: Array<{ lineNumber: number; rawLine: string; reason: string }>;
}
