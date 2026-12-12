import type { DeckStatsResult } from "../types/myl";

interface DeckStatsPanelProps {
  stats: DeckStatsResult | null;
}

export function DeckStatsPanel({ stats }: DeckStatsPanelProps) {
  if (!stats || stats.totalCards === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-center text-xs text-slate-400">
        Agrega cartas al mazo para ver la curva de coste, proporción de Oros y distribución por tipo y raza.
      </div>
    );
  }

  const maxBucket = Math.max(1, ...stats.costCurve.map((b) => b.count));

  return (
    <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-center">
          <div className="text-[11px] uppercase tracking-wide text-slate-400">Oros</div>
          <div className="mt-0.5 text-lg font-bold tabular-nums text-amber-400">
            {stats.goldCount}
          </div>
          <div className="text-[10px] text-slate-500">
            {stats.basicGoldCount} bás. / {stats.abilityGoldCount} hab.
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-center">
          <div className="text-[11px] uppercase tracking-wide text-slate-400">Coste Prom.</div>
          <div className="mt-0.5 text-lg font-bold tabular-nums text-sky-300">
            {stats.averageCost.toFixed(2)}
          </div>
          <div className="text-[10px] text-slate-500">{stats.nonGoldCount} jugables</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-center">
          <div className="text-[11px] uppercase tracking-wide text-slate-400">Fuerza Prom.</div>
          <div className="mt-0.5 text-lg font-bold tabular-nums text-rose-300">
            {stats.averageAllyDamage.toFixed(2)}
          </div>
          <div className="text-[10px] text-slate-500">{stats.uniqueCards} distintas</div>
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Curva de coste (sin Oros)
          </h4>
        </div>
        <div className="grid h-24 grid-cols-7 items-end gap-1.5 rounded-lg border border-slate-800/80 bg-slate-950/60 px-2 pb-2 pt-3">
          {stats.costCurve.map((bucket) => {
            const heightPct = bucket.count === 0 ? 4 : Math.max(12, Math.round((bucket.count / maxBucket) * 100));
            return (
              <div key={bucket.label} className="flex h-full flex-col items-center justify-end gap-1">
                <span className="text-[10px] font-medium tabular-nums text-slate-300">
                  {bucket.count > 0 ? bucket.count : ""}
                </span>
                <div className="flex w-full flex-1 items-end">
                  <div
                    className={`w-full rounded-t transition-all ${
                      bucket.count > 0
                        ? "bg-gradient-to-t from-amber-600 to-amber-400"
                        : "bg-slate-800"
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="text-[10px] font-semibold text-slate-400">{bucket.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Por tipo
          </h4>
          <ul className="space-y-1.5">
            {stats.byType.map((item) => (
              <li key={item.slug} className="space-y-0.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-200">{item.name}</span>
                  <span className="tabular-nums text-slate-400">
                    {item.count} ({item.percentage}%)
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-amber-400/80"
                    style={{ width: `${Math.min(100, item.percentage)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Razas de Aliados
          </h4>
          {stats.byRace.length === 0 ? (
            <p className="text-xs text-slate-500">Sin Aliados con raza.</p>
          ) : (
            <ul className="space-y-1.5">
              {stats.byRace.map((item) => (
                <li key={item.slug} className="space-y-0.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-200">{item.name}</span>
                    <span className="tabular-nums text-slate-400">
                      {item.count} ({item.percentage}%)
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-indigo-400/80"
                      style={{ width: `${Math.min(100, item.percentage)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
