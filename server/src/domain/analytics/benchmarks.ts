/**
 * Umbrales de referencia matemáticos para Mitos y Leyendas (Primer Bloque, mazo de 50 cartas).
 * Todos los umbrales del checklist de balance y de los diagnósticos viven aquí como
 * fuente única de verdad.
 */

export interface RangeBenchmark {
  min?: number;
  max?: number;
  warnMin?: number;
  warnMax?: number;
}

export const PRIMER_BLOQUE_BENCHMARKS = {
  deckSize: 50,
  oroInicialRequired: 1,
  /** Total de oros (incluyendo el Oro Inicial) en mazo de 50 cartas. */
  totalGolds: { min: 14, max: 17, warnMin: 13, warnMax: 18 } as RangeBenchmark,
  /** Total de aliados en mazo de 50 cartas (en formatos raciales suele estar entre 16 y 26). */
  allyCount: { min: 16, max: 26, warnMin: 14, warnMax: 29 } as RangeBenchmark,
  /** Copias de removal real (destrucción + destierro + barajar/devolver). */
  removalCopies: { min: 8, max: 16, warnMin: 6, warnMax: 20 } as RangeBenchmark,
  /** Copias de ventaja de cartas (robo + tutores + recursión). */
  cardAdvantageCopies: { min: 6, warnMin: 4 } as RangeBenchmark,
  /** Coste medio de cartas no-oro. */
  averageCostNonGold: { min: 1.8, max: 3.1, warnMin: 1.5, warnMax: 3.5 } as RangeBenchmark,
  /** P(mano inicial ideal: 2 a 4 oros). */
  openingHandIdealPct: { min: 70, warnMin: 62 } as RangeBenchmark,
  /** P(aliado jugable en turno 2). */
  playableAllyTurn2Pct: { min: 75, warnMin: 65 } as RangeBenchmark,
  /** P(>= 3 oros en juego en turno 4). */
  gold3ByTurn4Pct: { min: 80, warnMin: 70 } as RangeBenchmark,
  /** P(on-curve + 2 turnos) mínima por carta antes de marcarla como de alto riesgo. */
  cardOnCurvePlus2Min: 0.5,
  /** Tasa de consistencia mínima en simulación goldfish (aliado T<=2 y >=3 oros T4). */
  simulationConsistencyPct: { min: 65, warnMin: 55 } as RangeBenchmark,
  /** Máximo % tolerable de gold screw en simulación (<3 oros en turno 4). */
  simulationGoldScrewMaxPct: { max: 20, warnMax: 28 } as RangeBenchmark,
} as const;
