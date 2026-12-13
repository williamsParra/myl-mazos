import {
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { mylApi } from "../../api/mylApi";
import type { ActiveCardDrag } from "../../hooks/useDeckDragDrop";
import type {
  CardDTO,
  CatalogMetaResponse,
  DeckFormatMode,
} from "../../types/myl";

interface InlineCardBrowserProps {
  meta: CatalogMetaResponse | null;
  format: DeckFormatMode;
  detectedRaceSlug: string | null;
  detectedEditionSlug: string | null;
  deckQuantities: Map<number, number>;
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
  onInspectCard: (card: CardDTO) => void;
}

const COST_PIPS: Array<{ value: number | null; label: string }> = [
  { value: null, label: "Todos" },
  { value: 0, label: "0" },
  { value: 1, label: "1" },
  { value: 2, label: "2" },
  { value: 3, label: "3" },
  { value: 4, label: "4" },
  { value: 5, label: "5" },
  { value: 6, label: "6+" },
];

const QUICK_TYPES: Array<{ slug: string; label: string }> = [
  { slug: "", label: "Todos" },
  { slug: "aliado", label: "Aliado" },
  { slug: "talisman", label: "Talismán" },
  { slug: "oro", label: "Oro" },
  { slug: "arma", label: "Arma" },
  { slug: "totem", label: "Tótem" },
];

function getEffectiveMax(card: CardDTO, format: DeckFormatMode): number {
  if (format === "libre") {
    if (card.isBasicGold) return 50;
    return card.isUnique ? 1 : 3;
  }
  if (card.banStatus === "banned") return 0;
  return card.maxCopies;
}

export function InlineCardBrowser({
  meta,
  format,
  detectedRaceSlug,
  detectedEditionSlug,
  deckQuantities,
  layout,
  dragging,
  isRemoveDropOver,
  removeDropHandlers,
  onStartDrag,
  onEndDrag,
  onAddCard,
  onRemoveCard,
  onInspectCard,
}: InlineCardBrowserProps) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [editionFilter, setEditionFilter] = useState("");
  const [raceFilter, setRaceFilter] = useState("");
  const [costFilter, setCostFilter] = useState<number | null>(null);
  const [onlyCompatible, setOnlyCompatible] = useState(false);
  const [hideBanned, setHideBanned] = useState(true);
  const [page, setPage] = useState(1);

  const [cards, setCards] = useState<CardDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  // Debounce búsqueda de texto
  useEffect(() => {
    const id = window.setTimeout(() => {
      setDebouncedQ(searchInput.trim());
      setPage(1);
    }, 200);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  const effectiveEdition =
    onlyCompatible && format === "racial-edicion" && detectedEditionSlug
      ? detectedEditionSlug
      : editionFilter;

  const effectiveRace =
    onlyCompatible && typeFilter === "aliado" && detectedRaceSlug
      ? detectedRaceSlug
      : raceFilter;

  const fetchCards = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const pageSize = layout === "bottom" ? 24 : 18;
      const res = await mylApi.getCards({
        q: debouncedQ || undefined,
        type: typeFilter || undefined,
        edition: effectiveEdition || undefined,
        race: effectiveRace || undefined,
        hideBanned: hideBanned && format !== "libre",
        page,
        pageSize,
      });

      // Filtro adicional en cliente para coste exacto / 6+ y compatibilidad racial
      let filtered = res.items;
      if (costFilter !== null) {
        filtered = filtered.filter((c) => {
          const cost = c.cost ?? -1;
          return costFilter === 6 ? cost >= 6 : cost === costFilter;
        });
      }
      if (onlyCompatible && detectedRaceSlug && format !== "libre") {
        filtered = filtered.filter(
          (c) => c.typeSlug !== "aliado" || c.raceSlug === detectedRaceSlug,
        );
      }

      setCards(filtered);
      setTotal(res.total);
      setTotalPages(Math.max(1, res.totalPages));
    } catch (err) {
      setError((err as Error).message || "No se pudo cargar el catálogo.");
    } finally {
      setLoading(false);
    }
  }, [
    debouncedQ,
    typeFilter,
    effectiveEdition,
    effectiveRace,
    hideBanned,
    format,
    page,
    layout,
    costFilter,
    onlyCompatible,
    detectedRaceSlug,
  ]);

  useEffect(() => {
    void fetchCards();
  }, [fetchCards, retryTick]);

  const hasFilters =
    searchInput !== "" ||
    typeFilter !== "" ||
    editionFilter !== "" ||
    raceFilter !== "" ||
    costFilter !== null ||
    onlyCompatible;

  const clearFilters = () => {
    setSearchInput("");
    setDebouncedQ("");
    setTypeFilter("");
    setEditionFilter("");
    setRaceFilter("");
    setCostFilter(null);
    setOnlyCompatible(false);
    setPage(1);
  };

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

      {/* Cabecera de búsqueda y filtros */}
      <div className="shrink-0 space-y-2.5 border-b border-[#23232A] p-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717A]" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar carta o habilidad…"
              aria-label="Buscar carta o habilidad"
              className="w-full rounded-md border border-[#23232A] bg-[#0B0B0D] py-1.5 pl-8 pr-7 text-xs text-[#F4F4F6] placeholder-[#71717A] transition-colors duration-150 focus:border-[#E5A93B] focus:outline-none"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#F4F4F6]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {(detectedRaceSlug || detectedEditionSlug) && format !== "libre" && (
            <button
              type="button"
              onClick={() => {
                setOnlyCompatible((v) => !v);
                setPage(1);
              }}
              className={`shrink-0 rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-colors duration-150 ${
                onlyCompatible
                  ? "border-[#E5A93B] bg-[#E5A93B]/15 text-[#E5A93B]"
                  : "border-[#23232A] bg-[#19191E] text-[#A1A1AA] hover:border-[#34343E] hover:text-[#F4F4F6]"
              }`}
              title="Filtrar automáticamente cartas compatibles con la raza y edición de este mazo"
            >
              Compatibles
            </button>
          )}
        </div>

        {/* Filtros rápidos de Tipo */}
        <div className="flex flex-wrap items-center gap-1">
          {QUICK_TYPES.map((t) => {
            const active = typeFilter === t.slug;
            return (
              <button
                key={t.slug || "all"}
                type="button"
                onClick={() => {
                  setTypeFilter(t.slug);
                  setPage(1);
                }}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors duration-150 ${
                  active
                    ? "border-[#E5A93B]/70 bg-[#E5A93B]/15 text-[#F4F4F6]"
                    : "border-[#23232A] bg-[#19191E] text-[#A1A1AA] hover:border-[#34343E] hover:text-[#F4F4F6]"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Pips de Coste + Selects compactos */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1" role="group" aria-label="Filtrar por coste">
            <span className="mr-0.5 text-[10px] font-medium uppercase tracking-wider text-[#71717A]">
              Coste
            </span>
            {COST_PIPS.map((p) => {
              const active = costFilter === p.value;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setCostFilter(active ? null : p.value)}
                  className={`min-w-[24px] rounded border px-1.5 py-0.5 font-mono text-[11px] transition-colors duration-150 ${
                    active
                      ? "border-[#E5A93B] bg-[#E5A93B]/20 text-[#E5A93B]"
                      : "border-[#23232A] bg-[#0B0B0D] text-[#A1A1AA] hover:border-[#34343E]"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            {meta && !onlyCompatible && (
              <select
                value={editionFilter}
                onChange={(e) => {
                  setEditionFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filtrar por edición"
                className="rounded-md border border-[#23232A] bg-[#0B0B0D] px-2 py-1 text-[11px] text-[#A1A1AA] focus:border-[#E5A93B] focus:outline-none"
              >
                <option value="">Todas las ediciones</option>
                {meta.editions.map((ed) => (
                  <option key={ed.slug} value={ed.slug}>
                    {ed.title}
                  </option>
                ))}
              </select>
            )}

            <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#A1A1AA]">
              <input
                type="checkbox"
                checked={hideBanned}
                onChange={(e) => {
                  setHideBanned(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-[#34343E] bg-[#0B0B0D] accent-[#E5A93B]"
              />
              Legales
            </label>
          </div>
        </div>

        {/* Meta + limpiar */}
        <div className="flex items-center justify-between text-[11px] text-[#71717A]">
          <span className="font-mono">
            {total} cartas · arrastra hacia el mazo o pulsa +
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-[#E5A93B] hover:underline"
            >
              Limpiar
            </button>
          )}
        </div>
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
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-2.5 rounded-md border border-[#34343E] bg-[#19191E] px-3 py-1.5 text-xs font-medium text-[#F4F4F6] hover:border-[#E5A93B]"
              >
                Limpiar filtros
              </button>
            )}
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
              const max = getEffectiveMax(card, format);
              const atMax = max === 0 || qty >= max;
              const isBanned = card.banStatus === "banned" && format !== "libre";

              return (
                <div
                  key={card.id}
                  draggable={!atMax}
                  onDragStart={(e) => {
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
                  {/* Imagen de carta */}
                  <button
                    type="button"
                    onClick={() => onInspectCard(card)}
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

                    {/* Indicador de drag sutil */}
                    {!atMax && (
                      <span className="pointer-events-none absolute left-1 top-1 rounded bg-[#0B0B0D]/80 p-0.5 text-[#A1A1AA] opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                        <GripVertical className="h-3 w-3" />
                      </span>
                    )}

                    {/* Badge de copias / estado */}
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

                  {/* Pie con nombre + controles rápidos */}
                  <div className="flex items-center justify-between gap-1 border-t border-[#23232A] bg-[#121215] px-1.5 py-1">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] font-medium text-[#F4F4F6]">
                        {card.name}
                      </div>
                      <div className="font-mono text-[10px] text-[#71717A]">
                        {card.typeSlug === "oro"
                          ? "Oro"
                          : `C${card.cost ?? 0}${card.damage !== null ? ` · F${card.damage}` : ""}`}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5">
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
    </aside>
  );
}
