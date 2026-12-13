/**
 * Comparador A/B entre dos reportes de analítica de mazos.
 * Calcula el diff exacto de cartas y los deltas (B - A) en las métricas clave.
 */
import type { DeckCardEntry } from "../../types/domain.js";
import { round, toCardRef } from "./cardPredicates.js";
import type {
  BetterWhen,
  CardListDiff,
  ComparisonDelta,
  DeckAnalyticsReport,
  DeckComparisonReport,
  DiagnosticCategory,
} from "./types.js";

function computeCardDiff(entriesA: DeckCardEntry[], entriesB: DeckCardEntry[]): CardListDiff {
  const mapA = new Map(entriesA.map((e) => [e.card.id, e]));
  const mapB = new Map(entriesB.map((e) => [e.card.id, e]));

  const onlyInA = entriesA
    .filter((e) => !mapB.has(e.card.id))
    .map(toCardRef)
    .sort((x, y) => y.quantity - x.quantity || x.name.localeCompare(y.name));

  const onlyInB = entriesB
    .filter((e) => !mapA.has(e.card.id))
    .map(toCardRef)
    .sort((x, y) => y.quantity - x.quantity || x.name.localeCompare(y.name));

  const quantityChanged: CardListDiff["quantityChanged"] = [];
  for (const [id, entryA] of mapA) {
    const entryB = mapB.get(id);
    if (entryB && entryA.quantity !== entryB.quantity) {
      quantityChanged.push({
        card: toCardRef(entryB),
        quantityA: entryA.quantity,
        quantityB: entryB.quantity,
      });
    }
  }
  quantityChanged.sort((x, y) => x.card.name.localeCompare(y.card.name));

  return { onlyInA, onlyInB, quantityChanged };
}

function makeDelta(
  key: string,
  label: string,
  group: DiagnosticCategory,
  unit: string,
  a: number,
  b: number,
  betterWhen: BetterWhen,
  decimals = 1,
): ComparisonDelta {
  const ra = round(a, decimals);
  const rb = round(b, decimals);
  return {
    key,
    label,
    group,
    unit,
    a: ra,
    b: rb,
    delta: round(rb - ra, decimals),
    betterWhen,
  };
}

export function compareDecks(
  a: DeckAnalyticsReport,
  b: DeckAnalyticsReport,
  entriesA: DeckCardEntry[],
  entriesB: DeckCardEntry[],
): DeckComparisonReport {
  const cardDiff = computeCardDiff(entriesA, entriesB);

  const pGold3T4A = (a.economy.goldByTurn[3]?.pAtLeastGold.find((g) => g.gold === 3)?.probability ?? 0) * 100;
  const pGold3T4B = (b.economy.goldByTurn[3]?.pAtLeastGold.find((g) => g.gold === 3)?.probability ?? 0) * 100;
  const pAllyT2A = (a.combat.pPlayableAllyByTurn[1]?.probability ?? 0) * 100;
  const pAllyT2B = (b.combat.pPlayableAllyByTurn[1]?.probability ?? 0) * 100;

  const deltas: ComparisonDelta[] = [
    makeDelta("total_golds", "Total de Oros", "economia", "oros", a.composition.gold.total, b.composition.gold.total, "neutral", 0),
    makeDelta("avg_cost", "Coste medio (no-oro)", "economia", "oro", a.economy.averageCostNonGold, b.economy.averageCostNonGold, "lower", 2),
    makeDelta("p_opening_ideal", "Mano inicial ideal (2–4 oros)", "economia", "%", a.economy.openingHand.pIdeal * 100, b.economy.openingHand.pIdeal * 100, "higher", 1),
    makeDelta("p_opening_screw", "Riesgo screw mano inicial (≤1 oro)", "economia", "%", a.economy.openingHand.pScrew * 100, b.economy.openingHand.pScrew * 100, "lower", 1),
    makeDelta("p_gold3_t4", "≥3 oros disponibles en turno 4", "economia", "%", pGold3T4A, pGold3T4B, "higher", 1),
    makeDelta("high_risk_cards", "Cartas de alto riesgo en curva", "economia", "cartas", a.economy.highRiskCards.length, b.economy.highRiskCards.length, "lower", 0),

    makeDelta("ally_copies", "Cantidad de Aliados", "combate", "aliados", a.combat.allyCopies, b.combat.allyCopies, "neutral", 0),
    makeDelta("avg_strength", "Fuerza media de Aliados", "combate", "fuerza", a.combat.averageStrength, b.combat.averageStrength, "higher", 2),
    makeDelta("strength_per_gold", "Eficiencia Fuerza/Oro", "combate", "f/oro", a.combat.strengthPerGold, b.combat.strengthPerGold, "higher", 2),
    makeDelta("p_ally_t2", "Aliado jugable en turno 2", "combate", "%", pAllyT2A, pAllyT2B, "higher", 1),
    makeDelta("haste_allies", "Aliados con ataque inmediato", "combate", "copias", a.combat.hasteAllies.copies, b.combat.hasteAllies.copies, "higher", 0),

    makeDelta("total_removal", "Removal real total", "interaccion", "copias", a.composition.totalRemovalCopies, b.composition.totalRemovalCopies, "neutral", 0),
    makeDelta("destroy_copies", "Destrucción oponente", "interaccion", "copias", a.composition.interaction.destroy_opponent.copies, b.composition.interaction.destroy_opponent.copies, "neutral", 0),
    makeDelta("exile_copies", "Destierro oponente", "interaccion", "copias", a.composition.interaction.exile_opponent.copies, b.composition.interaction.exile_opponent.copies, "neutral", 0),
    makeDelta("negate_copies", "Anulaciones de talismán", "interaccion", "copias", a.composition.interaction.negate_talisman.copies, b.composition.interaction.negate_talisman.copies, "higher", 0),
    makeDelta("draw_copies", "Cartas de robo", "interaccion", "copias", a.composition.advantage.draw.copies, b.composition.advantage.draw.copies, "higher", 0),
    makeDelta("response_share", "Interacción en respuesta", "interaccion", "%", a.composition.responseShare * 100, b.composition.responseShare * 100, "higher", 1),

    makeDelta("balance_passed", "Checklist balance aprobado", "estructura", "ítems", a.balance.passed, b.balance.passed, "higher", 0),
  ];

  if (a.simulation && b.simulation) {
    const dmgT5A = a.simulation.cumulativeDamageByTurn[4]?.stats.mean ?? 0;
    const dmgT5B = b.simulation.cumulativeDamageByTurn[4]?.stats.mean ?? 0;
    const dmgT7A = a.simulation.cumulativeDamageByTurn[6]?.stats.mean ?? 0;
    const dmgT7B = b.simulation.cumulativeDamageByTurn[6]?.stats.mean ?? 0;

    deltas.push(
      makeDelta("sim_dmg_t5", "Daño medio acumulado T5 (goldfish)", "consistencia", "daño", dmgT5A, dmgT5B, "higher", 1),
      makeDelta("sim_dmg_t7", "Daño medio acumulado T7 (goldfish)", "consistencia", "daño", dmgT7A, dmgT7B, "higher", 1),
      makeDelta("sim_consistency", "Consistencia simulación", "consistencia", "%", a.simulation.consistencyRate * 100, b.simulation.consistencyRate * 100, "higher", 1),
      makeDelta("sim_screw", "Gold screw en simulación", "consistencia", "%", a.simulation.goldScrewRate * 100, b.simulation.goldScrewRate * 100, "lower", 1),
    );
  }

  return { a, b, cardDiff, deltas };
}
