/**
 * Reporte de composición, tipos, interacción, ventaja de cartas y efectos proactivos.
 * Toda métrica expone sus cartas concretas (`cards: CardRef[]`) y su probabilidad
 * hipergeométrica exacta de aparecer en la mano inicial (`pInOpeningHand`).
 */
import type { DeckCardEntry } from "../../types/domain.js";
import { classifyCard, type CardClassificationResult } from "./abilityClassifier.js";
import {
  cardTypeOf,
  isGold,
  isOroInicial,
  libraryEntries,
  oroInicialCopies,
  round,
  toCardRef,
  totalCopies,
} from "./cardPredicates.js";
import { hypergeomAtLeast } from "./probability.js";
import type {
  AdvantageKey,
  AnalyticsOptions,
  CardRef,
  CompositionReport,
  DeckCardType,
  GoldBreakdown,
  InteractionKey,
  InteractionMetric,
  InteractionSpeed,
  MetricCount,
  ProactiveKey,
} from "./types.js";

const TYPE_META: Array<{ key: DeckCardType; label: string; description: string }> = [
  { key: "oro", label: "Oros", description: "Fuente principal de recursos para pagar el resto del mazo." },
  { key: "aliado", label: "Aliados", description: "Presencia en mesa para atacar al castillo rival y defender." },
  { key: "talisman", label: "Talismanes", description: "Interacción y respuestas jugables en Vigilia o Guerra de Talismanes." },
  { key: "arma", label: "Armas", description: "Mejoras equipables a aliados para potenciar fuerza o habilidades." },
  { key: "totem", label: "Tótems", description: "Soportes permanentes en línea de apoyo." },
];

const INTERACTION_META: Record<InteractionKey, { label: string; description: string }> = {
  destroy_opponent: {
    label: "Destrucción",
    description: "Cartas que destruyen aliados u otras cartas del oponente.",
  },
  exile_opponent: {
    label: "Destierro",
    description: "Cartas que destierran amenazas rivales evitando recursión desde cementerio.",
  },
  shuffle_or_bounce_opponent: {
    label: "Barajar / Devolver",
    description: "Cartas que barajan al mazo castillo o devuelven a la mano cartas del rival.",
  },
  negate_talisman: {
    label: "Anulación de talismanes",
    description: "Respuestas para anular talismanes oponentes en Guerra de Talismanes o Vigilia.",
  },
  cancel_attack_or_ability: {
    label: "Cancelar ataque / habilidad",
    description: "Efectos que cancelan ataques/bloqueos o anulan habilidades de aliados rivales.",
  },
  debuff_opponent: {
    label: "Reducción de fuerza",
    description: "Efectos que reducen la fuerza de aliados oponentes.",
  },
  board_wipe: {
    label: "Limpieza de mesa",
    description: "Cartas que eliminan o remueven múltiples aliados a la vez.",
  },
  mill_opponent: {
    label: "Botar cartas rival",
    description: "Efectos de daño directo o descarte desde el mazo castillo oponente.",
  },
  discard_opponent: {
    label: "Descarte rival",
    description: "Efectos que obligan al oponente a descartar cartas de su mano.",
  },
};

const ADVANTAGE_META: Record<AdvantageKey, { label: string; description: string }> = {
  draw: {
    label: "Robo de cartas",
    description: "Cartas que reponen la mano y aumentan la consistencia a lo largo de la partida.",
  },
  tutor: {
    label: "Búsqueda (tutor)",
    description: "Cartas que buscan aliados u objetivos clave directamente en el mazo castillo.",
  },
  graveyard_recursion: {
    label: "Recursión de cementerio",
    description: "Cartas que recuperan recursos del cementerio a la mano o al juego.",
  },
  recycle_deck: {
    label: "Reciclaje al mazo",
    description: "Cartas que barajan cartas del cementerio de vuelta al mazo castillo (vida).",
  },
  gold_ramp: {
    label: "Aceleración de oro",
    description: "Cartas que generan oro extra o ponen oros adicionales en juego.",
  },
};

const PROACTIVE_META: Record<ProactiveKey, { label: string; description: string }> = {
  haste: {
    label: "Ataque inmediato",
    description: "Aliados que pueden atacar el mismo turno en que entran en juego.",
  },
  unblockable: {
    label: "Imbloqueable",
    description: "Cartas imbloqueables o que otorgan evasión para cerrar partidas.",
  },
  buff: {
    label: "Aumento de fuerza",
    description: "Efectos que incrementan la fuerza de tus propios aliados.",
  },
  protection: {
    label: "Protección",
    description: "Cartas que protegen tus recursos (indestructibles) o aportan defensa sorpresa.",
  },
  prevent_damage: {
    label: "Prevención de daño",
    description: "Cartas capaces de reducir o anular daño en la fase de asignación.",
  },
};

const REMOVAL_KEYS = new Set<InteractionKey>([
  "destroy_opponent",
  "exile_opponent",
  "shuffle_or_bounce_opponent",
]);

const FULL_INTERACTION_KEYS = new Set<InteractionKey>([
  "destroy_opponent",
  "exile_opponent",
  "shuffle_or_bounce_opponent",
  "negate_talisman",
  "cancel_attack_or_ability",
  "board_wipe",
]);

function makeMetricCount(
  key: string,
  label: string,
  description: string,
  matchedEntries: DeckCardEntry[],
  totalDeckCards: number,
  librarySize: number,
  handSize: number,
): MetricCount {
  const copies = matchedEntries.reduce((acc, e) => acc + e.quantity, 0);
  const libraryCopies = matchedEntries.reduce(
    (acc, e) => (isOroInicial(e.card) ? acc : acc + e.quantity),
    0,
  );
  const pctOfDeck = totalDeckCards > 0 ? round((copies / totalDeckCards) * 100, 1) : 0;
  const pInOpeningHand =
    librarySize > 0 && libraryCopies > 0
      ? round(hypergeomAtLeast(librarySize, libraryCopies, handSize, 1), 4)
      : 0;

  return {
    key,
    label,
    description,
    copies,
    uniqueCards: matchedEntries.length,
    pctOfDeck,
    pInOpeningHand,
    cards: matchedEntries.map(toCardRef).sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name)),
  };
}

export function buildCompositionReport(
  entries: DeckCardEntry[],
  options: AnalyticsOptions,
): CompositionReport {
  const totalDeckCards = totalCopies(entries);
  const libEntries = libraryEntries(entries);
  const libraryCards = totalCopies(libEntries);
  const handSize = options.handSize;

  // Clasificar cada entrada una sola vez
  const classified = entries.map((entry) => ({
    entry,
    cls: classifyCard(entry.card),
  }));

  // 1. Por tipo (siempre los 5 tipos)
  const typeCountMap = new Map<DeckCardType, number>();
  const byType: MetricCount[] = TYPE_META.map((meta) => {
    const matched = entries.filter((e) => cardTypeOf(e.card) === meta.key);
    typeCountMap.set(meta.key, matched.reduce((acc, e) => acc + e.quantity, 0));
    return makeMetricCount(
      meta.key,
      meta.label,
      meta.description,
      matched,
      totalDeckCards,
      libraryCards,
      handSize,
    );
  });

  // 2. Desglose de oros
  const goldEntries = classified.filter(({ entry }) => isGold(entry.card));
  const oroInicial = oroInicialCopies(entries);
  const basic = goldEntries
    .filter(({ entry }) => !isOroInicial(entry.card) && entry.card.isBasicGold)
    .reduce((acc, { entry }) => acc + entry.quantity, 0);
  const totalGold = goldEntries.reduce((acc, { entry }) => acc + entry.quantity, 0);
  const withAbility = Math.max(0, totalGold - oroInicial - basic);
  const deadAbilityGolds: CardRef[] = goldEntries
    .filter(({ cls }) => cls.deadWithout !== null && (typeCountMap.get(cls.deadWithout) ?? 0) === 0)
    .map(({ entry }) => toCardRef(entry));

  const gold: GoldBreakdown = {
    total: totalGold,
    oroInicial,
    basic,
    withAbility,
    deadAbilityGolds,
  };

  // 3. Interacción (9 claves)
  const interaction = {} as Record<InteractionKey, InteractionMetric>;
  for (const key of Object.keys(INTERACTION_META) as InteractionKey[]) {
    const meta = INTERACTION_META[key];
    const matched = classified.filter(({ cls }) => cls.keys.includes(key));
    const base = makeMetricCount(
      key,
      meta.label,
      meta.description,
      matched.map((m) => m.entry),
      totalDeckCards,
      libraryCards,
      handSize,
    );

    const byTargetType: Partial<Record<DeckCardType | "cualquiera", number>> = {};
    const bySpeed: Partial<Record<InteractionSpeed, number>> = {};

    for (const { entry, cls } of matched) {
      if (cls.speed) {
        bySpeed[cls.speed] = (bySpeed[cls.speed] ?? 0) + entry.quantity;
      }
      if (cls.targets.length > 0) {
        for (const t of cls.targets) {
          byTargetType[t] = (byTargetType[t] ?? 0) + entry.quantity;
        }
      }
    }

    interaction[key] = { ...base, byTargetType, bySpeed };
  }

  // 4. Ventaja de cartas (5 claves)
  const advantage = {} as Record<AdvantageKey, MetricCount>;
  for (const key of Object.keys(ADVANTAGE_META) as AdvantageKey[]) {
    const meta = ADVANTAGE_META[key];
    const matched = classified.filter(({ cls }) => cls.keys.includes(key)).map((m) => m.entry);
    advantage[key] = makeMetricCount(
      key,
      meta.label,
      meta.description,
      matched,
      totalDeckCards,
      libraryCards,
      handSize,
    );
  }

  // 5. Proactivo (5 claves)
  const proactive = {} as Record<ProactiveKey, MetricCount>;
  for (const key of Object.keys(PROACTIVE_META) as ProactiveKey[]) {
    const meta = PROACTIVE_META[key];
    const matched = classified.filter(({ cls }) => cls.keys.includes(key)).map((m) => m.entry);
    proactive[key] = makeMetricCount(
      key,
      meta.label,
      meta.description,
      matched,
      totalDeckCards,
      libraryCards,
      handSize,
    );
  }

  // 6. Agregados sin doble conteo
  const hasAny = (cls: CardClassificationResult, set: Set<InteractionKey>) =>
    cls.keys.some((k) => set.has(k as InteractionKey));

  const totalRemovalCopies = classified
    .filter(({ cls }) => hasAny(cls, REMOVAL_KEYS))
    .reduce((acc, { entry }) => acc + entry.quantity, 0);

  const interactionEntries = classified.filter(({ cls }) => hasAny(cls, FULL_INTERACTION_KEYS));
  const totalInteractionCopies = interactionEntries.reduce((acc, { entry }) => acc + entry.quantity, 0);
  const responseInteractionCopies = interactionEntries
    .filter(({ cls }) => cls.speed === "respuesta")
    .reduce((acc, { entry }) => acc + entry.quantity, 0);

  const interactionPer10Cards =
    totalDeckCards > 0 ? round((totalInteractionCopies / totalDeckCards) * 10, 2) : 0;
  const responseShare =
    totalInteractionCopies > 0 ? round(responseInteractionCopies / totalInteractionCopies, 3) : 0;

  // 7. Cartas sin rol detectado (no-oros sin keys + oros con habilidad textual sin keys)
  const unclassified: CardRef[] = classified
    .filter(({ entry, cls }) => {
      if (cls.keys.length > 0) return false;
      if (isGold(entry.card)) {
        return !isOroInicial(entry.card) && !entry.card.isBasicGold && entry.card.ability.trim().length > 0;
      }
      return true;
    })
    .map(({ entry }) => toCardRef(entry));

  return {
    totalCards: totalDeckCards,
    libraryCards,
    byType,
    gold,
    interaction,
    advantage,
    proactive,
    totalRemovalCopies,
    interactionPer10Cards,
    responseShare,
    unclassified,
  };
}
