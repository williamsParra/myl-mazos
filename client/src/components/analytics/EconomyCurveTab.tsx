import { useMemo, useState } from "react";
import { AlertTriangle, Calculator, Coins, TrendingUp } from "lucide-react";
import type { CombatReport, EconomyReport } from "../../types/analytics";
import type { DeckCardEntry } from "../../types/myl";

interface EconomyCurveTabProps {
  economy: EconomyReport;
  combat: CombatReport;
  entries: DeckCardEntry[];
  onThePlay: boolean;
  onSelectCardById: (cardId: number) => void;
}

function pct(v: number, dec = 1): string {
  return `${(v * 100).toFixed(dec)}%`;
}

function lnChoose(n: number, k: number): number {
  if (k < 0 || k > n || n < 0) return Number.NEGATIVE_INFINITY;
  let res = 0;
  for (let i = 1; i <= k; i++) {
    res += Math.log(n - k + i) - Math.log(i);
  }
  return res;
}

function hypergeomAtLeastClient(N: number, K: number, n: number, k: number): number {
  if (k <= 0) return 1;
  if (N <= 0 || K <= 0 || n <= 0) return 0;
  const draws = Math.min(n, N);
  const succ = Math.min(K, N);
  let p = 0;
  for (let i = k; i <= Math.min(draws, succ); i++) {
    if (draws - i > N - succ) continue;
    p += Math.exp(lnChoose(succ, i) + lnChoose(N - succ, draws - i) - lnChoose(N, draws));
  }
  return Math.min(1, Math.max(0, p));
}

export function EconomyCurveTab({
  economy,
  combat,
  entries,
  onThePlay,
  onSelectCardById,
}: EconomyCurveTabProps) {
  // Estado de la Calculadora Hipergeométrica interactiva
  const nonOroInicial = useMemo(
    () => entries.filter((e) => !e.card.isOroInicial).sort((a, b) => a.card.name.localeCompare(b.card.name)),
    [entries],
  );
  const librarySize = useMemo(
    () => nonOroInicial.reduce((s, e) => s + e.quantity, 0),
    [nonOroInicial],
  );

  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [targetTurn, setTargetTurn] = useState(1);
  const [minCopies, setMinCopies] = useState(1);

  const selectedCopies = useMemo(
    () =>
      nonOroInicial
        .filter((e) => selectedIds.has(e.card.id))
        .reduce((s, e) => s + e.quantity, 0),
    [nonOroInicial, selectedIds],
  );

  const cardsSeenCalc = Math.min(
    librarySize,
    8 + (onThePlay ? Math.max(0, targetTurn - 2) : Math.max(0, targetTurn - 1)),
  );
  const calcProb = hypergeomAtLeastClient(librarySize, selectedCopies, cardsSeenCalc, minCopies);

  const maxCurveTotal = Math.max(1, ...economy.costCurve.map((r) => r.total));
  const maxHandProb = Math.max(0.01, ...economy.openingHand.distribution.map((d) => d.probability));

  const toggleCard = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      {/* Fila superior: Curva apilada + Mano inicial exacta */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Curva de Coste */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <TrendingUp className="h-3.5 w-3.5 text-amber-400" />
              Curva de Coste (No-Oro)
            </div>
            <div className="text-xs text-slate-400">
              Media <strong className="text-slate-100">{economy.averageCostNonGold.toFixed(2)}</strong> · Mediana{" "}
              <strong className="text-slate-100">{economy.medianCostNonGold}</strong>
            </div>
          </div>

          <div className="mt-4 flex h-44 items-end gap-2">
            {economy.costCurve.map((row) => {
              const totalH = Math.round((row.total / maxCurveTotal) * 100);
              const allyPct = row.total > 0 ? (row.aliado / row.total) * 100 : 0;
              const talPct = row.total > 0 ? (row.talisman / row.total) * 100 : 0;
              const otherPct = row.total > 0 ? ((row.arma + row.totem) / row.total) * 100 : 0;
              return (
                <div key={row.cost} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-[11px] font-mono font-semibold text-slate-200">
                    {row.total}
                  </span>
                  <div className="flex h-32 w-full items-end justify-center">
                    <div
                      className="flex w-full max-w-[40px] flex-col-reverse overflow-hidden rounded-t-md bg-slate-800"
                      style={{ height: `${Math.max(row.total > 0 ? 6 : 0, totalH)}%` }}
                      title={`Coste ${row.label}: ${row.aliado} aliados, ${row.talisman} talismanes, ${row.arma} armas, ${row.totem} tótems`}
                    >
                      {row.aliado > 0 && (
                        <div className="w-full bg-sky-400/90" style={{ height: `${allyPct}%` }} />
                      )}
                      {row.talisman > 0 && (
                        <div className="w-full bg-violet-400/90" style={{ height: `${talPct}%` }} />
                      )}
                      {row.arma + row.totem > 0 && (
                        <div className="w-full bg-emerald-400/90" style={{ height: `${otherPct}%` }} />
                      )}
                    </div>
                  </div>
                  <span className="text-xs font-mono text-slate-400">{row.label}</span>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-sky-400/90" /> Aliados
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-violet-400/90" /> Talismanes
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400/90" /> Armas / Tótems
            </span>
          </div>
        </div>

        {/* Distribución de oros en mano inicial de 8 */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Coins className="h-3.5 w-3.5 text-amber-400" />
              Oros en Mano Inicial de 8 (Hipergeométrica Exacta)
            </div>
            <span className="text-[11px] text-slate-400">
              {economy.goldCopiesInLibrary} oros / {librarySize} cartas
            </span>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-rose-500/30 bg-rose-950/25 p-2">
              <div className="text-base font-bold text-rose-300">{pct(economy.openingHand.pScrew)}</div>
              <div className="text-[10px] text-slate-400">Screw (0–1 oro)</div>
            </div>
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-2">
              <div className="text-base font-bold text-emerald-300">{pct(economy.openingHand.pIdeal)}</div>
              <div className="text-[10px] text-slate-400">Ideal (2–4 oros)</div>
            </div>
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/25 p-2">
              <div className="text-base font-bold text-amber-300">{pct(economy.openingHand.pFlood)}</div>
              <div className="text-[10px] text-slate-400">Flood (5+ oros)</div>
            </div>
          </div>

          <div className="mt-4 space-y-1.5">
            {economy.openingHand.distribution
              .filter((d) => d.gold <= 6 || d.probability >= 0.005)
              .map((d) => {
                const barW = Math.round((d.probability / maxHandProb) * 100);
                const color =
                  d.gold <= 1
                    ? "bg-rose-400/80"
                    : d.gold <= 4
                      ? "bg-emerald-400/85"
                      : "bg-amber-400/80";
                return (
                  <div key={d.gold} className="flex items-center gap-2 text-xs">
                    <span className="w-14 font-mono text-slate-300">{d.gold} oros</span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                      <div className={`h-full rounded-full ${color}`} style={{ width: `${barW}%` }} />
                    </div>
                    <span className="w-12 text-right font-mono text-slate-200">
                      {pct(d.probability)}
                    </span>
                  </div>
                );
              })}
          </div>
        </div>
      </div>

      {/* Tabla de Oro Esperado y Aliado Jugable por Turno (DP exacto) */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
        <h3 className="text-sm font-semibold text-slate-100">
          Curva de Oro en Juego por Turno (Programación Dinámica Exacta)
        </h3>
        <p className="mt-0.5 text-xs text-slate-400">
          Modela Oro Inicial + tope de 1 oro bajado por fase de vigilia + robos de fase final ({onThePlay ? "empezando primero" : "empezando segundo"}).
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">Turno</th>
                <th className="py-2 pr-3 text-right">Cartas vistas</th>
                <th className="py-2 pr-3 text-right">Oro esperado</th>
                <th className="py-2 pr-3 text-right">P(≥2 oros)</th>
                <th className="py-2 pr-3 text-right">P(≥3 oros)</th>
                <th className="py-2 pr-3 text-right">P(≥4 oros)</th>
                <th className="py-2 pr-3 text-right">P(≥5 oros)</th>
                <th className="py-2 text-right">P(Aliado jugable)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono">
              {economy.goldByTurn.slice(0, 8).map((row) => {
                const pGold = (g: number) =>
                  row.pAtLeastGold.find((x) => x.gold === g)?.probability ?? 0;
                const pAlly = combat.pPlayableAllyByTurn[row.turn - 1]?.probability ?? 0;
                return (
                  <tr key={row.turn} className="hover:bg-slate-800/30">
                    <td className="py-2 pr-3 font-semibold text-slate-200">T{row.turn}</td>
                    <td className="py-2 pr-3 text-right text-slate-400">{row.cardsSeen}</td>
                    <td className="py-2 pr-3 text-right font-semibold text-amber-300">
                      {row.expectedGoldInPlay.toFixed(2)}
                    </td>
                    <td className="py-2 pr-3 text-right text-slate-200">{pct(pGold(2))}</td>
                    <td className="py-2 pr-3 text-right text-slate-200">{pct(pGold(3))}</td>
                    <td className="py-2 pr-3 text-right text-slate-200">{pct(pGold(4))}</td>
                    <td className="py-2 pr-3 text-right text-slate-200">{pct(pGold(5))}</td>
                    <td className="py-2 text-right font-semibold text-sky-300">{pct(pAlly)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Tabla On-Curve por carta */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Probabilidad de Jugar Cada Carta a Tiempo (On-Curve)
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Cartas marcadas en rojo tienen menos de 50% de probabilidad de pagarse incluso 2 turnos después de su turno mínimo.
            </p>
          </div>
          {economy.highRiskCards.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-xs font-medium text-rose-200">
              <AlertTriangle className="h-3.5 w-3.5" />
              {economy.highRiskCards.length} cartas de alto riesgo
            </span>
          )}
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">Carta</th>
                <th className="py-2 pr-3 text-right">Coste</th>
                <th className="py-2 pr-3 text-right">Turno mín.</th>
                <th className="py-2 pr-3 text-right">P(oro en T mín)</th>
                <th className="py-2 pr-3 text-right">P(oro en T+2)</th>
                <th className="py-2 text-right">P(oro + carta en mano)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {economy.onCurve.map((row) => {
                const isRisk = row.pOnCurvePlus2 < 0.5;
                return (
                  <tr
                    key={row.card.cardId}
                    className={isRisk ? "bg-rose-950/20 hover:bg-rose-950/35" : "hover:bg-slate-800/30"}
                  >
                    <td className="py-2 pr-3">
                      <button
                        type="button"
                        onClick={() => onSelectCardById(row.card.cardId)}
                        className="font-medium text-slate-100 hover:text-amber-300"
                      >
                        {row.card.quantity}× {row.card.name}
                      </button>
                    </td>
                    <td className="py-2 pr-3 text-right font-mono text-amber-300">
                      {row.card.cost ?? 0}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono text-slate-400">
                      T{row.earliestTurn}
                    </td>
                    <td
                      className={`py-2 pr-3 text-right font-mono font-semibold ${
                        row.pOnCurve < 0.35
                          ? "text-rose-300"
                          : row.pOnCurve < 0.65
                            ? "text-amber-300"
                            : "text-emerald-300"
                      }`}
                    >
                      {pct(row.pOnCurve)}
                    </td>
                    <td
                      className={`py-2 pr-3 text-right font-mono font-semibold ${
                        isRisk ? "text-rose-300" : "text-slate-200"
                      }`}
                    >
                      {pct(row.pOnCurvePlus2)}
                    </td>
                    <td className="py-2 text-right font-mono text-slate-300">
                      {pct(row.pCastOnCurveWithCard)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Calculadora Hipergeométrica Interactiva */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-amber-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Calculadora Hipergeométrica Personalizada
              </h3>
              <p className="text-xs text-slate-400">
                Selecciona un grupo de cartas (p. ej. tus removal o tus Dracos) y consulta la probabilidad exacta de robarlas antes del turno elegido.
              </p>
            </div>
          </div>
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2 text-right">
            <div className="text-2xl font-bold font-mono text-amber-300">{pct(calcProb)}</div>
            <div className="text-[11px] text-slate-300">
              P(≥{minCopies} de {selectedCopies} copias en {cardsSeenCalc} cartas vistas)
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">
          <label className="flex items-center gap-2 text-slate-300">
            Turno:
            <select
              value={targetTurn}
              onChange={(e) => setTargetTurn(Number(e.target.value))}
              className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((t) => (
                <option key={t} value={t}>
                  Turno {t}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-slate-300">
            Al menos:
            <select
              value={minCopies}
              onChange={(e) => setMinCopies(Number(e.target.value))}
              className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100"
            >
              {[1, 2, 3, 4].map((k) => (
                <option key={k} value={k}>
                  {k} copia(s)
                </option>
              ))}
            </select>
          </label>
          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-xs text-slate-400 underline hover:text-slate-200"
            >
              Limpiar selección ({selectedCopies} copias)
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {nonOroInicial.map((e) => {
            const active = selectedIds.has(e.card.id);
            return (
              <button
                key={e.card.id}
                type="button"
                onClick={() => toggleCard(e.card.id)}
                className={`rounded-md border px-2 py-1 text-[11px] transition ${
                  active
                    ? "border-amber-400 bg-amber-500/20 font-semibold text-amber-200"
                    : "border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600"
                }`}
              >
                {e.quantity}× {e.card.name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
