import { Ban, Flame, Info, MessageSquare, Minus, Plus, Shield, Sparkles } from "lucide-react";
import {
  getEffectiveMaxCopies,
  isTarFormat,
  type CardDTO,
  type ComboFeedbackItem,
  type DeckFormatMode,
} from "../types/myl";
import { CardHoverPreview, useCardHoverPreview } from "./shared/CardHoverPreview";

interface CardGridProps {
  cards: CardDTO[];
  loading: boolean;
  format: DeckFormatMode;
  deckQuantities: Map<number, number>;
  cardFeedbackMap?: Map<number, ComboFeedbackItem>;
  onAdd: (card: CardDTO) => void;
  onRemove: (cardId: number) => void;
  onInspect: (card: CardDTO) => void;
}

export function CardGrid({
  cards,
  loading,
  format,
  deckQuantities,
  cardFeedbackMap,
  onAdd,
  onRemove,
  onInspect,
}: CardGridProps) {
  const { hoverPreview, scheduleHoverPreview, clearHoverPreview } = useCardHoverPreview();

  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {Array.from({ length: 10 }).map((_, idx) => (
          <div
            key={idx}
            className="aspect-[63/104] animate-pulse rounded-xl border border-slate-800 bg-slate-900/70"
          />
        ))}
      </div>
    );
  }

  if (cards.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 px-6 py-16 text-center">
        <p className="text-sm font-medium text-slate-300">
          No se encontraron cartas con esos filtros.
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Prueba limpiar los filtros o sincronizar el catálogo actualizado de Primer Bloque.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {cards.map((card) => {
        const qty = deckQuantities.get(card.id) ?? 0;
        const maxAllowed = getEffectiveMaxCopies(card, format);
        const isBannedInFormat =
          isTarFormat(format) && (card.banStatus === "banned" || card.maxCopies === 0);
        const atLimit = isBannedInFormat || qty >= maxAllowed;

        return (
          <article
            key={card.id}
            className={`group relative flex flex-col overflow-hidden rounded-xl border bg-slate-900/80 transition ${
              isBannedInFormat
                ? "border-rose-500/40 opacity-80"
                : qty > 0
                  ? "border-amber-500/60 shadow-lg shadow-amber-950/30"
                  : "border-slate-800 hover:border-slate-700"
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
              className="relative aspect-[63/88] w-full overflow-hidden bg-slate-950 text-left focus:outline-none"
            >
              <img
                src={card.imageUrl}
                alt={card.name}
                loading="lazy"
                className={`h-full w-full object-cover transition duration-300 group-hover:scale-[1.03] ${
                  isBannedInFormat ? "grayscale-[55%]" : ""
                }`}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.opacity = "0";
                }}
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950 via-slate-950/75 to-transparent p-2 pt-8">
                <div className="flex items-center justify-between gap-1 text-[10px] font-medium text-amber-300/90">
                  <span className="truncate">
                    {card.typeName}
                    {card.subtypes ? ` · ${card.subtypes}` : ""}
                  </span>
                  <div className="flex items-center gap-1">
                    {card.damage !== null && (
                      <span className="rounded bg-rose-950/90 px-1.5 py-0.5 tabular-nums text-rose-200">
                        F:{card.damage}
                      </span>
                    )}
                    {card.cost !== null && (
                      <span className="rounded bg-slate-950/90 px-1.5 py-0.5 tabular-nums">
                        C:{card.cost}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {qty > 0 && (
                <span className="absolute right-2 top-2 flex h-7 min-w-7 items-center justify-center rounded-full border border-amber-300/60 bg-amber-500 px-1.5 text-xs font-bold tabular-nums text-slate-950 shadow-md">
                  {qty}x
                </span>
              )}

              {/* Badges TAR/DAR & Rework */}
              <div className="absolute left-2 top-2 flex flex-col gap-1">
                {isTarFormat(format) && (card.banStatus === "banned" || card.maxCopies === 0) && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-rose-400/60 bg-rose-950/95 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-rose-200 shadow">
                    <Ban className="h-3 w-3" />
                    PROHIBIDA
                  </span>
                )}
                {isTarFormat(format) && card.banStatus === "limited-1" && (
                  <span className="rounded-md border border-orange-400/60 bg-orange-950/95 px-1.5 py-0.5 text-[10px] font-bold text-orange-200 shadow">
                    TAR · MÁX 1
                  </span>
                )}
                {isTarFormat(format) && card.banStatus === "limited-2" && (
                  <span className="rounded-md border border-amber-400/60 bg-amber-950/95 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 shadow">
                    TAR · MÁX 2
                  </span>
                )}
                {card.banStatus === "special-6" && (
                  <span className="rounded-md border border-emerald-400/60 bg-emerald-950/95 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200 shadow">
                    MÁX 6
                  </span>
                )}
                {card.isRework && (
                  <span className="inline-flex items-center gap-0.5 rounded-md border border-cyan-400/50 bg-cyan-950/90 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-200 shadow">
                    <Sparkles className="h-2.5 w-2.5" />
                    REWORK
                  </span>
                )}
                {card.isUnique && (format === "libre" || card.banStatus === "legal") && (
                  <span
                    title="Carta Única (máx. 1)"
                    className="inline-flex items-center gap-0.5 rounded-md border border-purple-400/50 bg-purple-950/90 px-1.5 py-0.5 text-[10px] font-semibold text-purple-200 shadow"
                  >
                    <Shield className="h-2.5 w-2.5" />
                    ÚNICA
                  </span>
                )}
              </div>
            </button>

            <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
              <div>
                <h3
                  title={card.name}
                  className="line-clamp-1 text-xs font-semibold text-slate-100"
                >
                  {card.name}
                </h3>
                <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                  {card.subtypes && (
                    <Flame className="h-3 w-3 shrink-0 text-amber-400" />
                  )}
                  <span className="line-clamp-1">
                    {card.raceSlug !== "noraza" ? card.raceName : card.typeName}
                    {" · "}
                    {card.editionTitle}
                  </span>
                </p>
              </div>

              <div className="flex items-center justify-between gap-1 pt-1">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onInspect(card)}
                    className="rounded-md border border-slate-800 p-1.5 text-slate-400 transition hover:border-slate-700 hover:text-slate-200"
                    title="Ver detalle y habilidad actualizada"
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                  {(() => {
                    const fb = cardFeedbackMap?.get(card.id);
                    const fbStyle =
                      fb?.verdict === "bad"
                        ? "border-rose-500/50 bg-rose-500/15 text-rose-300"
                        : fb?.verdict === "good"
                          ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                          : fb
                            ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                            : "border-slate-800 text-slate-500 hover:border-amber-500/40 hover:text-amber-300";
                    const fbTitle = fb
                      ? `${fb.verdict === "bad" ? "Error reportado" : fb.verdict === "good" ? "Marcada correcta" : "Nota guardada"}${fb.note ? `: ${fb.note}` : ""}`
                      : "Dejar nota o reportar error en esta carta";
                    return (
                      <button
                        type="button"
                        onClick={() => onInspect(card)}
                        className={`rounded-md border p-1.5 transition ${fbStyle}`}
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
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 bg-slate-950 text-slate-200 transition hover:border-amber-500/40 disabled:opacity-30"
                    aria-label={`Quitar ${card.name}`}
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdd(card)}
                    disabled={atLimit}
                    className={`flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-semibold transition disabled:opacity-40 ${
                      isBannedInFormat
                        ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
                        : "border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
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
