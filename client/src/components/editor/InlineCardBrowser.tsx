import {
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Minus,
  Package,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { mylApi } from "../../api/mylApi";
import type { ActiveCardDrag } from "../../hooks/useDeckDragDrop";
import {
  getEffectiveMaxCopies,
  type CardDTO,
  type CatalogMetaResponse,
  type DeckFormatMode,
} from "../../types/myl";
import {
  CardSearchFilterBar,
  EMPTY_CARD_FILTERS,
  type CardSearchFiltersState,
} from "../shared/CardSearchFilterBar";
import { CardHoverPreview, useCardHoverPreview } from "../shared/CardHoverPreview";
import { extractAbilitySnippet } from "../../utils/cardSearch";

interface InlineCardBrowserProps {
  meta: CatalogMetaResponse | null;
  format: DeckFormatMode;
  detectedRaceSlug: string | null;
  detectedEditionSlug: string | null;
  deckQuantities: Map<number, number>;
  inventoryQuantities?: Map<number, number>;
  layout: "side" | "bottom";
  dragging: ActiveCardDrag | null;
  isRemoveDropOver: boolean;
  removeDropHandlers: {
    onDragOver: (e: React.DragEvent) => void;
    onDragLeave: (e: React.DragEvent) => void;
    onDrop: (e: React.DragEvent) => void;
  };
  onStartDrag: (card: CardDTO, e: React.DragEvent) => void;
  onEndDrag: () => void;
  onAddCard: (card: CardDTO) => void;
  onRemoveCard: (cardId: number) => void;
  onAddToMaybeboard?: (card: CardDTO) => void;
  onInspectCard: (card: CardDTO) => void;
}

function getEffectiveMax(card: CardDTO, format: DeckFormatMode): number {
  return getEffectiveMaxCopies(card, format);
}

export function InlineCardBrowser({
  meta,
  format,
  detectedRaceSlug,
  detectedEditionSlug,
  deckQuantities,
  inventoryQuantities,
  layout,
  dragging,
  isRemoveDropOver,
  removeDropHandlers,
  onStartDrag,
  onEndDrag,
  onAddCard,
  onRemoveCard,
  onAddToMaybeboard,
  onInspectCard,
}: InlineCardBrowserProps) {
  const [filters, setFilters] = useState<CardSearchFiltersState>(EMPTY_CARD_FILTERS);
  const [debouncedQ, setDebouncedQ] = useState("");
  const [onlyCompatible, setOnlyCompatible] = useState(false);
  const [onlyInInventory, setOnlyInInventory] = useState(false);
  const [page, setPage] = useState(1);

  const [cards, setCards] = useState<CardDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const { hoverPreview, scheduleHoverPreview, clearHoverPreview } = useCardHoverPreview();

  // Debounce solo para el campo de texto
  useEffect(() => {
    const id = window.setTimeout(() => {
      setDebouncedQ(filters.q.trim());
      setPage(1);
    }, 200);
    return () => window.clearTimeout(id);
  }, [filters.q]);

  const handleFilterChange = (patch: Partial<CardSearchFiltersState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    if (patch.q === undefined) {
      setPage(1);
    }
  };

  const handleClearFilters = () => {
    setFilters(EMPTY_CARD_FILTERS);
    setDebouncedQ("");
    setOnlyCompatible(false);
    setPage(1);
  };

  const effectiveEdition =
    onlyCompatible && format === "racial-edicion" && detectedEditionSlug
      ? detectedEditionSlug
      : filters.edition;

  const effectiveRace =
    onlyCompatible && filters.type === "aliado" && detectedRaceSlug
      ? detectedRaceSlug
      : filters.race;

  const fetchCards = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const pageSize = layout === "bottom" ? 24 : 18;
      const res = await mylApi.getCards({
        q: debouncedQ || undefined,
        searchIn: filters.searchIn && filters.searchIn !== "all" ? filters.searchIn : undefined,
        edition: effectiveEdition || undefined,
        type: filters.type || undefined,
        race: effectiveRace || undefined,
        cost: filters.cost || undefined,
        damage: filters.damage || undefined,
        subtype: filters.subtype || undefined,
        role: filters.role || undefined,
        keyword: filters.keyword || undefined,
        sort: filters.sort && filters.sort !== "default" ? filters.sort : undefined,
        onlyReworks: filters.onlyReworks || undefined,
        hideBanned: filters.hideBanned && format !== "libre",
        inInventory: onlyInInventory || undefined,
        page,
        pageSize,
      });

      let items = res.items;
      if (onlyCompatible && detectedRaceSlug && format !== "libre") {
        items = items.filter(
          (c) => c.typeSlug !== "aliado" || c.raceSlug === detectedRaceSlug,
        );
      }

      setCards(items);
      setTotal(res.total);
      setTotalPages(Math.max(1, res.totalPages));
    } catch (err) {
      setError((err as Error).message || "No se pudo cargar el catálogo.");
    } finally {
      setLoading(false);
    }
  }, [
    debouncedQ,
    filters.searchIn,
    effectiveEdition,
    effectiveRace,
    filters.type,
    filters.cost,
    filters.damage,
    filters.subtype,
    filters.role,
    filters.keyword,
    filters.sort,
    filters.onlyReworks,
    filters.hideBanned,
    format,
    page,
    layout,
    onlyCompatible,
    onlyInInventory,
    inventoryQuantities,
    detectedRaceSlug,
  ]);

  useEffect(() => {
    void fetchCards();
  }, [fetchCards, retryTick]);

  const isDraggingFromDeck = dragging?.source === "deck";

  return (
    <aside
      aria-label="Buscador de cartas integrado"
      {...removeDropHandlers}
      className={`relative flex flex-col bg-[#121215] ${
        layout === "side"
          ? "h-full border-l border-[#23232A]"
          : "border-t border-[#23232A]"
      }`}
    >
      {/* Overlay de Drop para quitar carta arrastrada desde el mazo */}
      {isDraggingFromDeck && (
        <div
          className={`pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 border-2 border-dashed transition-colors duration-150 ${
            isRemoveDropOver
              ? "border-rose-400 bg-rose-950/80 text-rose-100"
              : "border-rose-500/50 bg-[#0B0B0D]/80 text-rose-200"
          }`}
        >
          <Trash2 className="h-7 w-7" />
          <p className="text-sm font-semibold">
            Soltar aquí para quitar 1 copia de {dragging.card.name}
          </p>
        </div>
      )}

      {/* Barra de filtros homologada */}
      <div className="shrink-0">
        <CardSearchFilterBar
          meta={meta}
          filters={filters}
          onChange={handleFilterChange}
          onClear={handleClearFilters}
          totalFound={total}
          shownCount={cards.length}
          compact
          helperText="arrastra al mazo o pulsa +"
          compatibleToggle={{
            available: Boolean((detectedRaceSlug || detectedEditionSlug) && format !== "libre"),
            active: onlyCompatible,
            onToggle: () => {
              setOnlyCompatible((v) => !v);
              setPage(1);
            },
          }}
        />
        {inventoryQuantities && inventoryQuantities.size > 0 && (
          <div className="flex items-center justify-between border-t border-[#23232A] bg-[#0B0B0D]/60 px-3 py-1.5">
            <button
              type="button"
              onClick={() => {
                setOnlyInInventory((v) => !v);
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                onlyInInventory
                  ? "border-[#E5A93B] bg-[#E5A93B]/15 text-[#E5A93B]"
                  : "border-[#23232A] bg-[#19191E] text-[#A1A1AA] hover:border-[#34343E] hover:text-[#F4F4F6]"
              }`}
            >
              <Package className="h-3 w-3" />
              Solo en mi inventario ({inventoryQuantities.size})
            </button>
          </div>
        )}
      </div>

      {/* Grilla de resultados */}
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {error ? (
          <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-4 text-center text-xs text-rose-200">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => setRetryTick((t) => t + 1)}
              className="mt-2 inline-flex items-center gap-1 rounded-md border border-rose-500/40 px-2.5 py-1 text-xs font-medium hover:bg-rose-500/15"
            >
              <RotateCcw className="h-3 w-3" /> Reintentar
            </button>
          </div>
        ) : loading ? (
          <div
            className={`grid gap-2 ${
              layout === "bottom"
                ? "grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8"
                : "grid-cols-2 sm:grid-cols-3"
            }`}
          >
            {Array.from({ length: layout === "bottom" ? 8 : 9 }).map((_, idx) => (
              <div
                key={idx}
                className="aspect-[5/7] animate-pulse rounded-md border border-[#23232A] bg-[#19191E]"
              />
            ))}
          </div>
        ) : cards.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#23232A] py-12 text-center">
            <p className="text-xs font-medium text-[#A1A1AA]">
              No se encontraron cartas con estos filtros.
            </p>
            <button
              type="button"
              onClick={handleClearFilters}
              className="mt-2.5 rounded-md border border-[#34343E] bg-[#19191E] px-3 py-1.5 text-xs font-medium text-[#F4F4F6] hover:border-[#E5A93B]"
            >
              Limpiar filtros
            </button>
          </div>
        ) : (
          <div
            className={`grid gap-2 ${
              layout === "bottom"
                ? "grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8"
                : "grid-cols-2 sm:grid-cols-3"
            }`}
          >
            {cards.map((card) => {
              const qty = deckQuantities.get(card.id) ?? 0;
              const invQty = inventoryQuantities?.get(card.id) ?? 0;
              const max = getEffectiveMax(card, format);
              const atMax = max === 0 || qty >= max;
              const isBanned = card.banStatus === "banned" && format !== "libre";

              return (
                <div
                  key={card.id}
                  draggable={!atMax}
                  onDragStart={(e) => {
                    clearHoverPreview();
                    if (!atMax) onStartDrag(card, e);
                  }}
                  onDragEnd={onEndDrag}
                  className={`group relative flex flex-col overflow-hidden rounded-md border transition-colors duration-150 ${
                    atMax
                      ? "border-[#23232A] bg-[#151519] opacity-55"
                      : qty > 0
                        ? "cursor-grab border-[#E5A93B]/50 bg-[#19191E] hover:border-[#E5A93B] active:cursor-grabbing"
                        : "cursor-grab border-[#23232A] bg-[#19191E] hover:border-[#34343E] active:cursor-grabbing"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      clearHoverPreview();
                      onInspectCard(card);
                    }}
                    onMouseEnter={(e) => scheduleHoverPreview(card, e.currentTarget)}
                    onMouseLeave={clearHoverPreview}
                    className="relative aspect-[5/7] w-full overflow-hidden bg-[#0B0B0D] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B]"
                    title={`${card.name} — Clic para inspeccionar`}
                  >
                    {card.imageUrl ? (
                      <img
                        src={card.imageUrl}
                        alt={card.name}
                        loading="lazy"
                        draggable={false}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center p-2 text-center text-[11px] text-[#71717A]">
                        {card.name}
                      </div>
                    )}

                    {!atMax && (
                      <span className="pointer-events-none absolute left-1 top-1 rounded bg-[#0B0B0D]/80 p-0.5 text-[#A1A1AA] opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                        <GripVertical className="h-3 w-3" />
                      </span>
                    )}

                    {isBanned ? (
                      <span className="absolute right-1 top-1 rounded bg-rose-600/95 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                        BAN
                      </span>
                    ) : qty > 0 ? (
                      <span className="absolute right-1 top-1 rounded bg-[#0B0B0D]/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#E5A93B] ring-1 ring-[#E5A93B]/50">
                        {qty}/{max > 10 ? "∞" : max}
                      </span>
                    ) : null}
                  </button>

                  <div className="flex items-center justify-between gap-1 border-t border-[#23232A] bg-[#121215] px-1.5 py-1">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] font-medium text-[#F4F4F6]">
                        {card.name}
                      </div>
                      <div className="font-mono text-[10px] tabular-nums text-[#71717A]">
                        {card.typeSlug === "oro"
                          ? "Oro"
                          : `C${card.cost ?? 0}${card.damage !== null ? ` · F${card.damage}` : ""}`}
                        {invQty > 0 ? (
                          <span className="ml-1 text-emerald-400">· Inv:{invQty}</span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5">
                      {onAddToMaybeboard && (
                        <button
                          type="button"
                          onClick={() => onAddToMaybeboard(card)}
                          title="Enviar a Maybeboard / Pruebas"
                          aria-label={`Enviar ${card.name} a Maybeboard`}
                          className="flex h-6 w-6 items-center justify-center rounded border border-[#23232A] bg-[#19191E] text-[#8E8E98] transition-colors duration-150 hover:border-sky-400/60 hover:text-sky-300"
                        >
                          <BookmarkPlus className="h-3 w-3" />
                        </button>
                      )}
                      {qty > 0 && (
                        <button
                          type="button"
                          onClick={() => onRemoveCard(card.id)}
                          aria-label={`Quitar ${card.name}`}
                          className="flex h-6 w-6 items-center justify-center rounded border border-[#23232A] bg-[#19191E] text-[#A1A1AA] transition-colors duration-150 hover:border-rose-500/60 hover:text-rose-300"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={atMax}
                        onClick={() => onAddCard(card)}
                        aria-label={`Agregar ${card.name}`}
                        className="flex h-6 w-6 items-center justify-center rounded border border-[#23232A] bg-[#19191E] text-[#F4F4F6] transition-colors duration-150 hover:border-[#E5A93B] hover:text-[#E5A93B] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  {(() => {
                    if (!debouncedQ || filters.searchIn === "name") return null;
                    const snippet = extractAbilitySnippet(card.ability, debouncedQ, 82);
                    if (!snippet) return null;
                    return (
                      <div
                        title={card.ability}
                        className="border-t border-[#23232A]/80 bg-[#0B0B0D]/90 px-1.5 py-1 text-[10px] leading-snug text-[#D4D4D8]"
                      >
                        <p className="line-clamp-2">
                          {snippet.segments.map((seg, idx) =>
                            seg.highlight ? (
                              <mark
                                key={idx}
                                className="rounded-sm bg-[#E5A93B]/25 px-0.5 font-semibold text-[#FDE68A]"
                              >
                                {seg.text}
                              </mark>
                            ) : (
                              <span key={idx}>{seg.text}</span>
                            ),
                          )}
                        </p>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Paginación compacta */}
      {totalPages > 1 && (
        <div className="flex shrink-0 items-center justify-between border-t border-[#23232A] bg-[#121215] px-3 py-2 text-xs">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 rounded-md border border-[#23232A] bg-[#19191E] px-2 py-1 text-[11px] text-[#F4F4F6] transition-colors duration-150 hover:border-[#34343E] disabled:opacity-35"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Ant.
          </button>
          <span className="font-mono text-[11px] text-[#A1A1AA]">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 rounded-md border border-[#23232A] bg-[#19191E] px-2 py-1 text-[11px] text-[#F4F4F6] transition-colors duration-150 hover:border-[#34343E] disabled:opacity-35"
          >
            Sig. <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <CardHoverPreview preview={hoverPreview} hidden={Boolean(dragging)} />
    </aside>
  );
}
