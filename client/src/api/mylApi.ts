import type {
  BanStatus,
  CardComboExplorerResponse,
  CardVariantsResponse,
  CardsPageResponse,
  CatalogMetaResponse,
  ComboFeedbackItem,
  ComboFeedbackKind,
  ComboFeedbackListResponse,
  ComboFeedbackVerdict,
  DeckDeepAnalyzeResponse,
  DeckDetailDTO,
  DeckFormatMode,
  DeckStatsResult,
  DeckSummaryDTO,
  DeckValidationResult,
  ImportTextResult,
  SyncReport,
} from "../types/myl";
import type {
  AnalyticsOptions,
  DeckAnalyticsReport,
  DeckComparisonReport,
  DeckOptimizationResult,
} from "../types/analytics";

export interface CardQueryParams {
  q?: string;
  edition?: string;
  type?: string;
  race?: string;
  rarity?: string;
  cost?: string;
  damage?: string;
  subtype?: string;
  banStatus?: BanStatus;
  hideBanned?: boolean;
  onlyReworks?: boolean;
  page?: number;
  pageSize?: number;
}

export interface SaveDeckPayload {
  name: string;
  description: string;
  format: DeckFormatMode;
  cards: Array<{ cardId: number; quantity: number; variantId?: number | null }>;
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
    if (params.edition) search.set("edition", params.edition);
    if (params.type) search.set("type", params.type);
    if (params.race) search.set("race", params.race);
    if (params.rarity) search.set("rarity", params.rarity);
    if (params.cost !== undefined && params.cost !== "") search.set("cost", params.cost);
    if (params.damage !== undefined && params.damage !== "") search.set("damage", params.damage);
    if (params.subtype) search.set("subtype", params.subtype);
    if (params.banStatus) search.set("banStatus", params.banStatus);
    if (params.hideBanned) search.set("hideBanned", "true");
    if (params.onlyReworks) search.set("onlyReworks", "true");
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

  optimizeDeck(
    payload: {
      format: DeckFormatMode;
      cards: Array<{ cardId: number; quantity: number }>;
      maxSwaps?: number;
    },
    signal?: AbortSignal,
  ): Promise<DeckOptimizationResult> {
    return apiFetch<DeckOptimizationResult>("/api/decks/optimize", {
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
};
