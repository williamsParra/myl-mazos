import {
  ChevronLeft,
  ChevronRight,
  Database,
  RefreshCw,
  Search,
  Sparkles,
  Swords,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { mylApi } from "./api/mylApi";
import { CardGrid } from "./components/CardGrid";
import { CardModal } from "./components/CardModal";
import { DeckImportExportModal } from "./components/DeckImportExportModal";
import { DeckSidebar } from "./components/DeckSidebar";
import type {
  CardDTO,
  CatalogMetaResponse,
  DeckCardEntry,
  DeckStatsResult,
  DeckSummaryDTO,
  DeckValidationResult,
} from "./types/myl";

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

  // Estado del constructor de mazos
  const [savedDecks, setSavedDecks] = useState<DeckSummaryDTO[]>([]);
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [deckName, setDeckName] = useState("Nuevo Mazo Espada Sagrada");
  const [deckDescription, setDeckDescription] = useState("");
  const [deckEntries, setDeckEntries] = useState<DeckCardEntry[]>([]);
  const [validation, setValidation] = useState<DeckValidationResult | null>(null);
  const [stats, setStats] = useState<DeckStatsResult | null>(null);

  // UI auxiliares
  const [inspectedCard, setInspectedCard] = useState<CardDTO | null>(null);
  const [ioModalMode, setIoModalMode] = useState<"import" | "export" | null>(null);
  const [exportText, setExportText] = useState("");
  const [savingDeck, setSavingDeck] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const showToast = useCallback((kind: "ok" | "error", text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  // Debounce del texto de búsqueda
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadMetaAndDecks = useCallback(async () => {
    try {
      const [metaData, decksData] = await Promise.all([
        mylApi.getCatalogMeta(),
        mylApi.listDecks(),
      ]);
      setMeta(metaData);
      setSavedDecks(decksData);
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Error cargando metadatos del servidor",
      );
    }
  }, [showToast]);

  useEffect(() => {
    void loadMetaAndDecks();
  }, [loadMetaAndDecks]);

  const loadCards = useCallback(async () => {
    setLoadingCards(true);
    try {
      const result = await mylApi.getCards({
        q: debouncedQuery || undefined,
        edition: editionFilter || undefined,
        type: typeFilter || undefined,
        race: raceFilter || undefined,
        cost: costFilter || undefined,
        page,
        pageSize: 25,
      });
      setCards(result.items);
      setTotalCardsFound(result.total);
      setTotalPages(result.totalPages);
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "No se pudieron cargar las cartas",
      );
    } finally {
      setLoadingCards(false);
    }
  }, [costFilter, debouncedQuery, editionFilter, page, raceFilter, showToast, typeFilter]);

  useEffect(() => {
    void loadCards();
  }, [loadCards]);

  // Analiza el mazo en tiempo real contra el motor de reglas Primer Bloque del backend
  useEffect(() => {
    let cancelled = false;
    const payload = deckEntries.map((e) => ({ cardId: e.card.id, quantity: e.quantity }));

    mylApi
      .analyzeDeck(payload)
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
  }, [deckEntries]);

  const deckQuantities = useMemo(() => {
    const map = new Map<number, number>();
    for (const entry of deckEntries) {
      map.set(entry.card.id, entry.quantity);
    }
    return map;
  }, [deckEntries]);

  const handleAddCard = useCallback((card: CardDTO) => {
    setDeckEntries((prev) => {
      const existing = prev.find((e) => e.card.id === card.id);
      if (existing) {
        if (existing.quantity >= card.maxCopies) return prev;
        return prev.map((e) =>
          e.card.id === card.id ? { ...e, quantity: e.quantity + 1 } : e,
        );
      }
      return [...prev, { card, quantity: 1 }];
    });
  }, []);

  const handleRemoveCard = useCallback((cardId: number) => {
    setDeckEntries((prev) =>
      prev
        .map((e) => (e.card.id === cardId ? { ...e, quantity: e.quantity - 1 } : e))
        .filter((e) => e.quantity > 0),
    );
  }, []);

  const handleSelectSavedDeck = useCallback(
    async (id: string) => {
      try {
        const detail = await mylApi.getDeck(id);
        setActiveDeckId(detail.id);
        setDeckName(detail.name);
        setDeckDescription(detail.description);
        setDeckEntries(detail.cards);
        setValidation(detail.validation);
        setStats(detail.stats);
      } catch (err) {
        showToast("error", err instanceof Error ? err.message : "No se pudo abrir el mazo");
      }
    },
    [showToast],
  );

  const handleNewDeck = useCallback(() => {
    setActiveDeckId(null);
    setDeckName("Nuevo Mazo Espada Sagrada");
    setDeckDescription("");
    setDeckEntries([]);
  }, []);

  const handleSaveDeck = useCallback(async () => {
    if (!deckName.trim()) return;
    setSavingDeck(true);
    try {
      const payload = {
        name: deckName.trim(),
        description: deckDescription.trim(),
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
  }, [activeDeckId, deckDescription, deckEntries, deckName, showToast]);

  const handleDeleteDeck = useCallback(async () => {
    if (!activeDeckId) return;
    try {
      await mylApi.deleteDeck(activeDeckId);
      handleNewDeck();
      const updatedList = await mylApi.listDecks();
      setSavedDecks(updatedList);
      showToast("ok", "Mazo eliminado.");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "No se pudo eliminar el mazo");
    }
  }, [activeDeckId, handleNewDeck, showToast]);

  const handleSyncCatalog = useCallback(async () => {
    setSyncing(true);
    try {
      const report = await mylApi.syncCatalog(false);
      await Promise.all([loadMetaAndDecks(), loadCards()]);
      showToast(
        "ok",
        `Catálogo actualizado: ${report.totalCardsSynced} cartas sincronizadas en ${report.editions.length} ediciones.`,
      );
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Error al sincronizar catálogo");
    } finally {
      setSyncing(false);
    }
  }, [loadCards, loadMetaAndDecks, showToast]);

  const handleOpenExport = useCallback(async () => {
    try {
      const payload = deckEntries.map((e) => ({ cardId: e.card.id, quantity: e.quantity }));
      const { text } = await mylApi.exportDeckText(deckName.trim() || "Mazo Primer Bloque", payload);
      setExportText(text);
      setIoModalMode("export");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Error al exportar texto");
    }
  }, [deckEntries, deckName, showToast]);

  const handleImportText = useCallback(
    async (rawText: string) => {
      const res = await mylApi.importDeckText(rawText);
      if (res.matched.length === 0) {
        throw new Error("No se encontró ninguna carta coincidente en tu base local.");
      }
      setDeckEntries(res.matched);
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
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    searchInput || editionFilter || typeFilter || raceFilter || costFilter,
  );

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(245,158,11,0.09),_transparent_50%)] bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-400">
              <Swords className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold tracking-wide text-amber-300 sm:text-xl">
                Espada Sagrada · Deckbuilder
              </h1>
              <p className="text-xs text-slate-400">
                Mitos y Leyendas · Formato Primer Bloque · Catálogo local en PostgreSQL
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {meta && (
              <span className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 md:inline-flex">
                <Database className="h-3.5 w-3.5 text-amber-400" />
                {meta.editions.reduce((s, e) => s + e.cardCount, 0)} cartas locales
              </span>
            )}
            <button
              type="button"
              onClick={handleSyncCatalog}
              disabled={syncing}
              className="inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Sincronizando..." : "Sincronizar Espada Sagrada"}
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

      {/* Main layout: Catálogo izquierda + Constructor de Mazo derecha */}
      <main className="mx-auto grid max-w-[1600px] grid-cols-1 gap-5 px-4 py-5 lg:grid-cols-[1fr_380px]">
        <section className="space-y-4">
          {/* Barra de filtros */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-6">
              <div className="relative sm:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Buscar por nombre o habilidad..."
                  className="h-9 w-full rounded-lg border border-slate-700 bg-slate-950 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <select
                value={editionFilter}
                onChange={(e) => {
                  setEditionFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
              >
                <option value="">Todas las ediciones</option>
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
                    {t.name}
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
                <option value="">Todas las razas</option>
                {meta?.races
                  .filter((r) => r.slug !== "noraza")
                  .map((r) => (
                    <option key={r.slug} value={r.slug}>
                      {r.name}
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

            <div className="mt-2.5 flex items-center justify-between text-xs text-slate-400">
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
                  Limpiar filtros
                </button>
              )}
            </div>
          </div>

          {/* Grilla de cartas */}
          <CardGrid
            cards={cards}
            loading={loadingCards}
            deckQuantities={deckQuantities}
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
        <div className="lg:sticky lg:top-[76px] lg:h-[calc(100vh-96px)]">
          <DeckSidebar
            savedDecks={savedDecks}
            activeDeckId={activeDeckId}
            deckName={deckName}
            deckDescription={deckDescription}
            entries={deckEntries}
            validation={validation}
            stats={stats}
            saving={savingDeck}
            onDeckNameChange={setDeckName}
            onDeckDescriptionChange={setDeckDescription}
            onSelectSavedDeck={handleSelectSavedDeck}
            onNewDeck={handleNewDeck}
            onSaveDeck={handleSaveDeck}
            onDeleteDeck={handleDeleteDeck}
            onAdd={handleAddCard}
            onRemove={handleRemoveCard}
            onInspect={setInspectedCard}
            onOpenExport={handleOpenExport}
            onOpenImport={() => setIoModalMode("import")}
          />
        </div>
      </main>

      <CardModal
        card={inspectedCard}
        quantityInDeck={inspectedCard ? (deckQuantities.get(inspectedCard.id) ?? 0) : 0}
        onClose={() => setInspectedCard(null)}
        onAdd={handleAddCard}
        onRemove={handleRemoveCard}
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
