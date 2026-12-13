import { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Coins,
  Dice5,
  GitCompare,
  Hand,
  Layers,
  Loader2,
  ShieldCheck,
  X,
} from "lucide-react";
import { mylApi } from "../api/mylApi";
import {
  DEFAULT_ANALYTICS_OPTIONS,
  type AnalyticsOptions,
  type DeckAnalyticsReport,
} from "../types/analytics";
import type { CardDTO, DeckCardEntry, DeckFormatMode } from "../types/myl";
import { AnalyticsOverviewTab } from "./analytics/AnalyticsOverviewTab";
import { CompareWhatIfTab } from "./analytics/CompareWhatIfTab";
import { CompositionInteractionTab } from "./analytics/CompositionInteractionTab";
import { EconomyCurveTab } from "./analytics/EconomyCurveTab";
import { SimulationTab } from "./analytics/SimulationTab";
import { TestHandTab } from "./analytics/TestHandTab";

interface DeckAnalyzerModalProps {
  open: boolean;
  suppressEscape?: boolean;
  deckName: string;
  format: DeckFormatMode;
  entries: DeckCardEntry[];
  deckQuantities: Map<number, number>;
  onClose: () => void;
  onAddCard: (card: CardDTO) => void;
  onInspectCard: (card: CardDTO) => void;
}

type DashboardTab =
  | "overview"
  | "composition"
  | "economy"
  | "simulation"
  | "test-hand"
  | "compare";

const TABS: Array<{ id: DashboardTab; label: string; icon: typeof BarChart3 }> = [
  { id: "overview", label: "Balance & Resumen", icon: ShieldCheck },
  { id: "composition", label: "Composición & Interacción", icon: Layers },
  { id: "economy", label: "Economía & Curva", icon: Coins },
  { id: "simulation", label: "Simulador Goldfish", icon: Dice5 },
  { id: "test-hand", label: "Mano de Prueba", icon: Hand },
  { id: "compare", label: "Comparar / What-If", icon: GitCompare },
];

export function DeckAnalyzerModal({
  open,
  suppressEscape = false,
  deckName,
  format,
  entries,
  onClose,
  onInspectCard,
}: DeckAnalyzerModalProps) {
  const [tab, setTab] = useState<DashboardTab>("overview");
  const [options, setOptions] = useState<AnalyticsOptions>(DEFAULT_ANALYTICS_OPTIONS);
  const [report, setReport] = useState<DeckAnalyticsReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mapa rápido cardId -> CardDTO para abrir CardModal al hacer clic en cualquier chip
  const cardById = useMemo(() => {
    const map = new Map<number, CardDTO>();
    for (const e of entries) map.set(e.card.id, e.card);
    return map;
  }, [entries]);

  // Firma estable del mazo para evitar refetches por identidad de array
  const deckSignature = useMemo(
    () =>
      [...entries]
        .sort((a, b) => a.card.id - b.card.id)
        .map((e) => `${e.card.id}:${e.quantity}`)
        .join("|"),
    [entries],
  );

  const optionsSignature = useMemo(
    () =>
      `${options.onThePlay}-${options.mulliganPolicy}-${options.seed}-${options.simulations}-${options.maxTurns}`,
    [options],
  );

  // Escape para cerrar modal (respetando suppressEscape cuando CardModal está abierto encima)
  useEffect(() => {
    if (!open || suppressEscape) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, suppressEscape, onClose]);

  // Fetch del reporte de analítica
  useEffect(() => {
    if (!open) return;
    if (entries.length === 0) {
      setReport(null);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const cardsPayload = entries.map((e) => ({ cardId: e.card.id, quantity: e.quantity }));

    mylApi
      .analyzeDeckAnalytics(
        {
          name: deckName || "Mazo sin título",
          format,
          cards: cardsPayload,
          options,
          includeSimulation: true,
        },
        controller.signal,
      )
      .then((res) => setReport(res))
      .catch((err) => {
        if ((err as Error).name !== "AbortError") {
          setError((err as Error).message || "No se pudo calcular el análisis del mazo.");
        }
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, deckSignature, format, deckName, optionsSignature]);

  if (!open) return null;

  const totalCards = entries.reduce((sum, e) => sum + e.quantity, 0);

  const handleSelectCardById = (cardId: number) => {
    const card = cardById.get(cardId);
    if (card) onInspectCard(card);
  };

  const handleUpdateOptions = (patch: Partial<AnalyticsOptions>) => {
    setOptions((prev) => ({ ...prev, ...patch }));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-2 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Analizador Táctico y Dashboard Matemático"
    >
      <div className="flex h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 shadow-2xl">
        {/* Header */}
        <header className="flex items-center justify-between gap-4 border-b border-slate-800 bg-slate-900/80 px-5 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/15 text-amber-300">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-slate-100">
                Analizador Táctico — {deckName || "Mazo sin título"}
              </h2>
              <p className="text-xs text-slate-400">
                {totalCards} cartas · Formato {format} · Probabilidades exactas + Simulador Goldfish
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar analizador"
            className="rounded-lg border border-slate-700 bg-slate-800/80 p-2 text-slate-300 transition hover:border-slate-500 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Tabs */}
        <nav className="flex items-center gap-1 overflow-x-auto border-b border-slate-800 bg-slate-900/40 px-4 py-2">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "border border-amber-500/40 bg-amber-500/15 text-amber-200"
                    : "border border-transparent text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </nav>

        {/* Body */}
        <main className="flex-1 overflow-y-auto p-5">
          {entries.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-10 text-center text-sm text-slate-400">
              Agrega cartas a tu mazo para ver el dashboard matemático y las simulaciones.
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-5 text-sm text-rose-200">
              {error}
            </div>
          ) : loading && !report && tab !== "test-hand" && tab !== "compare" ? (
            <div className="flex flex-col items-center justify-center gap-3 py-20 text-slate-400">
              <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
              <span className="text-xs">
                Calculando hipergeométricas, curva de oro y simulación de 5.000 partidas…
              </span>
            </div>
          ) : (
            <>
              {tab === "overview" && report && (
                <AnalyticsOverviewTab
                  report={report}
                  onSelectCardById={handleSelectCardById}
                />
              )}
              {tab === "composition" && report && (
                <CompositionInteractionTab
                  composition={report.composition}
                  onSelectCardById={handleSelectCardById}
                />
              )}
              {tab === "economy" && report && (
                <EconomyCurveTab
                  economy={report.economy}
                  combat={report.combat}
                  entries={entries}
                  onThePlay={options.onThePlay}
                  onSelectCardById={handleSelectCardById}
                />
              )}
              {tab === "simulation" && report && (
                <SimulationTab
                  simulation={report.simulation}
                  options={options}
                  loading={loading}
                  onChangeOptions={handleUpdateOptions}
                  onSelectCardById={handleSelectCardById}
                />
              )}
              {tab === "test-hand" && (
                <TestHandTab entries={entries} onInspectCard={onInspectCard} />
              )}
              {tab === "compare" && (
                <CompareWhatIfTab
                  currentDeckName={deckName}
                  currentFormat={format}
                  currentEntries={entries}
                  options={options}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
