import type {
  BanStatus,
  CardComboExplorerResponse,
  CardCondition,
  CardPowerBreakdown,
  CardVariantsResponse,
  CardsPageResponse,
  CatalogMetaResponse,
  ComboFeedbackItem,
  ComboFeedbackKind,
  ComboFeedbackListResponse,
  ComboFeedbackVerdict,
  DeckCoverageResult,
  DeckDeepAnalyzeResponse,
  DeckDetailDTO,
  DeckFormatMode,
  DeckSnapshotDTO,
  DeckSnapshotRestoreResponse,
  DeckStatsResult,
  DeckSummaryDTO,
  DeckValidationResult,
  ForSaleExportResponse,
  FunctionalRole,
  ImportTextResult,
  InventoryListResponse,
  InventoryMutationResponse,
  InventorySummaryDTO,
  KeywordTag,
  SyncReport,
} from "../types/myl";
import type {
  AnalyticsOptions,
  DeckAnalyticsReport,
  DeckComparisonReport,
  DeckGraphResult,
} from "../types/analytics";

import type { CardSearchScope } from "../utils/cardSearch";

export interface CardQueryParams {
  q?: string;
  searchIn?: CardSearchScope;
  edition?: string;
  type?: string;
  race?: string;
  rarity?: string;
  cost?: string;
  damage?: string;
  subtype?: string;
  role?: FunctionalRole;
  keyword?: KeywordTag;
  sort?: "default" | "power_desc" | "power_asc" | "cost_asc" | "name_asc";
  banStatus?: BanStatus;
  hideBanned?: boolean;
  onlyReworks?: boolean;
  inInventory?: boolean;
  page?: number;
  pageSize?: number;
}

export interface SaveDeckPayload {
  name: string;
  description: string;
  format: DeckFormatMode;
  cards: Array<{ cardId: number; quantity: number; variantId?: number | null }>;
  maybeboard?: Array<{ cardId: number; quantity: number; variantId?: number | null }>;
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let message = `Error HTTP ${response.status}`;
    try {
      const data = (await response.json()) as { error?: string; message?: string };
      message = data.error ?? data.message ?? message;
    } catch {
      // ignore non-json error body
    }
    throw new Error(message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const mylApi = {
  getCatalogMeta(): Promise<CatalogMetaResponse> {
    return apiFetch<CatalogMetaResponse>("/api/catalog/meta");
  },

  getCards(params: CardQueryParams, signal?: AbortSignal): Promise<CardsPageResponse> {
    const search = new URLSearchParams();
    if (params.q) search.set("q", params.q);
    if (params.searchIn && params.searchIn !== "all") search.set("searchIn", params.searchIn);
    if (params.edition) search.set("edition", params.edition);
    if (params.type) search.set("type", params.type);
    if (params.race) search.set("race", params.race);
    if (params.rarity) search.set("rarity", params.rarity);
    if (params.cost !== undefined && params.cost !== "") search.set("cost", params.cost);
    if (params.damage !== undefined && params.damage !== "") search.set("damage", params.damage);
    if (params.subtype) search.set("subtype", params.subtype);
    if (params.role) search.set("role", params.role);
    if (params.keyword) search.set("keyword", params.keyword);
    if (params.sort && params.sort !== "default") search.set("sort", params.sort);
    if (params.banStatus) search.set("banStatus", params.banStatus);
    if (params.hideBanned) search.set("hideBanned", "true");
    if (params.onlyReworks) search.set("onlyReworks", "true");
    if (params.inInventory) search.set("inInventory", "true");
    if (params.page) search.set("page", String(params.page));
    if (params.pageSize) search.set("pageSize", String(params.pageSize));
    const qs = search.toString();
    return apiFetch<CardsPageResponse>(`/api/cards${qs ? `?${qs}` : ""}`, { signal });
  },

  getCardCombos(
    cardId: number,
    format: DeckFormatMode,
    signal?: AbortSignal,
  ): Promise<CardComboExplorerResponse> {
    return apiFetch<CardComboExplorerResponse>(
      `/api/cards/${encodeURIComponent(String(cardId))}/combos?format=${encodeURIComponent(format)}`,
      { signal },
    );
  },

  getCardVariants(cardId: number, signal?: AbortSignal): Promise<CardVariantsResponse> {
    return apiFetch<CardVariantsResponse>(
      `/api/cards/${encodeURIComponent(String(cardId))}/variants`,
      { signal },
    );
  },

  getCardPowerBreakdown(cardId: number, signal?: AbortSignal): Promise<CardPowerBreakdown> {
    return apiFetch<CardPowerBreakdown>(
      `/api/cards/${encodeURIComponent(String(cardId))}/power-breakdown`,
      { signal },
    );
  },

  syncCatalog(offline = false): Promise<SyncReport> {
    return apiFetch<SyncReport>("/api/sync", {
      method: "POST",
      body: JSON.stringify({ offline }),
    });
  },

  listDecks(): Promise<DeckSummaryDTO[]> {
    return apiFetch<DeckSummaryDTO[]>("/api/decks");
  },

  getDeck(id: string): Promise<DeckDetailDTO> {
    return apiFetch<DeckDetailDTO>(`/api/decks/${encodeURIComponent(id)}`);
  },

  createDeck(payload: SaveDeckPayload): Promise<DeckDetailDTO> {
    return apiFetch<DeckDetailDTO>("/api/decks", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateDeck(id: string, payload: SaveDeckPayload): Promise<DeckDetailDTO> {
    return apiFetch<DeckDetailDTO>(`/api/decks/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  deleteDeck(id: string): Promise<void> {
    return apiFetch<void>(`/api/decks/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  listDeckSnapshots(deckId: string): Promise<DeckSnapshotDTO[]> {
    return apiFetch<DeckSnapshotDTO[]>(`/api/decks/${encodeURIComponent(deckId)}/snapshots`);
  },

  createDeckSnapshot(
    deckId: string,
    payload: {
      label: string;
      notes?: string;
      format?: DeckFormatMode;
      cards?: Array<{ cardId: number; quantity: number; variantId?: number | null }>;
    },
  ): Promise<DeckSnapshotDTO> {
    return apiFetch<DeckSnapshotDTO>(`/api/decks/${encodeURIComponent(deckId)}/snapshots`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  restoreDeckSnapshot(
    deckId: string,
    snapshotId: string,
  ): Promise<DeckSnapshotRestoreResponse> {
    return apiFetch<DeckSnapshotRestoreResponse>(
      `/api/decks/${encodeURIComponent(deckId)}/snapshots/${encodeURIComponent(snapshotId)}/restore`,
      { method: "POST" },
    );
  },

  deleteDeckSnapshot(deckId: string, snapshotId: string): Promise<void> {
    return apiFetch<void>(
      `/api/decks/${encodeURIComponent(deckId)}/snapshots/${encodeURIComponent(snapshotId)}`,
      { method: "DELETE" },
    );
  },

  analyzeDeck(
    cards: Array<{ cardId: number; quantity: number }>,
    format: DeckFormatMode,
  ): Promise<{ validation: DeckValidationResult; stats: DeckStatsResult }> {
    return apiFetch<{ validation: DeckValidationResult; stats: DeckStatsResult }>(
      "/api/decks/analyze",
      {
        method: "POST",
        body: JSON.stringify({ cards, format }),
      },
    );
  },

  deepAnalyzeDeck(
    cards: Array<{ cardId: number; quantity: number }>,
    format: DeckFormatMode,
    signal?: AbortSignal,
  ): Promise<DeckDeepAnalyzeResponse> {
    return apiFetch<DeckDeepAnalyzeResponse>("/api/decks/deep-analyze", {
      method: "POST",
      body: JSON.stringify({ cards, format }),
      signal,
    });
  },

  analyzeDeckAnalytics(
    payload: {
      name?: string;
      format: DeckFormatMode;
      cards: Array<{ cardId: number; quantity: number }>;
      options?: Partial<AnalyticsOptions>;
      includeSimulation?: boolean;
    },
    signal?: AbortSignal,
  ): Promise<DeckAnalyticsReport> {
    return apiFetch<DeckAnalyticsReport>("/api/decks/analytics", {
      method: "POST",
      body: JSON.stringify(payload),
      signal,
    });
  },

  compareDecksAnalytics(
    payload: {
      a: { name?: string; format: DeckFormatMode; cards: Array<{ cardId: number; quantity: number }> };
      b: { name?: string; format: DeckFormatMode; cards: Array<{ cardId: number; quantity: number }> };
      options?: Partial<AnalyticsOptions>;
      includeSimulation?: boolean;
    },
    signal?: AbortSignal,
  ): Promise<DeckComparisonReport> {
    return apiFetch<DeckComparisonReport>("/api/decks/compare", {
      method: "POST",
      body: JSON.stringify(payload),
      signal,
    });
  },

  getDeckGraph(
    payload: {
      format: DeckFormatMode;
      cards: Array<{ cardId: number; quantity: number }>;
    },
    signal?: AbortSignal,
  ): Promise<DeckGraphResult> {
    return apiFetch<DeckGraphResult>("/api/decks/graph", {
      method: "POST",
      body: JSON.stringify(payload),
      signal,
    });
  },

  exportDeckText(
    name: string,
    cards: Array<{ cardId: number; quantity: number }>,
  ): Promise<{ text: string }> {
    return apiFetch<{ text: string }>("/api/decks/export-text", {
      method: "POST",
      body: JSON.stringify({ name, cards }),
    });
  },

  importDeckText(text: string): Promise<ImportTextResult> {
    return apiFetch<ImportTextResult>("/api/decks/import-text", {
      method: "POST",
      body: JSON.stringify({ text }),
    });
  },

  listComboFeedback(signal?: AbortSignal): Promise<ComboFeedbackListResponse> {
    return apiFetch<ComboFeedbackListResponse>("/api/combo-feedback", { signal });
  },

  saveComboFeedback(payload: {
    feedbackKey: string;
    kind: ComboFeedbackKind;
    cardAId: number | null;
    cardBId: number | null;
    cardAName: string;
    cardBName: string;
    category: string;
    explanation: string;
    verdict: ComboFeedbackVerdict;
    note?: string;
    format: string;
    deckName?: string;
  }): Promise<ComboFeedbackItem> {
    return apiFetch<ComboFeedbackItem>("/api/combo-feedback", {
      method: "POST",
      body: JSON.stringify({ note: "", deckName: "", ...payload }),
    });
  },

  deleteComboFeedback(feedbackKey: string): Promise<void> {
    return apiFetch<void>(`/api/combo-feedback/${encodeURIComponent(feedbackKey)}`, {
      method: "DELETE",
    });
  },

  listInventory(signal?: AbortSignal): Promise<InventoryListResponse> {
    return apiFetch<InventoryListResponse>("/api/inventory", { signal });
  },

  upsertInventoryItem(
    cardId: number,
    payload: {
      ownedQty: number;
      forSaleQty: number;
      unitPriceClp: number | null;
      condition: CardCondition;
      note: string;
      variantId: number | null;
    },
  ): Promise<InventoryMutationResponse> {
    return apiFetch<InventoryMutationResponse>(`/api/inventory/${encodeURIComponent(String(cardId))}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  deleteInventoryItem(cardId: number): Promise<{ summary: InventorySummaryDTO }> {
    return apiFetch<{ summary: InventorySummaryDTO }>(
      `/api/inventory/${encodeURIComponent(String(cardId))}`,
      { method: "DELETE" },
    );
  },

  exportInventoryForSale(): Promise<ForSaleExportResponse> {
    return apiFetch<ForSaleExportResponse>("/api/inventory/export-sale");
  },

  getDeckInventoryCoverage(
    cards: Array<{ cardId: number; quantity: number }>,
    signal?: AbortSignal,
  ): Promise<DeckCoverageResult> {
    return apiFetch<DeckCoverageResult>("/api/inventory/deck-coverage", {
      method: "POST",
      body: JSON.stringify({ cards }),
      signal,
    });
  },
};
