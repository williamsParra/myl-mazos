import {
  ChevronLeft,
  ChevronRight,
  Database,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { mylApi } from "./api/mylApi";
import { AppNavSidebar, type AppNavTab } from "./components/AppNavSidebar";
import { CardGrid } from "./components/CardGrid";
import { CardModal } from "./components/CardModal";
import { DeckImportExportModal } from "./components/DeckImportExportModal";
import { DeckSidebar } from "./components/DeckSidebar";
import { DecksManagerView } from "./components/DecksManagerView";
import { useInventory } from "./hooks/useInventory";

const CardComboExplorerModal = lazy(() =>
  import("./components/CardComboExplorerModal").then((m) => ({
    default: m.CardComboExplorerModal,
  })),
);
const DeckAnalyzerModal = lazy(() =>
  import("./components/DeckAnalyzerModal").then((m) => ({
    default: m.DeckAnalyzerModal,
  })),
);
const DeckMissingModal = lazy(() =>
  import("./components/DeckMissingModal").then((m) => ({
    default: m.DeckMissingModal,
  })),
);
const DeckSnapshotsModal = lazy(() =>
  import("./components/DeckSnapshotsModal").then((m) => ({
    default: m.DeckSnapshotsModal,
  })),
);
const InventoryView = lazy(() =>
  import("./components/InventoryView").then((m) => ({
    default: m.InventoryView,
  })),
);
import { CardPreviewProvider } from "./components/shared/CardHoverPreview";
import type { CardSearchScope } from "./utils/cardSearch";
import {
  CardSearchFilterBar,
  type CardSearchFiltersState,
  type CardSortOption,
} from "./components/shared/CardSearchFilterBar";
import {
  getEffectiveMaxCopies,
  getFormatLabel,
  type CardDTO,
  type CardVariantDTO,
  type CatalogMetaResponse,
  type ComboFeedbackItem,
  type ComboFeedbackVerdict,
  type DeckCardEntry,
  type DeckFormatMode,
  type DeckStatsResult,
  type DeckSummaryDTO,
  type DeckValidationResult,
  type FunctionalRole,
  type KeywordTag,
} from "./types/myl";

const RACES_BY_EDITION: Record<string, Set<string>> = {
  "espada-sagrada": new Set(["caballero", "dragon", "faerie"]),
  helenica: new Set(["heroe", "olimpico", "titan"]),
  "hijos-de-daana": new Set(["defensor", "desafiante", "sombra"]),
  "dominios-de-ra": new Set(["eterno", "faraon", "sacerdote"]),
};

export function App() {
  const [meta, setMeta] = useState<CatalogMetaResponse | null>(null);
  const [cards, setCards] = useState<CardDTO[]>([]);
  const [totalCardsFound, setTotalCardsFound] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingCards, setLoadingCards] = useState(true);

  // Filtros de búsqueda
  const [searchInput, setSearchInput] = useState("");
  const [searchIn, setSearchIn] = useState<CardSearchScope>("all");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [editionFilter, setEditionFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [raceFilter, setRaceFilter] = useState("");
  const [costFilter, setCostFilter] = useState("");
  const [damageFilter, setDamageFilter] = useState("");
  const [subtypeFilter, setSubtypeFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState<FunctionalRole | "">("");
  const [keywordFilter, setKeywordFilter] = useState<KeywordTag | "">("");
  const [sortFilter, setSortFilter] = useState<CardSortOption>("default");
  const [hideBanned, setHideBanned] = useState(false);
  const [onlyReworks, setOnlyReworks] = useState(false);

  // Estado del constructor de mazos
  const [savedDecks, setSavedDecks] = useState<DeckSummaryDTO[]>([]);
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [deckName, setDeckName] = useState("Nuevo Mazo Primer Bloque");
  const [deckDescription, setDeckDescription] = useState("");
  const [format, setFormat] = useState<DeckFormatMode>("racial-edicion");
  const [deckEntries, setDeckEntries] = useState<DeckCardEntry[]>([]);
  const [maybeboardEntries, setMaybeboardEntries] = useState<DeckCardEntry[]>([]);
  const [validation, setValidation] = useState<DeckValidationResult | null>(null);
  const [stats, setStats] = useState<DeckStatsResult | null>(null);

  // Navegación principal (menú lateral izquierdo)
  const [activeNavTab, setActiveNavTab] = useState<AppNavTab>("decks");
  const [navCollapsed, setNavCollapsed] = useState(false);
  const [loadingDecks, setLoadingDecks] = useState(true);
  const [decksError, setDecksError] = useState<string | null>(null);
  const [busyDeckId, setBusyDeckId] = useState<string | null>(null);

  // UI auxiliares
  const [inspectedCard, setInspectedCard] = useState<CardDTO | null>(null);
  const [comboExplorerCard, setComboExplorerCard] = useState<CardDTO | null>(null);
  const [analyzerOpen, setAnalyzerOpen] = useState(false);
  const [missingModalOpen, setMissingModalOpen] = useState(false);
  const [snapshotsModalOpen, setSnapshotsModalOpen] = useState(false);
  const [ioModalMode, setIoModalMode] = useState<"import" | "export" | null>(null);
  const [exportText, setExportText] = useState("");
  const [savingDeck, setSavingDeck] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [cardFeedbackMap, setCardFeedbackMap] = useState<Map<number, ComboFeedbackItem>>(
    () => new Map(),
  );
  const [savingCardFeedbackId, setSavingCardFeedbackId] = useState<number | null>(null);

  const showToast = useCallback((kind: "ok" | "error", text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadMetaAndDecks = useCallback(async () => {
    setLoadingDecks(true);
    setDecksError(null);
    try {
      const [metaData, decksData, feedbackData] = await Promise.all([
        mylApi.getCatalogMeta(),
        mylApi.listDecks(),
        mylApi.listComboFeedback().catch(() => null),
      ]);
      setMeta(metaData);
      setSavedDecks(decksData);
      if (feedbackData) {
        const nextMap = new Map<number, ComboFeedbackItem>();
        for (const item of feedbackData.items) {
          if (item.kind === "card_note" && item.cardAId !== null) {
            nextMap.set(item.cardAId, item);
          }
        }
        setCardFeedbackMap(nextMap);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error cargando metadatos del servidor";
      setDecksError(msg);
      showToast("error", msg);
    } finally {
      setLoadingDecks(false);
    }
  }, [showToast]);

  const handleSaveCardFeedback = useCallback(
    async (card: CardDTO, verdict: ComboFeedbackVerdict, note?: string) => {
      setSavingCardFeedbackId(card.id);
      try {
        const saved = await mylApi.saveComboFeedback({
          feedbackKey: `card:${card.id}`,
          kind: "card_note",
          cardAId: card.id,
          cardBId: null,
          cardAName: card.name,
          cardBName: "",
          category: card.editionTitle,
          explanation: card.ability.slice(0, 500),
          verdict,
          note: note ?? "",
          format,
          deckName,
        });
        setCardFeedbackMap((prev) => {
          const next = new Map(prev);
          next.set(card.id, saved);
          return next;
        });
      } catch (err) {
        showToast(
          "error",
          err instanceof Error ? err.message : "No se pudo guardar el feedback de la carta",
        );
      } finally {
        setSavingCardFeedbackId((prev) => (prev === card.id ? null : prev));
      }
    },
    [format, deckName, showToast],
  );

  const handleClearCardFeedback = useCallback(
    async (card: CardDTO) => {
      setSavingCardFeedbackId(card.id);
      try {
        await mylApi.deleteComboFeedback(`card:${card.id}`);
        setCardFeedbackMap((prev) => {
          const next = new Map(prev);
          next.delete(card.id);
          return next;
        });
      } catch (err) {
        showToast(
          "error",
          err instanceof Error ? err.message : "No se pudo borrar el feedback de la carta",
        );
      } finally {
        setSavingCardFeedbackId((prev) => (prev === card.id ? null : prev));
      }
    },
    [showToast],
  );

  useEffect(() => {
    void loadMetaAndDecks();
  }, [loadMetaAndDecks]);

  const {
    items: inventoryItems,
    summary: inventorySummary,
    loading: loadingInventory,
    error: inventoryError,
    inventoryQuantities,
    reload: loadInventory,
    upsertItem: handleUpsertInventoryItem,
    deleteItem: handleDeleteInventoryItem,
    adjustQuick: handleAdjustInventoryQuick,
  } = useInventory(showToast);

  const loadCards = useCallback(
    async (signal?: AbortSignal) => {
      setLoadingCards(true);
      try {
        const result = await mylApi.getCards(
          {
            q: debouncedQuery || undefined,
            searchIn: searchIn !== "all" ? searchIn : undefined,
            edition: editionFilter || undefined,
            type: typeFilter || undefined,
            race: raceFilter || undefined,
            cost: costFilter || undefined,
            damage: damageFilter || undefined,
            subtype: subtypeFilter || undefined,
            role: roleFilter || undefined,
            keyword: keywordFilter || undefined,
            sort: sortFilter !== "default" ? sortFilter : undefined,
            hideBanned: hideBanned || undefined,
            onlyReworks: onlyReworks || undefined,
            page,
            pageSize: 25,
          },
          signal,
        );
        if (!signal?.aborted) {
          setCards(result.items);
          setTotalCardsFound(result.total);
          setTotalPages(result.totalPages);
        }
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        showToast(
          "error",
          err instanceof Error ? err.message : "No se pudieron cargar las cartas",
        );
      } finally {
        if (!signal?.aborted) {
          setLoadingCards(false);
        }
      }
    },
    [
      costFilter,
      damageFilter,
      debouncedQuery,
      editionFilter,
      hideBanned,
      keywordFilter,
      onlyReworks,
      page,
      raceFilter,
      roleFilter,
      searchIn,
      showToast,
      sortFilter,
      subtypeFilter,
      typeFilter,
    ],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadCards(controller.signal);
    return () => controller.abort();
  }, [loadCards]);

  useEffect(() => {
    let cancelled = false;
    const payload = deckEntries.map((e) => ({ cardId: e.card.id, quantity: e.quantity }));

    mylApi
      .analyzeDeck(payload, format)
      .then((res) => {
        if (!cancelled) {
          setValidation(res.validation);
          setStats(res.stats);
        }
      })
      .catch(() => {
        // Silencioso si el servidor aún está arrancando
      });

    return () => {
      cancelled = true;
    };
  }, [deckEntries, format]);

  const deckQuantities = useMemo(() => {
    const map = new Map<number, number>();
    for (const entry of deckEntries) {
      map.set(entry.card.id, entry.quantity);
    }
    return map;
  }, [deckEntries]);

  const handleAddCard = useCallback(
    (card: CardDTO) => {
      const maxAllowed = getEffectiveMaxCopies(card, format);
      if (maxAllowed === 0) {
        showToast("error", `"${card.name}" está prohibida en ${getFormatLabel(format)}.`);
        return;
      }
      setDeckEntries((prev) => {
        const existing = prev.find((e) => e.card.id === card.id);
        if (existing) {
          if (existing.quantity >= maxAllowed) return prev;
          return prev.map((e) =>
            e.card.id === card.id ? { ...e, quantity: e.quantity + 1 } : e,
          );
        }
        return [...prev, { card, quantity: 1 }];
      });
    },
    [format, showToast],
  );

  const handleRemoveCard = useCallback((cardId: number) => {
    setDeckEntries((prev) =>
      prev
        .map((e) => (e.card.id === cardId ? { ...e, quantity: e.quantity - 1 } : e))
        .filter((e) => e.quantity > 0),
    );
  }, []);

  const handleAddToMaybeboard = useCallback((card: CardDTO) => {
    setMaybeboardEntries((prev) => {
      const existing = prev.find((e) => e.card.id === card.id);
      if (existing) {
        if (existing.quantity >= 50) return prev;
        return prev.map((e) =>
          e.card.id === card.id ? { ...e, quantity: e.quantity + 1 } : e,
        );
      }
      return [...prev, { card, quantity: 1 }];
    });
  }, []);

  const handleRemoveFromMaybeboard = useCallback((cardId: number) => {
    setMaybeboardEntries((prev) =>
      prev
        .map((e) => (e.card.id === cardId ? { ...e, quantity: e.quantity - 1 } : e))
        .filter((e) => e.quantity > 0),
    );
  }, []);

  const handlePromoteFromMaybeboard = useCallback(
    (card: CardDTO) => {
      const maxAllowed = getEffectiveMaxCopies(card, format);
      if (maxAllowed === 0) {
        showToast("error", `"${card.name}" está prohibida en ${getFormatLabel(format)}.`);
        return;
      }
      const currentInDeck = deckQuantities.get(card.id) ?? 0;
      if (currentInDeck >= maxAllowed) {
        showToast("error", `Ya tienes el máximo permitido (${maxAllowed}) de "${card.name}".`);
        return;
      }
      handleAddCard(card);
      handleRemoveFromMaybeboard(card.id);
    },
    [deckQuantities, format, handleAddCard, handleRemoveFromMaybeboard, showToast],
  );

  const handleRestoreSnapshot = useCallback(
    (cards: DeckCardEntry[], restoredFormat: DeckFormatMode, label: string) => {
      setDeckEntries(cards);
      setFormat(restoredFormat);
      showToast("ok", `Versión "${label}" cargada en el editor (recuerda Guardar si deseas aplicarla).`);
    },
    [showToast],
  );

  const handleRemoveCardAll = useCallback((cardId: number) => {
    setDeckEntries((prev) => prev.filter((e) => e.card.id !== cardId));
  }, []);

  const handleSelectSavedDeck = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const detail = await mylApi.getDeck(id);
        setActiveDeckId(detail.id);
        setDeckName(detail.name);
        setDeckDescription(detail.description);
        setFormat(
          detail.format === "libre" || detail.format === "racial-libre"
            ? detail.format
            : "racial-edicion",
        );
        setDeckEntries(detail.cards);
        setMaybeboardEntries(detail.maybeboard ?? []);
        setValidation(detail.validation);
        setStats(detail.stats);
        return true;
      } catch (err) {
        showToast("error", err instanceof Error ? err.message : "No se pudo abrir el mazo");
        return false;
      }
    },
    [showToast],
  );

  const handleNewDeck = useCallback(() => {
    setActiveDeckId(null);
    setDeckName("Nuevo Mazo Primer Bloque");
    setDeckDescription("");
    setDeckEntries([]);
    setMaybeboardEntries([]);
  }, []);

  const handleSelectCardVariant = useCallback(
    (cardId: number, variant: CardVariantDTO) => {
      setDeckEntries((prev) =>
        prev.map((e) =>
          e.card.id === cardId
            ? {
                ...e,
                variantId: variant.id,
                card: { ...e.card, imageUrl: variant.imageUrl },
              }
            : e,
        ),
      );
      setInspectedCard((prev) =>
        prev && prev.id === cardId ? { ...prev, imageUrl: variant.imageUrl } : prev,
      );
      showToast("ok", `Arte actualizado en el mazo (recuerda guardar los cambios).`);
    },
    [showToast],
  );

  const handleDuplicateDeck = useCallback(
    async (id: string) => {
      setBusyDeckId(id);
      try {
        const detail = await mylApi.getDeck(id);
        const copyFmt: DeckFormatMode =
          detail.format === "libre" || detail.format === "racial-libre"
            ? detail.format
            : "racial-edicion";
        const copyName = `${detail.name} (copia)`.slice(0, 100);
        const created = await mylApi.createDeck({
          name: copyName,
          description: detail.description,
          format: copyFmt,
          cards: detail.cards.map((e) => ({
            cardId: e.card.id,
            quantity: e.quantity,
            variantId: e.variantId ?? null,
          })),
        });
        const updatedList = await mylApi.listDecks();
        setSavedDecks(updatedList);
        showToast("ok", `Copia "${created.name}" creada en PostgreSQL.`);
      } catch (err) {
        showToast("error", err instanceof Error ? err.message : "No se pudo duplicar el mazo");
      } finally {
        setBusyDeckId((prev) => (prev === id ? null : prev));
      }
    },
    [showToast],
  );

  const handleDeleteSavedDeckById = useCallback(
    async (id: string) => {
      setBusyDeckId(id);
      try {
        const target = savedDecks.find((d) => d.id === id);
        await mylApi.deleteDeck(id);
        if (activeDeckId === id) {
          handleNewDeck();
        }
        const updatedList = await mylApi.listDecks();
        setSavedDecks(updatedList);
        showToast("ok", `Mazo "${target?.name ?? "seleccionado"}" eliminado.`);
      } catch (err) {
        showToast("error", err instanceof Error ? err.message : "No se pudo eliminar el mazo");
      } finally {
        setBusyDeckId((prev) => (prev === id ? null : prev));
      }
    },
    [activeDeckId, handleNewDeck, savedDecks, showToast],
  );

  const handleSaveDeck = useCallback(async () => {
    if (!deckName.trim()) return;
    setSavingDeck(true);
    try {
      const payload = {
        name: deckName.trim(),
        description: deckDescription.trim(),
        format,
        cards: deckEntries.map((e) => ({
          cardId: e.card.id,
          quantity: e.quantity,
          variantId: e.variantId ?? null,
        })),
        maybeboard: maybeboardEntries.map((e) => ({
          cardId: e.card.id,
          quantity: e.quantity,
          variantId: e.variantId ?? null,
        })),
      };
      const saved = activeDeckId
        ? await mylApi.updateDeck(activeDeckId, payload)
        : await mylApi.createDeck(payload);
      setActiveDeckId(saved.id);
      setDeckName(saved.name);
      setDeckDescription(saved.description);
      setDeckEntries(saved.cards);
      setMaybeboardEntries(saved.maybeboard ?? []);
      setValidation(saved.validation);
      setStats(saved.stats);
      const updatedList = await mylApi.listDecks();
      setSavedDecks(updatedList);
      showToast("ok", `Mazo "${saved.name}" guardado en PostgreSQL.`);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Error guardando mazo");
    } finally {
      setSavingDeck(false);
    }
  }, [activeDeckId, deckDescription, deckEntries, deckName, format, maybeboardEntries, showToast]);

  const handleDeleteDeck = useCallback(async () => {
    if (!activeDeckId) return;
    if (!window.confirm(`¿Eliminar el mazo "${deckName}" de PostgreSQL?`)) return;
    try {
      await mylApi.deleteDeck(activeDeckId);
      handleNewDeck();
      const updatedList = await mylApi.listDecks();
      setSavedDecks(updatedList);
      showToast("ok", "Mazo eliminado.");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "No se pudo eliminar el mazo");
    }
  }, [activeDeckId, deckName, handleNewDeck, showToast]);

  const handleSyncCatalog = useCallback(async () => {
    setSyncing(true);
    try {
      const report = await mylApi.syncCatalog(false);
      setInspectedCard(null);
      setPage(1);
      await Promise.all([loadMetaAndDecks(), loadCards()]);
      if (activeDeckId) {
        const refreshed = await mylApi.getDeck(activeDeckId);
        setDeckEntries(refreshed.cards);
        setValidation(refreshed.validation);
        setStats(refreshed.stats);
      } else if (deckEntries.length > 0) {
        // Re-vincular mazo en memoria sin guardar contra los CardDTO actualizados
        const textList = deckEntries.map((e) => `${e.quantity} ${e.card.name}`).join("\n");
        const remapped = await mylApi.importDeckText(textList);
        if (remapped.matched.length > 0) {
          setDeckEntries(remapped.matched);
        }
      }
      showToast(
        "ok",
        `Catálogo Primer Bloque actualizado: ${report.totalCardsSynced} cartas canónicas y ${report.banlist.rulesCount} reglas TAR/DAR.`,
      );
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Error al sincronizar catálogo");
    } finally {
      setSyncing(false);
    }
  }, [activeDeckId, deckEntries, loadCards, loadMetaAndDecks, showToast]);

  const handleExportSpecificDeck = useCallback(
    async (name: string, cardsToExport: DeckCardEntry[]) => {
      try {
        const payload = cardsToExport.map((e) => ({ cardId: e.card.id, quantity: e.quantity }));
        const { text } = await mylApi.exportDeckText(name.trim() || "Mazo Primer Bloque", payload);
        setExportText(text);
        setIoModalMode("export");
      } catch (err) {
        showToast("error", err instanceof Error ? err.message : "Error al exportar texto");
      }
    },
    [showToast],
  );

  const handleOpenExport = useCallback(async () => {
    await handleExportSpecificDeck(deckName, deckEntries);
  }, [deckEntries, deckName, handleExportSpecificDeck]);

  const handleImportText = useCallback(
    async (rawText: string) => {
      const res = await mylApi.importDeckText(rawText);
      if (res.matched.length === 0) {
        throw new Error("No se encontró ninguna carta coincidente en tu base local.");
      }
      setDeckEntries(res.matched);
      setActiveNavTab("catalog");
      if (res.unmatched.length > 0) {
        showToast(
          "error",
          `Importadas ${res.matched.length} entradas. ${res.unmatched.length} línea(s) no coincidieron.`,
        );
      } else {
        showToast("ok", `Importadas ${res.matched.length} cartas distintas al constructor.`);
      }
    },
    [showToast],
  );

  const clearFilters = () => {
    setSearchInput("");
    setSearchIn("all");
    setDebouncedQuery("");
    setEditionFilter("");
    setTypeFilter("");
    setRaceFilter("");
    setCostFilter("");
    setDamageFilter("");
    setSubtypeFilter("");
    setRoleFilter("");
    setKeywordFilter("");
    setSortFilter("default");
    setHideBanned(false);
    setOnlyReworks(false);
    setPage(1);
  };

  const banlistDateLabel = meta?.banlistMeta?.updatedAt
    ? new Date(meta.banlistMeta.updatedAt).toLocaleDateString("es-CL")
    : null;
  const totalCatalogCards = useMemo(
    () => (meta ? meta.editions.reduce((s, e) => s + e.cardCount, 0) : 0),
    [meta],
  );
  const activeDeckCardCount = useMemo(
    () => deckEntries.reduce((s, e) => s + e.quantity, 0),
    [deckEntries],
  );

  return (
    <CardPreviewProvider
      deckQuantities={deckQuantities}
      inventoryQuantities={inventoryQuantities}
    >
      <div className="min-h-screen bg-[#0B0B0D] text-[#F4F4F6]">
      {/* Header minimalista */}
      <header className="sticky top-0 z-30 border-b border-[#23232A] bg-[#121215]">
        <div className="flex h-14 items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="font-display truncate text-base font-bold tracking-wide text-[#F4F4F6]">
              MyL Primer Bloque
            </h1>
            <span className="hidden text-xs text-[#71717A] sm:inline">
              · Constructor & Analítica
            </span>
          </div>

          <div className="flex items-center gap-2">
            {meta?.banlistMeta && (
              <a
                href={meta.banlistMeta.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="hidden items-center gap-1.5 rounded-md border border-[#23232A] bg-[#19191E] px-2.5 py-1 text-[11px] font-mono text-[#A1A1AA] transition-colors duration-150 hover:border-[#34343E] hover:text-[#F4F4F6] xl:inline-flex"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#71717A]" />
                TAR/DAR {banlistDateLabel}
              </a>
            )}
            {meta && (
              <span className="hidden items-center gap-1.5 rounded-md border border-[#23232A] bg-[#0B0B0D] px-2.5 py-1 font-mono text-[11px] text-[#A1A1AA] md:inline-flex">
                <Database className="h-3 w-3 text-[#71717A]" />
                {meta.editions.reduce((s, e) => s + e.cardCount, 0)} cartas
              </span>
            )}
            <button
              type="button"
              onClick={handleSyncCatalog}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#23232A] bg-[#19191E] px-2.5 py-1.5 text-xs font-medium text-[#F4F4F6] transition-colors duration-150 hover:border-[#E5A93B] hover:text-[#E5A93B] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Sincronizando…" : "Sincronizar"}
            </button>
          </div>
        </div>
      </header>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md">
          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium shadow-2xl ${
              toast.kind === "ok"
                ? "border-[#22C55E]/40 bg-[#121215] text-[#22C55E]"
                : "border-[#EF4444]/40 bg-[#121215] text-[#EF4444]"
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      {/* Main layout con menú lateral izquierdo */}
      <div className="flex min-h-[calc(100vh-57px)] flex-col lg:flex-row">
        <AppNavSidebar
          activeTab={activeNavTab}
          collapsed={navCollapsed}
          savedDecksCount={savedDecks.length}
          totalCatalogCards={totalCatalogCards}
          inventoryCopiesCount={inventorySummary.totalOwnedCopies}
          activeDeckName={deckName}
          activeDeckCardCount={activeDeckCardCount}
          activeDeckFormat={format}
          activeDeckSaved={activeDeckId !== null}
          onSelectTab={setActiveNavTab}
          onToggleCollapse={() => setNavCollapsed((v) => !v)}
          onNewDeck={() => {
            handleNewDeck();
            setActiveNavTab("decks");
          }}
          onOpenAnalyzer={() => setAnalyzerOpen(true)}
        />

        <div className="min-w-0 flex-1">
          {activeNavTab === "decks" ? (
            <DecksManagerView
              savedDecks={savedDecks}
              loading={loadingDecks}
              error={decksError}
              activeDeckId={activeDeckId}
              activeDeckName={deckName}
              activeDeckFormat={format}
              activeDeckEntries={deckEntries}
              maybeboardEntries={maybeboardEntries}
              deckQuantities={deckQuantities}
              inventoryQuantities={inventoryQuantities}
              validation={validation}
              stats={stats}
              meta={meta}
              savingDeck={savingDeck}
              busyDeckId={busyDeckId}
              onRetryLoad={() => void loadMetaAndDecks()}
              onSelectDeck={(id) => void handleSelectSavedDeck(id)}
              onCreateNewDeck={handleNewDeck}
              onDeckNameChange={setDeckName}
              onDeckFormatChange={setFormat}
              onAddCard={handleAddCard}
              onRemoveCard={handleRemoveCard}
              onAddToMaybeboard={handleAddToMaybeboard}
              onRemoveFromMaybeboard={handleRemoveFromMaybeboard}
              onPromoteFromMaybeboard={handlePromoteFromMaybeboard}
              onSaveActiveDeck={() => void handleSaveDeck()}
              onAnalyzeActiveDeck={() => setAnalyzerOpen(true)}
              onOpenSnapshots={() => setSnapshotsModalOpen(true)}
              onOpenMissingCards={() => setMissingModalOpen(true)}
              onOpenImport={() => setIoModalMode("import")}
              onInspectCard={setInspectedCard}
              onExportDeck={(name, cardsToExport) =>
                void handleExportSpecificDeck(name, cardsToExport)
              }
              onDuplicateDeck={handleDuplicateDeck}
              onDeleteDeck={handleDeleteSavedDeckById}
            />
          ) : activeNavTab === "inventory" ? (
            <Suspense
              fallback={
                <div className="p-6">
                  <div className="h-64 animate-pulse rounded-lg border border-[#23232A] bg-[#121215]" />
                </div>
              }
            >
              <InventoryView
                items={inventoryItems}
                summary={inventorySummary}
                loading={loadingInventory}
                error={inventoryError}
                meta={meta}
                deckQuantities={deckQuantities}
                onRetry={() => void loadInventory()}
                onUpsertItem={handleUpsertInventoryItem}
                onDeleteItem={handleDeleteInventoryItem}
                onInspectCard={setInspectedCard}
                onAddToDeck={handleAddCard}
                onNotify={showToast}
              />
            </Suspense>
          ) : (
            <main className="mx-auto grid max-w-[1520px] grid-cols-1 gap-5 px-4 py-5 xl:grid-cols-[1fr_380px]">
              <section className="space-y-4">
          {/* Pestañas rápidas de las 4 ediciones de Primer Bloque */}
          {meta && meta.editions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditionFilter("");
                  setPage(1);
                }}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                  editionFilter === ""
                    ? "border-[#E5A93B]/60 bg-[#E5A93B]/15 text-[#E5A93B]"
                    : "border-[#23232A] bg-[#121215] text-[#A1A1AA] hover:border-[#34343E] hover:text-[#F4F4F6]"
                }`}
              >
                Todo Primer Bloque ({meta.editions.reduce((s, e) => s + e.cardCount, 0)})
              </button>
              {meta.editions.map((ed) => (
                <button
                  key={ed.slug}
                  type="button"
                  onClick={() => {
                    setEditionFilter(ed.slug);
                    if (raceFilter && !RACES_BY_EDITION[ed.slug]?.has(raceFilter)) {
                      setRaceFilter("");
                    }
                    setPage(1);
                  }}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                    editionFilter === ed.slug
                      ? "border-[#E5A93B]/60 bg-[#E5A93B]/15 text-[#E5A93B]"
                      : "border-[#23232A] bg-[#121215] text-[#A1A1AA] hover:border-[#34343E] hover:text-[#F4F4F6]"
                  }`}
                >
                  {ed.title} <span className="tabular-nums opacity-75">({ed.cardCount})</span>
                </button>
              ))}
            </div>
          )}

          {/* Barra de filtros homologada */}
          <CardSearchFilterBar
            meta={meta}
            filters={{
              q: searchInput,
              searchIn,
              edition: editionFilter,
              type: typeFilter,
              race: raceFilter,
              cost: costFilter,
              damage: damageFilter,
              subtype: subtypeFilter,
              role: roleFilter,
              keyword: keywordFilter,
              sort: sortFilter,
              onlyReworks,
              hideBanned,
            }}
            onChange={(patch: Partial<CardSearchFiltersState>) => {
              if (patch.q !== undefined) setSearchInput(patch.q);
              if (patch.searchIn !== undefined) setSearchIn(patch.searchIn);
              if (patch.edition !== undefined) setEditionFilter(patch.edition);
              if (patch.type !== undefined) setTypeFilter(patch.type);
              if (patch.race !== undefined) setRaceFilter(patch.race);
              if (patch.cost !== undefined) setCostFilter(patch.cost);
              if (patch.damage !== undefined) setDamageFilter(patch.damage);
              if (patch.subtype !== undefined) setSubtypeFilter(patch.subtype);
              if (patch.role !== undefined) setRoleFilter(patch.role);
              if (patch.keyword !== undefined) setKeywordFilter(patch.keyword);
              if (patch.sort !== undefined) setSortFilter(patch.sort);
              if (patch.onlyReworks !== undefined) setOnlyReworks(patch.onlyReworks);
              if (patch.hideBanned !== undefined) setHideBanned(patch.hideBanned);
              if (patch.q === undefined) setPage(1);
            }}
            onClear={() => {
              clearFilters();
              setDamageFilter("");
            }}
            totalFound={totalCardsFound}
            shownCount={cards.length}
          />

          {/* Grilla de cartas */}
          <CardGrid
            cards={cards}
            loading={loadingCards}
            format={format}
            deckQuantities={deckQuantities}
            inventoryQuantities={inventoryQuantities}
            cardFeedbackMap={cardFeedbackMap}
            searchQuery={debouncedQuery}
            searchIn={searchIn}
            onAdd={handleAddCard}
            onRemove={handleRemoveCard}
            onAdjustInventory={(c, d) => void handleAdjustInventoryQuick(c, d)}
            onInspect={setInspectedCard}
          />

          {/* Paginación */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="inline-flex items-center gap-1 rounded-md border border-[#23232A] bg-[#121215] px-3 py-1.5 text-xs font-medium text-[#F4F4F6] transition-colors duration-150 hover:border-[#E5A93B]/60 hover:text-[#E5A93B] disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                Anterior
              </button>
              <span className="font-mono text-xs tabular-nums text-[#71717A]">
                Página <strong className="text-[#F4F4F6]">{page}</strong> de{" "}
                <strong className="text-[#F4F4F6]">{totalPages}</strong>
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="inline-flex items-center gap-1 rounded-md border border-[#23232A] bg-[#121215] px-3 py-1.5 text-xs font-medium text-[#F4F4F6] transition-colors duration-150 hover:border-[#E5A93B]/60 hover:text-[#E5A93B] disabled:opacity-40"
              >
                Siguiente
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </section>

                {/* Sidebar fija del mazo */}
                <div className="xl:sticky xl:top-[76px] xl:h-[calc(100vh-96px)]">
                  <DeckSidebar
                    savedDecks={savedDecks}
                    activeDeckId={activeDeckId}
                    deckName={deckName}
                    deckDescription={deckDescription}
                    format={format}
                    entries={deckEntries}
                    validation={validation}
                    stats={stats}
                    saving={savingDeck}
                    onDeckNameChange={setDeckName}
                    onDeckDescriptionChange={setDeckDescription}
                    onFormatChange={setFormat}
                    onSelectSavedDeck={(id) => void handleSelectSavedDeck(id)}
                    onNewDeck={handleNewDeck}
                    onSaveDeck={handleSaveDeck}
                    onDeleteDeck={handleDeleteDeck}
                    onAdd={handleAddCard}
                    onRemove={handleRemoveCard}
                    onRemoveAll={handleRemoveCardAll}
                    onInspect={setInspectedCard}
                    onOpenExport={handleOpenExport}
                    onOpenImport={() => setIoModalMode("import")}
                    onOpenAnalyzer={() => setAnalyzerOpen(true)}
                  />
                </div>
              </main>
          )}
        </div>
      </div>

      <Suspense fallback={null}>
        {analyzerOpen && (
          <DeckAnalyzerModal
            open={analyzerOpen}
            suppressEscape={inspectedCard !== null || comboExplorerCard !== null}
            deckName={deckName}
            format={format}
            entries={deckEntries}
            deckQuantities={deckQuantities}
            onClose={() => setAnalyzerOpen(false)}
            onAddCard={handleAddCard}
            onInspectCard={setInspectedCard}
          />
        )}

        {missingModalOpen && (
          <DeckMissingModal
            open={missingModalOpen}
            deckName={deckName}
            entries={deckEntries}
            onClose={() => setMissingModalOpen(false)}
            onInspectCard={setInspectedCard}
            onNotify={showToast}
          />
        )}

        {snapshotsModalOpen && (
          <DeckSnapshotsModal
            isOpen={snapshotsModalOpen}
            deckId={activeDeckId}
            deckName={deckName}
            deckFormat={format}
            currentEntries={deckEntries}
            onClose={() => setSnapshotsModalOpen(false)}
            onRestoreCards={handleRestoreSnapshot}
          />
        )}
      </Suspense>

      <CardModal
        card={inspectedCard}
        format={format}
        quantityInDeck={inspectedCard ? (deckQuantities.get(inspectedCard.id) ?? 0) : 0}
        inventoryQty={inspectedCard ? (inventoryQuantities.get(inspectedCard.id) ?? 0) : 0}
        activeVariantId={
          inspectedCard
            ? (deckEntries.find((e) => e.card.id === inspectedCard.id)?.variantId ?? null)
            : null
        }
        feedback={inspectedCard ? cardFeedbackMap.get(inspectedCard.id) : undefined}
        feedbackBusy={inspectedCard !== null && savingCardFeedbackId === inspectedCard.id}
        onClose={() => setInspectedCard(null)}
        onAdd={handleAddCard}
        onRemove={handleRemoveCard}
        onAdjustInventory={(c, d) => void handleAdjustInventoryQuick(c, d)}
        onSelectVariant={handleSelectCardVariant}
        onSaveFeedback={(c, verdict, note) => void handleSaveCardFeedback(c, verdict, note)}
        onClearFeedback={(c) => void handleClearCardFeedback(c)}
        onExploreCombos={(c) => {
          setInspectedCard(null);
          setComboExplorerCard(c);
        }}
      />

      <Suspense fallback={null}>
        {comboExplorerCard && (
          <CardComboExplorerModal
            card={comboExplorerCard}
            suppressEscape={inspectedCard !== null}
            format={format}
            deckQuantities={deckQuantities}
            onClose={() => setComboExplorerCard(null)}
            onSelectCard={setComboExplorerCard}
            onInspectCard={setInspectedCard}
            onAddCard={handleAddCard}
          />
        )}
      </Suspense>

      <DeckImportExportModal
        mode={ioModalMode}
        exportText={exportText}
        onClose={() => setIoModalMode(null)}
        onImport={handleImportText}
      />
      </div>
    </CardPreviewProvider>
  );
}
