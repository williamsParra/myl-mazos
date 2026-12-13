/**
 * Núcleo probabilístico exacto (sin aproximaciones) para muestreo sin reemplazo.
 */

const lnFactCache: number[] = [0];

function lnFactorial(n: number): number {
  if (n < 0) return Number.NaN;
  for (let i = lnFactCache.length; i <= n; i++) {
    lnFactCache[i] = (lnFactCache[i - 1] ?? 0) + Math.log(i);
  }
  return lnFactCache[n] ?? 0;
}

export function lnChoose(n: number, k: number): number {
  if (k < 0 || k > n || n < 0) return Number.NEGATIVE_INFINITY;
  return lnFactorial(n) - lnFactorial(k) - lnFactorial(n - k);
}

/** P(X = k) con X ~ Hipergeométrica(N población, K éxitos, n extracciones). */
export function hypergeomExact(N: number, K: number, n: number, k: number): number {
  if (N <= 0 || n < 0 || K < 0) return 0;
  const draws = Math.min(n, N);
  const succ = Math.min(K, N);
  if (k < Math.max(0, draws - (N - succ)) || k > Math.min(draws, succ)) return 0;
  return Math.exp(lnChoose(succ, k) + lnChoose(N - succ, draws - k) - lnChoose(N, draws));
}

/** P(X >= k). */
export function hypergeomAtLeast(N: number, K: number, n: number, k: number): number {
  if (k <= 0) return 1;
  let p = 0;
  const upper = Math.min(K, n, N);
  for (let i = k; i <= upper; i++) p += hypergeomExact(N, K, n, i);
  return Math.min(1, Math.max(0, p));
}

/** P(X <= k). */
export function hypergeomAtMost(N: number, K: number, n: number, k: number): number {
  return Math.min(1, Math.max(0, 1 - hypergeomAtLeast(N, K, n, k + 1)));
}

/** Distribución completa de X: índice = k. */
export function hypergeomDistribution(N: number, K: number, n: number): number[] {
  const upper = Math.min(K, n, N);
  const out: number[] = [];
  for (let i = 0; i <= upper; i++) out.push(hypergeomExact(N, K, n, i));
  return out;
}

/**
 * Cartas vistas al comienzo de la fase de vigilia del turno propio `turn` (1-indexado).
 * Reglas MyL: el robo ocurre en la Fase Final; el jugador que empieza (onThePlay) no roba
 * en el primer turno absoluto de la partida.
 *  - onThePlay:  turno 1 → hand, turno 2 → hand, turno 3 → hand+1 ...  = hand + max(0, turn-2)
 *  - onTheDraw:  turno 1 → hand, turno 2 → hand+1 ...                  = hand + (turn-1)
 */
export function cardsSeenAtTurn(turn: number, handSize: number, onThePlay: boolean): number {
  const t = Math.max(1, Math.floor(turn));
  return handSize + (onThePlay ? Math.max(0, t - 2) : t - 1);
}
