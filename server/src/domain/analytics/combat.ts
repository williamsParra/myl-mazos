/**
 * Métricas de combate (aliados, fuerza, eficiencia fuerza/oro, evasión, ataque inmediato
 * y probabilidad de tener al menos un aliado jugable por turno).
 */
import type { DeckCardEntry } from "../../types/domain.js";
import { classifyCard } from "./abilityClassifier.js";
import {
  effectiveCost,
  isAlly,
  isOroInicial,
  isWeapon,
  libraryEntries,
  oroInicialCopies,
  round,
  toCardRef,
  totalCopies,
} from "./cardPredicates.js";
import { cardsSeenAtTurn, hypergeomAtLeast } from "./probability.js";
import type {
  AnalyticsOptions,
  CombatReport,
  EconomyReport,
  MetricCount,
  ProbabilityPoint,
} from "./types.js";

const MAX_STRENGTH_BUCKET = 6;

function makeAllyMetric(
  key: string,
  label: string,
  description: string,
  matched: DeckCardEntry[],
  totalDeckCards: number,
  librarySize: number,
  handSize: number,
): MetricCount {
  const copies = matched.reduce((acc, e) => acc + e.quantity, 0);
  const pctOfDeck = totalDeckCards > 0 ? round((copies / totalDeckCards) * 100, 1) : 0;
  const pInOpeningHand =
    librarySize > 0 && copies > 0 ? round(hypergeomAtLeast(librarySize, copies, handSize, 1), 4) : 0;
  return {
    key,
    label,
    description,
    copies,
    uniqueCards: matched.length,
    pctOfDeck,
    pInOpeningHand,
    cards: matched.map(toCardRef).sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name)),
  };
}

function median(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? 0;
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

export function buildCombatReport(
  entries: DeckCardEntry[],
  options: AnalyticsOptions,
  economy: EconomyReport,
): CombatReport {
  const totalDeckCards = totalCopies(entries);
  const libEntries = libraryEntries(entries);
  const librarySize = totalCopies(libEntries);
  const handSize = options.handSize;

  const allyEntries = entries.filter((e) => isAlly(e.card));
  const weaponEntries = entries.filter((e) => isWeapon(e.card));

  const strengths: number[] = [];
  let totalStrength = 0;
  let ratioSum = 0;
  const bucketCounts = new Array<number>(MAX_STRENGTH_BUCKET + 1).fill(0);

  const hasteEntries: DeckCardEntry[] = [];
  const unblockableEntries: DeckCardEntry[] = [];
  const cheapEntries: DeckCardEntry[] = [];

  for (const entry of allyEntries) {
    const str = typeof entry.card.damage === "number" && entry.card.damage > 0 ? entry.card.damage : 0;
    const cost = effectiveCost(entry.card);
    const ratio = str / Math.max(cost, 1);
    const bucket = Math.min(Math.max(0, Math.floor(str)), MAX_STRENGTH_BUCKET);

    for (let i = 0; i < entry.quantity; i++) {
      strengths.push(str);
    }
    totalStrength += str * entry.quantity;
    ratioSum += ratio * entry.quantity;
    bucketCounts[bucket] = (bucketCounts[bucket] ?? 0) + entry.quantity;

    const cls = classifyCard(entry.card);
    if (cls.keys.includes("haste")) hasteEntries.push(entry);
    if (cls.keys.includes("unblockable")) unblockableEntries.push(entry);
    if (cost <= 2) cheapEntries.push(entry);
  }

  strengths.sort((a, b) => a - b);
  const allyCopies = strengths.length;
  const averageStrength = allyCopies > 0 ? round(totalStrength / allyCopies, 2) : 0;
  const medianStrength = round(median(strengths), 2);
  const strengthPerGold = allyCopies > 0 ? round(ratioSum / allyCopies, 2) : 0;

  const strengthDistribution = bucketCounts.map((copies, strength) => ({
    strength,
    label: strength === MAX_STRENGTH_BUCKET ? `${MAX_STRENGTH_BUCKET}+` : String(strength),
    copies,
  }));

  // Probabilidad de tener al menos un aliado jugable en el turno T:
  // aproximación exacta por partición del oro disponible en turno T usando
  // la distribución exacta de oro en juego (economy.goldByTurn) y los aliados con coste <= g.
  const initialGold = oroInicialCopies(entries);
  const pPlayableAllyByTurn: ProbabilityPoint[] = [];

  for (let turn = 1; turn <= options.maxTurns; turn++) {
    const cardsSeen = Math.min(librarySize, cardsSeenAtTurn(turn, handSize, options.onThePlay));
    const goldRow = economy.goldByTurn[turn - 1];
    if (!goldRow || librarySize === 0 || allyCopies === 0) {
      pPlayableAllyByTurn.push({ turn, cardsSeen, probability: 0 });
      continue;
    }

    // Reconstruimos P(oro exacto = g) desde pAtLeastGold
    const pAtLeastMap = new Map<number, number>(
      goldRow.pAtLeastGold.map((item) => [item.gold, item.probability]),
    );
    const maxG = goldRow.maxGoldIfPerfect;
    let pPlayable = 0;

    for (let g = Math.max(0, initialGold); g <= maxG; g++) {
      const pGeG = g === 0 ? 1 : (pAtLeastMap.get(g) ?? 0);
      const pGeNext = pAtLeastMap.get(g + 1) ?? 0;
      const pExactG = Math.max(0, pGeG - pGeNext);
      if (pExactG <= 0) continue;

      const playableCopies = allyEntries
        .filter((e) => !isOroInicial(e.card) && effectiveCost(e.card) <= g)
        .reduce((acc, e) => acc + e.quantity, 0);

      if (playableCopies > 0) {
        pPlayable += pExactG * hypergeomAtLeast(librarySize, playableCopies, cardsSeen, 1);
      }
    }

    pPlayableAllyByTurn.push({
      turn,
      cardsSeen,
      probability: round(Math.min(1, Math.max(0, pPlayable)), 4),
    });
  }

  return {
    allyCopies,
    averageStrength,
    medianStrength,
    totalStrength,
    strengthPerGold,
    strengthDistribution,
    hasteAllies: makeAllyMetric(
      "haste_allies",
      "Aliados con ataque inmediato",
      "Aliados que presionan el castillo rival el mismo turno en que entran en juego.",
      hasteEntries,
      totalDeckCards,
      librarySize,
      handSize,
    ),
    unblockableAllies: makeAllyMetric(
      "unblockable_allies",
      "Aliados imbloqueables",
      "Aliados que evaden bloqueadores para asegurar daño directo al castillo.",
      unblockableEntries,
      totalDeckCards,
      librarySize,
      handSize,
    ),
    cheapAllies: makeAllyMetric(
      "cheap_allies",
      "Aliados tempranos (coste ≤ 2)",
      "Aliados jugables en turnos 1-2 para establecer presión o defensa temprana.",
      cheapEntries,
      totalDeckCards,
      librarySize,
      handSize,
    ),
    weapons: makeAllyMetric(
      "weapons",
      "Armas",
      "Armas equipables a aliados.",
      weaponEntries,
      totalDeckCards,
      librarySize,
      handSize,
    ),
    pPlayableAllyByTurn,
  };
}
