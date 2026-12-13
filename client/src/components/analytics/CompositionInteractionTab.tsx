import { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, Layers, ShieldAlert, Zap } from "lucide-react";
import type {
  CardRef,
  CompositionReport,
  InteractionMetric,
  MetricCount,
} from "../../types/analytics";

interface CompositionInteractionTabProps {
  composition: CompositionReport;
  onSelectCardById: (cardId: number) => void;
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

function CardChips({
  cards,
  onSelectCardById,
}: {
  cards: CardRef[];
  onSelectCardById: (cardId: number) => void;
}) {
  if (cards.length === 0) {
    return <span className="text-[11px] italic text-slate-500">Ninguna carta en esta categoría.</span>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {cards.map((c) => (
        <button
          key={c.cardId}
          type="button"
          onClick={() => onSelectCardById(c.cardId)}
          className="rounded-md border border-slate-700/80 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-200 transition hover:border-amber-400/60 hover:text-amber-200"
        >
          {c.quantity}× {c.name}
          {c.cost !== null ? ` (${c.cost})` : ""}
        </button>
      ))}
    </div>
  );
}

function MetricRow({
  metric,
  extraBadges,
  onSelectCardById,
}: {
  metric: MetricCount;
  extraBadges?: React.ReactNode;
  onSelectCardById: (cardId: number) => void;
}) {
  const [open, setOpen] = useState(metric.copies > 0);
  const barWidth = Math.min(100, Math.round(metric.pctOfDeck * 2.5));

  return (
    <div className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          {open ? (
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-slate-100">{metric.label}</span>
              {extraBadges}
            </div>
            <p className="truncate text-[11px] text-slate-400">{metric.description}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-4 text-right">
          <div>
            <div className="text-base font-bold text-slate-100">{metric.copies}</div>
            <div className="text-[10px] text-slate-400">{metric.pctOfDeck}% mazo</div>
          </div>
          <div className="w-20">
            <div className="text-xs font-semibold text-amber-300">{pct(metric.pInOpeningHand)}</div>
            <div className="text-[10px] text-slate-400">mano de 8</div>
          </div>
        </div>
      </button>

      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-amber-400/80"
          style={{ width: `${barWidth}%` }}
        />
      </div>

      {open && (
        <div className="mt-2.5 border-t border-slate-800/80 pt-2.5">
          <CardChips cards={metric.cards} onSelectCardById={onSelectCardById} />
        </div>
      )}
    </div>
  );
}

export function CompositionInteractionTab({
  composition,
  onSelectCardById,
}: CompositionInteractionTabProps) {
  const [onlyNonZero, setOnlyNonZero] = useState(false);

  const interactionList = Object.values(composition.interaction).filter(
    (m) => !onlyNonZero || m.copies > 0,
  );
  const advantageList = Object.values(composition.advantage).filter(
    (m) => !onlyNonZero || m.copies > 0,
  );
  const proactiveList = Object.values(composition.proactive).filter(
    (m) => !onlyNonZero || m.copies > 0,
  );

  return (
    <div className="space-y-6">
      {/* Desglose por Tipo de Carta + Base de Oros */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Layers className="h-3.5 w-3.5 text-amber-400" />
            Distribución por Tipo de Carta
          </div>
          <div className="mt-3 space-y-2.5">
            {composition.byType.map((t) => (
              <div key={t.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">{t.label}</span>
                  <span className="font-mono text-slate-300">
                    <strong>{t.copies}</strong> ({t.pctOfDeck}%) · mano 8:{" "}
                    <span className="text-amber-300">{pct(t.pInOpeningHand)}</span>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-sky-400/80"
                    style={{ width: `${Math.min(100, t.pctOfDeck)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Zap className="h-3.5 w-3.5 text-amber-400" />
            Auditoría de Base de Oros ({composition.gold.total})
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
              <div className="text-lg font-bold text-amber-300">{composition.gold.oroInicial}</div>
              <div className="text-[11px] text-slate-400">Oro Inicial</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
              <div className="text-lg font-bold text-slate-100">{composition.gold.basic}</div>
              <div className="text-[11px] text-slate-400">Básicos</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
              <div className="text-lg font-bold text-cyan-300">{composition.gold.withAbility}</div>
              <div className="text-[11px] text-slate-400">Con habilidad</div>
            </div>
          </div>

          {composition.gold.deadAbilityGolds.length > 0 ? (
            <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/25 p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-200">
                <AlertTriangle className="h-3.5 w-3.5" />
                Oros con habilidad sin soporte en el mazo
              </div>
              <p className="mt-1 text-[11px] text-rose-200/80">
                Generan recursos para un tipo de carta que no está en tu lista (0 copias).
              </p>
              <div className="mt-2">
                <CardChips
                  cards={composition.gold.deadAbilityGolds}
                  onSelectCardById={onSelectCardById}
                />
              </div>
            </div>
          ) : (
            <p className="mt-3 text-xs text-emerald-300">
              Todos tus oros con habilidad tienen soporte en el mazo.
            </p>
          )}
        </div>
      </div>

      {/* Filtro rápido */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
          Interacción Real al Oponente ({composition.totalRemovalCopies} removal ·{" "}
          {pct(composition.responseShare)} en respuesta)
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={onlyNonZero}
            onChange={(e) => setOnlyNonZero(e.target.checked)}
            className="rounded border-slate-700 bg-slate-900 accent-amber-400"
          />
          Ocultar categorías en 0
        </label>
      </div>

      <div className="grid gap-2.5 md:grid-cols-2">
        {interactionList.map((metric: InteractionMetric) => {
          const speedBadges = Object.entries(metric.bySpeed).map(([spd, count]) => (
            <span
              key={spd}
              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                spd === "respuesta"
                  ? "border-violet-500/40 bg-violet-500/15 text-violet-200"
                  : spd === "vigilia"
                    ? "border-sky-500/35 bg-sky-500/15 text-sky-200"
                    : "border-slate-600 bg-slate-800 text-slate-300"
              }`}
            >
              {spd}: {count}
            </span>
          ));
          return (
            <MetricRow
              key={metric.key}
              metric={metric}
              extraBadges={speedBadges}
              onSelectCardById={onSelectCardById}
            />
          );
        })}
      </div>

      {/* Ventaja de cartas + Proactivo */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Ventaja de Cartas y Recursos
          </h4>
          {advantageList.map((m) => (
            <MetricRow key={m.key} metric={m} onSelectCardById={onSelectCardById} />
          ))}
        </div>

        <div className="space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Presión Proactiva y Defensa
          </h4>
          {proactiveList.map((m) => (
            <MetricRow key={m.key} metric={m} onSelectCardById={onSelectCardById} />
          ))}
        </div>
      </div>

      {composition.unclassified.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3">
          <div className="text-xs font-semibold text-slate-300">
            Cartas sin rol táctico clasificado ({composition.unclassified.length})
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Útil para auditar cartas vanilla o textos muy específicos.
          </p>
          <div className="mt-2">
            <CardChips cards={composition.unclassified} onSelectCardById={onSelectCardById} />
          </div>
        </div>
      )}
    </div>
  );
}
