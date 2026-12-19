import {
  ArrowRight,
  CheckCircle2,
  Plus,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { mylApi } from "../../api/mylApi";
import type {
  AutocompleteAddition,
  DeckOptimizationResult,
  SmartSwapSuggestion,
  SwapCategory,
  SwapImpactMetric,
} from "../../types/analytics";
import type { CardDTO, DeckCardEntry, DeckFormatMode } from "../../types/myl";

interface OptimizerTabProps {
  format: DeckFormatMode;
  entries: DeckCardEntry[];
  onInspectCard: (card: CardDTO) => void;
  onApplySwap: (swap: SmartSwapSuggestion) => void;
  onApplyAutocomplete: (additions: AutocompleteAddition[]) => void;
}

const PRIORITY_STYLES: Record<
  SmartSwapSuggestion["priority"],
  { label: string; className: string }
> = {
  alta: {
    label: "Alta",
    className: "border-rose-500/40 bg-rose-500/10 text-rose-300",
  },
  media: {
    label: "Media",
    className: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  },
  baja: {
    label: "Sinergia",
    className: "border-sky-500/40 bg-sky-500/10 text-sky-300",
  },
};

const CATEGORY_LABEL: Record<SwapCategory, string> = {
  legalidad: "Legalidad",
  economia: "Economía",
  curva: "Curva",
  interaccion: "Interacción",
  sinergia: "Sinergia",
};

const ROLE_LABEL: Record<AutocompleteAddition["role"], string> = {
  oro: "Oro",
  aliado: "Aliado",
  interaccion: "Interacción",
  soporte: "Soporte",
};

function formatImpactDelta(m: SwapImpactMetric): string {
  const sign = m.delta > 0 ? "+" : "";
  const unit = m.unit === "%" ? "%" : m.unit ? ` ${m.unit}` : "";
  return `${sign}${m.delta}${unit}`;
}

function getImpactTone(m: SwapImpactMetric): string {
  if (m.betterWhen === "neutral" || m.delta === 0) {
    return "border-[#23232A] bg-[#0B0B0D] text-[#A1A1AA]";
  }
  const improved =
    (m.betterWhen === "higher" && m.delta > 0) ||
    (m.betterWhen === "lower" && m.delta < 0);
  return improved
    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
    : "border-rose-500/35 bg-rose-500/10 text-rose-300";
}

function CardMiniButton({
  card,
  quantity,
  tone,
  onInspect,
}: {
  card: CardDTO;
  quantity: number;
  tone: "remove" | "add";
  onInspect: (card: CardDTO) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onInspect(card)}
      className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-md border border-[#23232A] bg-[#0B0B0D] p-2 text-left transition-colors duration-150 hover:border-[#34343E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B]"
    >
      <div className="h-12 w-9 shrink-0 overflow-hidden rounded border border-[#23232A] bg-[#121215]">
        {card.imageUrl ? (
          <img
            src={card.imageUrl}
            alt={card.name}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-[9px] text-[#71717A]">
            {card.typeName.slice(0, 3)}
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span
            className={`font-mono text-[11px] font-bold tabular-nums ${
              tone === "remove" ? "text-rose-400" : "text-emerald-400"
            }`}
          >
            {tone === "remove" ? `−${quantity}` : `+${quantity}`}
          </span>
          <span className="truncate text-xs font-semibold text-[#F4F4F6] group-hover:text-[#E5A93B]">
            {card.name}
          </span>
        </div>
        <p className="mt-0.5 truncate font-mono text-[10px] tabular-nums text-[#71717A]">
          {card.typeName}
          {card.cost !== null ? ` · C:${card.cost}` : ""}
          {card.damage !== null ? ` · F:${card.damage}` : ""}
        </p>
      </div>
    </button>
  );
}

export function OptimizerTab({
  format,
  entries,
  onInspectCard,
  onApplySwap,
  onApplyAutocomplete,
}: OptimizerTabProps) {
  const [result, setResult] = useState<DeckOptimizationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const deckSignature = useMemo(
    () =>
      [...entries]
        .sort((a, b) => a.card.id - b.card.id)
        .map((e) => `${e.card.id}:${e.quantity}`)
        .join("|"),
    [entries],
  );

  useEffect(() => {
    if (entries.length === 0) {
      setResult(null);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    mylApi
      .optimizeDeck(
        {
          format,
          cards: entries.map((e) => ({ cardId: e.card.id, quantity: e.quantity })),
          maxSwaps: 6,
        },
        controller.signal,
      )
      .then((res) => setResult(res))
      .catch((err) => {
        if ((err as Error).name !== "AbortError") {
          setError((err as Error).message || "No se pudo ejecutar el optimizador.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckSignature, format, retryTick]);

  if (entries.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-[#23232A] bg-[#121215] p-10 text-center text-xs text-[#A1A1AA]">
        Agrega al menos una carta al mazo para recibir sugerencias de Swaps Inteligentes o autocompletar hasta 50 cartas.
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-500/35 bg-rose-950/20 p-4 text-xs text-rose-200">
        <span>{error}</span>
        <button
          type="button"
          onClick={() => setRetryTick((t) => t + 1)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-rose-500/40 px-2.5 py-1 font-medium hover:bg-rose-500/15"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reintentar
        </button>
      </div>
    );
  }

  if (loading && !result) {
    return (
      <div className="space-y-3">
        <div className="h-14 animate-pulse rounded-lg border border-[#23232A] bg-[#121215]" />
        {Array.from({ length: 3 }).map((_, idx) => (
          <div
            key={idx}
            className="h-32 animate-pulse rounded-lg border border-[#23232A] bg-[#121215]"
          />
        ))}
      </div>
    );
  }

  if (!result) return null;

  return (
    <div className="space-y-6">
      {/* Resumen superior */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#23232A] bg-[#121215] px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-[#F4F4F6]">{result.summary}</p>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#71717A]">
            {result.deckCardCount}/{result.targetDeckSize} cartas
            {result.detectedRaceSlug ? ` · Raza: ${result.detectedRaceSlug}` : ""}
            {result.detectedEditionSlug ? ` · Edición: ${result.detectedEditionSlug}` : ""}
            {loading ? " · Recalculando…" : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRetryTick((t) => t + 1)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#34343E] bg-[#19191E] px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] transition-colors duration-150 hover:border-[#E5A93B] hover:text-[#F4F4F6] disabled:opacity-40"
        >
          <RotateCcw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Recalcular
        </button>
      </div>

      {/* Sección Autocompletar (solo si faltan cartas para 50) */}
      {result.autocomplete && result.autocomplete.additions.length > 0 && (
        <section className="rounded-lg border border-[#34343E] bg-[#121215]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232A] px-4 py-3">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#E5A93B]">
                Autocompletar mazo (+{result.autocomplete.missingCards} cartas → 50)
              </h3>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                Paquete balanceado de Oros, Aliados, interacción y soporte legal para {format}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onApplyAutocomplete(result.autocomplete!.additions)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#E5A93B] px-3 py-1.5 text-xs font-bold text-[#0B0B0D] transition-colors duration-150 hover:bg-[#EFC062] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B]"
            >
              <Plus className="h-3.5 w-3.5" />
              Aplicar {result.autocomplete.missingCards} cartas
            </button>
          </div>

          {result.autocomplete.projectedImpacts.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-b border-[#23232A] bg-[#0B0B0D]/50 px-4 py-2">
              {result.autocomplete.projectedImpacts.map((m) => (
                <span
                  key={m.key}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] tabular-nums ${getImpactTone(m)}`}
                  title={`${m.label}: ${m.before} → ${m.after}`}
                >
                  <span>{m.label}:</span>
                  <strong>{formatImpactDelta(m)}</strong>
                </span>
              ))}
            </div>
          )}

          <div className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-3">
            {result.autocomplete.additions.map((item) => (
              <div
                key={item.card.id}
                className="flex items-start gap-2.5 rounded-md border border-[#23232A] bg-[#0B0B0D] p-2"
              >
                <button
                  type="button"
                  onClick={() => onInspectCard(item.card)}
                  className="h-12 w-9 shrink-0 overflow-hidden rounded border border-[#23232A] bg-[#121215]"
                >
                  {item.card.imageUrl ? (
                    <img
                      src={item.card.imageUrl}
                      alt={item.card.name}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => onInspectCard(item.card)}
                      className="truncate text-left text-xs font-semibold text-[#F4F4F6] hover:text-[#E5A93B]"
                    >
                      +{item.quantity} {item.card.name}
                    </button>
                    <span className="shrink-0 rounded border border-[#23232A] bg-[#19191E] px-1.5 py-0.5 font-mono text-[9px] uppercase text-[#A1A1AA]">
                      {ROLE_LABEL[item.role]}
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[#71717A]">
                    {item.reason}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Lista de Swaps Inteligentes */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
            Swaps Inteligentes ({result.swaps.length})
          </h3>
          <span className="text-[11px] text-[#71717A]">
            Impactos medidos con el motor hipergeométrico real
          </span>
        </div>

        {result.swaps.length === 0 ? (
          <div className="flex items-center gap-3 rounded-lg border border-emerald-500/30 bg-emerald-950/15 p-4 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>
              No se detectaron debilidades prioritarias ni swaps con mejora matemática clara para este mazo.
            </span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {result.swaps.map((swap) => {
              const prio = PRIORITY_STYLES[swap.priority];
              return (
                <article
                  key={swap.id}
                  className="rounded-lg border border-[#23232A] bg-[#121215] p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${prio.className}`}
                        >
                          {prio.label}
                        </span>
                        <span className="rounded border border-[#23232A] bg-[#19191E] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A1AA]">
                          {CATEGORY_LABEL[swap.category]}
                        </span>
                        <h4 className="text-xs font-bold text-[#F4F4F6]">{swap.title}</h4>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                        {swap.reason}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onApplySwap(swap)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[#E5A93B]/60 bg-[#19191E] px-3 py-1.5 text-xs font-semibold text-[#E5A93B] transition-colors duration-150 hover:bg-[#E5A93B] hover:text-[#0B0B0D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B]"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Aplicar swap
                    </button>
                  </div>

                  {/* Comparativa visual carta saliente -> carta entrante */}
                  <div className="mt-3 flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
                    <CardMiniButton
                      card={swap.remove.card}
                      quantity={swap.remove.quantity}
                      tone="remove"
                      onInspect={onInspectCard}
                    />
                    <ArrowRight className="mx-auto h-4 w-4 shrink-0 rotate-90 text-[#71717A] sm:rotate-0" />
                    <CardMiniButton
                      card={swap.add.card}
                      quantity={swap.add.quantity}
                      tone="add"
                      onInspect={onInspectCard}
                    />
                  </div>

                  {/* Deltas matemáticos exactos */}
                  {swap.impacts.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#23232A] pt-2.5">
                      {swap.impacts.map((m) => (
                        <span
                          key={m.key}
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] tabular-nums ${getImpactTone(m)}`}
                          title={`${m.label}: ${m.before} → ${m.after}`}
                        >
                          <span>{m.label}:</span>
                          <strong>{formatImpactDelta(m)}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
