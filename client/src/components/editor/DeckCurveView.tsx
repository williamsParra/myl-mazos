import { Minus, Plus } from "lucide-react";
import type { CardDTO, DeckCardEntry } from "../../types/myl";

export interface CurveColumn {
  key: string;
  label: string;
  items: DeckCardEntry[];
  count: number;
  pct: number;
}

interface DeckCurveViewProps {
  columns: CurveColumn[];
  cardDensity: "sm" | "md" | "lg";
  onStartDrag: (card: CardDTO, e: React.DragEvent) => void;
  onEndDrag: () => void;
  onScheduleHover: (card: CardDTO, targetEl: HTMLElement) => void;
  onClearHover: () => void;
  onInspectCard: (card: CardDTO) => void;
  onAddCard: (card: CardDTO) => void;
  onRemoveCard: (cardId: number) => void;
}

export function DeckCurveView({
  columns,
  cardDensity,
  onStartDrag,
  onEndDrag,
  onScheduleHover,
  onClearHover,
  onInspectCard,
  onAddCard,
  onRemoveCard,
}: DeckCurveViewProps) {
  const colWidth =
    cardDensity === "sm"
      ? "w-[126px]"
      : cardDensity === "md"
        ? "w-[148px]"
        : "w-[174px]";
  const overlapClass =
    cardDensity === "sm"
      ? "-mt-[126px]"
      : cardDensity === "md"
        ? "-mt-[150px]"
        : "-mt-[178px]";

  return (
    <div className="flex items-start gap-3 overflow-x-auto pb-8">
      {columns.map((col) => (
        <div key={col.key} className={`${colWidth} shrink-0`}>
          <div className="mb-2 border-b border-[#23232A] pb-1.5">
            <div className="flex items-baseline justify-between gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                {col.label}
              </span>
              <span className="font-mono text-[11px] font-bold tabular-nums text-[#F4F4F6]">
                {col.count}
              </span>
            </div>
            <div className="mt-1 h-[2px] w-full overflow-hidden rounded-full bg-[#19191E]">
              <div className="h-full bg-[#E5A93B]" style={{ width: `${col.pct}%` }} />
            </div>
          </div>

          <div className="flex flex-col pt-1">
            {col.items.map((entry, idx) => (
              <div
                key={entry.card.id}
                draggable
                onDragStart={(e) => {
                  onClearHover();
                  onStartDrag(entry.card, e);
                }}
                onDragEnd={onEndDrag}
                onMouseEnter={(e) => onScheduleHover(entry.card, e.currentTarget)}
                onMouseLeave={onClearHover}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onClearHover();
                  onRemoveCard(entry.card.id);
                }}
                style={{ zIndex: idx + 1 }}
                className={`group relative cursor-grab overflow-hidden rounded-md border border-[#23232A] bg-[#121215] transition-transform duration-150 hover:z-30 hover:-translate-y-1.5 hover:border-[#E5A93B] active:cursor-grabbing ${
                  idx > 0 ? overlapClass : ""
                } ${entry.quantity > 1 ? "shadow-[2px_2px_0_0_#23232A]" : ""}`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onClearHover();
                    onInspectCard(entry.card);
                  }}
                  className="relative block aspect-[5/7] w-full overflow-hidden bg-[#0B0B0D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B]"
                  title={`${entry.card.name} — Clic: detalle · Clic derecho: quitar 1`}
                >
                  {entry.card.imageUrl ? (
                    <img
                      src={entry.card.imageUrl}
                      alt={entry.card.name}
                      loading="lazy"
                      draggable={false}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center p-2 text-center text-[10px] text-[#71717A]">
                      {entry.card.name}
                    </div>
                  )}

                  {/* Franja superior siempre visible para leer la pila solapada */}
                  <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-1 border-b border-[#23232A]/70 bg-[#0B0B0D]/85 px-1.5 py-0.5 text-[10px]">
                    <span className="truncate font-medium text-[#F4F4F6]">
                      {entry.card.name}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] font-bold tabular-nums text-[#E5A93B]">
                      ×{entry.quantity}
                    </span>
                  </div>

                  {/* Controles rápidos al hover */}
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-end gap-1 bg-[#0B0B0D]/90 px-1.5 py-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveCard(entry.card.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          e.stopPropagation();
                          onRemoveCard(entry.card.id);
                        }
                      }}
                      aria-label={`Quitar 1 copia de ${entry.card.name}`}
                      className="flex h-5 w-5 items-center justify-center rounded bg-rose-600/90 text-white hover:bg-rose-500"
                    >
                      <Minus className="h-3 w-3" />
                    </span>
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddCard(entry.card);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          e.stopPropagation();
                          onAddCard(entry.card);
                        }
                      }}
                      aria-label={`Agregar 1 copia de ${entry.card.name}`}
                      className="flex h-5 w-5 items-center justify-center rounded bg-[#E5A93B] text-[#0B0B0D] hover:bg-[#EFC062]"
                    >
                      <Plus className="h-3 w-3" />
                    </span>
                  </div>
                </button>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
