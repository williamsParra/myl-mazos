import { useEffect } from "react";
import { Ban, Flame, MessageSquare, Minus, Plus, Shield, Sparkles, Swords, X } from "lucide-react";
import {
  getEffectiveMaxCopies,
  getFormatLabel,
  isTarFormat,
  type CardDTO,
  type ComboFeedbackItem,
  type ComboFeedbackVerdict,
  type DeckFormatMode,
} from "../types/myl";
import { ComboFeedbackControls } from "./ComboFeedbackControls";

interface CardModalProps {
  card: CardDTO | null;
  format: DeckFormatMode;
  quantityInDeck: number;
  feedback?: ComboFeedbackItem;
  feedbackBusy?: boolean;
  onClose: () => void;
  onAdd: (card: CardDTO) => void;
  onRemove: (cardId: number) => void;
  onExploreCombos?: (card: CardDTO) => void;
  onSaveFeedback?: (card: CardDTO, verdict: ComboFeedbackVerdict, note?: string) => void;
  onClearFeedback?: (card: CardDTO) => void;
}

export function CardModal({
  card,
  format,
  quantityInDeck,
  feedback,
  feedbackBusy = false,
  onClose,
  onAdd,
  onRemove,
  onExploreCombos,
  onSaveFeedback,
  onClearFeedback,
}: CardModalProps) {
  useEffect(() => {
    if (!card) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [card, onClose]);

  if (!card) return null;

  const maxAllowed = getEffectiveMaxCopies(card, format);
  const isBanned =
    isTarFormat(format) && (card.banStatus === "banned" || card.maxCopies === 0);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Detalle de ${card.name}`}
    >
      <div
        className="relative grid max-h-[90vh] w-full max-w-3xl grid-cols-1 gap-6 overflow-y-auto rounded-2xl border border-amber-500/25 bg-slate-900 p-6 shadow-2xl md:grid-cols-[260px_1fr]"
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
                disabled={isBanned || quantityInDeck >= maxAllowed}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/15 text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-35"
                aria-label="Agregar copia"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
          {onExploreCombos && !card.isBasicGold && (
            <button
              type="button"
              onClick={() => onExploreCombos(card)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/25"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Explorar Combos de esta Carta
            </button>
          )}
        </div>

        <div className="flex flex-col justify-between gap-4 pr-4">
          <div className="space-y-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wider text-amber-400/90">
                <span>{card.editionTitle}</span>
                <span className="text-slate-600">•</span>
                <span>{card.edid}</span>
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
              {card.subtypes && (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-200">
                  <Flame className="h-3.5 w-3.5" />
                  {card.subtypes}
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
              {card.isRework && (
                <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-xs font-semibold text-cyan-200">
                  <Sparkles className="h-3.5 w-3.5" />
                  Rework / Errata Actualizada
                </span>
              )}
              {isTarFormat(format) && (card.banStatus === "banned" || card.maxCopies === 0) && (
                <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/50 bg-rose-500/15 px-2.5 py-1 text-xs font-bold text-rose-200">
                  <Ban className="h-3.5 w-3.5" />
                  PROHIBIDA TAR/DAR (0 copias)
                </span>
              )}
              {isTarFormat(format) && card.banStatus === "limited-1" && (
                <span className="rounded-md border border-orange-500/50 bg-orange-500/15 px-2.5 py-1 text-xs font-bold text-orange-200">
                  TAR/DAR · Limitada a 1 copia
                </span>
              )}
              {isTarFormat(format) && card.banStatus === "limited-2" && (
                <span className="rounded-md border border-amber-500/50 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-200">
                  TAR/DAR · Limitada a 2 copias
                </span>
              )}
              {card.banStatus === "special-6" && (
                <span className="rounded-md border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-200">
                  Regla especial · Máx. 6 copias
                </span>
              )}
              {card.isUnique && (format === "libre" || card.banStatus === "legal") && (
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
                Habilidad Vigente
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-200">
                {card.ability || "Sin habilidad."}
              </p>
              {card.semantics &&
                (card.semantics.roles.length > 0 || card.semantics.keywords.length > 0) &&
                !card.isBasicGold && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Funciones:
                  </span>
                  {card.semantics.summary.split(" · ").map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-200"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {card.flavour && (
              <blockquote className="border-l-2 border-amber-500/40 pl-3 text-xs italic leading-relaxed text-slate-400">
                “{card.flavour}”
              </blockquote>
            )}

            {card.printings.length > 0 && (
              <div className="text-xs text-slate-400">
                <span className="font-semibold text-slate-300">Apariciones: </span>
                {card.printings.join(" · ")}
              </div>
            )}

            {onSaveFeedback && onClearFeedback && (
              <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300/90">
                    <MessageSquare className="h-3.5 w-3.5" />
                    Feedback y Notas de esta Carta
                  </h3>
                  <span className="text-[10px] text-slate-500">Se guarda en BD</span>
                </div>
                <ComboFeedbackControls
                  key={card.id}
                  existing={feedback}
                  busy={feedbackBusy}
                  goodLabel="Correcta"
                  badLabel="Reportar error"
                  defaultNoteOpen={true}
                  notePlaceholder="Deja una nota (ej. errata, rework, idea de combo, etiqueta...)"
                  badPlaceholder="¿Qué error tiene? (ej. habilidad antigua, mal coste, banlist...)"
                  onVote={(verdict, note) => onSaveFeedback(card, verdict, note)}
                  onClear={() => onClearFeedback(card)}
                />
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-800 pt-3 text-xs text-slate-400">
            <span>
              Límite en {getFormatLabel(format)}:{" "}
              <strong className="text-slate-200">
                {maxAllowed === 0
                  ? "Prohibida (0)"
                  : maxAllowed >= 50
                    ? "Ilimitado"
                    : `${maxAllowed} copia(s)`}
              </strong>
            </span>
            <span className="font-mono text-[11px] text-slate-500">{card.sourceTag}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
