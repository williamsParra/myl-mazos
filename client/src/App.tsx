import {
  Ban,
  ChevronLeft,
  ChevronRight,
  Database,
  Flame,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Swords,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { mylApi } from "./api/mylApi";
import { AppNavSidebar, type AppNavTab } from "./components/AppNavSidebar";
import { CardComboExplorerModal } from "./components/CardComboExplorerModal";
import { CardGrid } from "./components/CardGrid";
import { CardModal } from "./components/CardModal";
import { DeckAnalyzerModal } from "./components/DeckAnalyzerModal";
import { DeckImportExportModal } from "./components/DeckImportExportModal";
import { DeckSidebar } from "./components/DeckSidebar";
import { DecksManagerView } from "./components/DecksManagerView";
import {
  getEffectiveMaxCopies,
  getFormatLabel,
  type CardDTO,
  type CatalogMetaResponse,
  type ComboFeedbackItem,
  type ComboFeedbackVerdict,
  type DeckCardEntry,
  type DeckFormatMode,
  type DeckStatsResult,
  type DeckSummaryDTO,
  type DeckValidationResult,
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
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [editionFilter, setEditionFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [raceFilter, setRaceFilter] = useState("");
  const [costFilter, setCostFilter] = useState("");
  const [subtypeFilter, setSubtypeFilter] = useState("");
  const [hideBanned, setHideBanned] = useState(false);
  const [onlyReworks, setOnlyReworks] = useState(false);

  // Estado del constructor de mazos
  const [savedDecks, setSavedDecks] = useState<DeckSummaryDTO[]>([]);
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [deckName, setDeckName] = useState("Nuevo Mazo Primer Bloque");
  const [deckDescription, setDeckDescription] = useState("");
  const [format, setFormat] = useState<DeckFormatMode>("racial-edicion");
  const [deckEntries, setDeckEntries] = useState<DeckCardEntry[]>([]);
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

  const loadCards = useCallback(
    async (signal?: AbortSignal) => {
      setLoadingCards(true);
      try {
        const result = await mylApi.getCards(
          {
            q: debouncedQuery || undefined,
            edition: editionFilter || undefined,
            type: typeFilter || undefined,
            race: raceFilter || undefined,
            cost: costFilter || undefined,
            subtype: subtypeFilter || undefined,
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
      debouncedQuery,
      editionFilter,
      hideBanned,
      onlyReworks,
      page,
      raceFilter,
      showToast,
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
  }, []);

  const handleCreateNewDeckAndBuild = useCallback(() => {
    handleNewDeck();
    setActiveNavTab("catalog");
  }, [handleNewDeck]);

  const handleEditDeckInCatalog = useCallback(
    async (id: string) => {
      setBusyDeckId(id);
      try {
        const ok = await handleSelectSavedDeck(id);
        if (ok) setActiveNavTab("catalog");
      } finally {
        setBusyDeckId((prev) => (prev === id ? null : prev));
      }
    },
    [handleSelectSavedDeck],
  );

  const handleAnalyzeSavedDeck = useCallback(
    async (id: string) => {
      if (id === activeDeckId && deckEntries.length > 0) {
        setAnalyzerOpen(true);
        return;
      }
      setBusyDeckId(id);
      try {
        const ok = await handleSelectSavedDeck(id);
        if (ok) setAnalyzerOpen(true);
      } finally {
        setBusyDeckId((prev) => (prev === id ? null : prev));
      }
    },
    [activeDeckId, deckEntries.length, handleSelectSavedDeck],
  );

  const handleQuickUpdateDeckMeta = useCallback(
    async (
      id: string,
      patch: { name: string; description: string; format: DeckFormatMode },
    ) => {
      setBusyDeckId(id);
      try {
        const detail = await mylApi.getDeck(id);
        const saved = await mylApi.updateDeck(id, {
          name: patch.name,
          description: patch.description,
          format: patch.format,
          cards: detail.cards.map((e) => ({ cardId: e.card.id, quantity: e.quantity })),
        });
        if (activeDeckId === id) {
          setDeckName(saved.name);
          setDeckDescription(saved.description);
          setFormat(
            saved.format === "libre" || saved.format === "racial-libre"
              ? saved.format
              : "racial-edicion",
          );
          setValidation(saved.validation);
          setStats(saved.stats);
        }
        const updatedList = await mylApi.listDecks();
        setSavedDecks(updatedList);
        showToast("ok", `Mazo "${saved.name}" actualizado.`);
      } catch (err) {
        showToast("error", err instanceof Error ? err.message : "No se pudo actualizar el mazo");
      } finally {
        setBusyDeckId((prev) => (prev === id ? null : prev));
      }
    },
    [activeDeckId, showToast],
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
          cards: detail.cards.map((e) => ({ cardId: e.card.id, quantity: e.quantity })),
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
        cards: deckEntries.map((e) => ({ cardId: e.card.id, quantity: e.quantity })),
      };
      const saved = activeDeckId
        ? await mylApi.updateDeck(activeDeckId, payload)
        : await mylApi.createDeck(payload);
      setActiveDeckId(saved.id);
      setDeckName(saved.name);
      setDeckDescription(saved.description);
      setDeckEntries(saved.cards);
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
  }, [activeDeckId, deckDescription, deckEntries, deckName, format, showToast]);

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
    setDebouncedQuery("");
    setEditionFilter("");
    setTypeFilter("");
    setRaceFilter("");
    setCostFilter("");
    setSubtypeFilter("");
    setHideBanned(false);
    setOnlyReworks(false);
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    searchInput ||
      editionFilter ||
      typeFilter ||
      raceFilter ||
      costFilter ||
      subtypeFilter ||
      hideBanned ||
      onlyReworks,
  );

  const visibleRaces = useMemo(() => {
    const allRaces = meta?.races ?? [];
    if (!editionFilter) return allRaces;
    const allowed = RACES_BY_EDITION[editionFilter];
    if (!allowed) return allRaces;
    return allRaces.filter((r) => allowed.has(r.slug));
  }, [editionFilter, meta?.races]);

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
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(245,158,11,0.09),_transparent_50%)] bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-400">
              <Swords className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold tracking-wide text-amber-300 sm:text-xl">
                Primer Bloque · Deckbuilder
              </h1>
              <p className="text-xs text-slate-400">
                Espada Sagrada · Helénica · Hijos de Daana · Dominios de Ra · Actualizado Dic 2026
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {meta?.banlistMeta && (
              <a
                href={meta.banlistMeta.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="hidden items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200 transition hover:bg-rose-500/20 xl:inline-flex"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-rose-400" />
                TAR/DAR {banlistDateLabel} ({meta.banlistMeta.bannedCount} ban ·{" "}
                {meta.banlistMeta.limited1Count} x1 · {meta.banlistMeta.limited2Count} x2)
              </a>
            )}
            {meta && (
              <span className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 md:inline-flex">
                <Database className="h-3.5 w-3.5 text-amber-400" />
                {meta.editions.reduce((s, e) => s + e.cardCount, 0)} cartas canónicas
              </span>
            )}
            <button
              type="button"
              onClick={handleSyncCatalog}
              disabled={syncing}
              className="inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Sincronizando..." : "Sincronizar Catálogo & TAR"}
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
                ? "border-emerald-500/40 bg-slate-900 text-emerald-300"
                : "border-rose-500/40 bg-slate-900 text-rose-300"
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      {/* Main layout con menú lateral izquierdo */}
      <div className="flex min-h-[calc(100vh-65px)] flex-col lg:flex-row">
        <AppNavSidebar
          activeTab={activeNavTab}
          collapsed={navCollapsed}
          savedDecksCount={savedDecks.length}
          totalCatalogCards={totalCatalogCards}
          activeDeckName={deckName}
          activeDeckCardCount={activeDeckCardCount}
          activeDeckFormat={format}
          activeDeckSaved={activeDeckId !== null}
          onSelectTab={setActiveNavTab}
          onToggleCollapse={() => setNavCollapsed((v) => !v)}
          onNewDeck={handleCreateNewDeckAndBuild}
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
              activeDeckCardCount={activeDeckCardCount}
              busyDeckId={busyDeckId}
              onRetryLoad={() => void loadMetaAndDecks()}
              onCreateNewDeck={handleCreateNewDeckAndBuild}
              onOpenImport={() => setIoModalMode("import")}
              onEditDeck={(id) => void handleEditDeckInCatalog(id)}
              onAnalyzeDeck={(id) => void handleAnalyzeSavedDeck(id)}
              onAnalyzeActiveDeck={() => setAnalyzerOpen(true)}
              onContinueActiveDeck={() => setActiveNavTab("catalog")}
              onSaveActiveDeck={() => void handleSaveDeck()}
              onInspectCard={setInspectedCard}
              onExportDeck={(name, cardsToExport) =>
                void handleExportSpecificDeck(name, cardsToExport)
              }
              onUpdateDeckMeta={handleQuickUpdateDeckMeta}
              onDuplicateDeck={handleDuplicateDeck}
              onDeleteDeck={handleDeleteSavedDeckById}
            />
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
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  editionFilter === ""
                    ? "border-amber-400/60 bg-amber-500/20 text-amber-200"
                    : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700"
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
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    editionFilter === ed.slug
                      ? "border-amber-400/60 bg-amber-500/20 text-amber-200"
                      : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700"
                  }`}
                >
                  {ed.title} <span className="tabular-nums opacity-75">({ed.cardCount})</span>
                </button>
              ))}
            </div>
          )}

          {/* Barra de filtros */}
          <div className="space-y-2.5 rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-6">
              <div className="relative sm:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Buscar por nombre (ej. Espina de Serpiente), arquetipo o habilidad..."
                  className="h-9 w-full rounded-lg border border-slate-700 bg-slate-950 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <select
                value={editionFilter}
                onChange={(e) => {
                  const nextEd = e.target.value;
                  setEditionFilter(nextEd);
                  if (nextEd && raceFilter && !RACES_BY_EDITION[nextEd]?.has(raceFilter)) {
                    setRaceFilter("");
                  }
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
              >
                <option value="">Todas las ediciones ({meta?.editions.length ?? 0})</option>
                {meta?.editions.map((ed) => (
                  <option key={ed.slug} value={ed.slug}>
                    {ed.title} ({ed.cardCount})
                  </option>
                ))}
              </select>

              <select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
              >
                <option value="">Todos los tipos</option>
                {meta?.types.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.name} {t.cardCount !== undefined ? `(${t.cardCount})` : ""}
                  </option>
                ))}
              </select>

              <select
                value={raceFilter}
                onChange={(e) => {
                  setRaceFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
              >
                <option value="">
                  {editionFilter ? "Razas del bloque" : `Todas las razas (${visibleRaces.length})`}
                </option>
                {visibleRaces.map((r) => (
                  <option key={r.slug} value={r.slug}>
                    {r.name} {r.cardCount !== undefined ? `(${r.cardCount})` : ""}
                  </option>
                ))}
              </select>

              <select
                value={costFilter}
                onChange={(e) => {
                  setCostFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
              >
                <option value="">Cualquier coste</option>
                {[0, 1, 2, 3, 4, 5].map((c) => (
                  <option key={c} value={String(c)}>
                    Coste {c}
                  </option>
                ))}
                <option value="6+">Coste 6+</option>
              </select>
            </div>

            {/* Filtros rápidos (Arquetipos / Reworks / Ocultar prohibidas) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-2">
                {(meta?.subtypes?.length ? meta.subtypes : ["Draco", "Sir", "Goblin", "Amazona", "Musa", "Minotauro"]).map(
                  (st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setSubtypeFilter((prev) => (prev === st ? "" : st));
                        setPage(1);
                      }}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                        subtypeFilter === st
                          ? "border-amber-400 bg-amber-500/20 text-amber-200"
                          : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      <Flame className="h-3 w-3 text-amber-400" />
                      {st}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  onClick={() => {
                    setOnlyReworks((v) => !v);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                    onlyReworks
                      ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                      : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                  Solo Reworks
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHideBanned((v) => !v);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                    hideBanned
                      ? "border-rose-400 bg-rose-500/20 text-rose-200"
                      : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  <Ban className="h-3.5 w-3.5 text-rose-400" />
                  Ocultar prohibidas
                </button>
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-400">
                <span>
                  Mostrando <strong className="tabular-nums text-slate-200">{cards.length}</strong> de{" "}
                  <strong className="tabular-nums text-slate-200">{totalCardsFound}</strong> cartas
                </span>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300"
                  >
                    <X className="h-3.5 w-3.5" />
                    Limpiar
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Grilla de cartas */}
          <CardGrid
            cards={cards}
            loading={loadingCards}
            format={format}
            deckQuantities={deckQuantities}
            cardFeedbackMap={cardFeedbackMap}
            onAdd={handleAddCard}
            onRemove={handleRemoveCard}
            onInspect={setInspectedCard}
          />

          {/* Paginación */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/40 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                Anterior
              </button>
              <span className="text-xs tabular-nums text-slate-400">
                Página <strong className="text-slate-200">{page}</strong> de{" "}
                <strong className="text-slate-200">{totalPages}</strong>
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/40 disabled:opacity-40"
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

      <CardModal
        card={inspectedCard}
        format={format}
        quantityInDeck={inspectedCard ? (deckQuantities.get(inspectedCard.id) ?? 0) : 0}
        feedback={inspectedCard ? cardFeedbackMap.get(inspectedCard.id) : undefined}
        feedbackBusy={inspectedCard !== null && savingCardFeedbackId === inspectedCard.id}
        onClose={() => setInspectedCard(null)}
        onAdd={handleAddCard}
        onRemove={handleRemoveCard}
        onSaveFeedback={(c, verdict, note) => void handleSaveCardFeedback(c, verdict, note)}
        onClearFeedback={(c) => void handleClearCardFeedback(c)}
        onExploreCombos={(c) => {
          setInspectedCard(null);
          setComboExplorerCard(c);
        }}
      />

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

      <DeckImportExportModal
        mode={ioModalMode}
        exportText={exportText}
        onClose={() => setIoModalMode(null)}
        onImport={handleImportText}
      />
    </div>
  );
}
