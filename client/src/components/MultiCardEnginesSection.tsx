import { CheckCircle2, Layers, Plus, ZoomIn } from "lucide-react";
import {
  getEffectiveMaxCopies,
  type CardDTO,
  type ComboFeedbackItem,
  type ComboFeedbackVerdict,
  type DeckFormatMode,
  type EnginePieceRole,
  type MultiCardEngine,
} from "../types/myl";
import { ComboFeedbackControls } from "./ComboFeedbackControls";

interface MultiCardEnginesSectionProps {
  engines: MultiCardEngine[];
  format: DeckFormatMode;
  deckQuantities: Map<number, number>;
  feedbackMap: Record<string, ComboFeedbackItem>;
  savingKey: string | null;
  onInspectCard: (card: CardDTO) => void;
  onAddCard: (card: CardDTO) => void;
  onSaveFeedback: (
    engine: MultiCardEngine,
    verdict: ComboFeedbackVerdict,
    note?: string,
  ) => void;
  onClearFeedback: (engineId: string) => void;
}

const ROLE_STYLE: Record<EnginePieceRole, string> = {
  Núcleo: "border-amber-400/50 bg-amber-500/15 text-amber-200",
  Habilitador: "border-purple-400/45 bg-purple-500/15 text-purple-200",
  "Protección / Evasión": "border-sky-400/45 bg-sky-500/15 text-sky-200",
  "Objetivo de Ciclo": "border-cyan-400/45 bg-cyan-500/15 text-cyan-200",
  "Sacrificio / Salida": "border-fuchsia-400/45 bg-fuchsia-500/15 text-fuchsia-200",
  "Acelerador / Tutor": "border-emerald-400/45 bg-emerald-500/15 text-emerald-200",
  "Payoff / Remate": "border-rose-400/45 bg-rose-500/15 text-rose-200",
};

export function MultiCardEnginesSection({
  engines,
  format,
  deckQuantities,
  feedbackMap,
  savingKey,
  onInspectCard,
  onAddCard,
  onSaveFeedback,
  onClearFeedback,
}: MultiCardEnginesSectionProps) {
  if (engines.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
          <Layers className="h-3.5 w-3.5" />
          Motores y Paquetes Multi-Carta ({engines.length})
        </h3>
        <span className="text-[11px] text-[#A1A1AA]">
          Cadenas de 3 a 5 cartas (Núcleo + Habilitadores + Payoffs)
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3.5">
        {engines.map((engine) => {
          const liveInDeckCount = engine.pieces.filter(
            (p) => (deckQuantities.get(p.card.id) ?? 0) > 0,
          ).length;
          const missingLegalPieces = engine.pieces.filter((p) => {
            const qty = deckQuantities.get(p.card.id) ?? 0;
            const max = getEffectiveMaxCopies(p.card, format);
            return qty === 0 && max > 0;
          });

          return (
            <div
              key={engine.id}
              className="rounded-lg border border-amber-500/25 bg-[#0B0B0D]/90 p-4 transition-colors hover:border-amber-500/45"
            >
              {/* Encabezado del motor */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-200">
                      {engine.archetype}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                        liveInDeckCount === engine.totalPieces
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                          : "border-[#34343E] bg-[#121215] text-[#D4D4D8]"
                      }`}
                    >
                      {liveInDeckCount}/{engine.totalPieces} en mazo
                    </span>
                  </div>
                  <h4 className="mt-1.5 text-sm font-bold text-[#F4F4F6]">{engine.title}</h4>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold tabular-nums text-amber-300">
                    {engine.score}/100
                  </span>
                  {missingLegalPieces.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        for (const p of missingLegalPieces) onAddCard(p.card);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-[#0B0B0D] transition-colors hover:bg-amber-400"
                      title="Agrega 1 copia de cada pieza faltante de este motor al mazo"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Agregar faltantes ({missingLegalPieces.length})
                    </button>
                  )}
                </div>
              </div>

              {/* Piezas del paquete (3 a 5 cartas clicables) */}
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {engine.pieces.map((piece) => {
                  const qty = deckQuantities.get(piece.card.id) ?? 0;
                  const maxAllowed = getEffectiveMaxCopies(piece.card, format);
                  const isInDeckNow = qty > 0;

                  return (
                    <div
                      key={`${engine.id}-${piece.card.id}`}
                      className={`flex flex-col justify-between gap-2 rounded-lg border p-2.5 ${
                        isInDeckNow
                          ? "border-emerald-500/35 bg-[#121215]/95"
                          : "border-dashed border-[#34343E] bg-[#121215]/60"
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={() => onInspectCard(piece.card)}
                          title={`Ver ${piece.card.name} de cerca y leer su habilidad`}
                          className="group relative h-14 w-10 shrink-0 overflow-hidden rounded border border-[#34343E] bg-[#0B0B0D] transition-colors hover:border-amber-400"
                        >
                          <img
                            src={piece.card.imageUrl}
                            alt={piece.card.name}
                            className="h-full w-full object-cover"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = "none";
                            }}
                          />
                          <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
                            <ZoomIn className="h-3.5 w-3.5 text-amber-300" />
                          </span>
                        </button>

                        <div className="min-w-0 flex-1">
                          <span
                            className={`inline-block rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${ROLE_STYLE[piece.role]}`}
                          >
                            {piece.role}
                          </span>
                          <button
                            type="button"
                            onClick={() => onInspectCard(piece.card)}
                            title={piece.card.name}
                            className="mt-1 block w-full truncate text-left text-xs font-bold text-[#F4F4F6] hover:text-amber-300"
                          >
                            {piece.card.name}
                          </button>
                          <div className="text-[10px] text-[#A1A1AA]">
                            {piece.card.typeName}
                            {piece.card.cost !== null ? ` · C${piece.card.cost}` : ""}
                            {piece.card.damage !== null ? ` · F${piece.card.damage}` : ""}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1 border-t border-[#23232A]/80 pt-1.5">
                        {isInDeckNow ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            En mazo ({qty}x)
                          </span>
                        ) : (
                          <span className="text-[10px] text-[#71717A]">Falta en mazo</span>
                        )}
                        <button
                          type="button"
                          onClick={() => onAddCard(piece.card)}
                          disabled={maxAllowed === 0 || qty >= maxAllowed}
                          className="inline-flex items-center gap-0.5 rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 transition-colors hover:bg-amber-500/25 disabled:opacity-35"
                        >
                          <Plus className="h-2.5 w-2.5" />
                          {isInDeckNow ? "+1" : "Agregar"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Secuencia de juego paso a paso */}
              {engine.chainSteps.length > 0 && (
                <ol className="mt-3 space-y-1 rounded-lg border border-[#23232A]/90 bg-[#121215]/70 px-3 py-2 text-xs text-[#D4D4D8]">
                  {engine.chainSteps.map((step, i) => (
                    <li key={i} className="leading-relaxed">
                      {step}
                    </li>
                  ))}
                </ol>
              )}

              {/* Feedback persistente del motor */}
              <div className="mt-3 border-t border-[#23232A]/80 pt-2.5">
                <ComboFeedbackControls
                  existing={feedbackMap[engine.id]}
                  busy={savingKey === engine.id}
                  onVote={(verdict, note) => onSaveFeedback(engine, verdict, note)}
                  onClear={() => onClearFeedback(engine.id)}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
