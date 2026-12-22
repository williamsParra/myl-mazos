import {
  AlertTriangle,
  CheckCircle2,
  Flame,
  Info,
  Shield,
  Sparkles,
  Swords,
  XCircle,
} from "lucide-react";
import type {
  BalanceChecklistItem,
  CardRef,
  DeckAnalyticsReport,
  DiagnosticItem,
} from "../../types/analytics";
import type { CardDTO, DeckCardEntry, DeckFormatMode } from "../../types/myl";
import { DeckPowerRadarSection } from "./DeckPowerRadarSection";

interface AnalyticsOverviewTabProps {
  report: DeckAnalyticsReport;
  entries: DeckCardEntry[];
  format: DeckFormatMode;
  onSelectCardById: (cardId: number) => void;
  onInspectCard: (card: CardDTO) => void;
  onAddCard: (card: CardDTO) => void;
}

function pct(value: number, decimals = 1): string {
  return `${(value * 100).toFixed(decimals)}%`;
}

function formatTarget(item: BalanceChecklistItem): string {
  const u = item.unit ? ` ${item.unit}` : "";
  if (item.target.min !== undefined && item.target.max !== undefined) {
    return `${item.target.min}–${item.target.max}${u}`;
  }
  if (item.target.min !== undefined) return `≥ ${item.target.min}${u}`;
  if (item.target.max !== undefined) return `≤ ${item.target.max}${u}`;
  return "—";
}

function StatusBadge({ status }: { status: BalanceChecklistItem["status"] }) {
  if (status === "pass") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
        <CheckCircle2 className="h-3 w-3" /> OK
      </span>
    );
  }
  if (status === "warn") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
        <AlertTriangle className="h-3 w-3" /> Revisar
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-300">
      <XCircle className="h-3 w-3" /> Crítico
    </span>
  );
}

function DiagnosticCard({
  item,
  onSelectCardById,
}: {
  item: DiagnosticItem;
  onSelectCardById: (cardId: number) => void;
}) {
  const styles: Record<DiagnosticItem["severity"], { border: string; icon: typeof Info; badge: string; label: string }> = {
    critical: {
      border: "border-rose-500/40 bg-rose-950/25",
      icon: XCircle,
      badge: "bg-rose-500/20 text-rose-200 border-rose-500/40",
      label: "Crítico",
    },
    warning: {
      border: "border-amber-500/35 bg-amber-950/20",
      icon: AlertTriangle,
      badge: "bg-amber-500/20 text-amber-200 border-amber-500/40",
      label: "Advertencia",
    },
    info: {
      border: "border-sky-500/30 bg-sky-950/20",
      icon: Info,
      badge: "bg-sky-500/15 text-sky-200 border-sky-500/30",
      label: "Nota",
    },
    good: {
      border: "border-emerald-500/35 bg-emerald-950/20",
      icon: Sparkles,
      badge: "bg-emerald-500/15 text-emerald-200 border-emerald-500/35",
      label: "Fortaleza",
    },
  };

  const s = styles[item.severity];
  const Icon = s.icon;

  return (
    <div className={`rounded-md border p-3.5 ${s.border}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-200" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${s.badge}`}>
                {s.label}
              </span>
              <span className="text-[11px] uppercase tracking-wider text-slate-400">
                {item.category}
              </span>
            </div>
            <h4 className="mt-1 text-sm font-semibold text-slate-100">{item.title}</h4>
          </div>
        </div>
        {item.metric && (
          <div className="shrink-0 rounded-lg border border-[#34343E] bg-[#121215] px-2.5 py-1 text-right">
            <div className="text-sm font-bold text-slate-100">
              {item.metric.value} <span className="text-xs font-normal text-slate-400">{item.metric.unit}</span>
            </div>
            <div className="text-[10px] text-slate-400">Obj: {item.metric.benchmark}</div>
          </div>
        )}
      </div>

      <p className="mt-2 text-xs leading-relaxed text-slate-300">{item.detail}</p>
      <p className="mt-1.5 text-[11px] italic text-slate-400">Regla / Base: {item.rule}</p>

      {item.cards.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {item.cards.map((c: CardRef) => (
            <button
              key={c.cardId}
              type="button"
              onClick={() => onSelectCardById(c.cardId)}
              className="rounded-md border border-[#34343E] bg-[#19191E] px-2 py-0.5 text-[11px] text-slate-200 transition hover:border-amber-400/60 hover:text-amber-200"
            >
              {c.quantity}× {c.name}
              {c.cost !== null ? ` (${c.cost})` : ""}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function AnalyticsOverviewTab({
  report,
  entries,
  format,
  onSelectCardById,
  onInspectCard,
  onAddCard,
}: AnalyticsOverviewTabProps) {
  const { composition, economy, combat, balance, diagnostics, simulation } = report;
  const totalChecks = balance.items.length || 1;
  const passRatio = Math.round((balance.passed / totalChecks) * 100);

  const byTypeMap = new Map(composition.byType.map((t) => [t.key, t]));

  const kpis = [
    { label: "Oros", value: byTypeMap.get("oro")?.copies ?? 0, sub: `${composition.gold.oroInicial} inicial · ${composition.gold.withAbility} hab.`, tone: "text-amber-300" },
    { label: "Aliados", value: byTypeMap.get("aliado")?.copies ?? 0, sub: `Fuerza media ${combat.averageStrength}`, tone: "text-sky-300" },
    { label: "Talismanes", value: byTypeMap.get("talisman")?.copies ?? 0, sub: `${pct(composition.responseShare, 0)} en respuesta`, tone: "text-violet-300" },
    { label: "Armas / Tótems", value: `${byTypeMap.get("arma")?.copies ?? 0} / ${byTypeMap.get("totem")?.copies ?? 0}`, sub: "Soporte y equipo", tone: "text-slate-200" },
    { label: "Destrucción", value: composition.interaction.destroy_opponent.copies, sub: `${pct(composition.interaction.destroy_opponent.pInOpeningHand, 0)} mano inicial`, tone: "text-rose-300" },
    { label: "Destierro", value: composition.interaction.exile_opponent.copies, sub: `${pct(composition.interaction.exile_opponent.pInOpeningHand, 0)} mano inicial`, tone: "text-fuchsia-300" },
    { label: "Barajar / Devolver", value: composition.interaction.shuffle_or_bounce_opponent.copies, sub: `${pct(composition.interaction.shuffle_or_bounce_opponent.pInOpeningHand, 0)} mano inicial`, tone: "text-cyan-300" },
    { label: "Anulaciones", value: composition.interaction.negate_talisman.copies, sub: `${pct(composition.interaction.negate_talisman.pInOpeningHand, 0)} mano inicial`, tone: "text-emerald-300" },
    { label: "Robo de cartas", value: composition.advantage.draw.copies, sub: `${pct(composition.advantage.draw.pInOpeningHand, 0)} mano inicial`, tone: "text-indigo-300" },
    { label: "Removal Total", value: composition.totalRemovalCopies, sub: `${composition.interactionPer10Cards} interacc. / 10 cartas`, tone: "text-orange-300" },
    { label: "Coste Medio", value: economy.averageCostNonGold.toFixed(2), sub: `Mediana ${economy.medianCostNonGold} · ${economy.highRiskCards.length} riesgo`, tone: "text-amber-200" },
    { label: "Mano Ideal (2–4 oros)", value: pct(economy.openingHand.pIdeal), sub: `Screw ${pct(economy.openingHand.pScrew)} · Flood ${pct(economy.openingHand.pFlood)}`, tone: "text-emerald-200" },
  ];

  const severityOrder: Record<DiagnosticItem["severity"], number> = {
    critical: 0,
    warning: 1,
    info: 2,
    good: 3,
  };
  const sortedDiagnostics = [...diagnostics].sort(
    (a, b) => severityOrder[a.severity] - severityOrder[b.severity],
  );

  return (
    <div className="space-y-6">
      {/* Banner de resumen matemático */}
      <div className="rounded-lg border border-[#23232A] bg-[#121215] p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Shield className="h-4 w-4 text-amber-400" />
              Balance Matemático del Mazo
            </div>
            <h3 className="mt-1 text-lg font-bold text-slate-100">
              {balance.passed} de {balance.items.length} parámetros en rango óptimo ({passRatio}%)
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              {report.deck.totalCards} cartas · {report.deck.primaryRace ?? "Sin raza dominante"} ·{" "}
              {report.deck.editions.join(", ") || "Sin edición"}
              {simulation ? ` · Simulación ${simulation.games.toLocaleString("es-CL")} partidas` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold">
            <span className="rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-emerald-300">
              {balance.passed} OK
            </span>
            <span className="rounded-lg border border-amber-500/35 bg-amber-500/15 px-3 py-1.5 text-amber-300">
              {balance.warned} Revisar
            </span>
            <span className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-rose-300">
              {balance.failed} Críticos
            </span>
          </div>
        </div>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#222228]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-400 transition-all"
            style={{ width: `${passRatio}%` }}
          />
        </div>
      </div>

      {/* Grid de 12 KPIs reales */}
      <div>
        <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <Swords className="h-3.5 w-3.5 text-amber-400" />
          Radiografía Numérica (Conteos Reales y Probabilidad en Mano de 8)
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {kpis.map((k) => (
            <div
              key={k.label}
              className="rounded-md border border-[#23232A] bg-[#121215] p-3"
            >
              <div className="text-[11px] font-medium text-slate-400">{k.label}</div>
              <div className={`mt-1 text-2xl font-bold tracking-tight ${k.tone}`}>{k.value}</div>
              <div className="mt-0.5 text-[11px] text-slate-400">{k.sub}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Checklist de balance */}
      {/* Nivel de Poder del Mazo + Radar de Staples Faltantes por Edición */}
      <DeckPowerRadarSection
        entries={entries}
        format={format}
        onInspectCard={onInspectCard}
        onAddCard={onAddCard}
      />

      {/* Checklist Matemático de Consistencia */}
      <div className="rounded-lg border border-[#23232A] bg-[#121215] p-4">
        <h3 className="text-sm font-semibold text-slate-100">Checklist Matemático de Consistencia</h3>
        <p className="mt-0.5 text-xs text-slate-400">
          Cada parámetro se calcula con probabilidad hipergeométrica exacta, programación dinámica de oro por turno o simulación Monte Carlo.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#23232A] text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">Métrica</th>
                <th className="py-2 pr-3 text-right">Actual</th>
                <th className="py-2 pr-3 text-right">Objetivo</th>
                <th className="py-2 pr-3">Estado</th>
                <th className="py-2">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#23232A]/80">
              {balance.items.map((item) => (
                <tr key={item.id} className="hover:bg-[#19191E]/60">
                  <td className="py-2.5 pr-3 font-medium text-slate-200">{item.label}</td>
                  <td className="py-2.5 pr-3 text-right font-mono font-semibold text-slate-100">
                    {item.value}
                    {item.unit === "%" ? "%" : ` ${item.unit}`}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-slate-400">
                    {formatTarget(item)}
                  </td>
                  <td className="py-2.5 pr-3">
                    <StatusBadge status={item.status} />
                  </td>
                  <td className="py-2.5 text-slate-400">{item.explanation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Diagnósticos basados en reglas */}
      <div>
        <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <Flame className="h-3.5 w-3.5 text-rose-400" />
          Diagnósticos Basados en Reglas ({sortedDiagnostics.length})
        </div>
        {sortedDiagnostics.length === 0 ? (
          <div className="rounded-md border border-emerald-500/30 bg-emerald-950/20 p-4 text-xs text-emerald-200">
            No se detectaron problemas estructurales ni cartas sin soporte en esta lista.
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {sortedDiagnostics.map((d) => (
              <DiagnosticCard key={d.id} item={d} onSelectCardById={onSelectCardById} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
