import { Award, Flame, Info, Plus, Sparkles, TrendingDown } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { mylApi } from "../../api/mylApi";
import type { CardDTO, DeckCardEntry, DeckFormatMode } from "../../types/myl";
import { getPowerTierInfo } from "../../utils/powerTier";
import { CardPowerBreakdownModal } from "../CardPowerBreakdownModal";

interface DeckPowerRadarSectionProps {
  entries: DeckCardEntry[];
  format: DeckFormatMode;
  onInspectCard: (card: CardDTO) => void;
  onAddCard: (card: CardDTO) => void;
}

interface PowerBand {
  id: string;
  label: string;
  range: string;
  copies: number;
  barClass: string;
  textClass: string;
}

function getDeckPowerVerdict(avg: number): { label: string; className: string } {
  if (avg >= 74) {
    return {
      label: "Muy competitivo en su edición",
      className: "border-[#E5A93B]/50 bg-[#E5A93B]/15 text-[#E5A93B]",
    };
  }
  if (avg >= 60) {
    return {
      label: "Nivel sólido / competitivo",
      className: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    };
  }
  if (avg >= 48) {
    return {
      label: "Nivel intermedio — mejorable",
      className: "border-sky-500/40 bg-sky-500/10 text-sky-300",
    };
  }
  return {
    label: "Bajo poder relativo en su edición",
    className: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  };
}

function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function DeckPowerRadarSection({
  entries,
  format,
  onInspectCard,
  onAddCard,
}: DeckPowerRadarSectionProps) {
  const [radarTab, setRadarTab] = useState<"allies" | "support">("allies");
  const [missingAllies, setMissingAllies] = useState<CardDTO[]>([]);
  const [missingSupport, setMissingSupport] = useState<CardDTO[]>([]);
  const [loadingRadar, setLoadingRadar] = useState(false);
  const [breakdownCard, setBreakdownCard] = useState<CardDTO | null>(null);

  // Cartas evaluables (excluye Oros básicos sin habilidad para no sesgar el promedio)
  const scoredEntries = useMemo(() => {
    return entries
      .filter((e) => !(e.card.isBasicGold && (e.card.ability ?? "").trim().length < 12))
      .map((e) => ({
        ...e,
        score: typeof e.card.powerScore === "number" ? e.card.powerScore : 50,
      }));
  }, [entries]);

  const deckCardIds = useMemo(() => new Set(entries.map((e) => e.card.id)), [entries]);
  const deckCardNames = useMemo(
    () => new Set(entries.map((e) => normalizeName(e.card.name))),
    [entries],
  );

  // Detectar edición y raza predominantes del mazo
  const { primaryEditionSlug, primaryEditionName, primaryRaceSlug, primaryRaceName } =
    useMemo(() => {
      const editionCounts = new Map<string, { name: string; copies: number }>();
      const raceCounts = new Map<string, { name: string; copies: number }>();

      for (const e of scoredEntries) {
        if (e.card.editionSlug) {
          const prev = editionCounts.get(e.card.editionSlug);
          editionCounts.set(e.card.editionSlug, {
            name: e.card.editionTitle,
            copies: (prev?.copies ?? 0) + e.quantity,
          });
        }
        if (
          e.card.typeSlug === "aliado" &&
          e.card.raceSlug &&
          e.card.raceSlug !== "sin-raza"
        ) {
          const prev = raceCounts.get(e.card.raceSlug);
          raceCounts.set(e.card.raceSlug, {
            name: e.card.raceName,
            copies: (prev?.copies ?? 0) + e.quantity,
          });
        }
      }

      const topEd = [...editionCounts.entries()].sort((a, b) => b[1].copies - a[1].copies)[0];
      const topRace = [...raceCounts.entries()].sort((a, b) => b[1].copies - a[1].copies)[0];

      return {
        primaryEditionSlug: topEd?.[0] ?? null,
        primaryEditionName: topEd?.[1].name ?? null,
        primaryRaceSlug: topRace?.[0] ?? null,
        primaryRaceName: topRace?.[1].name ?? null,
      };
    }, [scoredEntries]);

  // Métricas de poder del mazo
  const { weightedAvg, totalScoredCopies, bands, topCards, weakCards } = useMemo(() => {
    let sum = 0;
    let totalCopies = 0;
    let staples = 0;
    let strong = 0;
    let solid = 0;
    let low = 0;

    for (const item of scoredEntries) {
      sum += item.score * item.quantity;
      totalCopies += item.quantity;
      if (item.score >= 85) staples += item.quantity;
      else if (item.score >= 65) strong += item.quantity;
      else if (item.score >= 45) solid += item.quantity;
      else low += item.quantity;
    }

    const sortedDesc = [...scoredEntries].sort(
      (a, b) => b.score - a.score || a.card.name.localeCompare(b.card.name),
    );
    const sortedAsc = [...scoredEntries]
      .filter((item) => item.score < 55)
      .sort((a, b) => a.score - b.score || a.card.name.localeCompare(b.card.name));

    const powerBands: PowerBand[] = [
      {
        id: "staples",
        label: "Staples",
        range: "85–100",
        copies: staples,
        barClass: "bg-[#E5A93B]",
        textClass: "text-[#E5A93B]",
      },
      {
        id: "strong",
        label: "Fuertes",
        range: "65–84",
        copies: strong,
        barClass: "bg-emerald-500",
        textClass: "text-emerald-300",
      },
      {
        id: "solid",
        label: "Sólidas",
        range: "45–64",
        copies: solid,
        barClass: "bg-sky-500",
        textClass: "text-sky-300",
      },
      {
        id: "low",
        label: "Bajas",
        range: "< 45",
        copies: low,
        barClass: "bg-rose-500",
        textClass: "text-rose-300",
      },
    ];

    return {
      weightedAvg: totalCopies > 0 ? Math.round(sum / totalCopies) : 0,
      totalScoredCopies: totalCopies,
      bands: powerBands,
      topCards: sortedDesc.slice(0, 5),
      weakCards: sortedAsc.slice(0, 5),
    };
  }, [scoredEntries]);

  // Consultar Radar de Staples Faltantes de la edición / raza detectada
  useEffect(() => {
    if (!primaryEditionSlug && !primaryRaceSlug) {
      setMissingAllies([]);
      setMissingSupport([]);
      return;
    }

    const controller = new AbortController();
    setLoadingRadar(true);

    const editionParam =
      format === "racial-edicion" || primaryEditionSlug ? (primaryEditionSlug ?? undefined) : undefined;
    const hideBanned = format !== "libre";

    const alliesPromise = primaryRaceSlug
      ? mylApi.getCards(
          {
            edition: editionParam,
            type: "aliado",
            race: primaryRaceSlug,
            sort: "power_desc",
            hideBanned,
            page: 1,
            pageSize: 28,
          },
          controller.signal,
        )
      : Promise.resolve({ items: [] as CardDTO[] });

    const supportPromise = editionParam
      ? mylApi.getCards(
          {
            edition: editionParam,
            sort: "power_desc",
            hideBanned,
            page: 1,
            pageSize: 40,
          },
          controller.signal,
        )
      : Promise.resolve({ items: [] as CardDTO[] });

    Promise.all([alliesPromise, supportPromise])
      .then(([alliesRes, supportRes]) => {
        const seenAllyNames = new Set<string>();
        const topAllies = alliesRes.items
          .filter((c) => {
            const norm = normalizeName(c.name);
            if (deckCardIds.has(c.id) || deckCardNames.has(norm) || seenAllyNames.has(norm)) {
              return false;
            }
            seenAllyNames.add(norm);
            return true;
          })
          .slice(0, 6);

        const seenSupportNames = new Set<string>();
        const topSupport = supportRes.items
          .filter((c) => {
            if (c.typeSlug === "aliado" || c.isBasicGold) return false;
            const norm = normalizeName(c.name);
            if (deckCardIds.has(c.id) || deckCardNames.has(norm) || seenSupportNames.has(norm)) {
              return false;
            }
            seenSupportNames.add(norm);
            return true;
          })
          .slice(0, 6);

        setMissingAllies(topAllies);
        setMissingSupport(topSupport);
      })
      .catch((err) => {
        if ((err as Error).name !== "AbortError") {
          setMissingAllies([]);
          setMissingSupport([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingRadar(false);
      });

    return () => controller.abort();
  }, [primaryEditionSlug, primaryRaceSlug, format, deckCardIds, deckCardNames]);

  if (scoredEntries.length === 0) return null;

  const verdict = getDeckPowerVerdict(weightedAvg);
  const activeRadarCards = radarTab === "allies" ? missingAllies : missingSupport;

  return (
    <section className="space-y-4">
      {/* 1. Nivel de Poder del Mazo (calibrado por Edición + Tipo) */}
      <div className="rounded-lg border border-[#23232A] bg-[#121215] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F4F4F6]">
              <Award className="h-4 w-4 text-[#E5A93B]" />
              Nivel de Poder del Mazo (calibrado por edición)
            </h3>
            <p className="mt-0.5 text-[11px] text-[#A1A1AA]">
              Evaluado sobre {totalScoredCopies} cartas no-Oro básico
              {primaryEditionName ? ` · Base: ${primaryEditionName}` : ""}
              {primaryRaceName ? ` (${primaryRaceName})` : ""}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${verdict.className}`}
            >
              {verdict.label}
            </span>
            <div
              className={`rounded-md border px-3 py-1 text-right font-mono ${getPowerTierInfo(weightedAvg).badgeClass}`}
            >
              <span className="mr-1.5 text-xs font-extrabold">
                Tier {getPowerTierInfo(weightedAvg).tier}
              </span>
              <span className="text-lg font-extrabold tabular-nums">
                {weightedAvg}
              </span>
              <span className="text-[11px] opacity-75">/100</span>
            </div>
          </div>
        </div>

        {/* Barra de distribución por banda de poder */}
        <div className="mt-3">
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#0B0B0D]">
            {bands.map((band) => {
              const pctWidth =
                totalScoredCopies > 0 ? (band.copies / totalScoredCopies) * 100 : 0;
              if (pctWidth <= 0) return null;
              return (
                <div
                  key={band.id}
                  style={{ width: `${pctWidth}%` }}
                  className={`${band.barClass} transition-all duration-300`}
                  title={`${band.label} (${band.range}): ${band.copies} copias`}
                />
              );
            })}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px]">
            {bands.map((band) => (
              <span key={band.id} className="inline-flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${band.barClass}`} />
                <span className="text-[#A1A1AA]">
                  {band.label} ({band.range}):
                </span>
                <strong className={`font-mono tabular-nums ${band.textClass}`}>
                  {band.copies}
                </strong>
              </span>
            ))}
          </div>
        </div>

        {/* Top 5 vs Eslabones Débiles */}
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {/* Top 5 del mazo */}
          <div className="rounded-md border border-[#23232A] bg-[#0B0B0D] p-3">
            <h4 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#E5A93B]">
              <Flame className="h-3.5 w-3.5" />
              Top 5 cartas de tu mazo
            </h4>
            <div className="space-y-1.5">
              {topCards.map(({ card, quantity, score }) => (
                <div
                  key={card.id}
                  className="flex w-full items-center gap-2 rounded-md border border-transparent bg-[#121215] px-2 py-1.5 transition-colors hover:border-[#E5A93B]/45"
                >
                  <button
                    type="button"
                    onClick={() => onInspectCard(card)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <div className="h-9 w-7 shrink-0 overflow-hidden rounded bg-[#0B0B0D]">
                      {card.imageUrl ? (
                        <img
                          src={card.imageUrl}
                          alt=""
                          className="h-full w-full object-cover object-top"
                        />
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[#F4F4F6]">{card.name}</p>
                      <p className="font-mono text-[10px] text-[#A1A1AA]">
                        ×{quantity} · {card.typeName}
                        {card.cost !== null ? ` · C:${card.cost}` : ""}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBreakdownCard(card)}
                    title="Ver por qué tiene este puntaje"
                    className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums transition-opacity hover:opacity-90 ${getPowerTierInfo(score).badgeClass}`}
                  >
                    <span>{getPowerTierInfo(score).tier}</span>
                    <span>· {score}</span>
                    <Info className="h-2.5 w-2.5 opacity-80" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Eslabones débiles */}
          <div className="rounded-md border border-[#23232A] bg-[#0B0B0D] p-3">
            <h4 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rose-300">
              <TrendingDown className="h-3.5 w-3.5" />
              Posibles recortes / menor poder ({weakCards.length})
            </h4>
            {weakCards.length === 0 ? (
              <div className="flex h-[180px] items-center justify-center rounded border border-dashed border-emerald-500/25 bg-emerald-950/10 p-4 text-center text-xs text-emerald-300">
                Todas tus cartas no-Oro básico tienen poder ≥ 55 en su edición.
              </div>
            ) : (
              <div className="space-y-1.5">
                {weakCards.map(({ card, quantity, score }) => (
                  <div
                    key={card.id}
                    className="flex w-full items-center gap-2 rounded-md border border-transparent bg-[#121215] px-2 py-1.5 transition-colors hover:border-rose-500/40"
                  >
                    <button
                      type="button"
                      onClick={() => onInspectCard(card)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <div className="h-9 w-7 shrink-0 overflow-hidden rounded bg-[#0B0B0D]">
                        {card.imageUrl ? (
                          <img
                            src={card.imageUrl}
                            alt=""
                            className="h-full w-full object-cover object-top"
                          />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-[#F4F4F6]">{card.name}</p>
                        <p className="font-mono text-[10px] text-[#A1A1AA]">
                          ×{quantity} · {card.typeName}
                          {card.cost !== null ? ` · C:${card.cost}` : ""}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBreakdownCard(card)}
                      title="Ver por qué tiene este puntaje"
                      className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums transition-opacity hover:opacity-90 ${getPowerTierInfo(score).badgeClass}`}
                    >
                      <span>{getPowerTierInfo(score).tier}</span>
                      <span>· {score}</span>
                      <Info className="h-2.5 w-2.5 opacity-80" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2. Radar de Staples Faltantes de tu Edición / Raza */}
      {(primaryEditionSlug || primaryRaceSlug) && (
        <div className="rounded-lg border border-[#23232A] bg-[#121215] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F4F4F6]">
                <Sparkles className="h-4 w-4 text-[#E5A93B]" />
                Radar de Cartas Top Faltantes
              </h3>
              <p className="mt-0.5 text-[11px] text-[#A1A1AA]">
                Cartas mejor rankeadas de{" "}
                <strong className="text-[#F4F4F6]">
                  {primaryEditionName ?? "tu edición"}
                </strong>
                {primaryRaceName ? (
                  <>
                    {" "}
                    para <strong className="text-[#F4F4F6]">{primaryRaceName}</strong>
                  </>
                ) : null}{" "}
                que aún no llevas en este mazo.
              </p>
            </div>

            <div className="inline-flex items-center rounded-md border border-[#23232A] bg-[#0B0B0D] p-0.5">
              <button
                type="button"
                onClick={() => setRadarTab("allies")}
                className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  radarTab === "allies"
                    ? "bg-[#E5A93B]/15 text-[#E5A93B]"
                    : "text-[#A1A1AA] hover:text-[#F4F4F6]"
                }`}
              >
                Aliados Top ({missingAllies.length})
              </button>
              <button
                type="button"
                onClick={() => setRadarTab("support")}
                className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  radarTab === "support"
                    ? "bg-[#E5A93B]/15 text-[#E5A93B]"
                    : "text-[#A1A1AA] hover:text-[#F4F4F6]"
                }`}
              >
                Soporte &amp; Oros Top ({missingSupport.length})
              </button>
            </div>
          </div>

          {loadingRadar ? (
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-[68px] animate-pulse rounded-md border border-[#23232A] bg-[#0B0B0D]"
                />
              ))}
            </div>
          ) : activeRadarCards.length === 0 ? (
            <div className="mt-3 rounded-md border border-dashed border-[#23232A] bg-[#0B0B0D] p-5 text-center text-xs text-[#A1A1AA]">
              {radarTab === "allies" && !primaryRaceSlug
                ? "Agrega Aliados de una raza para ver los Aliados Top recomendados de tu edición."
                : "Ya llevas las cartas mejor rankeadas de esta categoría."}
            </div>
          ) : (
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {activeRadarCards.map((card) => {
                const score = typeof card.powerScore === "number" ? card.powerScore : 50;
                return (
                  <div
                    key={card.id}
                    className="flex items-center gap-2.5 rounded-md border border-[#23232A] bg-[#0B0B0D] p-2 transition-colors hover:border-[#34343E]"
                  >
                    <button
                      type="button"
                      onClick={() => onInspectCard(card)}
                      className="h-12 w-9 shrink-0 overflow-hidden rounded border border-[#23232A] bg-[#121215]"
                      title="Ver ficha completa"
                    >
                      {card.imageUrl ? (
                        <img
                          src={card.imageUrl}
                          alt={card.name}
                          className="h-full w-full object-cover object-top"
                        />
                      ) : null}
                    </button>

                    <div className="min-w-0 flex-1 text-left">
                      <button
                        type="button"
                        onClick={() => onInspectCard(card)}
                        className="block w-full truncate text-left text-xs font-semibold text-[#F4F4F6] hover:text-[#E5A93B]"
                      >
                        {card.name}
                      </button>
                      <p className="mt-0.5 font-mono text-[10px] text-[#A1A1AA]">
                        {card.typeName}
                        {card.cost !== null ? ` · C:${card.cost}` : ""}
                        {card.damage !== null ? ` · F:${card.damage}` : ""}
                      </p>
                      <button
                        type="button"
                        onClick={() => setBreakdownCard(card)}
                        title="Ver por qué tiene este puntaje"
                        className={`mt-1 inline-flex items-center gap-1 rounded border px-1.5 py-px font-mono text-[9px] font-bold tabular-nums transition-opacity hover:opacity-90 ${getPowerTierInfo(score).badgeClass}`}
                      >
                        Tier {getPowerTierInfo(score).tier} · {score}/100
                        <Info className="h-2.5 w-2.5 opacity-80" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onAddCard(card)}
                      title={`Agregar ${card.name} al mazo`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E5A93B]/45 bg-[#E5A93B]/15 px-2 py-1.5 text-[11px] font-semibold text-[#E5A93B] transition-colors hover:bg-[#E5A93B]/25"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      <CardPowerBreakdownModal
        card={breakdownCard}
        onClose={() => setBreakdownCard(null)}
      />
    </section>
  );
}
