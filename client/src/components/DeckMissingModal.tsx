import { AlertCircle, CheckCircle2, Copy, Loader2, RotateCcw, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { mylApi } from "../api/mylApi";
import type { CardDTO, DeckCardEntry, DeckCoverageResult } from "../types/myl";
import { useCardPreview } from "./shared/CardHoverPreview";

interface DeckMissingModalProps {
  open: boolean;
  deckName: string;
  entries: DeckCardEntry[];
  onClose: () => void;
  onInspectCard: (card: CardDTO) => void;
  onNotify: (kind: "ok" | "error", text: string) => void;
}

const FOCUS_CLASSES =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B]/70";
const SECONDARY_BUTTON_CLASSES = `inline-flex items-center justify-center gap-1.5 rounded-md border border-[#23232A] bg-[#19191E] text-xs font-medium text-[#A1A1AA] transition-colors duration-150 hover:border-[#34343E] hover:text-[#F4F4F6] disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_CLASSES}`;
const PRIMARY_BUTTON_CLASSES = `inline-flex items-center justify-center gap-1.5 rounded-md bg-[#E5A93B] px-3 text-xs font-bold text-[#0B0B0D] transition-colors duration-150 hover:bg-[#EFC062] disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_CLASSES}`;

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function CoverageSkeleton() {
  return (
    <div className="space-y-5" aria-label="Calculando cobertura del inventario">
      <div className="animate-pulse space-y-3">
        <div className="flex justify-between gap-4">
          <div className="h-3 w-40 rounded-md bg-[#19191E]" />
          <div className="h-3 w-28 rounded-md bg-[#19191E]" />
        </div>
        <div className="h-2 rounded-md bg-[#19191E]" />
      </div>
      <div className="divide-y divide-[#23232A] rounded-lg border border-[#23232A]">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="flex h-16 animate-pulse items-center gap-3 px-3">
            <div className="h-12 w-9 rounded-md bg-[#19191E]" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-44 max-w-full rounded-md bg-[#19191E]" />
              <div className="h-2.5 w-60 max-w-full rounded-md bg-[#19191E]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DeckMissingModal({
  open,
  deckName,
  entries,
  onClose,
  onInspectCard,
  onNotify,
}: DeckMissingModalProps) {
  const [coverage, setCoverage] = useState<DeckCoverageResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const { scheduleHoverPreview, clearHoverPreview } = useCardPreview();

  const entriesSignature = useMemo(
    () =>
      [...entries]
        .sort((a, b) => a.card.id - b.card.id)
        .map((entry) => `${entry.card.id}:${entry.quantity}`)
        .join("|"),
    [entries],
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();
    setCoverage(null);
    setLoading(true);
    setError(null);
    setCopying(false);

    const cards = entries.map((entry) => ({
      cardId: entry.card.id,
      quantity: entry.quantity,
    }));

    mylApi
      .getDeckInventoryCoverage(cards, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setCoverage(result);
      })
      .catch((requestError: unknown) => {
        if (controller.signal.aborted) return;
        setError(getErrorMessage(requestError, "No se pudo calcular la cobertura del mazo."));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
    // La firma evita consultas repetidas cuando el padre recrea el array de entradas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entriesSignature, open, retryTick]);

  if (!open) return null;

  async function copyMissingList() {
    if (!coverage || copying || !coverage.missingText) return;
    setCopying(true);
    try {
      await navigator.clipboard.writeText(coverage.missingText);
      onNotify("ok", "Lista de faltantes copiada al portapapeles.");
    } catch (copyError) {
      onNotify("error", getErrorMessage(copyError, "No se pudo copiar la lista de faltantes."));
    } finally {
      setCopying(false);
    }
  }

  const coverageWidth = coverage
    ? Math.max(0, Math.min(100, coverage.coveragePct))
    : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="deck-missing-title"
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[#23232A] bg-[#0B0B0D] text-[#F4F4F6] tabular-nums"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#23232A] bg-[#121215] px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 id="deck-missing-title" className="truncate text-sm font-bold text-[#F4F4F6]">
              Cartas faltantes — {deckName || "Mazo sin título"}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={copying || loading || !coverage?.missingText}
              onClick={() => void copyMissingList()}
              className={`${PRIMARY_BUTTON_CLASSES} h-10 sm:h-9`}
            >
              {copying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />}
              {copying ? "Copiando…" : "Copiar lista de faltantes"}
            </button>
            <button
              type="button"
              autoFocus
              onClick={onClose}
              aria-label="Cerrar cartas faltantes"
              className={`flex h-10 w-10 items-center justify-center rounded-md border border-[#23232A] bg-[#19191E] text-[#A1A1AA] transition-colors duration-150 hover:border-[#34343E] hover:text-[#F4F4F6] sm:h-9 sm:w-9 ${FOCUS_CLASSES}`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto p-4">
          {loading ? (
            <CoverageSkeleton />
          ) : error ? (
            <div role="alert" className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-5 text-center">
              <AlertCircle className="mx-auto h-5 w-5 text-[#EF4444]" />
              <p className="mt-2 text-sm text-[#F4F4F6]">{error}</p>
              <button
                type="button"
                onClick={() => setRetryTick((tick) => tick + 1)}
                className={`${SECONDARY_BUTTON_CLASSES} mx-auto mt-3 h-10 px-3 text-[#F4F4F6] sm:h-9`}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reintentar
              </button>
            </div>
          ) : coverage ? (
            <div className="space-y-4">
              <section aria-label="Cobertura del mazo">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-[#A1A1AA]">Cobertura del inventario</h3>
                  <p className="font-mono text-xs font-semibold tabular-nums text-[#F4F4F6]">
                    {coverage.totalOwned}/{coverage.totalRequired} · {coverage.coveragePct}%
                  </p>
                </div>
                <div
                  role="progressbar"
                  aria-label="Cobertura del inventario"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={coverageWidth}
                  className="h-2 overflow-hidden rounded-md bg-[#19191E]"
                >
                  <div
                    style={{ width: `${coverageWidth}%` }}
                    className={`h-full ${coverageWidth === 100 ? "bg-[#22C55E]" : "bg-[#E5A93B]"}`}
                  />
                </div>
                <p className="mt-2 text-right font-mono text-[10px] tabular-nums text-[#71717A]">
                  {coverage.totalMissing} {coverage.totalMissing === 1 ? "copia faltante" : "copias faltantes"}
                </p>
              </section>

              {coverage.missingItems.length === 0 ? (
                <div className="rounded-lg border border-[#22C55E]/30 bg-[#22C55E]/10 px-4 py-8 text-center">
                  <CheckCircle2 className="mx-auto h-6 w-6 text-[#22C55E]" />
                  <p className="mt-2 text-sm font-medium text-[#F4F4F6]">
                    {coverage.totalRequired === 0
                      ? "El mazo todavía no tiene cartas."
                      : "Tienes todas las copias necesarias."}
                  </p>
                </div>
              ) : (
                <section aria-label="Cartas que faltan">
                  <h3 className="mb-2 text-xs font-semibold text-[#A1A1AA]">
                    Faltantes <span className="ml-1 font-mono tabular-nums text-[#71717A]">({coverage.missingItems.length})</span>
                  </h3>
                  <ul className="divide-y divide-[#23232A] overflow-hidden rounded-lg border border-[#23232A] bg-[#121215]">
                    {coverage.missingItems.map((item) => (
                      <li key={item.card.id}>
                        <button
                          type="button"
                          onClick={() => {
                            clearHoverPreview();
                            onInspectCard(item.card);
                          }}
                          onMouseEnter={(e) => scheduleHoverPreview(item.card, e.currentTarget)}
                          onMouseLeave={clearHoverPreview}
                          onFocus={(e) => scheduleHoverPreview(item.card, e.currentTarget)}
                          onBlur={clearHoverPreview}
                          title={`Inspeccionar ${item.card.name}`}
                          className={`flex w-full min-w-0 items-center gap-3 px-3 py-2 text-left transition-colors duration-150 hover:bg-[#19191E] ${FOCUS_CLASSES}`}
                        >
                          <span className="h-12 w-9 shrink-0 overflow-hidden rounded-md border border-[#23232A] bg-[#0B0B0D]">
                            {item.card.imageUrl ? (
                              <img
                                src={item.card.imageUrl}
                                alt=""
                                loading="lazy"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="flex h-full items-center justify-center p-1 text-center text-[8px] text-[#71717A]">
                                Sin imagen
                              </span>
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-semibold text-[#F4F4F6]">
                              {item.card.name}
                            </span>
                            <span className="mt-0.5 block truncate text-[10px] text-[#71717A]">
                              {item.card.editionTitle}
                            </span>
                            <span className="mt-1 block font-mono text-[11px] tabular-nums text-[#A1A1AA]">
                              Tienes {item.ownedQty} / Necesitas {item.requiredQty} · Faltan {item.missingQty}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          ) : null}
        </main>
      </div>
    </div>
  );
}
