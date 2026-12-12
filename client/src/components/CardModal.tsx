import { Minus, Plus, Shield, Sparkles, Swords, X } from "lucide-react";
import type { CardDTO } from "../types/myl";

interface CardModalProps {
  card: CardDTO | null;
  quantityInDeck: number;
  onClose: () => void;
  onAdd: (card: CardDTO) => void;
  onRemove: (cardId: number) => void;
}

export function CardModal({
  card,
  quantityInDeck,
  onClose,
  onAdd,
  onRemove,
}: CardModalProps) {
  if (!card) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Detalle de ${card.name}`}
    >
      <div
        className="relative grid w-full max-w-3xl grid-cols-1 gap-6 overflow-hidden rounded-2xl border border-amber-500/25 bg-slate-900 p-6 shadow-2xl md:grid-cols-[260px_1fr]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          aria-label="Cerrar"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex flex-col items-center gap-3">
          <div className="aspect-[63/88] w-full max-w-[260px] overflow-hidden rounded-xl border border-slate-700 bg-slate-950 shadow-lg">
            <img
              src={card.imageUrl}
              alt={card.name}
              className="h-full w-full object-cover"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = "none";
              }}
            />
          </div>
          <div className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-3 py-2">
            <span className="text-xs text-slate-400">En mazo</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onRemove(card.id)}
                disabled={quantityInDeck === 0}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 transition hover:border-amber-500/50 hover:text-amber-300 disabled:opacity-40"
                aria-label="Quitar copia"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="min-w-[2ch] text-center font-semibold tabular-nums text-amber-300">
                {quantityInDeck}
              </span>
              <button
                type="button"
                onClick={() => onAdd(card)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/15 text-amber-300 transition hover:bg-amber-500/25"
                aria-label="Agregar copia"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 pr-4">
          <div className="space-y-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wider text-amber-400/90">
                <span>{card.editionTitle}</span>
                <span className="text-slate-600">•</span>
                <span>#{card.edid}</span>
                <span className="text-slate-600">•</span>
                <span>{card.rarityName}</span>
              </div>
              <h2 className="font-display mt-1 text-2xl font-bold text-slate-50">
                {card.name}
              </h2>
            </div>

            <div className="flex flex-wrap gap-2">
              <span className="rounded-md border border-slate-700 bg-slate-800/90 px-2.5 py-1 text-xs font-medium text-slate-200">
                {card.typeName}
              </span>
              {card.raceSlug !== "noraza" && (
                <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-xs font-medium text-indigo-200">
                  {card.raceName}
                </span>
              )}
              {card.cost !== null && (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  Coste {card.cost}
                </span>
              )}
              {card.damage !== null && (
                <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-rose-300">
                  <Swords className="h-3.5 w-3.5" />
                  Fuerza {card.damage}
                </span>
              )}
              {card.isUnique && (
                <span className="inline-flex items-center gap-1 rounded-md border border-purple-500/40 bg-purple-500/15 px-2.5 py-1 text-xs font-semibold text-purple-200">
                  <Shield className="h-3.5 w-3.5" />
                  Carta Única (máx. 1)
                </span>
              )}
              {card.isBasicGold && (
                <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-200">
                  Oro Básico (sin límite)
                </span>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Habilidad
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-200">
                {card.ability || "Sin habilidad."}
              </p>
            </div>

            {card.flavour && (
              <blockquote className="border-l-2 border-amber-500/40 pl-3 text-xs italic leading-relaxed text-slate-400">
                “{card.flavour}”
              </blockquote>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-800 pt-3 text-xs text-slate-400">
            <span>
              Límite Primer Bloque:{" "}
              <strong className="text-slate-200">
                {card.maxCopies >= 50 ? "Ilimitado" : `${card.maxCopies} copia(s)`}
              </strong>
            </span>
            <span className="font-mono text-[11px] text-slate-500">ID {card.id}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
