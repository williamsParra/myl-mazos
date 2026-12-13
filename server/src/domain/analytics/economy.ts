/**
 * Economía de oro y curva (Mitos y Leyendas, Primer Bloque).
 *
 * Todo número es una probabilidad exacta (hipergeométrica) o el resultado de una
 * programación dinámica exacta sobre la biblioteca del mazo. No se usa Monte Carlo.
 *
 * Reglas modeladas:
 *  - El Oro Inicial (`card.isOroInicial`) se separa antes de barajar y empieza en juego.
 *  - Mano inicial de `handSize` cartas robadas de la biblioteca (N cartas, G oros).
 *  - En cada fase de vigilia se puede bajar como máximo 1 oro desde la mano.
 *  - El robo ocurre en la Fase Final; quien empieza (`onThePlay`) no roba el primer turno.
 */
import type { DeckCardEntry } from "../../types/domain.js";
import type {
  AnalyticsOptions,
  CostCurveRow,
  EconomyReport,
  GoldByTurnRow,
  OnCurveRow,
  OpeningHandGold,
} from "./types.js";
import {
  curveBucket,
  effectiveCost,
  isAlly,
  isGold,
  isTalisman,
  isTotem,
  isWeapon,
  libraryEntries,
  MAX_CURVE_BUCKET,
  oroInicialCopies,
  round,
  sumCopies,
  toCardRef,
  totalCopies,
} from "./cardPredicates.js";
import {
  cardsSeenAtTurn,
  hypergeomAtLeast,
  hypergeomAtMost,
  hypergeomExact,
  lnChoose,
} from "./probability.js";

/** Base de codificación de estados (g, ts, p) en una única clave entera. */
const DIM = 1024;

/**
 * Distribución exacta (DP) de oros jugados (`p`) tras la vigilia de cada turno.
 * El estado es (orosVistos g, orosJugados p); `cartasVistas` es determinista por
 * turno vía `cardsSeenAtTurn`, así que no se almacena. Devuelve un arreglo indexado
 * por turno (1..maxTurns) donde cada entrada mapea `p` → probabilidad.
 *
 * Nota: la recurrencia "si g > p entonces p = p + 1" con robo de a lo sumo 1 carta
 * por turno colapsa en `p = min(g, t)`, pero se implementa la DP explícita con el
 * estado (g, p) para reflejar fielmente el modelo descrito.
 */
function playedGoldByTurn(
  N: number,
  G: number,
  handSize: number,
  onThePlay: boolean,
  maxTurns: number,
): Array<Map<number, number>> {
  const out: Array<Map<number, number>> = [];
  // Estado inicial (turno 1): mano = handSize cartas, g ~ hipergeométrica, p = 0.
  let dist = new Map<number, number>();
  for (let g = 0; g <= Math.min(G, handSize); g++) {
    const pr = hypergeomExact(N, G, handSize, g);
    if (pr > 0) dist.set(g * DIM, pr);
  }

  for (let t = 1; t <= maxTurns; t++) {
    const c = cardsSeenAtTurn(t, handSize, onThePlay);

    // Vigilia: bajar 1 oro si hay oro disponible en mano (g > p).
    const played = new Map<number, number>();
    for (const [k, pr] of dist) {
      const g = Math.floor(k / DIM);
      const p = k % DIM;
      const np = g > p ? p + 1 : p;
      const nk = g * DIM + np;
      played.set(nk, (played.get(nk) ?? 0) + pr);
    }

    const pDist = new Map<number, number>();
    for (const [k, pr] of played) {
      const p = k % DIM;
      pDist.set(p, (pDist.get(p) ?? 0) + pr);
    }
    out[t] = pDist;

    if (t === maxTurns) break;

    // Fase Final: robar hasta alcanzar las cartas vistas del próximo turno (0 o 1 carta).
    const nextC = cardsSeenAtTurn(t + 1, handSize, onThePlay);
    const d = nextC - c;
    if (d <= 0) {
      dist = played;
      continue;
    }

    const next = new Map<number, number>();
    for (const [k, pr] of played) {
      const g = Math.floor(k / DIM);
      const p = k % DIM;
      const remaining = Math.max(0, N - c);
      const remainingGold = G - g;
      if (remaining <= 0) {
        next.set(k, (next.get(k) ?? 0) + pr);
        continue;
      }
      // Robo de 1 carta: oro con probabilidad (G - g)/(N - c).
      if (remainingGold > 0) {
        const nk = (g + 1) * DIM + p;
        next.set(nk, (next.get(nk) ?? 0) + pr * (remainingGold / remaining));
      }
      if (remaining - remainingGold > 0) {
        const nk = g * DIM + p;
        next.set(nk, (next.get(nk) ?? 0) + pr * ((remaining - remainingGold) / remaining));
      }
    }
    dist = next;
  }

  return out;
}

/** P(oro en juego >= cost) a partir de la distribución de oros jugados. */
function probGoldAtLeast(pDist: Map<number, number>, I: number, cost: number): number {
  const needP = Math.max(0, cost - I);
  let acc = 0;
  for (const [p, pr] of pDist) {
    if (p >= needP) acc += pr;
  }
  return acc;
}

/**
 * DP exacto extendido con tres categorías de carta (oro, copia objetivo, otra) y
 * estado visto/no-visto (se cuenta el número `ts` de copias objetivo vistas).
 * Devuelve P(oro en juego >= cost Y al menos 1 copia objetivo vista) en `targetTurn`.
 */
function castOnCurveWithCard(
  N: number,
  G: number,
  targetCopies: number,
  handSize: number,
  onThePlay: boolean,
  targetTurn: number,
  I: number,
  cost: number,
): number {
  const other = N - G - targetCopies;
  // Estado (g, ts): g = oros vistos, ts = copias objetivo vistas.
  // El oro en juego tras la vigilia del turno t es I + min(g, t).
  let dist = new Map<number, number>();
  const maxG = Math.min(G, handSize);
  for (let g = 0; g <= maxG; g++) {
    for (let ts = 0; ts <= Math.min(targetCopies, handSize - g); ts++) {
      const o = handSize - g - ts;
      if (o < 0 || o > other) continue;
      const pr = Math.exp(
        lnChoose(G, g) + lnChoose(targetCopies, ts) + lnChoose(other, o) - lnChoose(N, handSize),
      );
      if (pr > 0) dist.set(g * DIM + ts, pr);
    }
  }

  for (let t = 1; t <= targetTurn; t++) {
    if (t === targetTurn) {
      const needGold = Math.max(0, cost - I);
      let acc = 0;
      for (const [k, pr] of dist) {
        const g = Math.floor(k / DIM);
        const ts = k % DIM;
        if (ts >= 1 && Math.min(g, t) >= needGold) acc += pr;
      }
      return acc;
    }

    const c = cardsSeenAtTurn(t, handSize, onThePlay);
    const nextC = cardsSeenAtTurn(t + 1, handSize, onThePlay);
    const d = nextC - c;
    const next = new Map<number, number>();
    for (const [k, pr] of dist) {
      const g = Math.floor(k / DIM);
      const ts = k % DIM;
      if (d <= 0) {
        next.set(k, (next.get(k) ?? 0) + pr);
        continue;
      }
      const remaining = Math.max(0, N - c);
      if (remaining <= 0) {
        next.set(k, (next.get(k) ?? 0) + pr);
        continue;
      }
      const remGold = G - g;
      const remTarget = targetCopies - ts;
      const remOther = remaining - remGold - remTarget;
      if (remGold > 0) {
        const nk = (g + 1) * DIM + ts;
        next.set(nk, (next.get(nk) ?? 0) + pr * (remGold / remaining));
      }
      if (remTarget > 0) {
        const nk = g * DIM + (ts + 1);
        next.set(nk, (next.get(nk) ?? 0) + pr * (remTarget / remaining));
      }
      if (remOther > 0) {
        const nk = g * DIM + ts;
        next.set(nk, (next.get(nk) ?? 0) + pr * (remOther / remaining));
      }
    }
    dist = next;
  }

  return 0;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid] ?? 0;
  if (sorted.length % 2 === 1) return upper;
  return ((sorted[mid - 1] ?? 0) + upper) / 2;
}

export function buildEconomyReport(
  entries: DeckCardEntry[],
  options: AnalyticsOptions,
): EconomyReport {
  const handSize = options.handSize;
  const onThePlay = options.onThePlay;
  const maxTurns = options.maxTurns;

  const library = libraryEntries(entries);
  const N = totalCopies(library);
  const G = sumCopies(library, isGold);
  const I = oroInicialCopies(entries);

  const nonGold = library.filter((e) => !isGold(e.card));

  // ---------------------------------------------------------------------
  // Curva de coste y estadísticos de coste no-oro
  // ---------------------------------------------------------------------
  const buckets: Array<{ aliado: number; talisman: number; arma: number; totem: number }> = [];
  for (let i = 0; i <= MAX_CURVE_BUCKET; i++) {
    buckets.push({ aliado: 0, talisman: 0, arma: 0, totem: 0 });
  }
  const costs: number[] = [];
  let totalCostNonGold = 0;
  for (const e of nonGold) {
    const c = effectiveCost(e.card);
    const bucket = buckets[curveBucket(c)]!;
    if (isAlly(e.card)) bucket.aliado += e.quantity;
    else if (isTalisman(e.card)) bucket.talisman += e.quantity;
    else if (isWeapon(e.card)) bucket.arma += e.quantity;
    else if (isTotem(e.card)) bucket.totem += e.quantity;
    for (let i = 0; i < e.quantity; i++) costs.push(c);
    totalCostNonGold += c * e.quantity;
  }

  const costCurve: CostCurveRow[] = buckets.map((b, i) => ({
    cost: i,
    label: i === MAX_CURVE_BUCKET ? `${MAX_CURVE_BUCKET}+` : String(i),
    aliado: b.aliado,
    talisman: b.talisman,
    arma: b.arma,
    totem: b.totem,
    total: b.aliado + b.talisman + b.arma + b.totem,
  }));

  const nonGoldCopies = costs.length;
  const averageCostNonGold = nonGoldCopies > 0 ? totalCostNonGold / nonGoldCopies : 0;
  const medianCostNonGold = median(costs);

  // ---------------------------------------------------------------------
  // Mano inicial: distribución hipergeométrica exacta de oros
  // ---------------------------------------------------------------------
  const distribution: OpeningHandGold["distribution"] = [];
  const maxGInHand = Math.min(G, handSize);
  for (let g = 0; g <= maxGInHand; g++) {
    distribution.push({ gold: g, probability: round(hypergeomExact(N, G, handSize, g), 4) });
  }
  const pScrew = round(hypergeomAtMost(N, G, handSize, 1), 4);
  const pIdeal = round(
    hypergeomAtLeast(N, G, handSize, 2) - hypergeomAtLeast(N, G, handSize, 5),
    4,
  );
  const pFlood = round(hypergeomAtLeast(N, G, handSize, 5), 4);

  // ---------------------------------------------------------------------
  // Oro por turno (DP exacto)
  // ---------------------------------------------------------------------
  const playedByTurn = playedGoldByTurn(N, G, handSize, onThePlay, maxTurns);
  const goldByTurn: GoldByTurnRow[] = [];
  for (let t = 1; t <= maxTurns; t++) {
    const pDist = playedByTurn[t]!;
    const maxGoldIfPerfect = I + Math.min(t, G);
    let expected = 0;
    for (const [p, pr] of pDist) expected += (I + p) * pr;

    const pAtLeastGold: GoldByTurnRow["pAtLeastGold"] = [];
    for (let gold = 1; gold <= maxGoldIfPerfect; gold++) {
      const needP = Math.max(0, gold - I);
      let prob = 0;
      for (const [p, pr] of pDist) {
        if (p >= needP) prob += pr;
      }
      pAtLeastGold.push({ gold, probability: round(prob, 4) });
    }

    goldByTurn.push({
      turn: t,
      cardsSeen: cardsSeenAtTurn(t, handSize, onThePlay),
      maxGoldIfPerfect,
      expectedGoldInPlay: round(expected, 4),
      pAtLeastGold,
    });
  }

  // ---------------------------------------------------------------------
  // On curve (por carta no-oro)
  // ---------------------------------------------------------------------
  const onCurve: OnCurveRow[] = [];
  for (const e of nonGold) {
    const cost = effectiveCost(e.card);
    // Turno más temprano en que el oro alcanza el coste (coste <= oros iniciales → 1).
    // Se acota a maxTurns: más allá de la ventana modelada no hay distribución disponible.
    const earliestTurn = Math.min(maxTurns, Math.max(1, cost - I));
    const pOnCurve = probGoldAtLeast(playedByTurn[earliestTurn]!, I, cost);
    const plus2Turn = Math.min(earliestTurn + 2, maxTurns);
    const pOnCurvePlus2 = probGoldAtLeast(playedByTurn[plus2Turn]!, I, cost);
    const pCastOnCurveWithCard = castOnCurveWithCard(
      N,
      G,
      e.quantity,
      handSize,
      onThePlay,
      earliestTurn,
      I,
      cost,
    );
    onCurve.push({
      card: toCardRef(e),
      earliestTurn,
      pOnCurve: round(pOnCurve, 4),
      pOnCurvePlus2: round(pOnCurvePlus2, 4),
      pCastOnCurveWithCard: round(pCastOnCurveWithCard, 4),
    });
  }
  onCurve.sort((a, b) => {
    const ca = a.card.cost ?? 0;
    const cb = b.card.cost ?? 0;
    if (cb !== ca) return cb - ca;
    return a.card.name.localeCompare(b.card.name);
  });

  const highRiskCards = onCurve.filter((r) => r.pOnCurvePlus2 < 0.5).map((r) => r.card);

  return {
    goldCopiesInLibrary: G,
    goldRatio: N > 0 ? G / N : 0,
    averageCostNonGold,
    medianCostNonGold,
    totalCostNonGold,
    costCurve,
    openingHand: {
      distribution,
      pScrew,
      pIdeal,
      pFlood,
    },
    goldByTurn,
    onCurve,
    highRiskCards,
  };
}
