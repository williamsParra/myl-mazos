import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Coins,
  Dices,
  Flame,
  Info,
  Layers,
  Link2,
  Loader2,
  Plus,
  ShieldAlert,
  Sparkles,
  Swords,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { mylApi } from "../api/mylApi";
import {
  getEffectiveMaxCopies,
  getFormatLabel,
  isTarFormat,
  type CardDTO,
  type ComboFeedbackItem,
  type ComboFeedbackKind,
  type ComboFeedbackVerdict,
  type DeckCardEntry,
  type DeckDeepAnalysisResult,
  type DeckFormatMode,
  type FunctionalRoleBreakdown,
  type MultiCardEngine,
  type SynergyCategory,
} from "../types/myl";
import { ComboFeedbackControls } from "./ComboFeedbackControls";
import { MultiCardEnginesSection } from "./MultiCardEnginesSection";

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

type AnalyzerTab = "overview" | "functions" | "synergies";

const CATEGORY_META: Record<
  FunctionalRoleBreakdown["category"],
  { title: string; subtitle: string; barColor: string; badgeClass: string }
> = {
  presion: {
    title: "1. Presión y Daño al Rival",
    subtitle: "Evasión, ataque inmediato, aumento de fuerza y daño directo al Mazo Castillo rival",
    barColor: "bg-amber-400",
    badgeClass: "border-amber-500/35 bg-amber-500/15 text-amber-200",
  },
  control: {
    title: "2. Control y Disrupción Real al Rival",
    subtitle: "Solo efectos sobre cartas/jugadas oponentes o mesa global (excluye auto-destierros y costes propios)",
    barColor: "bg-rose-500",
    badgeClass: "border-rose-500/35 bg-rose-500/15 text-rose-200",
  },
  motor: {
    title: "3. Motores y Recursos Propios",
    subtitle: "Robo, tutores, aceleración de Oros, protección, sacrificio y recursión de cementerio",
    barColor: "bg-cyan-400",
    badgeClass: "border-cyan-500/35 bg-cyan-500/15 text-cyan-200",
  },
};

const SYNERGY_BADGE_STYLE: Record<SynergyCategory, string> = {
  "Desventaja → Ventaja": "border-emerald-400/50 bg-emerald-500/20 text-emerald-200",
  "Ciclo Auto-Alimentado": "border-cyan-400/50 bg-cyan-500/20 text-cyan-200",
  "Proteger Motor de Ataque": "border-amber-400/50 bg-amber-500/20 text-amber-200",
  "Sacrificio + Salida": "border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-200",
  "Motor de Cementerio": "border-purple-500/40 bg-purple-500/15 text-purple-200",
  "Escalera de Curva": "border-orange-500/40 bg-orange-500/15 text-orange-200",
  "Ramp + Finisher": "border-amber-500/40 bg-amber-500/15 text-amber-200",
  "Tutor / Reanimación": "border-sky-500/40 bg-sky-500/15 text-sky-200",
  "Repetir Entrada (ETB)": "border-cyan-500/40 bg-cyan-500/15 text-cyan-200",
  "Sinergia Tribal / Subtipo": "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
  "Combate y Evasión": "border-rose-500/40 bg-rose-500/15 text-rose-200",
  "Soporte Especializado": "border-indigo-500/40 bg-indigo-500/15 text-indigo-200",
};

export function DeckAnalyzerModal({
  open,
  suppressEscape = false,
  deckName,
  format,
  entries,
  deckQuantities,
  onClose,
  onAddCard,
  onInspectCard,
}: DeckAnalyzerModalProps) {
  const [tab, setTab] = useState<AnalyzerTab>("synergies");
  const [analysis, setAnalysis] = useState<DeckDeepAnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedRole, setExpandedRole] = useState<string | null>(null);
  const [feedbackMap, setFeedbackMap] = useState<Record<string, ComboFeedbackItem>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    mylApi
      .listComboFeedback(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const map: Record<string, ComboFeedbackItem> = {};
        for (const item of res.items) map[item.feedbackKey] = item;
        setFeedbackMap(map);
      })
      .catch(() => {
        // silencioso
      });
    return () => controller.abort();
  }, [open]);

  const handleSaveFeedback = async (payload: {
    feedbackKey: string;
    kind: ComboFeedbackKind;
    cardAId: number | null;
    cardBId: number | null;
    cardAName: string;
    cardBName: string;
    category: string;
    explanation: string;
    verdict: ComboFeedbackVerdict;
    note?: string;
  }) => {
    setSavingKey(payload.feedbackKey);
    try {
      const saved = await mylApi.saveComboFeedback({
        ...payload,
        format,
        deckName: deckName || "",
      });
      setFeedbackMap((prev) => ({ ...prev, [saved.feedbackKey]: saved }));
    } finally {
      setSavingKey((prev) => (prev === payload.feedbackKey ? null : prev));
    }
  };

  const handleClearFeedback = async (feedbackKey: string) => {
    setSavingKey(feedbackKey);
    try {
      await mylApi.deleteComboFeedback(feedbackKey);
      setFeedbackMap((prev) => {
        const next = { ...prev };
        delete next[feedbackKey];
        return next;
      });
    } finally {
      setSavingKey((prev) => (prev === feedbackKey ? null : prev));
    }
  };

  const feedbackItems = Object.values(feedbackMap);
  const goodFeedbackCount = feedbackItems.filter((i) => i.verdict === "good").length;
  const badFeedbackCount = feedbackItems.filter((i) => i.verdict === "bad").length;
  const noteFeedbackCount = feedbackItems.filter((i) => i.verdict === "note").length;

  useEffect(() => {
    if (!open || suppressEscape) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, suppressEscape, onClose]);

  useEffect(() => {
    if (!open) {
      setAnalysis(null);
      setError(null);
      return;
    }
    if (entries.length === 0) {
      setAnalysis(null);
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(() => {
      const payload = entries.map((e) => ({ cardId: e.card.id, quantity: e.quantity }));
      mylApi
        .deepAnalyzeDeck(payload, format, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) {
            setAnalysis(res.analysis);
          }
        })
        .catch((err) => {
          if (controller.signal.aborted || (err as Error)?.name === "AbortError") return;
          setError(err instanceof Error ? err.message : "No se pudo analizar el mazo");
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        });
    }, 120);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, entries, format]);

  if (!open) return null;

  const maxCurve = Math.max(1, ...(analysis?.costCurveSplit.map((b) => b.total) ?? [1]));
  const maxRoleCopies = Math.max(1, ...(analysis?.functionalBreakdown.map((r) => r.copies) ?? [1]));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Analizador de Mazo"
    >
      <div
        className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-amber-500/30 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/80 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-300">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-50">
                Analizador Táctico · {deckName || "Mazo sin título"}
              </h2>
              <p className="text-xs text-slate-400">
                {getFormatLabel(format)}
                {analysis?.detectedRaceName ? ` · Raza ${analysis.detectedRaceName}` : ""}
                {analysis ? ` · ${analysis.totalCards} cartas` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {loading && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Calculando...
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
              aria-label="Cerrar analizador"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Pestañas (Combos primero, luego Funciones/Probabilidades, luego Resumen) */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-950/50 px-5 py-2.5">
          <button
            type="button"
            onClick={() => setTab("synergies")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === "synergies"
                ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Combos y Recomendaciones
            {analysis && (
              <span className="ml-1 rounded-full bg-slate-800 px-1.5 py-0.5 text-[10px] tabular-nums text-amber-300">
                {analysis.internalSynergies.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab("functions")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === "functions"
                ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"
            }`}
          >
            <Dices className="h-3.5 w-3.5" />
            Funciones y Probabilidades
          </button>
          <button
            type="button"
            onClick={() => setTab("overview")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === "overview"
                ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Resumen y Curvas
          </button>
        </div>

        {/* Contenido scrollable */}
        <div className="flex-1 overflow-y-auto p-5">
          {error ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
              {error}
            </div>
          ) : entries.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-slate-400">
              <BarChart3 className="h-10 w-10 text-slate-600" />
              <p className="text-sm font-medium text-slate-300">Tu mazo aún no tiene cartas.</p>
              <p className="max-w-md text-xs">
                Agrega cartas o carga un mazo guardado para ver curva de Oros, desglose funcional,
                probabilidades hipergeométricas y sinergias automáticas.
              </p>
            </div>
          ) : !analysis ? (
            <div className="flex h-full items-center justify-center gap-2 text-sm text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
              Analizando semántica y sinergias del mazo...
            </div>
          ) : (
            <>
              {/* ========================================================= */}
              {/* TAB 1: RESUMEN Y CURVAS                                   */}
              {/* ========================================================= */}
              {tab === "overview" && (
                <div className="space-y-5">
                  {/* Perfil Táctico + KPIs */}
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.3fr_1fr]">
                    <div className="rounded-xl border border-amber-500/25 bg-slate-950/75 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Perfil Táctico Detectado
                        </span>
                        <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-0.5 text-xs font-bold text-amber-300">
                          {analysis.tacticalProfile.archetype} ({analysis.tacticalProfile.confidence}%)
                        </span>
                      </div>
                      <p className="mt-2 text-sm text-slate-200">
                        {analysis.tacticalProfile.summary}
                      </p>
                      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-2.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                            Fortalezas
                          </div>
                          <ul className="mt-1 space-y-1 text-xs text-slate-300">
                            {analysis.tacticalProfile.strengths.length > 0 ? (
                              analysis.tacticalProfile.strengths.map((s) => (
                                <li key={s}>• {s}</li>
                              ))
                            ) : (
                              <li className="text-slate-500">Agrega más cartas para perfilar fortalezas.</li>
                            )}
                          </ul>
                        </div>
                        <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-2.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                            Puntos a Vigilar
                          </div>
                          <ul className="mt-1 space-y-1 text-xs text-slate-300">
                            {analysis.tacticalProfile.weaknesses.length > 0 ? (
                              analysis.tacticalProfile.weaknesses.map((w) => (
                                <li key={w}>• {w}</li>
                              ))
                            ) : (
                              <li className="text-emerald-300">Sin debilidades estructurales evidentes.</li>
                            )}
                          </ul>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
                        <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400">
                          <Coins className="h-3.5 w-3.5 text-amber-400" />
                          Oros
                        </div>
                        <div className="mt-1 text-2xl font-bold tabular-nums text-amber-300">
                          {analysis.goldAnalysis.totalGold}
                          <span className="ml-1.5 text-xs font-normal text-slate-400">
                            ({analysis.goldAnalysis.goldPercentage}%)
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400">
                          Ideal curva: {analysis.goldAnalysis.recommendedRange.min}–
                          {analysis.goldAnalysis.recommendedRange.max}
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
                        <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400">
                          <Swords className="h-3.5 w-3.5 text-rose-400" />
                          Aliados / Eficiencia
                        </div>
                        <div className="mt-1 text-2xl font-bold tabular-nums text-slate-100">
                          {analysis.combatProfile.allyCount}
                          <span className="ml-1.5 text-xs font-normal text-rose-300">
                            F/C {analysis.combatProfile.strengthToCostRatio.toFixed(2)}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400">
                          Fuerza media {analysis.combatProfile.averageAllyStrength} · Coste{" "}
                          {analysis.combatProfile.averageAllyCost}
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
                        <div className="text-[11px] uppercase tracking-wider text-slate-400">
                          Evasión y Ritmo
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-2 text-xs">
                          <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-semibold text-cyan-200">
                            {analysis.combatProfile.unblockableCount} Imbloq.
                          </span>
                          <span className="rounded bg-rose-500/15 px-2 py-0.5 font-semibold text-rose-200">
                            {analysis.combatProfile.hasteCount} Furia
                          </span>
                          <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-200">
                            {analysis.combatProfile.protectedCount} Proteg.
                          </span>
                        </div>
                        <div className="mt-1.5 text-[11px] text-slate-400">
                          C≤2: {analysis.combatProfile.lowCostAllies} · C3-4:{" "}
                          {analysis.combatProfile.midCostAllies} · C5+:{" "}
                          {analysis.combatProfile.highCostAllies}
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
                        <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400">
                          <Link2 className="h-3.5 w-3.5 text-fuchsia-400" />
                          Sinergias Internas
                        </div>
                        <div className="mt-1 text-2xl font-bold tabular-nums text-fuchsia-300">
                          {analysis.internalSynergies.length}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400">
                          +{analysis.recommendations.length} cartas sugeridas en catálogo
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Curva de Costes (Aliados vs Soporte) + Base de Oros */}
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr]">
                    <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                          Curva de Costes (Aliados vs Soporte)
                        </h3>
                        <div className="flex items-center gap-3 text-[11px] text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />
                            Aliados
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2.5 w-2.5 rounded-sm bg-cyan-400" />
                            Talismanes / Armas / Tótems
                          </span>
                        </div>
                      </div>
                      <div className="mt-4 grid h-40 grid-cols-7 items-end gap-3">
                        {analysis.costCurveSplit.map((b) => {
                          const totalH = Math.round((b.total / maxCurve) * 100);
                          const alliesH = b.total > 0 ? Math.round((b.allies / b.total) * 100) : 0;
                          const supportH = 100 - alliesH;
                          return (
                            <div key={b.label} className="flex h-full flex-col items-center justify-end gap-1.5">
                              <span className="text-xs font-bold tabular-nums text-slate-200">
                                {b.total}
                              </span>
                              <div className="flex w-full max-w-[44px] flex-1 items-end">
                                <div
                                  className="flex w-full flex-col justify-end overflow-hidden rounded-t-md bg-slate-800/80 transition-all"
                                  style={{ height: `${Math.max(b.total > 0 ? 10 : 3, totalH)}%` }}
                                  title={`Coste ${b.label}: ${b.allies} Aliados + ${b.support} Soporte`}
                                >
                                  {b.support > 0 && (
                                    <div
                                      className="w-full bg-cyan-400/90"
                                      style={{ height: `${supportH}%` }}
                                    />
                                  )}
                                  {b.allies > 0 && (
                                    <div
                                      className="w-full bg-amber-400/90"
                                      style={{ height: `${alliesH}%` }}
                                    />
                                  )}
                                </div>
                              </div>
                              <div className="text-center">
                                <div className="text-xs font-semibold text-slate-300">
                                  C{b.label}
                                </div>
                                <div className="text-[10px] tabular-nums text-slate-500">
                                  {b.allies}A / {b.support}S
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                        Desglose de Base de Oros
                      </h3>
                      <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
                        <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                          <div className="text-slate-400">Con Habilidad</div>
                          <div className="mt-0.5 text-lg font-bold tabular-nums text-amber-300">
                            {analysis.goldAnalysis.abilityGold}
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                          <div className="text-slate-400">Oros Básicos</div>
                          <div className="mt-0.5 text-lg font-bold tabular-nums text-slate-200">
                            {analysis.goldAnalysis.basicGold}
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                          <div className="text-slate-400">Oros de Ramp</div>
                          <div className="mt-0.5 text-lg font-bold tabular-nums text-emerald-300">
                            {analysis.goldAnalysis.rampGoldCount}
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                          <div className="text-slate-400">Oros de Robo/Tutor</div>
                          <div className="mt-0.5 text-lg font-bold tabular-nums text-cyan-300">
                            {analysis.goldAnalysis.drawGoldCount}
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                          <div className="text-slate-400">Oros de Control</div>
                          <div className="mt-0.5 text-lg font-bold tabular-nums text-rose-300">
                            {analysis.goldAnalysis.controlGoldCount}
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                          <div className="text-slate-400">Oro Inicial</div>
                          <div className="mt-0.5 text-lg font-bold tabular-nums text-slate-200">
                            {analysis.hasOroInicial ? "Sí (1 en mesa)" : "No detectado"}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Diagnóstico automático */}
                  <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                      Diagnóstico de Equilibrio y Brechas
                    </h3>
                    <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
                      {analysis.diagnostics.map((d) => (
                        <div
                          key={d.id}
                          className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                            d.severity === "ok"
                              ? "border-emerald-500/25 bg-emerald-500/5 text-emerald-200"
                              : d.severity === "warning"
                                ? "border-amber-500/35 bg-amber-500/10 text-amber-200"
                                : "border-cyan-500/30 bg-cyan-500/10 text-cyan-200"
                          }`}
                        >
                          {d.severity === "ok" ? (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                          ) : d.severity === "warning" ? (
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                          ) : (
                            <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                          )}
                          <div>
                            <div className="font-semibold">{d.title}</div>
                            <p className="mt-0.5 text-[11px] opacity-85">{d.detail}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* ========================================================= */}
              {/* TAB 2: FUNCIONES Y PROBABILIDADES (PRESIÓN / CONTROL / MOTOR) */}
              {/* ========================================================= */}
              {tab === "functions" && (
                <div className="space-y-5">
                  {/* Resumen rápido de Daño / Presión y Control Real al Rival */}
                  {analysis.offensiveMetrics && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-xl border border-amber-500/30 bg-slate-950/80 p-3.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                          <Flame className="h-3.5 w-3.5" />
                          Daño Imbloqueable
                        </div>
                        <div className="mt-1 text-2xl font-bold tabular-nums text-amber-200">
                          {analysis.offensiveMetrics.unblockableStrength}
                          <span className="ml-1.5 text-xs font-normal text-slate-400">
                            fuerza ({analysis.offensiveMetrics.unblockableAllies} aliados)
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400">
                          +{analysis.offensiveMetrics.unblockableEnablers} carta(s) que otorgan Imbloqueable
                        </div>
                      </div>

                      <div className="rounded-xl border border-orange-500/30 bg-slate-950/80 p-3.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-orange-300">
                          <Swords className="h-3.5 w-3.5" />
                          Ataque Inmediato (Furia)
                        </div>
                        <div className="mt-1 text-2xl font-bold tabular-nums text-orange-200">
                          {analysis.offensiveMetrics.hasteStrength}
                          <span className="ml-1.5 text-xs font-normal text-slate-400">
                            fuerza ({analysis.offensiveMetrics.hasteAllies} aliados)
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400">
                          Fuerza total del mazo: {analysis.offensiveMetrics.totalAllyStrength} · Mill:{" "}
                          {analysis.offensiveMetrics.directMillCopies}
                        </div>
                      </div>

                      <div className="rounded-xl border border-rose-500/30 bg-slate-950/80 p-3.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Control Real al Rival
                        </div>
                        <div className="mt-1 text-2xl font-bold tabular-nums text-rose-200">
                          {analysis.offensiveMetrics.realOpponentRemovalCopies}
                          <span className="ml-1.5 text-xs font-normal text-slate-400">
                            respuestas reales
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400">
                          Destruir {analysis.offensiveMetrics.realOpponentDestroyCopies} · Desterrar{" "}
                          {analysis.offensiveMetrics.realOpponentExileCopies} · Barajar{" "}
                          {analysis.offensiveMetrics.realCounterShuffleCopies} · Anular{" "}
                          {analysis.offensiveMetrics.realNegateCopies}
                        </div>
                      </div>

                      <div className="rounded-xl border border-cyan-500/25 bg-slate-950/80 p-3.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                          <Info className="h-3.5 w-3.5" />
                          Filtro Auto-Destierro
                        </div>
                        <div className="mt-1 text-xs leading-snug text-slate-300">
                          {analysis.offensiveMetrics.selfExileExcludedCards.length > 0 ? (
                            <>
                              Excluidas de <em>Desterrar rival</em> por ser coste/protección propia:{" "}
                              <span className="text-cyan-200">
                                {analysis.offensiveMetrics.selfExileExcludedCards.join(", ")}
                              </span>
                              .
                            </>
                          ) : (
                            "Sin cartas de auto-destierro que separar en este mazo."
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.3fr_1fr]">
                    {/* Conteo funcional en 3 bloques */}
                    <div className="space-y-4">
                      {(["presion", "control", "motor"] as const).map((cat) => {
                        const items = analysis.functionalBreakdown.filter((r) => r.category === cat);
                        const meta = CATEGORY_META[cat];
                        return (
                          <div
                            key={cat}
                            className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5"
                          >
                            <div className="mb-2.5 flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="text-xs font-bold text-slate-100">{meta.title}</div>
                                <div className="text-[11px] text-slate-400">{meta.subtitle}</div>
                              </div>
                              <span
                                className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${meta.badgeClass}`}
                              >
                                {items.reduce((s, i) => s + i.copies, 0)} menciones
                              </span>
                            </div>

                            <div className="space-y-2">
                              {items.map((roleItem) => {
                                const isExpanded = expandedRole === roleItem.role;
                                const barPct = Math.min(
                                  100,
                                  Math.round((roleItem.copies / maxRoleCopies) * 100),
                                );
                                return (
                                  <div key={roleItem.role} className="rounded-lg bg-slate-900/70 p-2.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedRole((prev) =>
                                          prev === roleItem.role ? null : roleItem.role,
                                        )
                                      }
                                      className="w-full text-left"
                                    >
                                      <div className="flex items-center justify-between text-xs">
                                        <span className="font-medium text-slate-200">
                                          {roleItem.label}
                                        </span>
                                        <span className="tabular-nums text-slate-300">
                                          <strong className="text-amber-300">{roleItem.copies}</strong>{" "}
                                          copias{" "}
                                          <span className="text-slate-500">
                                            ({roleItem.percentage}%)
                                          </span>
                                        </span>
                                      </div>
                                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-800">
                                        <div
                                          className={`h-full rounded-full ${meta.barColor}`}
                                          style={{
                                            width: `${roleItem.copies > 0 ? Math.max(4, barPct) : 0}%`,
                                          }}
                                        />
                                      </div>
                                    </button>

                                    {roleItem.cards.length > 0 && (
                                      <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-slate-300">
                                        {(isExpanded
                                          ? roleItem.cards
                                          : roleItem.cards.slice(0, 5)
                                        ).map((c) => (
                                          <span
                                            key={c.cardId}
                                            className="rounded-md border border-slate-700/80 bg-slate-950 px-2 py-0.5 tabular-nums"
                                          >
                                            <strong className="text-amber-300">{c.quantity}x</strong>{" "}
                                            {c.name}
                                          </span>
                                        ))}
                                        {!isExpanded && roleItem.cards.length > 5 && (
                                          <button
                                            type="button"
                                            onClick={() => setExpandedRole(roleItem.role)}
                                            className="rounded-md border border-slate-700 px-2 py-0.5 text-amber-300 hover:border-amber-500/40"
                                          >
                                            +{roleItem.cards.length - 5} más
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Probabilidades Hipergeométricas de Mano Inicial */}
                    <div className="space-y-3">
                      <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                          Probabilidades Mano Inicial (8 cartas)
                        </h3>
                        <p className="mt-1 text-[11px] text-slate-400">
                          Cálculo hipergeométrico exacto sobre Mazo Castillo de{" "}
                          <strong className="text-slate-200">
                            {analysis.effectiveLibrarySize} cartas
                          </strong>
                          {analysis.hasOroInicial
                            ? " (descontando 1 Oro Inicial que parte en Reserva)."
                            : "."}
                        </p>

                        <div className="mt-4 space-y-3">
                          {analysis.openingHandProbabilities.map((p) => {
                            const color =
                              p.status === "optimal"
                                ? "text-emerald-300"
                                : p.status === "acceptable"
                                  ? "text-amber-300"
                                  : "text-rose-300";
                            const barColor =
                              p.status === "optimal"
                                ? "bg-emerald-500"
                                : p.status === "acceptable"
                                  ? "bg-amber-400"
                                  : "bg-rose-500";
                            return (
                              <div
                                key={p.id}
                                className="rounded-lg border border-slate-800/80 bg-slate-900/70 p-3"
                              >
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold text-slate-200">{p.label}</span>
                                  <span className={`font-bold tabular-nums ${color}`}>
                                    {p.probability.toFixed(1)}%
                                  </span>
                                </div>
                                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-800">
                                  <div
                                    className={`h-full rounded-full transition-all ${barColor}`}
                                    style={{ width: `${Math.min(100, p.probability)}%` }}
                                  />
                                </div>
                                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                                  <span>{p.description}</span>
                                  <span className="shrink-0 pl-2 font-mono text-slate-500">
                                    {p.poolCount} cartas
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ========================================================= */}
              {/* TAB 3: MOTORES MULTI-CARTA, COMBOS INTERNOS Y RECOMENDACIONES */}
              {/* ========================================================= */}
              {tab === "synergies" && (
                <div className="space-y-6">
                  {/* Motores y Paquetes Multi-Carta (3 a 5 cartas) */}
                  {(analysis.multiCardEngines?.length ?? 0) > 0 && (
                    <MultiCardEnginesSection
                      engines={analysis.multiCardEngines ?? []}
                      format={format}
                      deckQuantities={deckQuantities}
                      feedbackMap={feedbackMap}
                      savingKey={savingKey}
                      onInspectCard={onInspectCard}
                      onAddCard={onAddCard}
                      onSaveFeedback={(engine: MultiCardEngine, verdict, note) =>
                        void handleSaveFeedback({
                          feedbackKey: engine.id,
                          kind: "engine",
                          cardAId: engine.anchorCardId,
                          cardBId: null,
                          cardAName: engine.title,
                          cardBName: engine.pieces.map((p) => p.card.name).join(" + ").slice(0, 118),
                          category: engine.archetype,
                          explanation: engine.summary,
                          verdict,
                          note,
                        })
                      }
                      onClearFeedback={(engineId) => void handleClearFeedback(engineId)}
                    />
                  )}

                  {/* Combos detectados dentro del mazo */}
                  <div>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                        Combinaciones y Sinergias Detectadas en tu Mazo ({analysis.internalSynergies.length})
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        {(goodFeedbackCount > 0 || badFeedbackCount > 0 || noteFeedbackCount > 0) && (
                          <span className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 tabular-nums text-slate-300">
                            Guardados en BD:{" "}
                            <strong className="text-emerald-300">{goodFeedbackCount} buenos</strong> ·{" "}
                            <strong className="text-rose-300">{badFeedbackCount} malos</strong>
                            {noteFeedbackCount > 0 && (
                              <>
                                {" · "}
                                <strong className="text-amber-300">{noteFeedbackCount} notas</strong>
                              </>
                            )}
                          </span>
                        )}
                        <span>Ordenadas por impacto y consistencia</span>
                      </div>
                    </div>

                    {analysis.internalSynergies.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-400">
                        Aún no se detectan combinaciones fuertes entre las cartas actuales. Prueba
                        agregar motores de sacrificio, recursión, ramp o subtipos compartidos.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                        {analysis.internalSynergies.map((pair, idx) => {
                          const minId = Math.min(pair.cardA.id, pair.cardB.id);
                          const maxId = Math.max(pair.cardA.id, pair.cardB.id);
                          const fbKey = `internal:${minId}:${maxId}`;
                          return (
                            <div
                              key={`${pair.cardA.id}-${pair.cardB.id}-${idx}`}
                              className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 transition hover:border-amber-500/35"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${SYNERGY_BADGE_STYLE[pair.category]}`}
                                >
                                  {pair.category}
                                </span>
                                <span className="text-xs font-bold tabular-nums text-amber-300">
                                  Sinergia {pair.score}/100
                                </span>
                              </div>

                              <div className="mt-3 flex items-center gap-2.5">
                                <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/90 p-2">
                                  <img
                                    src={pair.cardA.imageUrl}
                                    alt={pair.cardA.name}
                                    className="h-11 w-8 shrink-0 rounded object-cover"
                                    onError={(e) => {
                                      (e.currentTarget as HTMLImageElement).style.display = "none";
                                    }}
                                  />
                                  <div className="min-w-0">
                                    <div className="truncate text-xs font-bold text-slate-100">
                                      {pair.cardA.name}
                                    </div>
                                    <div className="text-[10px] text-slate-400">
                                      {pair.cardA.typeName}
                                      {pair.cardA.cost !== null ? ` · C${pair.cardA.cost}` : ""}
                                    </div>
                                  </div>
                                </div>

                                <Link2 className="h-4 w-4 shrink-0 text-amber-400" />

                                <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/90 p-2">
                                  <img
                                    src={pair.cardB.imageUrl}
                                    alt={pair.cardB.name}
                                    className="h-11 w-8 shrink-0 rounded object-cover"
                                    onError={(e) => {
                                      (e.currentTarget as HTMLImageElement).style.display = "none";
                                    }}
                                  />
                                  <div className="min-w-0">
                                    <div className="truncate text-xs font-bold text-slate-100">
                                      {pair.cardB.name}
                                    </div>
                                    <div className="text-[10px] text-slate-400">
                                      {pair.cardB.typeName}
                                      {pair.cardB.cost !== null ? ` · C${pair.cardB.cost}` : ""}
                                    </div>
                                  </div>
                                </div>
                              </div>

                              <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                                {pair.explanation}
                              </p>

                              <div className="mt-2.5 border-t border-slate-800/80 pt-2">
                                <ComboFeedbackControls
                                  existing={feedbackMap[fbKey]}
                                  busy={savingKey === fbKey}
                                  onVote={(verdict, note) =>
                                    void handleSaveFeedback({
                                      feedbackKey: fbKey,
                                      kind: "internal_combo",
                                      cardAId: pair.cardA.id,
                                      cardBId: pair.cardB.id,
                                      cardAName: pair.cardA.name,
                                      cardBName: pair.cardB.name,
                                      category: pair.category,
                                      explanation: pair.explanation,
                                      verdict,
                                      note,
                                    })
                                  }
                                  onClear={() => void handleClearFeedback(fbKey)}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Recomendaciones legales del catálogo */}
                  <div>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                        Cartas Compatibles Recomendadas del Catálogo ({analysis.recommendations.length})
                      </h3>
                      <span className="text-[11px] text-slate-400">
                        {isTarFormat(format)
                          ? `Filtradas automáticamente por ${getFormatLabel(format)} y banlist TAR/DAR`
                          : `Sugerencias de todo Primer Bloque (${getFormatLabel(format)})`}
                      </span>
                    </div>

                    {analysis.recommendations.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-400">
                        No se encontraron sugerencias adicionales para la combinación actual.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {analysis.recommendations.map((rec) => {
                          const qty = deckQuantities.get(rec.card.id) ?? 0;
                          const maxAllowed = getEffectiveMaxCopies(rec.card, format);
                          return (
                            <div
                              key={rec.card.id}
                              className="flex gap-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 transition hover:border-emerald-500/35"
                            >
                              <button
                                type="button"
                                onClick={() => onInspectCard(rec.card)}
                                className="h-24 w-[68px] shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-900"
                                title="Ver detalle de la carta"
                              >
                                <img
                                  src={rec.card.imageUrl}
                                  alt={rec.card.name}
                                  className="h-full w-full object-cover"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).style.display = "none";
                                  }}
                                />
                              </button>

                              <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                                <div>
                                  <div className="flex items-start justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() => onInspectCard(rec.card)}
                                      className="truncate text-left text-sm font-bold text-slate-100 hover:text-amber-300"
                                    >
                                      {rec.card.name}
                                    </button>
                                    <span className="shrink-0 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold tabular-nums text-emerald-300">
                                      +{rec.score} pts
                                    </span>
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-slate-400">
                                    {rec.card.typeName}
                                    {rec.card.raceSlug !== "noraza" ? ` · ${rec.card.raceName}` : ""}
                                    {rec.card.cost !== null ? ` · Coste ${rec.card.cost}` : ""}
                                    {rec.card.damage !== null ? ` · Fuerza ${rec.card.damage}` : ""}
                                    {rec.card.subtypes ? ` · ${rec.card.subtypes}` : ""}
                                  </div>

                                  {rec.matchedDeckCards.length > 0 && (
                                    <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px]">
                                      <span className="text-slate-500">Sinergiza con:</span>
                                      {rec.matchedDeckCards.map((name) => (
                                        <span
                                          key={name}
                                          className="rounded bg-amber-500/15 px-1.5 py-0.5 font-medium text-amber-200"
                                        >
                                          {name}
                                        </span>
                                      ))}
                                    </div>
                                  )}

                                  <ul className="mt-1.5 space-y-0.5 text-[11px] leading-snug text-slate-300">
                                    {rec.reasons.map((r, i) => (
                                      <li key={i}>• {r}</li>
                                    ))}
                                  </ul>
                                </div>

                                <div className="space-y-2 border-t border-slate-800/80 pt-2">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[11px] text-slate-500">
                                      En mazo:{" "}
                                      <strong className="tabular-nums text-slate-300">
                                        {qty}/{maxAllowed}
                                      </strong>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => onAddCard(rec.card)}
                                      disabled={qty >= maxAllowed}
                                      className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-40"
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                      Agregar
                                    </button>
                                  </div>
                                  <ComboFeedbackControls
                                    existing={feedbackMap[`rec:${rec.card.id}`]}
                                    busy={savingKey === `rec:${rec.card.id}`}
                                    onVote={(verdict, note) =>
                                      void handleSaveFeedback({
                                        feedbackKey: `rec:${rec.card.id}`,
                                        kind: "recommendation",
                                        cardAId: rec.card.id,
                                        cardBId: null,
                                        cardAName: rec.card.name,
                                        cardBName: rec.matchedDeckCards.join(", "),
                                        category: "Recomendación",
                                        explanation: rec.reasons.join(" | "),
                                        verdict,
                                        note,
                                      })
                                    }
                                    onClear={() => void handleClearFeedback(`rec:${rec.card.id}`)}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
