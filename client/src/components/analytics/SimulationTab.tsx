import { Dice5, Flame, Info, RefreshCw } from "lucide-react";
import type {
  AnalyticsOptions,
  MulliganPolicy,
  SimulationReport,
} from "../../types/analytics";

interface SimulationTabProps {
  simulation: SimulationReport | null;
  options: AnalyticsOptions;
  loading: boolean;
  onChangeOptions: (patch: Partial<AnalyticsOptions>) => void;
  onSelectCardById: (cardId: number) => void;
}

function pct(v: number, dec = 1): string {
  return `${(v * 100).toFixed(dec)}%`;
}

export function SimulationTab({
  simulation,
  options,
  loading,
  onChangeOptions,
  onSelectCardById,
}: SimulationTabProps) {
  if (!simulation) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 text-center text-sm text-slate-400">
        La simulación Monte Carlo no está disponible para este mazo todavía.
      </div>
    );
  }

  const maxMeanDmg = Math.max(
    1,
    ...simulation.cumulativeDamageByTurn.map((r) => r.stats.p90),
  );
  const dmgT5 = simulation.cumulativeDamageByTurn[4]?.stats.mean ?? 0;
  const dmgT7 = simulation.cumulativeDamageByTurn[6]?.stats.mean ?? 0;

  return (
    <div className="space-y-6">
      {/* Controles de simulación */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 font-semibold text-amber-300">
            <Dice5 className="h-4 w-4" />
            Simulación Goldfish ({simulation.games.toLocaleString("es-CL")} partidas)
          </div>

          <label className="flex items-center gap-1.5 text-slate-300">
            Orden:
            <select
              value={options.onThePlay ? "play" : "draw"}
              onChange={(e) => onChangeOptions({ onThePlay: e.target.value === "play" })}
              className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100"
            >
              <option value="play">Empiezo 1° (sin robo T1)</option>
              <option value="draw">Empiezo 2° (robo normal)</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-slate-300">
            Mulligan:
            <select
              value={options.mulliganPolicy}
              onChange={(e) =>
                onChangeOptions({ mulliganPolicy: e.target.value as MulliganPolicy })
              }
              className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100"
            >
              <option value="basic">Básico (rehacer si 0–1 o ≥6 oros)</option>
              <option value="none">Sin mulligan</option>
            </select>
          </label>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => onChangeOptions({ seed: ((options.seed * 1664525 + 1013904223) >>> 0) % 99999 + 1 })}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-medium text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Nueva semilla (#{simulation.seed})
        </button>
      </div>

      {/* KPIs de simulación */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          <div className="text-[11px] text-slate-400">Consistencia</div>
          <div className="mt-1 text-xl font-bold text-emerald-300">
            {pct(simulation.consistencyRate)}
          </div>
          <div className="text-[10px] text-slate-400">Aliado T≤2 + ≥3 oros T4</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          <div className="text-[11px] text-slate-400">Gold Screw (T4)</div>
          <div className="mt-1 text-xl font-bold text-rose-300">
            {pct(simulation.goldScrewRate)}
          </div>
          <div className="text-[10px] text-slate-400">&lt;3 oros en mesa en T4</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          <div className="text-[11px] text-slate-400">Gold Flood (T5)</div>
          <div className="mt-1 text-xl font-bold text-amber-300">
            {pct(simulation.goldFloodRate)}
          </div>
          <div className="text-[10px] text-slate-400">≥3 oros sin bajar en T5</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          <div className="text-[11px] text-slate-400">Tasa de Mulligan</div>
          <div className="mt-1 text-xl font-bold text-sky-300">
            {pct(simulation.mulliganRate)}
          </div>
          <div className="text-[10px] text-slate-400">Manos devueltas</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          <div className="text-[11px] text-slate-400">Daño Medio T5 / T7</div>
          <div className="mt-1 text-xl font-bold text-orange-300">
            {dmgT5.toFixed(1)} / {dmgT7.toFixed(1)}
          </div>
          <div className="text-[10px] text-slate-400">Cartas botadas sin bloqueo</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          <div className="text-[11px] text-slate-400">Turno Medio Victoria</div>
          <div className="mt-1 text-xl font-bold text-violet-300">
            {simulation.turnsToWin ? `T${simulation.turnsToWin.mean.toFixed(1)}` : `>T${options.maxTurns}`}
          </div>
          <div className="text-[10px] text-slate-400">
            {simulation.turnsToWin
              ? `p50: T${simulation.turnsToWin.p50} · p90: T${simulation.turnsToWin.p90}`
              : `Meta: ${options.opponentCastleSize} daño`}
          </div>
        </div>
      </div>

      {/* Evolución turno a turno */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <Flame className="h-3.5 w-3.5 text-orange-400" />
          Ritmo del Mazo Turno a Turno (Daño, Oro Sin Gastar y Cartas Muertas)
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">Turno</th>
                <th className="py-2 pr-3">Daño Acumulado (p10 / p50 / p90)</th>
                <th className="py-2 pr-3 text-right">Media</th>
                <th className="py-2 pr-3 text-right">P(Victoria)</th>
                <th className="py-2 pr-3 text-right">Oro sin usar</th>
                <th className="py-2 text-right">Cartas muertas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono">
              {simulation.cumulativeDamageByTurn.map((row, idx) => {
                const winP = simulation.pWinByTurn[idx]?.probability ?? 0;
                const unspent = simulation.unspentGoldByTurn[idx]?.stats.mean ?? 0;
                const dead = simulation.deadCardsInHandByTurn[idx]?.stats.mean ?? 0;
                const p50W = Math.min(100, Math.round((row.stats.p50 / maxMeanDmg) * 100));
                const p90W = Math.min(100, Math.round((row.stats.p90 / maxMeanDmg) * 100));
                return (
                  <tr key={row.turn} className="hover:bg-slate-800/30">
                    <td className="py-2 pr-3 font-semibold text-slate-200">T{row.turn}</td>
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-2">
                        <div className="relative h-2.5 w-36 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="absolute inset-y-0 left-0 rounded-full bg-orange-500/30"
                            style={{ width: `${p90W}%` }}
                          />
                          <div
                            className="absolute inset-y-0 left-0 rounded-full bg-orange-400"
                            style={{ width: `${p50W}%` }}
                          />
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {row.stats.p10} / <strong className="text-slate-200">{row.stats.p50}</strong> / {row.stats.p90}
                        </span>
                      </div>
                    </td>
                    <td className="py-2 pr-3 text-right font-semibold text-orange-300">
                      {row.stats.mean.toFixed(1)}
                    </td>
                    <td className="py-2 pr-3 text-right text-emerald-300">{pct(winP)}</td>
                    <td className="py-2 pr-3 text-right text-amber-200">{unspent.toFixed(2)}</td>
                    <td className="py-2 text-right text-rose-300">{dead.toFixed(2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Rendimiento por carta */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
        <h3 className="text-sm font-semibold text-slate-100">
          Desempeño por Carta en Simulación (¿Qué se Juega y Qué se Atasca?)
        </h3>
        <p className="mt-0.5 text-xs text-slate-400">
          Ordenado por turnos promedio atascada en mano sin poder pagarse. Los talismanes de interacción se reservan intencionalmente.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">Carta</th>
                <th className="py-2 pr-3 text-right">Coste</th>
                <th className="py-2 pr-3 text-right">% Partidas jugada</th>
                <th className="py-2 pr-3 text-right">Turno medio</th>
                <th className="py-2 text-right">Turnos atascada en mano</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {[...simulation.cardPlayRates]
                .sort((a, b) => b.averageTurnsStuckInHand - a.averageTurnsStuckInHand)
                .map((r) => (
                  <tr key={r.card.cardId} className="hover:bg-slate-800/30">
                    <td className="py-2 pr-3">
                      <button
                        type="button"
                        onClick={() => onSelectCardById(r.card.cardId)}
                        className="font-medium text-slate-100 hover:text-amber-300"
                      >
                        {r.card.quantity}× {r.card.name}
                      </button>
                      <span className="ml-2 text-[10px] uppercase text-slate-500">
                        {r.card.typeSlug}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right font-mono text-amber-300">
                      {r.card.cost ?? 0}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono text-emerald-300">
                      {pct(r.playedRate)}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono text-slate-300">
                      {r.averageTurnPlayed !== null ? `T${r.averageTurnPlayed.toFixed(1)}` : "—"}
                    </td>
                    <td
                      className={`py-2 text-right font-mono font-semibold ${
                        r.averageTurnsStuckInHand >= 2.5
                          ? "text-rose-300"
                          : r.averageTurnsStuckInHand >= 1.2
                            ? "text-amber-300"
                            : "text-slate-300"
                      }`}
                    >
                      {r.averageTurnsStuckInHand.toFixed(2)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Supuestos explícitos */}
      <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3.5 text-[11px] text-slate-400">
        <div className="flex items-center gap-1.5 font-semibold text-slate-300">
          <Info className="h-3.5 w-3.5 text-sky-400" />
          Supuestos explícitos del simulador Goldfish (sin oponente)
        </div>
        <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
          {simulation.assumptions.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
