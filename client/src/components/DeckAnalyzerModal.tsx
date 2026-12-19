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
  Sparkles,
  X,
} from "lucide-react";
import { mylApi } from "../api/mylApi";
import {
  DEFAULT_ANALYTICS_OPTIONS,
  type AnalyticsOptions,
  type AutocompleteAddition,
  type DeckAnalyticsReport,
  type SmartSwapSuggestion,
} from "../types/analytics";
import type { CardDTO, DeckCardEntry, DeckFormatMode } from "../types/myl";
import { AnalyticsOverviewTab } from "./analytics/AnalyticsOverviewTab";
import { CompareWhatIfTab } from "./analytics/CompareWhatIfTab";
import { CompositionInteractionTab } from "./analytics/CompositionInteractionTab";
import { EconomyCurveTab } from "./analytics/EconomyCurveTab";
import { OptimizerTab } from "./analytics/OptimizerTab";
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
  onApplySwap?: (swap: SmartSwapSuggestion) => void;
  onApplyAutocomplete?: (additions: AutocompleteAddition[]) => void;
}

type DashboardTab =
  | "overview"
  | "optimizer"
  | "composition"
  | "economy"
  | "simulation"
  | "test-hand"
  | "compare";

const TABS: Array<{ id: DashboardTab; label: string; icon: typeof BarChart3 }> = [
  { id: "overview", label: "Balance & Resumen", icon: ShieldCheck },
  { id: "optimizer", label: "Optimizador", icon: Sparkles },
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
  onApplySwap,
  onApplyAutocomplete,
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Analizador Táctico y Dashboard Matemático"
    >
      <div className="flex h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-[#23232A] bg-[#0B0B0D] shadow-2xl">
        {/* Header */}
        <header className="flex items-center justify-between gap-4 border-b border-[#23232A] bg-[#121215] px-5 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-[#F4F4F6]">
              Analizador Táctico — {deckName || "Mazo sin título"}
            </h2>
            <p className="font-mono text-[11px] text-[#71717A]">
              {totalCards} cartas · {format} · Hipergeométrica + Simulador Goldfish
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar analizador"
            className="rounded-md border border-[#23232A] bg-[#19191E] p-1.5 text-[#A1A1AA] transition-colors duration-150 hover:border-[#34343E] hover:text-[#F4F4F6]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Tabs */}
        <nav className="flex items-center gap-1 overflow-x-auto border-b border-[#23232A] bg-[#121215]/70 px-4 py-1.5">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                  active
                    ? "bg-[#19191E] text-[#E5A93B] ring-1 ring-inset ring-[#34343E]"
                    : "text-[#A1A1AA] hover:bg-[#19191E]/60 hover:text-[#F4F4F6]"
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
          ) : loading && !report && tab !== "test-hand" && tab !== "compare" && tab !== "optimizer" ? (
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
              {tab === "optimizer" && (
                <OptimizerTab
                  format={format}
                  entries={entries}
                  onInspectCard={onInspectCard}
                  onApplySwap={(swap) => onApplySwap?.(swap)}
                  onApplyAutocomplete={(additions) => onApplyAutocomplete?.(additions)}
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
