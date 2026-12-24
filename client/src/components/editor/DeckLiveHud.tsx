import { AlertTriangle, CheckCircle2, Info, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type {
  DeckLiveSignals,
  LiveSignalSeverity,
  LiveSignalStatus,
} from "../../utils/deckLiveSignals";
import { getPowerTierInfo, type PowerTierInfo } from "../../utils/powerTier";
import type { TacticalRoleKey } from "../../utils/tacticalRoles";

export interface DeckLiveHudProps {
  signals: DeckLiveSignals;
  activeGroupByRole: boolean;
  onFocusRole: (role: TacticalRoleKey) => void;
  onOpenAnalyzer: () => void;
}

const MAX_VISIBLE_ALERTS = 3;
const MIN_CARDS_FOR_ORO_INICIAL_MARK = 10;

const FOCUSABLE_BUTTON_CLASS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B]/70";

const METRIC_NUMBER_CLASS = "font-mono font-semibold tabular-nums";

const GOLD_STATUS_TEXT_CLASS: Record<LiveSignalStatus, string> = {
  ok: "text-emerald-300",
  warn: "text-amber-300",
  danger: "text-rose-300",
};

const ALERT_STYLE_CLASS: Record<LiveSignalSeverity, string> = {
  danger: "border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20",
  warn: "border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20",
  info: "border-sky-500/35 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20",
  ok: "border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20",
};

const ALERT_ICON: Record<LiveSignalSeverity, LucideIcon> = {
  danger: AlertTriangle,
  warn: AlertTriangle,
  info: Info,
  ok: CheckCircle2,
};

interface MetricButtonProps {
  label: string;
  title: string;
  onClick: () => void;
  children: ReactNode;
}

function MetricButton({ label, title, onClick, children }: MetricButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`group flex items-center gap-1.5 rounded-md px-2 py-0.5 text-left transition-colors duration-150 hover:bg-[#19191E] ${FOCUSABLE_BUTTON_CLASS}`}
    >
      <span className="text-[#71717A] transition-colors duration-150 group-hover:text-[#A1A1AA]">
        {label}
      </span>
      {children}
    </button>
  );
}

export function DeckLiveHud({
  signals,
  activeGroupByRole,
  onFocusRole,
  onOpenAnalyzer,
}: DeckLiveHudProps) {
  if (signals.totalCards === 0) return null;

  const powerMetric: { rounded: number; tierInfo: PowerTierInfo } | null =
    signals.avgPowerScore !== null
      ? { rounded: Math.round(signals.avgPowerScore), tierInfo: getPowerTierInfo(signals.avgPowerScore) }
      : null;
  const oroInicialMissing =
    !signals.hasOroInicial && signals.totalCards >= MIN_CARDS_FOR_ORO_INICIAL_MARK;
  const visibleAlerts = signals.alerts.slice(0, MAX_VISIBLE_ALERTS);

  const clickHint = (section: string): string =>
    activeGroupByRole ? ` · Clic: enfoca «${section}»` : ` · Clic: ver «${section}»`;

  return (
    <section
      aria-label="Telemetría táctica del mazo"
      className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#23232A] bg-[#121215]/90 px-4 py-1.5 text-[11px]"
    >
      <div
        className={`flex min-w-0 flex-wrap items-center divide-x divide-[#23232A] ${
          activeGroupByRole ? "rounded-md ring-1 ring-[#E5A93B]/25" : ""
        }`}
      >
        <MetricButton
          label="Oros"
          title={`Oros: ${signals.goldCount} copias en el mazo${oroInicialMissing ? " · ● Sin Oro Inicial" : ""}${clickHint("Oros")}`}
          onClick={() => onFocusRole("ramp_gold")}
        >
          <span className={`${METRIC_NUMBER_CLASS} ${GOLD_STATUS_TEXT_CLASS[signals.goldStatus]}`}>
            {signals.goldCount}
          </span>
          {oroInicialMissing && (
            <span className="h-1 w-1 rounded-full bg-amber-400" aria-hidden="true" />
          )}
        </MetricButton>

        <MetricButton
          label="Aliados"
          title={`Aliados: ${signals.allyCount} copias${signals.allyStatus === "danger" ? " · Por debajo del mínimo en Racial Edición" : ""}${clickHint("Amenazas")}`}
          onClick={() => onFocusRole("threats_aggro")}
        >
          <span
            className={`${METRIC_NUMBER_CLASS} ${
              signals.allyStatus === "danger" ? "text-rose-300" : "text-[#F4F4F6]"
            }`}
          >
            {signals.allyCount}
          </span>
        </MetricButton>

        <MetricButton
          label="Remoción"
          title={`Remoción: ${signals.removalCount} cartas${clickHint("Remoción")}`}
          onClick={() => onFocusRole("removal")}
        >
          <span className={`${METRIC_NUMBER_CLASS} text-[#F4F4F6]`}>{signals.removalCount}</span>
        </MetricButton>

        <MetricButton
          label="Control"
          title={`Anulación y control: ${signals.negateCount} cartas${clickHint("Control")}`}
          onClick={() => onFocusRole("negate_control")}
        >
          <span className={`${METRIC_NUMBER_CLASS} text-[#F4F4F6]`}>{signals.negateCount}</span>
        </MetricButton>

        <MetricButton
          label="Robo"
          title={`Robo y búsqueda: ${signals.drawEngineCount} cartas${clickHint("Robo")}`}
          onClick={() => onFocusRole("draw_tutor")}
        >
          <span className={`${METRIC_NUMBER_CLASS} text-[#F4F4F6]`}>
            {signals.drawEngineCount}
          </span>
        </MetricButton>

        {powerMetric && (
          <MetricButton
            label="Power"
            title={`Power promedio: ${powerMetric.rounded} — Tier ${powerMetric.tierInfo.tier} (${powerMetric.tierInfo.label}) · Clic: abrir el analizador`}
            onClick={onOpenAnalyzer}
          >
            <span className={`${METRIC_NUMBER_CLASS} text-[#F4F4F6]`}>{powerMetric.rounded}</span>
            <span
              className={`rounded border px-1 font-mono text-[10px] font-bold tabular-nums ${powerMetric.tierInfo.badgeClass}`}
            >
              {powerMetric.tierInfo.tier}
            </span>
          </MetricButton>
        )}
      </div>

      {visibleAlerts.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {visibleAlerts.map((alert) => {
            const Icon = ALERT_ICON[alert.severity];
            return (
              <button
                key={alert.id}
                type="button"
                onClick={() => {
                  if (alert.focusRole) onFocusRole(alert.focusRole);
                  else onOpenAnalyzer();
                }}
                title={alert.detail}
                className={`flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-medium transition-colors duration-150 ${FOCUSABLE_BUTTON_CLASS} ${ALERT_STYLE_CLASS[alert.severity]} ${
                  activeGroupByRole && alert.focusRole ? "ring-1 ring-[#E5A93B]/25" : ""
                }`}
              >
                <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="max-w-[180px] truncate">{alert.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
