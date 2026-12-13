/**
 * Simulador goldfish Monte Carlo (sin oponente) para mazos de Mitos y Leyendas.
 *
 * Modela una partida determinista (mulberry32 + seed) en la que el mazo juega
 * solo contra un castillo pasivo: se miden daño acumulado, oro sin gastar,
 * cartas muertas en mano y tasa de victoria, entre otras métricas. No hay
 * bloqueadores ni interacción del rival; cada simplificación queda documentada
 * en `assumptions` (en español).
 */
import type { CardDTO, DeckCardEntry } from "../../types/domain.js";
import {
  effectiveCost,
  isAlly,
  isGold,
  isOroInicial,
  isTalisman,
  isWeapon,
  round,
  toCardRef,
} from "./cardPredicates.js";
import { cardsSeenAtTurn } from "./probability.js";
import type {
  AnalyticsOptions,
  CardPlayRate,
  DistributionStats,
  ProbabilityPoint,
  SimulationReport,
  TurnSeriesRow,
} from "./types.js";

// ---------------------------------------------------------------------------
// RNG determinista
// ---------------------------------------------------------------------------

/** mulberry32: RNG determinista de 32 bits a partir de una semilla. */
export function createRng(seed: number): () => number {
  let a = seed | 0;
  return function mulberry32(): number {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Rasgos de carta derivados del texto de habilidad
// ---------------------------------------------------------------------------

export interface SimCardTraits {
  haste: boolean;
  unblockable: boolean;
  drawOnEnter: number;
  weaponBonus: number;
  diesEndOfTurn: boolean;
}

/** Normaliza el texto: minúsculas y sin tildes (NFD → quita marcas). */
function normalize(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

const HASTE_RE =
  /puede atacar (el turno que|cuando) entra en juego|debe atacar cuando entra en juego/;
const UNBLOCKABLE_RE = /imbloqueable/;
const UNBLOCKABLE_GRANT_RE = /para que un aliado sea imbloqueable/;
const DIES_END_TURN_RE = /al final de este turno, destierralo|al finalizar el turno, destruyelo/;
const DRAW_ON_ENTER_RE = /cuando .*?\bentra en juego\b, puedes robar (una|\d+) cartas?/;
const DRAW_CHOOSE_RE = /elegir entre robar (\d+) cartas?/;
const DRAW_ALLY_RE = /roba(?:r)? (\d+) cartas?/;

function parseDrawAmount(token: string | undefined): number {
  if (token === undefined) return 0;
  if (token === "una") return 1;
  const n = Number.parseInt(token, 10);
  return Number.isFinite(n) ? n : 0;
}

function computeDrawOnEnter(norm: string, ally: boolean): number {
  const choose = DRAW_CHOOSE_RE.exec(norm);
  if (choose) return parseDrawAmount(choose[1]);
  const onEnter = DRAW_ON_ENTER_RE.exec(norm);
  if (onEnter) return parseDrawAmount(onEnter[1]);
  if (ally && norm.includes("entra en juego")) {
    const allyDraw = DRAW_ALLY_RE.exec(norm);
    if (allyDraw) return parseDrawAmount(allyDraw[1]);
  }
  return 0;
}

/**
 * Rasgos de simulación derivados de la carta. `weaponBonus` solo aplica a armas
 * (card.damage ?? 0); el resto de rasgos se infieren por regex sobre el texto
 * de habilidad normalizado (sin tildes, minúsculas).
 */
export function deriveSimTraits(card: CardDTO): SimCardTraits {
  const norm = normalize(card.ability);
  const ally = isAlly(card);
  const weapon = isWeapon(card);

  return {
    haste: HASTE_RE.test(norm),
    unblockable: UNBLOCKABLE_RE.test(norm) && !UNBLOCKABLE_GRANT_RE.test(norm),
    drawOnEnter: computeDrawOnEnter(norm, ally),
    weaponBonus: weapon ? (card.damage ?? 0) : 0,
    diesEndOfTurn: DIES_END_TURN_RE.test(norm),
  };
}

/** Talismán que solo roba cartas ("Roba N cartas." sin otro efecto). */
function drawOnlyTalismanInfo(card: CardDTO): { drawOnly: boolean; amount: number } {
  if (!isTalisman(card)) return { drawOnly: false, amount: 0 };
  const m = /^robar? (\d+) cartas?\.?$/.exec(normalize(card.ability));
  if (!m) return { drawOnly: false, amount: 0 };
  const amount = Number.parseInt(m[1] ?? "0", 10);
  return { drawOnly: Number.isFinite(amount) && amount > 0, amount };
}

// ---------------------------------------------------------------------------
// Estadísticas de distribuciones
// ---------------------------------------------------------------------------

function percentile(sorted: number[], q: number): number {
  const n = sorted.length;
  if (n === 0) return 0;
  if (n === 1) return sorted[0] ?? 0;
  const idx = (q / 100) * (n - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo] ?? 0;
  const loV = sorted[lo] ?? 0;
  const hiV = sorted[hi] ?? 0;
  return loV + (hiV - loV) * (idx - lo);
}

function distributionStats(values: number[]): DistributionStats {
  const sorted = values.slice().sort((a, b) => a - b);
  let sum = 0;
  for (const v of sorted) sum += v;
  const mean = sorted.length > 0 ? sum / sorted.length : 0;
  return {
    mean: round(mean),
    p10: round(percentile(sorted, 10)),
    p25: round(percentile(sorted, 25)),
    p50: round(percentile(sorted, 50)),
    p75: round(percentile(sorted, 75)),
    p90: round(percentile(sorted, 90)),
  };
}

// ---------------------------------------------------------------------------
// Simulación
// ---------------------------------------------------------------------------

const ASSUMPTIONS: string[] = [
  "Los Oros Iniciales se separan antes de barajar y empiezan en juego; el resto se baraja con Fisher-Yates determinista (mulberry32).",
  "Mulligan básico: si la mano inicial tiene 0-1 o ≥6 oros se vuelve a barajar todo y se roba una carta menos (8→7→6); la mano de 6 cartas se conserva. Se cuenta la tasa de partidas con al menos un mulligan.",
  "En cada Fase de Vigilia se baja como máximo 1 oro (preferiendo oros básicos); el oro disponible es el total de oros en juego (los oros no se modelan como girados).",
  "Se juegan cartas maximizando el oro gastado (knapsack sobre aliados, armas y totems), con desempate por mayor fuerza total de aliados.",
  "Las armas solo se juegan si hay (o habrá este turno) un aliado en juego y se equipan al aliado de mayor fuerza; su bonus se suma al daño total.",
  "Los talismanes no se juegan (se reservan para interacción), salvo los de solo robo (\"Roba N cartas\"), que se juegan si sobra oro. El robo de entrar (drawOnEnter) es inmediato.",
  "Los totems se juegan como gasto de oro sin efecto de combate en el goldfish (sus habilidades no se modelan).",
  "Los aliados con diesEndOfTurn se remueven al final del turno (tras atacar si tienen haste).",
  "Batalla sin bloqueadores: atacan todos los aliados que no entraron este turno o que tienen haste; el daño es la suma de fuerzas más el bonus de armas y se acumula como cartas botadas al rival.",
  "Fase Final: se roba 1 carta (excepto en el turno 1 si se está onThePlay) y se descarta hasta maxHandSize (primero las no-oro de mayor coste, luego oros sobrantes si hay ≥3 oros en mano).",
  "Se registra victoria cuando el daño acumulado alcanza opponentCastleSize; la partida sigue simulándose para completar las series.",
];

export function simulateGoldfish(
  entries: DeckCardEntry[],
  options: AnalyticsOptions,
  traitsFor: (card: CardDTO) => SimCardTraits = deriveSimTraits,
): SimulationReport {
  const games = Math.max(1, Math.min(Math.floor(options.simulations), 20000));
  const maxTurns = Math.max(1, Math.floor(options.maxTurns));
  const handSize = Math.max(1, Math.floor(options.handSize));
  const maxHandSize = Math.max(1, Math.floor(options.maxHandSize));
  const onThePlay = options.onThePlay;
  const mulliganPolicy = options.mulliganPolicy;
  const opponentCastleSize = options.opponentCastleSize;

  // --- Precomputar información por entrada (índices numéricos, sin objetos) ---
  const n = entries.length;
  const cost = new Float64Array(n);
  const damage = new Float64Array(n);
  const isGoldF = new Uint8Array(n);
  const isAllyF = new Uint8Array(n);
  const isWeaponF = new Uint8Array(n);
  const isTalismanF = new Uint8Array(n);
  const isBasicGoldF = new Uint8Array(n);
  const isOroInicialF = new Uint8Array(n);
  const hasteF = new Uint8Array(n);
  const drawOnEnterF = new Int8Array(n);
  const weaponBonusF = new Float64Array(n);
  const diesEndF = new Uint8Array(n);
  const drawOnlyF = new Uint8Array(n);
  const drawOnlyAmountF = new Int8Array(n);
  const quantityF = new Int32Array(n);

  let librarySize = 0;
  let oroInicialCount = 0;

  for (let i = 0; i < n; i++) {
    const entry = entries[i];
    if (!entry) continue;
    const card = entry.card;
    const q = entry.quantity;
    quantityF[i] = q;
    cost[i] = effectiveCost(card);
    damage[i] = card.damage ?? 0;
    isGoldF[i] = isGold(card) ? 1 : 0;
    isAllyF[i] = isAlly(card) ? 1 : 0;
    isWeaponF[i] = isWeapon(card) ? 1 : 0;
    isTalismanF[i] = isTalisman(card) ? 1 : 0;
    isBasicGoldF[i] = card.isBasicGold ? 1 : 0;
    isOroInicialF[i] = isOroInicial(card) ? 1 : 0;

    const traits = traitsFor(card);
    hasteF[i] = traits.haste ? 1 : 0;
    drawOnEnterF[i] = traits.drawOnEnter;
    weaponBonusF[i] = traits.weaponBonus;
    diesEndF[i] = traits.diesEndOfTurn ? 1 : 0;

    if (isTalismanF[i]) {
      const info = drawOnlyTalismanInfo(card);
      drawOnlyF[i] = info.drawOnly ? 1 : 0;
      drawOnlyAmountF[i] = info.amount;
    }

    if (isOroInicialF[i]) {
      oroInicialCount += q;
    } else {
      librarySize += q;
    }
  }

  // Biblioteca (mazo barajado): un índice por copia.
  const library = new Int32Array(librarySize);
  let k = 0;
  for (let i = 0; i < n; i++) {
    if (isOroInicialF[i]) continue;
    const q = quantityF[i] ?? 0;
    for (let c = 0; c < q; c++) library[k++] = i;
  }

  // Entradas no-oro para cardPlayRates.
  const playRateEntries: number[] = [];
  const entryToPr = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    if (!isGoldF[i]) {
      entryToPr[i] = playRateEntries.length;
      playRateEntries.push(i);
    }
  }
  const prCount = playRateEntries.length;

  // Acumuladores de métricas por turno (índice = turn * games + game).
  const damageAcc = new Float64Array(maxTurns * games);
  const unspentAcc = new Float64Array(maxTurns * games);
  const deadAcc = new Float64Array(maxTurns * games);

  // Por partida.
  const winTurnAcc = new Float64Array(games).fill(Number.POSITIVE_INFINITY);
  const firstAllyTurnAcc = new Float64Array(games).fill(Number.POSITIVE_INFINITY);
  const goldAtTurn4Acc = new Float64Array(games).fill(0);

  // Agregados por entrada (cardPlayRates).
  const playedCount = new Float64Array(prCount);
  const playedTurnSum = new Float64Array(prCount);
  const stuckSum = new Float64Array(prCount);
  const playedThisGame = new Uint8Array(prCount);
  const firstTurnThisGame = new Float64Array(prCount);
  const stuckThisGame = new Float64Array(prCount);

  // Estado reutilizable (evita asignaciones en el loop caliente).
  const rng = createRng(options.seed);
  const deck = new Int32Array(librarySize);
  const hand: number[] = [];
  const boardEntry = new Int32Array(Math.max(librarySize, 8));
  const boardTurn = new Int32Array(Math.max(librarySize, 8));
  const cand = new Int32Array(Math.max(maxHandSize, 8));
  const candCost = new Float64Array(Math.max(maxHandSize, 8));
  const candStr = new Float64Array(Math.max(maxHandSize, 8));
  const candAlly = new Uint8Array(Math.max(maxHandSize, 8));
  const candWeapon = new Uint8Array(Math.max(maxHandSize, 8));

  let top = 0;
  function shuffle(): void {
    for (let i = 0; i < librarySize; i++) deck[i] = library[i] ?? 0;
    for (let i = librarySize - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = deck[i] ?? 0;
      deck[i] = deck[j] ?? 0;
      deck[j] = tmp;
    }
    top = 0;
  }
  function draw(count: number): void {
    for (let d = 0; d < count; d++) {
      if (top < librarySize) hand.push(deck[top++] ?? 0);
    }
  }
  function countGoldInHand(): number {
    let g = 0;
    for (const e of hand) if (isGoldF[e ?? 0]) g++;
    return g;
  }

  let mulliganGames = 0;
  let goldFloodCount = 0;

  for (let game = 0; game < games; game++) {
    // --- Configuración de la partida ---
    let goldInPlay = oroInicialCount;
    let weaponBonusTotal = 0;
    let cumulativeDamage = 0;
    let boardCount = 0;
    let firstAllyTurn = Number.POSITIVE_INFINITY;
    let winTurn = Number.POSITIVE_INFINITY;
    let goldAtTurn4 = 0;

    playedThisGame.fill(0);
    firstTurnThisGame.fill(0);
    stuckThisGame.fill(0);

    // --- Mano inicial + mulligan ---
    shuffle();
    hand.length = 0;
    let drawCount = handSize;
    draw(drawCount);

    let mulligans = 0;
    while (mulliganPolicy === "basic" && drawCount > 6) {
      const g = countGoldInHand();
      if (g <= 1 || g >= 6) {
        mulligans++;
        drawCount--;
        hand.length = 0;
        shuffle();
        draw(drawCount);
      } else {
        break;
      }
    }
    if (mulligans > 0) mulliganGames++;

    // --- Turnos ---
    for (let turn = 1; turn <= maxTurns; turn++) {
      // (b) Vigilia: bajar 1 oro (preferir básico).
      if (countGoldInHand() > 0) {
        let goldIdx = -1;
        for (let i = 0; i < hand.length; i++) {
          const e = hand[i] ?? 0;
          if (isGoldF[e] && isBasicGoldF[e]) {
            goldIdx = i;
            break;
          }
        }
        if (goldIdx < 0) {
          for (let i = 0; i < hand.length; i++) {
            if (isGoldF[hand[i] ?? 0]) {
              goldIdx = i;
              break;
            }
          }
        }
        if (goldIdx >= 0) {
          hand.splice(goldIdx, 1);
          goldInPlay++;
        }
      }

      const available = goldInPlay;

      if (turn === 4) goldAtTurn4 = goldInPlay;
      if (turn === 5) goldFloodCount += countGoldInHand() >= 3 ? 1 : 0;

      // (b) Jugar cartas maximizando oro gastado.
      let candCount = 0;
      for (let i = 0; i < hand.length; i++) {
        const e = hand[i] ?? 0;
        if (!isGoldF[e] && !isTalismanF[e]) {
          cand[candCount] = e;
          candCost[candCount] = cost[e] ?? 0;
          candStr[candCount] = isAllyF[e] ? (damage[e] ?? 0) : 0;
          candAlly[candCount] = isAllyF[e] ?? 0;
          candWeapon[candCount] = isWeaponF[e] ?? 0;
          candCount++;
        }
      }

      let bestMask = 0;
      let bestCost = -1;
      let bestStr = -1;
      if (candCount <= 20) {
        // Búsqueda exhaustiva (knapsack 0/1): mano ≤ 9 cartas → 2^n factible.
        const totalMasks = 1 << candCount;
        for (let mask = 0; mask < totalMasks; mask++) {
          let c = 0;
          let s = 0;
          let weaponCount = 0;
          let allyInSubset = 0;
          for (let b = 0; b < candCount; b++) {
            if (mask & (1 << b)) {
              c += candCost[b] ?? 0;
              s += candStr[b] ?? 0;
              if (candWeapon[b]) weaponCount++;
              if (candAlly[b]) allyInSubset++;
            }
          }
          if (c > available) continue;
          if (weaponCount > 0 && boardCount + allyInSubset === 0) continue;
          if (c > bestCost || (c === bestCost && s > bestStr)) {
            bestCost = c;
            bestStr = s;
            bestMask = mask;
          }
        }
      } else {
        // Resguardo: greedy por coste (y fuerza) descendente para manos atípicas.
        const order: number[] = [];
        for (let b = 0; b < candCount; b++) order.push(b);
        order.sort((x, y) => {
          const dc = (candCost[y] ?? 0) - (candCost[x] ?? 0);
          if (dc !== 0) return dc;
          return (candStr[y] ?? 0) - (candStr[x] ?? 0);
        });
        let usedCost = 0;
        let usedStr = 0;
        let allyIn = 0;
        let mask = 0;
        for (const b of order) {
          const c = candCost[b] ?? 0;
          if (usedCost + c > available) continue;
          if (candWeapon[b] && boardCount + allyIn + (candAlly[b] ? 1 : 0) === 0) continue;
          mask |= 1 << b;
          usedCost += c;
          usedStr += candStr[b] ?? 0;
          if (candAlly[b]) allyIn++;
        }
        bestMask = mask;
        bestCost = usedCost;
        bestStr = usedStr;
      }

      let spent = 0;
      if (bestCost > 0 || bestMask !== 0) {
        for (let b = 0; b < candCount; b++) {
          if (bestMask & (1 << b)) {
            const e = cand[b] ?? 0;
            spent += candCost[b] ?? 0;
            const handIdx = hand.indexOf(e);
            if (handIdx >= 0) hand.splice(handIdx, 1);

            if (isAllyF[e]) {
              boardEntry[boardCount] = e;
              boardTurn[boardCount] = turn;
              boardCount++;
              if (firstAllyTurn === Number.POSITIVE_INFINITY) firstAllyTurn = turn;
              const drawOnEnter = drawOnEnterF[e] ?? 0;
              if (drawOnEnter > 0) draw(drawOnEnter);
            } else if (isWeaponF[e]) {
              weaponBonusTotal += weaponBonusF[e] ?? 0;
            }

            const pr = entryToPr[e] ?? -1;
            if (pr >= 0 && !playedThisGame[pr]) {
              playedThisGame[pr] = 1;
              firstTurnThisGame[pr] = turn;
            }
          }
        }
      }

      // Talismanes de solo robo, si sobra oro.
      for (let i = 0; i < hand.length; i++) {
        const e = hand[i] ?? 0;
        if (drawOnlyF[e] && (cost[e] ?? 0) <= available - spent) {
          spent += cost[e] ?? 0;
          hand.splice(i, 1);
          i--;
          draw(drawOnlyAmountF[e] ?? 0);
          const pr = entryToPr[e] ?? -1;
          if (pr >= 0 && !playedThisGame[pr]) {
            playedThisGame[pr] = 1;
            firstTurnThisGame[pr] = turn;
          }
        }
      }

      // (c) Registrar oro sin gastar y cartas muertas.
      const unspent = available - spent;
      unspentAcc[turn * games + game] = unspent;

      let dead = 0;
      for (let i = 0; i < hand.length; i++) {
        const e = hand[i] ?? 0;
        if (!isGoldF[e] && (cost[e] ?? 0) > goldInPlay) {
          dead++;
          const pr = entryToPr[e] ?? -1;
          if (pr >= 0) stuckThisGame[pr] = (stuckThisGame[pr] ?? 0) + 1;
        }
      }
      deadAcc[turn * games + game] = dead;

      // (d) Batalla sin bloqueadores.
      let battleDamage = 0;
      let attacking = 0;
      for (let b = 0; b < boardCount; b++) {
        const e = boardEntry[b] ?? 0;
        const entered = boardTurn[b] ?? 0;
        if (entered < turn || hasteF[e]) {
          battleDamage += damage[e] ?? 0;
          attacking++;
        }
      }
      if (attacking > 0) battleDamage += weaponBonusTotal;
      cumulativeDamage += battleDamage;
      damageAcc[turn * games + game] = cumulativeDamage;

      if (winTurn === Number.POSITIVE_INFINITY && cumulativeDamage >= opponentCastleSize) {
        winTurn = turn;
      }

      // (e) Fase Final: remover diesEndOfTurn, robar y descartar.
      let w = 0;
      for (let b = 0; b < boardCount; b++) {
        const e = boardEntry[b] ?? 0;
        if (diesEndF[e]) continue;
        boardEntry[w] = boardEntry[b] ?? 0;
        boardTurn[w] = boardTurn[b] ?? 0;
        w++;
      }
      boardCount = w;

      if (!(turn === 1 && onThePlay)) draw(1);

      while (hand.length > maxHandSize) {
        let idx = -1;
        let maxC = -1;
        for (let i = 0; i < hand.length; i++) {
          const e = hand[i] ?? 0;
          if (!isGoldF[e] && (cost[e] ?? 0) > maxC) {
            maxC = cost[e] ?? 0;
            idx = i;
          }
        }
        if (idx >= 0) {
          hand.splice(idx, 1);
          continue;
        }
        if (countGoldInHand() >= 3) {
          let gi = -1;
          for (let i = 0; i < hand.length; i++) {
            if (isGoldF[hand[i] ?? 0]) {
              gi = i;
              break;
            }
          }
          if (gi >= 0) hand.splice(gi, 1);
        } else {
          hand.splice(0, 1);
        }
      }
    }

    // --- Agregar métricas de la partida ---
    winTurnAcc[game] = winTurn;
    firstAllyTurnAcc[game] = firstAllyTurn;
    goldAtTurn4Acc[game] = goldAtTurn4;

    for (let p = 0; p < prCount; p++) {
      if (playedThisGame[p]) {
        playedCount[p] = (playedCount[p] ?? 0) + 1;
        playedTurnSum[p] = (playedTurnSum[p] ?? 0) + (firstTurnThisGame[p] ?? 0);
      }
      stuckSum[p] = (stuckSum[p] ?? 0) + (stuckThisGame[p] ?? 0);
    }
  }

  // --- Finalizar series por turno ---
  function turnSeries(acc: Float64Array): TurnSeriesRow[] {
    const rows: TurnSeriesRow[] = [];
    for (let t = 0; t < maxTurns; t++) {
      const values: number[] = new Array(games);
      for (let g = 0; g < games; g++) values[g] = acc[t * games + g] ?? 0;
      rows.push({ turn: t + 1, stats: distributionStats(values) });
    }
    return rows;
  }

  const winTurns: number[] = [];
  for (let g = 0; g < games; g++) {
    const wt = winTurnAcc[g];
    if (wt !== undefined && Number.isFinite(wt)) winTurns.push(wt);
  }
  const turnsToWin = winTurns.length > 0 ? distributionStats(winTurns) : null;

  const firstAllyTurns: number[] = [];
  for (let g = 0; g < games; g++) {
    const ft = firstAllyTurnAcc[g];
    if (ft !== undefined && Number.isFinite(ft)) firstAllyTurns.push(ft);
  }
  const firstAllyTurn = firstAllyTurns.length > 0 ? distributionStats(firstAllyTurns) : null;

  const pWinByTurn: ProbabilityPoint[] = [];
  for (let t = 1; t <= maxTurns; t++) {
    let wins = 0;
    for (let g = 0; g < games; g++) {
      if ((winTurnAcc[g] ?? Number.POSITIVE_INFINITY) <= t) wins++;
    }
    pWinByTurn.push({
      turn: t,
      cardsSeen: cardsSeenAtTurn(t, handSize, onThePlay),
      probability: round(wins / games),
    });
  }

  let goldScrewCount = 0;
  let consistencyCount = 0;
  for (let g = 0; g < games; g++) {
    const g4 = goldAtTurn4Acc[g] ?? 0;
    if (g4 < 3) goldScrewCount++;
    if ((firstAllyTurnAcc[g] ?? Number.POSITIVE_INFINITY) <= 2 && g4 >= 3) consistencyCount++;
  }

  const cardPlayRates: CardPlayRate[] = playRateEntries.map((entry, p) => {
    const qty = quantityF[entry] ?? 0;
    const timesPlayed = playedCount[p] ?? 0;
    return {
      card: toCardRef(entries[entry]!),
      playedRate: round(timesPlayed / games),
      averageTurnPlayed: timesPlayed > 0 ? round((playedTurnSum[p] ?? 0) / timesPlayed) : null,
      averageTurnsStuckInHand: round((stuckSum[p] ?? 0) / (games * Math.max(qty, 1))),
    };
  });

  return {
    games,
    seed: options.seed,
    assumptions: ASSUMPTIONS,
    cumulativeDamageByTurn: turnSeries(damageAcc),
    turnsToWin,
    pWinByTurn,
    mulliganRate: round(mulliganGames / games),
    goldScrewRate: round(goldScrewCount / games),
    goldFloodRate: round(goldFloodCount / games),
    unspentGoldByTurn: turnSeries(unspentAcc),
    deadCardsInHandByTurn: turnSeries(deadAcc),
    firstAllyTurn,
    consistencyRate: round(consistencyCount / games),
    cardPlayRates,
  };
}
