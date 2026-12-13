/**
 * Diagnósticos basados en reglas de MyL y checklist matemático de balance.
 * Sin scores inventados: cada ítem expone el número real, el rango objetivo
 * (desde benchmarks.ts), la regla del juego y las cartas concretas involucradas.
 */
import type { DeckCardEntry } from "../../types/domain.js";
import { PRIMER_BLOQUE_BENCHMARKS, type RangeBenchmark } from "./benchmarks.js";
import { round, toCardRef } from "./cardPredicates.js";
import type {
  BalanceChecklistItem,
  BalanceSummary,
  ChecklistStatus,
  CombatReport,
  CompositionReport,
  DiagnosticItem,
  EconomyReport,
  SimulationReport,
} from "./types.js";

function evaluateRange(value: number, range: RangeBenchmark): ChecklistStatus {
  const inPassMin = range.min === undefined || value >= range.min;
  const inPassMax = range.max === undefined || value <= range.max;
  if (inPassMin && inPassMax) return "pass";

  const inWarnMin = range.warnMin === undefined || value >= range.warnMin;
  const inWarnMax = range.warnMax === undefined || value <= range.warnMax;
  if (inWarnMin && inWarnMax) return "warn";
  return "fail";
}

function formatRange(range: RangeBenchmark, unit: string): string {
  const u = unit ? ` ${unit}` : "";
  if (range.min !== undefined && range.max !== undefined) return `${range.min}–${range.max}${u}`;
  if (range.min !== undefined) return `≥ ${range.min}${u}`;
  if (range.max !== undefined) return `≤ ${range.max}${u}`;
  return "—";
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function buildDiagnosticsAndBalance(params: {
  entries: DeckCardEntry[];
  composition: CompositionReport;
  economy: EconomyReport;
  combat: CombatReport;
  simulation: SimulationReport | null;
}): { diagnostics: DiagnosticItem[]; balance: BalanceSummary } {
  const { entries, composition, economy, combat, simulation } = params;
  const B = PRIMER_BLOQUE_BENCHMARKS;
  const diagnostics: DiagnosticItem[] = [];
  const items: BalanceChecklistItem[] = [];

  const totalCards = composition.totalCards;
  const isComplete = totalCards === B.deckSize;

  // --- 1. Estructura básica ---
  if (!isComplete) {
    diagnostics.push({
      id: "deck-size-incomplete",
      severity: "critical",
      category: "estructura",
      title: `Mazo con ${totalCards} cartas (se requieren ${B.deckSize})`,
      detail:
        totalCards < B.deckSize
          ? `Faltan ${B.deckSize - totalCards} cartas para completar el Mazo Castillo. Las probabilidades están calculadas sobre ${composition.libraryCards} cartas en biblioteca.`
          : `Sobran ${totalCards - B.deckSize} cartas sobre el límite oficial de ${B.deckSize}.`,
      rule: "En Primer Bloque el Mazo Castillo debe tener exactamente 50 cartas.",
      metric: { value: totalCards, benchmark: `${B.deckSize}`, unit: "cartas" },
      cards: [],
    });
  }

  if (composition.gold.oroInicial === 0) {
    diagnostics.push({
      id: "missing-oro-inicial",
      severity: "critical",
      category: "estructura",
      title: "Sin Oro Inicial marcado",
      detail:
        "No hay ninguna carta marcada como Oro Inicial. En el análisis se asume 0 oros en mesa al iniciar el turno 1, lo que reduce drásticamente tu curva.",
      rule: "Antes de robar las 8 cartas iniciales, cada jugador separa 1 Oro Inicial en su zona de Oro Pagado.",
      metric: { value: 0, benchmark: "1", unit: "oro inicial" },
      cards: [],
    });
  } else if (composition.gold.oroInicial > 1) {
    diagnostics.push({
      id: "multiple-oro-inicial",
      severity: "warning",
      category: "estructura",
      title: `${composition.gold.oroInicial} cartas marcadas como Oro Inicial`,
      detail: "Solo 1 Oro puede separarse como Oro Inicial al comenzar la partida.",
      rule: "Solo se inicia con 1 Oro Inicial en mesa.",
      metric: { value: composition.gold.oroInicial, benchmark: "1", unit: "oros iniciales" },
      cards: [],
    });
  }

  // --- 2. Checklist de balance matemático ---
  // 2a. Total de oros
  const goldStatus = evaluateRange(composition.gold.total, B.totalGolds);
  items.push({
    id: "check-total-golds",
    label: "Base de Oros",
    value: composition.gold.total,
    unit: "oros",
    target: { min: B.totalGolds.min, max: B.totalGolds.max },
    status: goldStatus,
    explanation: `Incluye ${composition.gold.oroInicial} oro inicial y ${economy.goldCopiesInLibrary} en el mazo barajado.`,
  });

  if (goldStatus !== "pass") {
    diagnostics.push({
      id: "gold-count-out-of-range",
      severity: goldStatus === "fail" ? "critical" : "warning",
      category: "economia",
      title:
        composition.gold.total < (B.totalGolds.min ?? 14)
          ? `Pocos oros (${composition.gold.total})`
          : `Exceso de oros (${composition.gold.total})`,
      detail: `Con ${economy.goldCopiesInLibrary} oros en biblioteca, la probabilidad de mano inicial con ≤1 oro (screw) es ${round(economy.openingHand.pScrew * 100, 1)}% y con ≥5 oros (flood) es ${round(economy.openingHand.pFlood * 100, 1)}%.`,
      rule: "En Primer Bloque (50 cartas, mano de 8), 14–17 oros maximizan la probabilidad de bajar 1 oro por turno sin inundar la mano.",
      metric: { value: composition.gold.total, benchmark: formatRange(B.totalGolds, "oros"), unit: "oros" },
      cards: [],
    });
  }

  // 2b. Mano inicial ideal (2..4 oros)
  const idealPct = round(economy.openingHand.pIdeal * 100, 1);
  const idealStatus = evaluateRange(idealPct, B.openingHandIdealPct);
  items.push({
    id: "check-opening-hand-ideal",
    label: "Mano inicial ideal (2–4 oros)",
    value: idealPct,
    unit: "%",
    target: { min: B.openingHandIdealPct.min },
    status: idealStatus,
    explanation: `Screw (≤1 oro): ${round(economy.openingHand.pScrew * 100, 1)}% · Flood (≥5 oros): ${round(economy.openingHand.pFlood * 100, 1)}%.`,
  });

  // 2c. P(>= 3 oros en turno 4)
  const turn4Gold = economy.goldByTurn[3];
  const pGold3T4 = round(
    ((turn4Gold?.pAtLeastGold.find((g) => g.gold === 3)?.probability) ?? 0) * 100,
    1,
  );
  const gold3T4Status = evaluateRange(pGold3T4, B.gold3ByTurn4Pct);
  items.push({
    id: "check-gold-turn-4",
    label: "≥3 oros disponibles en turno 4",
    value: pGold3T4,
    unit: "%",
    target: { min: B.gold3ByTurn4Pct.min },
    status: gold3T4Status,
    explanation: `Oro esperado en turno 4: ${turn4Gold?.expectedGoldInPlay ?? 0} oros.`,
  });

  // 2d. Coste medio no-oro
  const avgCostStatus = evaluateRange(economy.averageCostNonGold, B.averageCostNonGold);
  items.push({
    id: "check-average-cost",
    label: "Coste medio (no-oro)",
    value: economy.averageCostNonGold,
    unit: "oro",
    target: { min: B.averageCostNonGold.min, max: B.averageCostNonGold.max },
    status: avgCostStatus,
    explanation: `Mediana de coste: ${economy.medianCostNonGold}. Cartas de alto riesgo en curva: ${economy.highRiskCards.length}.`,
  });

  // 2e. Cantidad de aliados
  const allyStatus = evaluateRange(combat.allyCopies, B.allyCount);
  items.push({
    id: "check-ally-count",
    label: "Masa crítica de Aliados",
    value: combat.allyCopies,
    unit: "aliados",
    target: { min: B.allyCount.min, max: B.allyCount.max },
    status: allyStatus,
    explanation: `Fuerza media ${combat.averageStrength} · Eficiencia ${combat.strengthPerGold} fuerza/oro.`,
  });

  // 2f. P(aliado jugable en turno 2)
  const pAllyT2 = round(((combat.pPlayableAllyByTurn[1]?.probability) ?? 0) * 100, 1);
  const allyT2Status = evaluateRange(pAllyT2, B.playableAllyTurn2Pct);
  items.push({
    id: "check-ally-turn-2",
    label: "Aliado jugable en turno 2",
    value: pAllyT2,
    unit: "%",
    target: { min: B.playableAllyTurn2Pct.min },
    status: allyT2Status,
    explanation: `Llevas ${combat.cheapAllies.copies} aliados de coste ≤2 (${round(combat.cheapAllies.pInOpeningHand * 100, 1)}% en mano inicial).`,
  });

  if (allyT2Status !== "pass") {
    diagnostics.push({
      id: "slow-early-board",
      severity: allyT2Status === "fail" ? "warning" : "info",
      category: "combate",
      title: `Baja probabilidad de bajar aliado en turno 2 (${pAllyT2}%)`,
      detail: `Solo llevas ${combat.cheapAllies.copies} copias de aliados con coste ≤2. Frente a mazos rápidos puedes ceder daño al castillo antes de estabilizar.`,
      rule: "Con 1 oro inicial + 1 oro en turno 1–2, los aliados de coste ≤2 son clave para tener presencia temprana.",
      metric: { value: pAllyT2, benchmark: formatRange(B.playableAllyTurn2Pct, "%"), unit: "%" },
      cards: combat.cheapAllies.cards,
    });
  }

  // 2g. Removal real
  const removalStatus = evaluateRange(composition.totalRemovalCopies, B.removalCopies);
  items.push({
    id: "check-removal",
    label: "Removal real al oponente",
    value: composition.totalRemovalCopies,
    unit: "copias",
    target: { min: B.removalCopies.min, max: B.removalCopies.max },
    status: removalStatus,
    explanation: `Destrucción: ${composition.interaction.destroy_opponent.copies} · Destierro: ${composition.interaction.exile_opponent.copies} · Barajar/Devolver: ${composition.interaction.shuffle_or_bounce_opponent.copies}.`,
  });

  if (removalStatus !== "pass") {
    diagnostics.push({
      id: "removal-balance",
      severity: removalStatus === "fail" ? "warning" : "info",
      category: "interaccion",
      title:
        composition.totalRemovalCopies < (B.removalCopies.min ?? 8)
          ? `Poco removal real (${composition.totalRemovalCopies} copias)`
          : `Muy alta densidad de removal (${composition.totalRemovalCopies} copias)`,
      detail:
        composition.totalRemovalCopies < (B.removalCopies.min ?? 8)
          ? "Puedes quedar sin respuestas ante amenazas imbloqueables o motores rivales."
          : "Una proporción muy alta de removal puede reducir tu presión ofensiva.",
      rule: "Un rango de 8–16 respuestas de removal (sin doble conteo) equilibra defensa y presión.",
      metric: {
        value: composition.totalRemovalCopies,
        benchmark: formatRange(B.removalCopies, "copias"),
        unit: "copias",
      },
      cards: [
        ...composition.interaction.destroy_opponent.cards,
        ...composition.interaction.exile_opponent.cards,
        ...composition.interaction.shuffle_or_bounce_opponent.cards,
      ].filter((c, i, arr) => arr.findIndex((x) => x.cardId === c.cardId) === i),
    });
  }

  // 2h. Ventaja de cartas (robo + tutor + recursión)
  const advCardIds = new Set<number>();
  let cardAdvantageCopies = 0;
  for (const metric of [
    composition.advantage.draw,
    composition.advantage.tutor,
    composition.advantage.graveyard_recursion,
  ]) {
    for (const c of metric.cards) {
      if (!advCardIds.has(c.cardId)) {
        advCardIds.add(c.cardId);
        cardAdvantageCopies += c.quantity;
      }
    }
  }
  const advStatus = evaluateRange(cardAdvantageCopies, B.cardAdvantageCopies);
  items.push({
    id: "check-card-advantage",
    label: "Ventaja de cartas (robo/tutor/recursión)",
    value: cardAdvantageCopies,
    unit: "copias",
    target: { min: B.cardAdvantageCopies.min },
    status: advStatus,
    explanation: `Robo: ${composition.advantage.draw.copies} · Tutores: ${composition.advantage.tutor.copies} · Recursión: ${composition.advantage.graveyard_recursion.copies}.`,
  });

  // 2i. Consistencia en simulación (si corrió)
  if (simulation) {
    const consPct = round(simulation.consistencyRate * 100, 1);
    const consStatus = evaluateRange(consPct, B.simulationConsistencyPct);
    items.push({
      id: "check-sim-consistency",
      label: "Consistencia en simulación (T2 aliado + T4 ≥3 oros)",
      value: consPct,
      unit: "%",
      target: { min: B.simulationConsistencyPct.min },
      status: consStatus,
      explanation: `Gold screw: ${round(simulation.goldScrewRate * 100, 1)}% · Mulligan: ${round(simulation.mulliganRate * 100, 1)}% (${simulation.games} partidas).`,
    });

    const screwPct = round(simulation.goldScrewRate * 100, 1);
    const screwStatus = evaluateRange(screwPct, B.simulationGoldScrewMaxPct);
    items.push({
      id: "check-sim-screw",
      label: "Riesgo de falta de oro (screw T4)",
      value: screwPct,
      unit: "%",
      target: { max: B.simulationGoldScrewMaxPct.max },
      status: screwStatus,
      explanation: `Partidas con <3 oros en juego en el turno 4 tras política de mulligan.`,
    });
  }

  // --- 3. Diagnósticos específicos basados en cartas y reglas ---

  // 3a. Oros con habilidad muerta (p. ej. Herrero sin armas)
  if (composition.gold.deadAbilityGolds.length > 0) {
    const deadCopies = composition.gold.deadAbilityGolds.reduce((s, c) => s + c.quantity, 0);
    diagnostics.push({
      id: "dead-ability-golds",
      severity: "critical",
      category: "cartas",
      title: `${deadCopies} oro(s) con habilidad sin soporte en el mazo`,
      detail: `Cartas como ${composition.gold.deadAbilityGolds.map((c) => `${c.quantity}× ${c.name}`).join(", ")} generan oro específico para tipos de carta que no existen en tu lista.`,
      rule: "Un oro con restricción sin objetivos en el mazo funciona como oro básico con riesgo adicional (p. ej. destruirse si pierde habilidad).",
      metric: { value: deadCopies, benchmark: "0", unit: "copias" },
      cards: composition.gold.deadAbilityGolds,
    });
  }

  // 3b. Cartas de alto riesgo en curva (pOnCurvePlus2 < 50%)
  if (economy.highRiskCards.length > 0) {
    const worst = economy.onCurve.filter((r) => r.pOnCurvePlus2 < B.cardOnCurvePlus2Min);
    const totalCopiesAtRisk = worst.reduce((s, r) => s + r.card.quantity, 0);
    const sample = worst
      .slice(0, 3)
      .map(
        (r) =>
          `${r.card.quantity}× ${r.card.name} (coste ${r.card.cost ?? 0}: ${round(r.pOnCurve * 100, 1)}% en T${r.earliestTurn}, ${round(r.pOnCurvePlus2 * 100, 1)}% en T${r.earliestTurn + 2})`,
      )
      .join("; ");

    diagnostics.push({
      id: "high-risk-curve-cards",
      severity: totalCopiesAtRisk >= 4 ? "warning" : "info",
      category: "economia",
      title: `${totalCopiesAtRisk} copias con baja probabilidad de jugarse a tiempo`,
      detail: `${sample}. Estas cartas tienden a quedar muertas en la mano durante los primeros turnos si no cuentas con aceleración de oro confiable.`,
      rule: "Al poder bajar máximo 1 oro por turno, cartas de coste 6–7 exigen robar 5–6 oros adicionales antes del turno 5–6.",
      metric: { value: totalCopiesAtRisk, benchmark: "≤ 3", unit: "copias" },
      cards: economy.highRiskCards,
    });
  }

  // 3c. Múltiples copias de cartas "sólo puedes tener un X en juego"
  const onlyOneInPlayMulti = entries
    .filter(
      (e) =>
        e.quantity > 1 &&
        /solo puedes tener un/.test(normalizeText(e.card.ability)),
    )
    .map(toCardRef);

  if (onlyOneInPlayMulti.length > 0) {
    diagnostics.push({
      id: "redundant-only-one-in-play",
      severity: "info",
      category: "cartas",
      title: "Copias múltiples de cartas limitadas a 1 en mesa",
      detail: `${onlyOneInPlayMulti.map((c) => `${c.quantity}× ${c.name}`).join(", ")} solo permiten 1 copia simultánea en juego. Robar una segunda copia mientras la primera sigue en mesa genera una carta muerta en mano.`,
      rule: "Regla impresa: 'Sólo puedes tener un [nombre] en juego'.",
      cards: onlyOneInPlayMulti,
    });
  }

  // 3d. Anulaciones / respuestas en Guerra de Talismanes
  if (composition.interaction.negate_talisman.copies === 0) {
    diagnostics.push({
      id: "no-negate-talisman",
      severity: "warning",
      category: "interaccion",
      title: "Sin anulaciones de talismán",
      detail:
        "Tu mazo no incluye ninguna carta para anular talismanes oponentes (como Fe sin Límites). Quedas expuesto a limpiezas de mesa o trucos en Guerra de Talismanes.",
      rule: "Las anulaciones protegen tus jugadas clave y frenan talismanes decisivos del rival.",
      metric: { value: 0, benchmark: "≥ 1–3", unit: "copias" },
      cards: [],
    });
  } else if (composition.interaction.negate_talisman.copies <= 1) {
    diagnostics.push({
      id: "low-negate-talisman",
      severity: "info",
      category: "interaccion",
      title: `Solo 1 anulación de talismán (${round(composition.interaction.negate_talisman.pInOpeningHand * 100, 1)}% en mano inicial)`,
      detail: "Con 1 sola copia la probabilidad de verla en mano inicial es baja; evalúa si tu estrategia necesita 2–3 copias.",
      rule: "Con 1 copia en 49 cartas, P(verla en mano de 8) = 16.3%.",
      metric: {
        value: composition.interaction.negate_talisman.copies,
        benchmark: "2–3",
        unit: "copias",
      },
      cards: composition.interaction.negate_talisman.cards,
    });
  }

  // 3e. Punto fuerte: velocidad ofensiva si hay buena densidad de haste/evasión
  if (combat.hasteAllies.copies >= 8) {
    diagnostics.push({
      id: "strong-haste-pressure",
      severity: "good",
      category: "combate",
      title: `Alta presión inmediata (${combat.hasteAllies.copies} aliados con ataque inmediato)`,
      detail: `${round(combat.hasteAllies.pInOpeningHand * 100, 1)}% de probabilidad de abrir con al menos un atacante inmediato en la mano de 8.`,
      rule: "Los aliados que atacan al entrar reducen la ventana de respuesta del oponente y aceleran el reloj sobre el Castillo rival.",
      metric: { value: combat.hasteAllies.copies, benchmark: "≥ 8", unit: "copias" },
      cards: combat.hasteAllies.cards,
    });
  }

  const passed = items.filter((i) => i.status === "pass").length;
  const warned = items.filter((i) => i.status === "warn").length;
  const failed = items.filter((i) => i.status === "fail").length;

  return {
    diagnostics,
    balance: { passed, warned, failed, items },
  };
}
