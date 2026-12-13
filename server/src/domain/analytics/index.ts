/**
 * Orquestador principal del módulo de Analítica de Mazos (MyL Primer Bloque).
 */
import type { DeckCardEntry, DeckFormatMode } from "../../types/domain.js";
import { buildCombatReport } from "./combat.js";
import { compareDecks } from "./compare.js";
import { buildCompositionReport } from "./composition.js";
import { buildDiagnosticsAndBalance } from "./diagnostics.js";
import { buildEconomyReport } from "./economy.js";
import { isAlly, totalCopies } from "./cardPredicates.js";
import { simulateGoldfish } from "./simulator.js";
import {
  DEFAULT_ANALYTICS_OPTIONS,
  type AnalyticsOptions,
  type DeckAnalyticsReport,
  type DeckComparisonReport,
  type DeckIdentity,
} from "./types.js";

export { compareDecks };

function resolveOptions(partial?: Partial<AnalyticsOptions>): AnalyticsOptions {
  return {
    ...DEFAULT_ANALYTICS_OPTIONS,
    ...partial,
    simulations: Math.max(
      100,
      Math.min(20_000, Math.floor(partial?.simulations ?? DEFAULT_ANALYTICS_OPTIONS.simulations)),
    ),
    maxTurns: Math.max(
      1,
      Math.min(20, Math.floor(partial?.maxTurns ?? DEFAULT_ANALYTICS_OPTIONS.maxTurns)),
    ),
    handSize: Math.max(
      1,
      Math.min(12, Math.floor(partial?.handSize ?? DEFAULT_ANALYTICS_OPTIONS.handSize)),
    ),
  };
}

function detectDeckIdentity(
  entries: DeckCardEntry[],
  format: DeckFormatMode,
  name: string | null,
): DeckIdentity {
  const totalCards = totalCopies(entries);
  const raceCounts = new Map<string, number>();
  const editionSet = new Set<string>();

  for (const e of entries) {
    if (e.card.editionTitle) editionSet.add(e.card.editionTitle);
    if (isAlly(e.card) && e.card.raceName && e.card.raceSlug !== "noraza") {
      raceCounts.set(e.card.raceName, (raceCounts.get(e.card.raceName) ?? 0) + e.quantity);
    }
  }

  let primaryRace: string | null = null;
  let maxRaceCount = 0;
  for (const [race, count] of raceCounts.entries()) {
    if (count > maxRaceCount) {
      maxRaceCount = count;
      primaryRace = race;
    }
  }

  return {
    name,
    format,
    totalCards,
    isComplete: totalCards === 50,
    primaryRace,
    editions: [...editionSet],
  };
}

export function analyzeDeckAnalytics(params: {
  entries: DeckCardEntry[];
  format: DeckFormatMode;
  name?: string | null;
  options?: Partial<AnalyticsOptions>;
  includeSimulation?: boolean;
}): DeckAnalyticsReport {
  const options = resolveOptions(params.options);
  const includeSimulation = params.includeSimulation ?? true;

  const deck = detectDeckIdentity(params.entries, params.format, params.name ?? null);
  const composition = buildCompositionReport(params.entries, options);
  const economy = buildEconomyReport(params.entries, options);
  const combat = buildCombatReport(params.entries, options, economy);
  const simulation =
    includeSimulation && params.entries.length > 0
      ? simulateGoldfish(params.entries, options)
      : null;

  const { diagnostics, balance } = buildDiagnosticsAndBalance({
    entries: params.entries,
    composition,
    economy,
    combat,
    simulation,
  });

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    options,
    deck,
    composition,
    economy,
    combat,
    simulation,
    diagnostics,
    balance,
  };
}

export function compareDecksAnalytics(params: {
  a: { entries: DeckCardEntry[]; format: DeckFormatMode; name?: string | null };
  b: { entries: DeckCardEntry[]; format: DeckFormatMode; name?: string | null };
  options?: Partial<AnalyticsOptions>;
  includeSimulation?: boolean;
}): DeckComparisonReport {
  const reportA = analyzeDeckAnalytics({
    entries: params.a.entries,
    format: params.a.format,
    name: params.a.name ?? "Mazo A",
    options: params.options,
    includeSimulation: params.includeSimulation ?? true,
  });
  const reportB = analyzeDeckAnalytics({
    entries: params.b.entries,
    format: params.b.format,
    name: params.b.name ?? "Mazo B",
    options: params.options,
    includeSimulation: params.includeSimulation ?? true,
  });
  return compareDecks(reportA, reportB, params.a.entries, params.b.entries);
}
