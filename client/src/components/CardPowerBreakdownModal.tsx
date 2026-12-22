import {
  Award,
  BarChart3,
  Coins,
  Info,
  Loader2,
  ShieldAlert,
  Sparkles,
  Swords,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { mylApi } from "../api/mylApi";
import type { CardDTO, CardPowerBreakdown, PowerFactorCategory } from "../types/myl";
import { getPowerTierInfo } from "../utils/powerTier";

interface CardPowerBreakdownModalProps {
  card: CardDTO | null;
  onClose: () => void;
}

function getCategoryMeta(category: PowerFactorCategory): {
  label: string;
  icon: typeof Info;
  tone: string;
} {
  switch (category) {
    case "base":
      return { label: "Base", icon: Info, tone: "text-slate-300" };
    case "cost":
      return { label: "Facilidad / Coste", icon: Coins, tone: "text-amber-300" };
    case "stats":
      return { label: "Fuerza / Coste", icon: Swords, tone: "text-sky-300" };
    case "ability":
      return { label: "Habilidad", icon: Sparkles, tone: "text-violet-300" };
    case "meta":
      return { label: "Meta / Banlist", icon: Award, tone: "text-[#E5A93B]" };
    case "penalty":
      return { label: "Penalización", icon: ShieldAlert, tone: "text-rose-300" };
  }
}

export function CardPowerBreakdownModal({ card, onClose }: CardPowerBreakdownModalProps) {
  const [data, setData] = useState<CardPowerBreakdown | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!card) {
      setData(null);
      setError(null);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    mylApi
      .getCardPowerBreakdown(card.id, controller.signal)
      .then((res) => setData(res))
      .catch((err) => {
        if ((err as Error).name !== "AbortError") {
          setError((err as Error).message || "No se pudo cargar el desglose de poder.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [card]);

  // Escape cierra primero este modal antes de cerrar CardModal o DeckAnalyzerModal
  useEffect(() => {
    if (!card) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [card, onClose]);

  if (!card) return null;

  const displayScore = data?.finalScore ?? card.powerScore ?? 50;
  const tierInfo = getPowerTierInfo(displayScore);
  const topPct =
    data?.ranking && data.ranking.totalInBucket > 0
      ? Math.max(1, Math.round((data.ranking.position / data.ranking.totalInBucket) * 100))
      : null;

  const bucketLabel =
    data?.ranking?.bucketScope === "edition_race"
      ? `${card.typeName} · ${card.raceName}`
      : data?.ranking?.bucketScope === "edition_type"
        ? card.typeName
        : "Edición completa";

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Desglose de poder de ${card.name}`}
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#34343E] bg-[#0B0B0D] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-3 border-b border-[#23232A] bg-[#121215] p-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="h-16 w-12 shrink-0 overflow-hidden rounded border border-[#23232A] bg-[#0B0B0D]">
              {card.imageUrl ? (
                <img
                  src={card.imageUrl}
                  alt={card.name}
                  className="h-full w-full object-cover object-top"
                />
              ) : null}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#E5A93B]">
                <BarChart3 className="h-3.5 w-3.5" />
                Desglose de Poder por Edición
              </div>
              <h3 className="mt-0.5 truncate text-base font-bold text-[#F4F4F6]">
                {card.name}
              </h3>
              <p className="mt-0.5 font-mono text-[11px] text-[#A1A1AA]">
                {card.editionTitle} · {card.typeName}
                {card.cost !== null ? ` · Coste ${card.cost}` : ""}
                {card.damage !== null ? ` · Fuerza ${card.damage}` : ""}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div
              className={`rounded-lg border px-2.5 py-1 text-center font-mono ${tierInfo.badgeClass}`}
            >
              <div className="flex items-baseline justify-center gap-1">
                <span className="text-xs font-extrabold">Tier {tierInfo.tier}</span>
                <span className="text-lg font-extrabold leading-none tabular-nums">
                  {displayScore}
                </span>
              </div>
              <div className="mt-0.5 text-[9px] uppercase opacity-80">{tierInfo.label}</div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar desglose"
              className="rounded-md border border-[#23232A] bg-[#19191E] p-1.5 text-[#A1A1AA] transition-colors hover:border-[#34343E] hover:text-[#F4F4F6]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin text-[#E5A93B]" />
              Calculando desglose y ranking dentro de {card.editionTitle}…
            </div>
          ) : error ? (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/25 p-3 text-xs text-rose-200">
              {error}
            </div>
          ) : data ? (
            <>
              {/* Ranking relativo en su edición */}
              {data.ranking ? (
                <div className="rounded-lg border border-[#23232A] bg-[#121215] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Posición en {card.editionTitle} ({bucketLabel})
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-slate-100">
                        #{data.ranking.position} de {data.ranking.totalInBucket} cartas
                        {topPct !== null && (
                          <span className="ml-2 rounded border border-[#E5A93B]/40 bg-[#E5A93B]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#E5A93B]">
                            Top {topPct}%
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="text-right font-mono text-[11px] text-slate-400">
                      <div>
                        Bruto: <strong className="text-slate-200">{data.rawScore}</strong>
                      </div>
                      <div>
                        Percentil:{" "}
                        <strong className="text-slate-200">{data.ranking.percentile}%</strong>
                      </div>
                    </div>
                  </div>

                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#0B0B0D]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-rose-500 via-sky-400 to-[#E5A93B]"
                      style={{ width: `${Math.max(4, data.finalScore)}%` }}
                    />
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                    <span>
                      Referencia de {card.editionTitle}: mediana coste{" "}
                      <strong className="font-mono text-slate-200">
                        {data.baseline.medianNonGoldCost}
                      </strong>{" "}
                      · mediana fuerza/coste{" "}
                      <strong className="font-mono text-slate-200">
                        {data.baseline.medianAllyEfficiency.toFixed(2)}
                      </strong>
                    </span>
                    <span className="font-mono">
                      Rango bruto: {data.ranking.pLow}–{data.ranking.pHigh}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-[#23232A] bg-[#121215] p-3 text-xs text-slate-300">
                  Oro básico sin habilidad: se mantiene en puntaje neutro <strong>48/100</strong>{" "}
                  para no distorsionar el ranking de cartas con habilidad de su edición.
                </div>
              )}

              {/* Desglose paso a paso de factores */}
              <div>
                <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Factores que componen el puntaje ({data.factors.length})
                </h4>
                <div className="space-y-1.5">
                  {data.factors.map((factor) => {
                    const meta = getCategoryMeta(factor.category);
                    const Icon = meta.icon;
                    const isBase = factor.category === "base";
                    const deltaText = isBase
                      ? `${factor.delta}`
                      : factor.delta > 0
                        ? `+${factor.delta}`
                        : `${factor.delta}`;
                    const deltaClass = isBase
                      ? "border-[#34343E] bg-[#19191E] text-slate-200"
                      : factor.delta > 0
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-rose-500/40 bg-rose-500/15 text-rose-300";

                    return (
                      <div
                        key={factor.key}
                        className="flex items-start justify-between gap-3 rounded-lg border border-[#23232A] bg-[#121215] px-3 py-2"
                      >
                        <div className="flex min-w-0 items-start gap-2.5">
                          <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${meta.tone}`} />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-slate-100">
                                {factor.label}
                              </span>
                              <span className="text-[10px] text-slate-500">· {meta.label}</span>
                            </div>
                            <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                              {factor.detail}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded border px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${deltaClass}`}
                        >
                          {deltaText}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Calibración y Guardrails */}
              {!data.isNeutralBasicGold && (
                <div className="rounded-lg border border-[#23232A] bg-[#121215]/70 p-3 text-[11px] text-slate-400">
                  <p>
                    <strong className="text-slate-200">Calibración por edición:</strong> el puntaje
                    bruto (<span className="font-mono text-slate-200">{data.rawScore}</span>) se
                    ajusta combinando su percentil dentro de{" "}
                    <strong className="text-slate-200">{card.editionTitle}</strong> (55%) y su
                    brecha real frente al resto del grupo (45%) para obtener el puntaje final{" "}
                    <strong className="font-mono text-[#E5A93B]">{data.finalScore}/100</strong>.
                  </p>
                  {data.guardrailsApplied.length > 0 && (
                    <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-amber-300/90">
                      {data.guardrailsApplied.map((g) => (
                        <li key={g}>{g}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
