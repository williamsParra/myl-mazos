import { Ban, Flame, Info, MessageSquare, Minus, Package, Plus, Shield, Sparkles } from "lucide-react";
import {
  getEffectiveMaxCopies,
  isTarFormat,
  type CardDTO,
  type ComboFeedbackItem,
  type DeckFormatMode,
} from "../types/myl";
import { CardHoverPreview, useCardHoverPreview } from "./shared/CardHoverPreview";
import { extractAbilitySnippet, type CardSearchScope } from "../utils/cardSearch";

interface CardGridProps {
  cards: CardDTO[];
  loading: boolean;
  format: DeckFormatMode;
  deckQuantities: Map<number, number>;
  inventoryQuantities?: Map<number, number>;
  cardFeedbackMap?: Map<number, ComboFeedbackItem>;
  searchQuery?: string;
  searchIn?: CardSearchScope;
  onAdd: (card: CardDTO) => void;
  onRemove: (cardId: number) => void;
  onAdjustInventory?: (card: CardDTO, delta: number) => void;
  onInspect: (card: CardDTO) => void;
}

export function CardGrid({
  cards,
  loading,
  format,
  deckQuantities,
  inventoryQuantities,
  cardFeedbackMap,
  searchQuery,
  searchIn = "all",
  onAdd,
  onRemove,
  onAdjustInventory,
  onInspect,
}: CardGridProps) {
  const { hoverPreview, scheduleHoverPreview, clearHoverPreview } = useCardHoverPreview();

  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {Array.from({ length: 10 }).map((_, idx) => (
          <div
            key={idx}
            className="aspect-[63/104] animate-pulse rounded-lg border border-[#23232A] bg-[#121215]"
          />
        ))}
      </div>
    );
  }

  if (cards.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#34343E] bg-[#121215] px-6 py-16 text-center">
        <p className="text-sm font-medium text-[#F4F4F6]">
          No se encontraron cartas con esos filtros.
        </p>
        <p className="mt-1 text-xs text-[#71717A]">
          Prueba limpiar los filtros o sincronizar el catálogo actualizado de Primer Bloque.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {cards.map((card) => {
        const qty = deckQuantities.get(card.id) ?? 0;
        const invQty = inventoryQuantities?.get(card.id) ?? 0;
        const maxAllowed = getEffectiveMaxCopies(card, format);
        const isBannedInFormat =
          isTarFormat(format) && (card.banStatus === "banned" || card.maxCopies === 0);
        const atLimit = isBannedInFormat || qty >= maxAllowed;

        return (
          <article
            key={card.id}
            className={`group relative flex flex-col overflow-hidden rounded-lg border bg-[#121215] transition-colors duration-150 ${
              isBannedInFormat
                ? "border-[#EF4444]/40 opacity-75"
                : qty > 0
                  ? "border-[#E5A93B]/70"
                  : "border-[#23232A] hover:border-[#34343E]"
            }`}
          >
            <button
              type="button"
              onClick={() => {
                clearHoverPreview();
                onInspect(card);
              }}
              onMouseEnter={(e) => scheduleHoverPreview(card, e.currentTarget)}
              onMouseLeave={clearHoverPreview}
              onFocus={(e) => scheduleHoverPreview(card, e.currentTarget)}
              onBlur={clearHoverPreview}
              className="relative aspect-[63/88] w-full overflow-hidden bg-[#0B0B0D] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#E5A93B]/70"
            >
              <img
                src={card.imageUrl}
                alt={card.name}
                loading="lazy"
                className={`h-full w-full object-cover transition-transform duration-150 group-hover:scale-[1.02] ${
                  isBannedInFormat ? "grayscale-[55%]" : ""
                }`}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.opacity = "0";
                }}
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 border-t border-[#23232A]/80 bg-[#0B0B0D]/90 px-2 py-1.5">
                <div className="flex items-center justify-between gap-1 font-mono text-[10px] font-medium tabular-nums text-[#E5A93B]">
                  <span className="truncate font-sans text-[#D4D4D8]">
                    {card.typeName}
                    {card.subtypes ? ` · ${card.subtypes}` : ""}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    {card.damage !== null && (
                      <span className="rounded bg-[#EF4444]/20 px-1 py-0.5 text-[#FCA5A5]">
                        F:{card.damage}
                      </span>
                    )}
                    {card.cost !== null && (
                      <span className="rounded bg-[#19191E] px-1 py-0.5 text-[#F4F4F6]">
                        C:{card.cost}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {qty > 0 && (
                <span className="absolute right-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-md border border-[#E5A93B] bg-[#E5A93B] px-1.5 font-mono text-xs font-bold tabular-nums text-[#0B0B0D]">
                  {qty}x
                </span>
              )}

              {/* Badges funcionales TAR/DAR & Rework */}
              <div className="absolute left-1.5 top-1.5 flex flex-col gap-1">
                {isTarFormat(format) && (card.banStatus === "banned" || card.maxCopies === 0) && (
                  <span className="inline-flex items-center gap-1 rounded border border-[#EF4444]/60 bg-[#0B0B0D]/95 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide text-[#EF4444]">
                    <Ban className="h-3 w-3" />
                    PROHIBIDA
                  </span>
                )}
                {isTarFormat(format) && card.banStatus === "limited-1" && (
                  <span className="rounded border border-[#F59E0B]/60 bg-[#0B0B0D]/95 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#F59E0B]">
                    TAR · MÁX 1
                  </span>
                )}
                {isTarFormat(format) && card.banStatus === "limited-2" && (
                  <span className="rounded border border-[#E5A93B]/60 bg-[#0B0B0D]/95 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#E5A93B]">
                    TAR · MÁX 2
                  </span>
                )}
                {card.banStatus === "special-6" && (
                  <span className="rounded border border-[#22C55E]/60 bg-[#0B0B0D]/95 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#22C55E]">
                    MÁX 6
                  </span>
                )}
                {card.isRework && (
                  <span className="inline-flex items-center gap-0.5 rounded border border-[#38BDF8]/50 bg-[#0B0B0D]/95 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#38BDF8]">
                    <Sparkles className="h-2.5 w-2.5" />
                    REWORK
                  </span>
                )}
                {card.isUnique && (format === "libre" || card.banStatus === "legal") && (
                  <span
                    title="Carta Única (máx. 1)"
                    className="inline-flex items-center gap-0.5 rounded border border-[#34343E] bg-[#0B0B0D]/95 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#D4D4D8]"
                  >
                    <Shield className="h-2.5 w-2.5 text-[#E5A93B]" />
                    ÚNICA
                  </span>
                )}
              </div>
            </button>

            <div className="flex flex-1 flex-col justify-between gap-2 border-t border-[#23232A] p-2.5">
              <div>
                <h3
                  title={card.name}
                  className="line-clamp-1 text-xs font-semibold text-[#F4F4F6]"
                >
                  {card.name}
                </h3>
                <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[#71717A]">
                  {card.subtypes && (
                    <Flame className="h-3 w-3 shrink-0 text-[#E5A93B]" />
                  )}
                  <span className="line-clamp-1">
                    {card.raceSlug !== "noraza" ? card.raceName : card.typeName}
                    {" · "}
                    {card.editionTitle}
                  </span>
                </p>
                {(() => {
                  if (!searchQuery?.trim() || searchIn === "name") return null;
                  const snippet = extractAbilitySnippet(card.ability, searchQuery, 95);
                  if (!snippet) return null;
                  return (
                    <p
                      title={card.ability}
                      className="mt-1.5 line-clamp-2 rounded border border-[#E5A93B]/20 bg-[#0B0B0D]/80 px-1.5 py-1 text-[10px] leading-snug text-[#D4D4D8]"
                    >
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
                  );
                })()}
              </div>

              <div className="flex items-center justify-between gap-1 pt-1">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onInspect(card)}
                    className="rounded-md border border-[#23232A] bg-[#19191E] p-1.5 text-[#A1A1AA] transition-colors duration-150 hover:border-[#34343E] hover:text-[#F4F4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B]/70"
                    title="Ver detalle y habilidad actualizada"
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                  {onAdjustInventory && (
                    <button
                      type="button"
                      onClick={() => onAdjustInventory(card, 1)}
                      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-1 font-mono text-[10px] tabular-nums transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B]/70 ${
                        invQty > 0
                          ? "border-[#22C55E]/40 bg-[#22C55E]/10 text-[#22C55E] hover:border-[#22C55E]"
                          : "border-[#23232A] bg-[#19191E] text-[#A1A1AA] hover:border-[#34343E] hover:text-[#F4F4F6]"
                      }`}
                      title={
                        invQty > 0
                          ? `En inventario: ${invQty} — Clic para sumar +1`
                          : "Agregar +1 al inventario"
                      }
                      aria-label={`Sumar 1 copia de ${card.name} al inventario`}
                    >
                      <Package className="h-3 w-3" />
                      <span>{invQty > 0 ? invQty : "+1"}</span>
                    </button>
                  )}
                  {(() => {
                    const fb = cardFeedbackMap?.get(card.id);
                    const fbStyle =
                      fb?.verdict === "bad"
                        ? "border-[#EF4444]/50 bg-[#EF4444]/10 text-[#EF4444]"
                        : fb?.verdict === "good"
                          ? "border-[#22C55E]/50 bg-[#22C55E]/10 text-[#22C55E]"
                          : fb
                            ? "border-[#E5A93B]/50 bg-[#E5A93B]/10 text-[#E5A93B]"
                            : "border-[#23232A] bg-[#19191E] text-[#71717A] hover:border-[#34343E] hover:text-[#E5A93B]";
                    const fbTitle = fb
                      ? `${fb.verdict === "bad" ? "Error reportado" : fb.verdict === "good" ? "Marcada correcta" : "Nota guardada"}${fb.note ? `: ${fb.note}` : ""}`
                      : "Dejar nota o reportar error en esta carta";
                    return (
                      <button
                        type="button"
                        onClick={() => onInspect(card)}
                        className={`rounded-md border p-1.5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B]/70 ${fbStyle}`}
                        title={fbTitle}
                        aria-label={`Nota o feedback de ${card.name}`}
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                      </button>
                    );
                  })()}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onRemove(card.id)}
                    disabled={qty === 0}
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-[#23232A] bg-[#0B0B0D] text-[#A1A1AA] transition-colors duration-150 hover:border-[#34343E] hover:text-[#F4F4F6] disabled:opacity-30"
                    aria-label={`Quitar ${card.name}`}
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdd(card)}
                    disabled={atLimit}
                    className={`flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-semibold transition-colors duration-150 disabled:opacity-40 ${
                      isBannedInFormat
                        ? "border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444]"
                        : "border-[#E5A93B]/50 bg-[#E5A93B]/15 text-[#E5A93B] hover:bg-[#E5A93B] hover:text-[#0B0B0D]"
                    }`}
                    aria-label={`Agregar ${card.name}`}
                  >
                    {isBannedInFormat ? (
                      <>
                        <Ban className="h-3 w-3" />
                        <span>Ban</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        <span>{atLimit ? "Máx" : "Agregar"}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </article>
        );
      })}
      <CardHoverPreview preview={hoverPreview} />
    </div>
  );
}
