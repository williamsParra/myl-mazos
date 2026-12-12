import { Info, Minus, Plus, Shield } from "lucide-react";
import type { CardDTO } from "../types/myl";

interface CardGridProps {
  cards: CardDTO[];
  loading: boolean;
  deckQuantities: Map<number, number>;
  onAdd: (card: CardDTO) => void;
  onRemove: (cardId: number) => void;
  onInspect: (card: CardDTO) => void;
}

export function CardGrid({
  cards,
  loading,
  deckQuantities,
  onAdd,
  onRemove,
  onInspect,
}: CardGridProps) {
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
          Prueba limpiar los filtros o sincronizar el catálogo de Espada Sagrada desde el botón superior.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {cards.map((card) => {
        const qty = deckQuantities.get(card.id) ?? 0;
        const atLimit = qty >= card.maxCopies;

        return (
          <article
            key={card.id}
            className={`group relative flex flex-col overflow-hidden rounded-xl border bg-slate-900/80 transition ${
              qty > 0
                ? "border-amber-500/60 shadow-lg shadow-amber-950/30"
                : "border-slate-800 hover:border-slate-700"
            }`}
          >
            <button
              type="button"
              onClick={() => onInspect(card)}
              className="relative aspect-[63/88] w-full overflow-hidden bg-slate-950 text-left focus:outline-none"
            >
              <img
                src={card.imageUrl}
                alt={card.name}
                loading="lazy"
                className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.opacity = "0";
                }}
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950 via-slate-950/70 to-transparent p-2 pt-8">
                <div className="flex items-center justify-between gap-1 text-[10px] font-medium text-amber-300/90">
                  <span className="truncate">{card.typeName}</span>
                  {card.cost !== null && (
                    <span className="rounded bg-slate-950/85 px-1.5 py-0.5 tabular-nums">
                      C:{card.cost}
                    </span>
                  )}
                </div>
              </div>

              {qty > 0 && (
                <span className="absolute right-2 top-2 flex h-7 min-w-7 items-center justify-center rounded-full border border-amber-300/60 bg-amber-500 px-1.5 text-xs font-bold tabular-nums text-slate-950 shadow-md">
                  {qty}x
                </span>
              )}

              {card.isUnique && (
                <span
                  title="Carta Única (máx. 1)"
                  className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border border-purple-400/50 bg-purple-950/85 text-purple-200"
                >
                  <Shield className="h-3.5 w-3.5" />
                </span>
              )}
            </button>

            <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
              <div>
                <h3
                  title={card.name}
                  className="line-clamp-1 text-xs font-semibold text-slate-100"
                >
                  {card.name}
                </h3>
                <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">
                  {card.editionTitle}
                  {card.raceSlug !== "noraza" ? ` · ${card.raceName}` : ""}
                </p>
              </div>

              <div className="flex items-center justify-between gap-1 pt-1">
                <button
                  type="button"
                  onClick={() => onInspect(card)}
                  className="rounded-md border border-slate-800 p-1.5 text-slate-400 transition hover:border-slate-700 hover:text-slate-200"
                  title="Ver detalle"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>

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
                    className="flex h-7 items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-35"
                    aria-label={`Agregar ${card.name}`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{atLimit ? "Máx" : "Agregar"}</span>
                  </button>
                </div>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
