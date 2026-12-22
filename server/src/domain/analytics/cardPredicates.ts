/**
 * Predicados y helpers de carta compartidos por todo el módulo de analítica.
 * Fuente única de verdad: no redefinir isGold/isAlly en otros archivos.
 */
import type { CardDTO, DeckCardEntry } from "../../types/domain.js";
import type { CardRef, DeckCardType } from "./types.js";

export const MAX_CURVE_BUCKET = 6;

export function cardTypeOf(card: CardDTO): DeckCardType | null {
  switch (card.typeSlug) {
    case "aliado":
    case "talisman":
    case "arma":
    case "totem":
    case "oro":
      return card.typeSlug;
    default:
      return null;
  }
}

export const isGold = (card: CardDTO): boolean => card.typeSlug === "oro";
export const isAlly = (card: CardDTO): boolean => card.typeSlug === "aliado";
export const isTalisman = (card: CardDTO): boolean => card.typeSlug === "talisman";
export const isWeapon = (card: CardDTO): boolean => card.typeSlug === "arma";
export const isTotem = (card: CardDTO): boolean => card.typeSlug === "totem";
export const isOroInicial = (card: CardDTO): boolean => isGold(card) && card.isOroInicial === true;

/** Coste efectivo para cálculos (null → 0). Los oros no tienen coste. */
export function effectiveCost(card: CardDTO): number {
  return typeof card.cost === "number" && card.cost > 0 ? card.cost : 0;
}

export function curveBucket(cost: number): number {
  return Math.min(Math.max(0, Math.floor(cost)), MAX_CURVE_BUCKET);
}

export function toCardRef(entry: DeckCardEntry): CardRef {
  return {
    cardId: entry.card.id,
    name: entry.card.name,
    quantity: entry.quantity,
    typeSlug: entry.card.typeSlug,
    cost: entry.card.cost,
  };
}

export function sumCopies(entries: DeckCardEntry[], predicate: (card: CardDTO) => boolean): number {
  return entries.reduce((acc, e) => (predicate(e.card) ? acc + e.quantity : acc), 0);
}

export function totalCopies(entries: DeckCardEntry[]): number {
  return entries.reduce((acc, e) => acc + e.quantity, 0);
}

/** Copias de Oro Inicial (se separan antes de barajar y empiezan en juego). */
export function oroInicialCopies(entries: DeckCardEntry[]): number {
  return sumCopies(entries, isOroInicial);
}

/** Entradas que forman el mazo barajado (sin oros iniciales). */
export function libraryEntries(entries: DeckCardEntry[]): DeckCardEntry[] {
  return entries.filter((e) => !isOroInicial(e.card));
}

export function round(value: number, decimals = 3): number {
  if (!Number.isFinite(value)) return 0;
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

export function normalizeAnalyticsText(text: string | null | undefined): string {
  return (text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}
