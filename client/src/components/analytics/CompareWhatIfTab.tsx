import { useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, GitCompare, Minus, Plus, RotateCcw } from "lucide-react";
import { mylApi } from "../../api/mylApi";
import type {
  AnalyticsOptions,
  ComparisonDelta,
  DeckComparisonReport,
} from "../../types/analytics";
import type { DeckCardEntry, DeckFormatMode, DeckSummaryDTO } from "../../types/myl";

interface CompareWhatIfTabProps {
  currentDeckName: string;
  currentFormat: DeckFormatMode;
  currentEntries: DeckCardEntry[];
  options: AnalyticsOptions;
}

type CompareMode = "saved" | "what-if";

function formatDelta(d: ComparisonDelta): { text: string; cls: string; Icon: typeof ArrowUpRight | null } {
  if (d.delta === 0) {
    return { text: "0", cls: "text-slate-400", Icon: null };
  }
  const sign = d.delta > 0 ? "+" : "";
  const unit = d.unit === "%" ? "%" : "";
  const text = `${sign}${d.delta}${unit}`;

  if (d.betterWhen === "neutral") {
    return { text, cls: "text-sky-300", Icon: d.delta > 0 ? ArrowUpRight : ArrowDownRight };
  }
  const isBetter =
    (d.betterWhen === "higher" && d.delta > 0) || (d.betterWhen === "lower" && d.delta < 0);
  return {
    text,
    cls: isBetter ? "text-emerald-300" : "text-rose-300",
    Icon: d.delta > 0 ? ArrowUpRight : ArrowDownRight,
  };
}

export function CompareWhatIfTab({
  currentDeckName,
  currentFormat,
  currentEntries,
  options,
}: CompareWhatIfTabProps) {
  const [mode, setMode] = useState<CompareMode>("saved");
  const [savedDecks, setSavedDecks] = useState<DeckSummaryDTO[]>([]);
  const [selectedDeckId, setSelectedDeckId] = useState<string>("");
  const [whatIfQty, setWhatIfQty] = useState<Map<number, number>>(() => new Map());
  const [comparison, setComparison] = useState<DeckComparisonReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cargar lista de mazos guardados
  useEffect(() => {
    mylApi
      .listDecks()
      .then((list) => {
        setSavedDecks(list);
        const other = list.find((d) => d.name !== currentDeckName) ?? list[0];
        if (other && !selectedDeckId) {
          setSelectedDeckId(other.id);
        }
      })
      .catch(() => {
        /* silencioso */
      });
  }, [currentDeckName, selectedDeckId]);

  // Inicializar cantidades What-If cuando cambian las entradas
  useEffect(() => {
    const next = new Map<number, number>();
    for (const e of currentEntries) {
      next.set(e.card.id, e.quantity);
    }
    setWhatIfQty(next);
  }, [currentEntries]);

  const whatIfTotal = useMemo(() => {
    let sum = 0;
    for (const q of whatIfQty.values()) sum += q;
    return sum;
  }, [whatIfQty]);

  const currentPayload = useMemo(
    () => currentEntries.map((e) => ({ cardId: e.card.id, quantity: e.quantity })),
    [currentEntries],
  );

  // Ejecutar comparación contra mazo guardado
  useEffect(() => {
    if (mode !== "saved" || !selectedDeckId || currentPayload.length === 0) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    mylApi
      .getDeck(selectedDeckId)
      .then((otherDeck) =>
        mylApi.compareDecksAnalytics(
          {
            a: { name: currentDeckName || "Mazo actual", format: currentFormat, cards: currentPayload },
            b: {
              name: otherDeck.name,
              format: (otherDeck.format as DeckFormatMode) || "racial-edicion",
              cards: otherDeck.cards.map((c) => ({ cardId: c.card.id, quantity: c.quantity })),
            },
            options,
            includeSimulation: true,
          },
          controller.signal,
        ),
      )
      .then((res) => setComparison(res))
      .catch((err) => {
        if ((err as Error).name !== "AbortError") {
          setError((err as Error).message || "No se pudo comparar los mazos.");
        }
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [mode, selectedDeckId, currentDeckName, currentFormat, currentPayload, options]);

  const runWhatIfComparison = () => {
    const modifiedCards: Array<{ cardId: number; quantity: number }> = [];
    for (const [cardId, quantity] of whatIfQty.entries()) {
      if (quantity > 0) modifiedCards.push({ cardId, quantity });
    }
    if (modifiedCards.length === 0) return;

    setLoading(true);
    setError(null);
    mylApi
      .compareDecksAnalytics({
        a: { name: `${currentDeckName || "Original"} (Base)`, format: currentFormat, cards: currentPayload },
        b: { name: `${currentDeckName || "Original"} (What-If)`, format: currentFormat, cards: modifiedCards },
        options,
        includeSimulation: true,
      })
      .then((res) => setComparison(res))
      .catch((err) => setError((err as Error).message || "Error al calcular What-If"))
      .finally(() => setLoading(false));
  };

  const adjustWhatIf = (cardId: number, delta: number, maxCopies: number) => {
    setWhatIfQty((prev) => {
      const next = new Map(prev);
      const cur = next.get(cardId) ?? 0;
      const updated = Math.max(0, Math.min(maxCopies, cur + delta));
      next.set(cardId, updated);
      return next;
    });
  };

  return (
    <div className="space-y-5">
      {/* Selector de modo */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMode("saved")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === "saved"
                ? "bg-amber-500/20 text-amber-200 border border-amber-500/40"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Comparar con Mazo Guardado
          </button>
          <button
            type="button"
            onClick={() => setMode("what-if")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === "what-if"
                ? "bg-amber-500/20 text-amber-200 border border-amber-500/40"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Simulador What-If (Ajustar Copias)
          </button>
        </div>

        {mode === "saved" && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400">Comparar contra:</span>
            <select
              value={selectedDeckId}
              onChange={(e) => setSelectedDeckId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
            >
              {savedDecks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.totalCards} cartas)
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Editor What-If */}
      {mode === "what-if" && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-100">
                Ajuste Temporal What-If ({whatIfTotal} cartas)
              </h4>
              <p className="text-xs text-slate-400">
                Modifica copias sin tocar tu mazo guardado y recalcula el impacto matemático exacto.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const reset = new Map<number, number>();
                  for (const e of currentEntries) reset.set(e.card.id, e.quantity);
                  setWhatIfQty(reset);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Restaurar
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={runWhatIfComparison}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/30 disabled:opacity-50"
              >
                <GitCompare className="h-3.5 w-3.5" /> Calcular Impacto
              </button>
            </div>
          </div>

          <div className="mt-3 grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
            {currentEntries.map((e) => {
              const cur = whatIfQty.get(e.card.id) ?? 0;
              const diff = cur - e.quantity;
              return (
                <div
                  key={e.card.id}
                  className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs ${
                    diff !== 0
                      ? "border-amber-500/40 bg-amber-950/20"
                      : "border-slate-800 bg-slate-950/60"
                  }`}
                >
                  <span className="truncate pr-2 text-slate-200">{e.card.name}</span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => adjustWhatIf(e.card.id, -1, e.card.maxCopies || 3)}
                      className="rounded border border-slate-700 p-0.5 text-slate-300 hover:border-rose-400"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-5 text-center font-mono font-bold text-slate-100">{cur}</span>
                    <button
                      type="button"
                      onClick={() => adjustWhatIf(e.card.id, 1, e.card.maxCopies || 3)}
                      className="rounded border border-slate-700 p-0.5 text-slate-300 hover:border-emerald-400"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {loading && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6 text-center text-xs text-slate-400">
          Calculando métricas y simulación comparativa…
        </div>
      )}

      {!loading && comparison && (
        <div className="space-y-5">
          {/* Tabla de deltas */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100">
                Comparativa Directa: <span className="text-sky-300">{comparison.a.deck.name ?? "Mazo A"}</span> vs{" "}
                <span className="text-amber-300">{comparison.b.deck.name ?? "Mazo B"}</span>
              </h3>
              <span className="text-[11px] text-slate-400">Delta = B − A (verde indica mejora)</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Métrica</th>
                    <th className="py-2 pr-3 text-right text-sky-300">
                      {comparison.a.deck.name ?? "A"}
                    </th>
                    <th className="py-2 pr-3 text-right text-amber-300">
                      {comparison.b.deck.name ?? "B"}
                    </th>
                    <th className="py-2 text-right">Diferencia (B−A)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {comparison.deltas.map((d) => {
                    const fmt = formatDelta(d);
                    const Icon = fmt.Icon;
                    const suffix = d.unit === "%" ? "%" : "";
                    return (
                      <tr key={d.key} className="hover:bg-slate-800/30">
                        <td className="py-2 pr-3 font-medium text-slate-200">{d.label}</td>
                        <td className="py-2 pr-3 text-right font-mono text-slate-300">
                          {d.a}
                          {suffix}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono text-slate-100">
                          {d.b}
                          {suffix}
                        </td>
                        <td className={`py-2 text-right font-mono font-semibold ${fmt.cls}`}>
                          <span className="inline-flex items-center justify-end gap-0.5">
                            {Icon && <Icon className="h-3.5 w-3.5" />}
                            {fmt.text}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Diff de cartas */}
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3">
              <div className="text-xs font-semibold text-sky-300">
                Solo en {comparison.a.deck.name ?? "A"} ({comparison.cardDiff.onlyInA.length})
              </div>
              <ul className="mt-2 space-y-1 text-xs text-slate-300">
                {comparison.cardDiff.onlyInA.length === 0 ? (
                  <li className="text-slate-500">Ninguna</li>
                ) : (
                  comparison.cardDiff.onlyInA.map((c) => (
                    <li key={c.cardId}>
                      {c.quantity}× {c.name}
                    </li>
                  ))
                )}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3">
              <div className="text-xs font-semibold text-amber-300">
                Solo en {comparison.b.deck.name ?? "B"} ({comparison.cardDiff.onlyInB.length})
              </div>
              <ul className="mt-2 space-y-1 text-xs text-slate-300">
                {comparison.cardDiff.onlyInB.length === 0 ? (
                  <li className="text-slate-500">Ninguna</li>
                ) : (
                  comparison.cardDiff.onlyInB.map((c) => (
                    <li key={c.cardId}>
                      {c.quantity}× {c.name}
                    </li>
                  ))
                )}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3">
              <div className="text-xs font-semibold text-slate-200">
                Cambios de copias ({comparison.cardDiff.quantityChanged.length})
              </div>
              <ul className="mt-2 space-y-1 text-xs text-slate-300">
                {comparison.cardDiff.quantityChanged.length === 0 ? (
                  <li className="text-slate-500">Ninguno</li>
                ) : (
                  comparison.cardDiff.quantityChanged.map((c) => (
                    <li key={c.card.cardId}>
                      {c.card.name}: <span className="font-mono text-sky-300">{c.quantityA}</span> →{" "}
                      <span className="font-mono text-amber-300">{c.quantityB}</span>
                    </li>
                  ))
                )}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
