import type { DeckStatsResult } from "../types/myl";

interface DeckStatsPanelProps {
  stats: DeckStatsResult | null;
}

export function DeckStatsPanel({ stats }: DeckStatsPanelProps) {
  if (!stats || stats.totalCards === 0) {
    return (
      <div className="rounded-lg border border-[#23232A] bg-[#121215]/50 p-4 text-center text-xs text-[#A1A1AA]">
        Agrega cartas al mazo para ver la curva de coste, proporción de Oros y distribución por tipo y raza.
      </div>
    );
  }

  const maxBucket = Math.max(1, ...stats.costCurve.map((b) => b.count));

  return (
    <div className="space-y-4 rounded-lg border border-[#23232A] bg-[#121215]/60 p-4">
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-[#23232A] bg-[#0B0B0D]/70 p-2.5 text-center">
          <div className="text-[11px] uppercase tracking-wide text-[#A1A1AA]">Oros</div>
          <div className="mt-0.5 text-lg font-bold tabular-nums text-amber-400">
            {stats.goldCount}
          </div>
          <div className="text-[10px] text-[#71717A]">
            {stats.basicGoldCount} bás. / {stats.abilityGoldCount} hab.
          </div>
        </div>
        <div className="rounded-lg border border-[#23232A] bg-[#0B0B0D]/70 p-2.5 text-center">
          <div className="text-[11px] uppercase tracking-wide text-[#A1A1AA]">Coste Prom.</div>
          <div className="mt-0.5 text-lg font-bold tabular-nums text-sky-300">
            {stats.averageCost.toFixed(2)}
          </div>
          <div className="text-[10px] text-[#71717A]">{stats.nonGoldCount} jugables</div>
        </div>
        <div className="rounded-lg border border-[#23232A] bg-[#0B0B0D]/70 p-2.5 text-center">
          <div className="text-[11px] uppercase tracking-wide text-[#A1A1AA]">Fuerza Prom.</div>
          <div className="mt-0.5 text-lg font-bold tabular-nums text-rose-300">
            {stats.averageAllyDamage.toFixed(2)}
          </div>
          <div className="text-[10px] text-[#71717A]">{stats.uniqueCards} distintas</div>
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Curva de coste (sin Oros)
          </h4>
        </div>
        <div className="grid h-24 grid-cols-7 items-end gap-1.5 rounded-lg border border-[#23232A]/80 bg-[#0B0B0D]/60 px-2 pb-2 pt-3">
          {stats.costCurve.map((bucket) => {
            const heightPct = bucket.count === 0 ? 4 : Math.max(12, Math.round((bucket.count / maxBucket) * 100));
            return (
              <div key={bucket.label} className="flex h-full flex-col items-center justify-end gap-1">
                <span className="text-[10px] font-medium tabular-nums text-[#D4D4D8]">
                  {bucket.count > 0 ? bucket.count : ""}
                </span>
                <div className="flex w-full flex-1 items-end">
                  <div
                    className={`w-full rounded-t transition-all ${
                      bucket.count > 0
                        ? "bg-[#E5A93B]"
                        : "bg-[#19191E]"
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="text-[10px] font-semibold text-[#A1A1AA]">{bucket.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Por tipo
          </h4>
          <ul className="space-y-1.5">
            {stats.byType.map((item) => (
              <li key={item.slug} className="space-y-0.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#F4F4F6]">{item.name}</span>
                  <span className="tabular-nums text-[#A1A1AA]">
                    {item.count} ({item.percentage}%)
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[#19191E]">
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
          <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Razas de Aliados
          </h4>
          {stats.byRace.length === 0 ? (
            <p className="text-xs text-[#71717A]">Sin Aliados con raza.</p>
          ) : (
            <ul className="space-y-1.5">
              {stats.byRace.map((item) => (
                <li key={item.slug} className="space-y-0.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#F4F4F6]">{item.name}</span>
                    <span className="tabular-nums text-[#A1A1AA]">
                      {item.count} ({item.percentage}%)
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[#19191E]">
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
