import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Coins, RotateCcw, Shuffle, Sparkles } from "lucide-react";
import type { CardDTO, DeckCardEntry } from "../../types/myl";

interface TestHandTabProps {
  entries: DeckCardEntry[];
  onInspectCard: (card: CardDTO) => void;
}

interface SimCardInstance {
  uid: string;
  card: CardDTO;
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j]!;
    arr[j] = tmp!;
  }
  return arr;
}

export function TestHandTab({ entries, onInspectCard }: TestHandTabProps) {
  const { oroInicialCard, baseLibrary } = useMemo(() => {
    let initial: CardDTO | null = null;
    const lib: SimCardInstance[] = [];
    for (const e of entries) {
      let remaining = e.quantity;
      if (e.card.isOroInicial && !initial) {
        initial = e.card;
        remaining -= 1;
      }
      for (let i = 0; i < remaining; i++) {
        lib.push({ uid: `${e.card.id}-${i}`, card: e.card });
      }
    }
    return { oroInicialCard: initial, baseLibrary: lib };
  }, [entries]);

  const [library, setLibrary] = useState<SimCardInstance[]>([]);
  const [hand, setHand] = useState<SimCardInstance[]>([]);
  const [goldInPlay, setGoldInPlay] = useState<SimCardInstance[]>([]);
  const [playedCards, setPlayedCards] = useState<SimCardInstance[]>([]);
  const [turn, setTurn] = useState(1);
  const [mulligans, setMulligans] = useState(0);
  const [goldPlayedThisTurn, setGoldPlayedThisTurn] = useState(false);
  const [spentGoldThisTurn, setSpentGoldThisTurn] = useState(0);

  const dealNewHand = useCallback(
    (handSize: number, mulliganCount: number) => {
      const shuffled = shuffleArray(baseLibrary);
      setHand(shuffled.slice(0, handSize));
      setLibrary(shuffled.slice(handSize));
      setGoldInPlay(
        oroInicialCard ? [{ uid: `inicial-${oroInicialCard.id}`, card: oroInicialCard }] : [],
      );
      setPlayedCards([]);
      setTurn(1);
      setMulligans(mulliganCount);
      setGoldPlayedThisTurn(false);
      setSpentGoldThisTurn(0);
    },
    [baseLibrary, oroInicialCard],
  );

  useEffect(() => {
    dealNewHand(8, 0);
  }, [dealNewHand]);

  const totalGold = goldInPlay.length;
  const availableGold = Math.max(0, totalGold - spentGoldThisTurn);
  const goldsInHand = hand.filter((c) => c.card.typeSlug === "oro").length;

  const handlePlayGold = (inst: SimCardInstance) => {
    if (goldPlayedThisTurn) return;
    setHand((h) => h.filter((c) => c.uid !== inst.uid));
    setGoldInPlay((g) => [...g, inst]);
    setGoldPlayedThisTurn(true);
  };

  const handlePlayCard = (inst: SimCardInstance) => {
    const cost = inst.card.cost ?? 0;
    if (cost > availableGold) return;
    setHand((h) => h.filter((c) => c.uid !== inst.uid));
    setPlayedCards((p) => [...p, inst]);
    setSpentGoldThisTurn((s) => s + cost);
  };

  const handleNextTurn = () => {
    setTurn((t) => t + 1);
    setGoldPlayedThisTurn(false);
    setSpentGoldThisTurn(0);
    if (library.length > 0) {
      const [drawn, ...rest] = library;
      if (drawn) {
        setHand((h) => [...h, drawn]);
        setLibrary(rest);
      }
    }
  };

  const handleMulligan = () => {
    const nextSize = Math.max(4, 8 - (mulligans + 1));
    dealNewHand(nextSize, mulligans + 1);
  };

  const handAssessment =
    turn === 1
      ? goldsInHand <= 1
        ? { text: "Poca base de oro (riesgo de screw)", cls: "text-rose-300 border-rose-500/35 bg-rose-500/10" }
        : goldsInHand <= 4
          ? { text: "Base de oro ideal (2–4 oros)", cls: "text-emerald-300 border-emerald-500/35 bg-emerald-500/10" }
          : { text: "Exceso de oros (riesgo de flood)", cls: "text-amber-300 border-amber-500/35 bg-amber-500/10" }
      : null;

  return (
    <div className="space-y-5">
      {/* Barra de controles */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-bold text-amber-200">
            Turno {turn}
          </span>
          <span className="flex items-center gap-1.5 font-mono text-slate-200">
            <Coins className="h-4 w-4 text-amber-400" />
            Oro libre: <strong className="text-amber-300">{availableGold}</strong> / {totalGold}
          </span>
          <span className="text-slate-400">
            Mazo restante: <strong className="text-slate-200">{library.length}</strong>
          </span>
          {mulligans > 0 && (
            <span className="text-slate-400">
              Mulligans: <strong className="text-sky-300">{mulligans}</strong>
            </span>
          )}
          {handAssessment && (
            <span className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${handAssessment.cls}`}>
              {handAssessment.text}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => dealNewHand(8, 0)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-medium text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200"
          >
            <Shuffle className="h-3.5 w-3.5" /> Nueva mano (8)
          </button>
          <button
            type="button"
            disabled={turn > 1 || mulligans >= 4}
            onClick={handleMulligan}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-medium text-slate-200 transition hover:border-sky-400/50 hover:text-sky-200 disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Mulligan ({Math.max(4, 8 - (mulligans + 1))})
          </button>
          <button
            type="button"
            disabled={library.length === 0}
            onClick={handleNextTurn}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-40"
          >
            Siguiente turno (+1 robo) <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Mano actual */}
      <div>
        <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
          <span className="font-semibold uppercase tracking-wider">
            Tu Mano ({hand.length} cartas · {goldsInHand} oros)
          </span>
          <span>Haz clic en un oro para bajarlo (máx 1/turno) o en una carta jugable para probar tu curva.</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
          {hand.map((inst) => {
            const isGold = inst.card.typeSlug === "oro";
            const cost = inst.card.cost ?? 0;
            const canPlay = isGold ? !goldPlayedThisTurn : cost <= availableGold;

            return (
              <div
                key={inst.uid}
                className={`group flex flex-col justify-between rounded-xl border p-2.5 transition ${
                  canPlay
                    ? isGold
                      ? "border-amber-500/50 bg-amber-950/20 hover:border-amber-400"
                      : "border-emerald-500/40 bg-slate-900/80 hover:border-emerald-400"
                    : "border-slate-800 bg-slate-950/60 opacity-70"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onInspectCard(inst.card)}
                      className="text-left text-xs font-semibold text-slate-100 hover:text-amber-300"
                    >
                      {inst.card.name}
                    </button>
                    <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                      {isGold ? "ORO" : `C${cost}`}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                    <span>{inst.card.typeName}</span>
                    {inst.card.damage !== null && <span>Fuerza {inst.card.damage}</span>}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!canPlay}
                  onClick={() => (isGold ? handlePlayGold(inst) : handlePlayCard(inst))}
                  className={`mt-2.5 w-full rounded-md py-1 text-[11px] font-medium transition ${
                    canPlay
                      ? isGold
                        ? "bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
                        : "bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                      : "cursor-not-allowed bg-slate-800/70 text-slate-500"
                  }`}
                >
                  {isGold
                    ? goldPlayedThisTurn
                      ? "Ya bajaste oro"
                      : "Bajar oro (+1)"
                    : canPlay
                      ? `Jugar (${cost} oro)`
                      : `Faltan ${cost - availableGold} oro`}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Mesa: Oros en juego + Cartas jugadas */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
            Reserva de Oros en Juego ({goldInPlay.length})
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {goldInPlay.map((g, i) => (
              <button
                key={g.uid}
                type="button"
                onClick={() => onInspectCard(g.card)}
                className={`rounded-md border px-2 py-0.5 text-[11px] ${
                  i < spentGoldThisTurn
                    ? "border-slate-700 bg-slate-900 text-slate-500 line-through"
                    : "border-amber-500/35 bg-amber-500/10 text-amber-200"
                }`}
              >
                {g.card.name}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-300">
            <Sparkles className="h-3.5 w-3.5" />
            Cartas Jugadas ({playedCards.length})
          </div>
          {playedCards.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">Todavía no juegas cartas en esta prueba.</p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {playedCards.map((c) => (
                <button
                  key={c.uid}
                  type="button"
                  onClick={() => onInspectCard(c.card)}
                  className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-200"
                >
                  {c.card.name} {c.card.damage !== null ? `(F${c.card.damage})` : ""}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
