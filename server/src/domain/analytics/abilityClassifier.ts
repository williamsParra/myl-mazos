/**
 * Clasificador determinista de habilidades de Mitos y Leyendas (Primer Bloque).
 *
 * Opera directamente sobre el texto normalizado de `card.ability` (español)
 * dividido en oraciones, distinguiendo efectos sobre el oponente frente a
 * costes propios o autodestierros. No depende de `card.semantics`.
 */
import type { CardDTO } from "../../types/domain.js";
import type {
  AdvantageKey,
  DeckCardType,
  InteractionKey,
  InteractionSpeed,
  ProactiveKey,
} from "./types.js";

export type CardEffectKey = InteractionKey | AdvantageKey | ProactiveKey;

export interface CardClassificationResult {
  keys: CardEffectKey[];
  speed: InteractionSpeed | null;
  targets: Array<DeckCardType | "cualquiera">;
  deadWithout: DeckCardType | null;
}

const INTERACTION_KEYS = new Set<CardEffectKey>([
  "destroy_opponent",
  "exile_opponent",
  "shuffle_or_bounce_opponent",
  "negate_talisman",
  "cancel_attack_or_ability",
  "debuff_opponent",
  "board_wipe",
  "mill_opponent",
  "discard_opponent",
]);

function normalize(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitSentences(normText: string): string[] {
  return normText
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Elimina el segmento de coste propio antes de "para ..." cuando el coste es sobre cartas propias. */
function stripOwnCostClause(sentence: string): string {
  const m = sentence.match(
    /(?:puedes\s+)?(?:destruir|destruye|desterrar|destierra|barajar|baraja|descartar|descarta|pagar|paga)\s+[^,.]*?(?:que controles|de tu cementerio|este oro|esta carta|a\s+[a-z0-9\s]+)?\s*,?\s*para\s+(.+)$/,
  );
  if (m && m[1]) return m[1];
  return sentence;
}

function detectTargets(normText: string, keys: Set<CardEffectKey>): Array<DeckCardType | "cualquiera"> {
  const hasInteraction = [...keys].some((k) => INTERACTION_KEYS.has(k));
  if (!hasInteraction) return [];

  const targets = new Set<DeckCardType | "cualquiera">();

  // "carta(s) ... que no sea(n) (un) oro(s)" o "no afecta a los oros"
  if (
    /cartas?\s+(?:oponentes?\s+)?en juego\s*,?\s*que no sean?\s+(?:un\s+)?oros?/.test(normText) ||
    /(?:baje|juegue)\s+una carta.*no afecta a los oros/.test(normText) ||
    /no afecta a los oros/.test(normText)
  ) {
    targets.add("aliado");
    targets.add("talisman");
    targets.add("arma");
    targets.add("totem");
  }

  if (keys.has("negate_talisman") || /anula(?:r)?\s+(?:un\s+)?talisman/.test(normText)) {
    targets.add("talisman");
  }

  if (
    /\baliados?\s+oponentes?/.test(normText) ||
    /\btodos los aliados\b/.test(normText) ||
    /\bun oponente\b/.test(normText) ||
    /cancela el ataque/.test(normText)
  ) {
    targets.add("aliado");
  }

  if (/\barmas?\s+oponentes?/.test(normText)) targets.add("arma");
  if (/\btotems?\s+oponentes?/.test(normText)) targets.add("totem");
  if (/\boros?\s+oponentes?/.test(normText) && !/no afecta a los oros/.test(normText)) {
    targets.add("oro");
  }

  if (targets.size === 0 && (keys.has("mill_opponent") || keys.has("discard_opponent"))) {
    return [];
  }

  return [...targets];
}

function detectSpeed(card: CardDTO, normText: string, keys: Set<CardEffectKey>): InteractionSpeed | null {
  const needsSpeed = [...keys].some((k) => INTERACTION_KEYS.has(k)) || keys.has("prevent_damage");
  if (!needsSpeed) return null;

  // Talismanes se pueden jugar en Guerra de Talismanes salvo restricción explícita a vigilia
  if (card.typeSlug === "talisman") {
    if (/solo\s+(?:puede\s+ser\s+jugad[oa]\s+)?en tu fase de vigilia/.test(normText)) {
      return "vigilia";
    }
    return "respuesta";
  }

  if (
    /en respuesta/.test(normText) ||
    /en cualquier momento/.test(normText) ||
    /guerra de talismanes/.test(normText) ||
    /fase de asignacion de dano/.test(normText)
  ) {
    return "respuesta";
  }

  // Efectos disparados al salir del juego o estáticos ("mientras")
  const hasStaticInteraction =
    /cuando salga del juego/.test(normText) ||
    (/\bmientras\b/.test(normText) && /aliados?\s+oponentes?\s+pierd/.test(normText));
  if (hasStaticInteraction) {
    return "estatica";
  }

  if (/cuando\s+.*entra en juego/.test(normText) || /en tu fase de vigilia/.test(normText)) {
    return "vigilia";
  }

  return "estatica";
}

function detectDeadWithout(normText: string): DeckCardType | null {
  if (/genera(?:r)?\s+\d+\s+oros?\s+para\s+jugar\s+armas?/.test(normText)) return "arma";
  if (/genera(?:r)?\s+\d+\s+oros?\s+para\s+jugar\s+totems?/.test(normText)) return "totem";
  if (/genera(?:r)?\s+\d+\s+oros?\s+para\s+jugar\s+talismanes?/.test(normText)) return "talisman";
  return null;
}

export function classifyCard(card: CardDTO): CardClassificationResult {
  const normText = normalize(card.ability);
  const normName = normalize(card.name);
  const keys = new Set<CardEffectKey>();

  if (!normText) {
    return { keys: [], speed: null, targets: [], deadWithout: null };
  }

  const sentences = splitSentences(normText);

  for (const rawSentence of sentences) {
    const effectPart = stripOwnCostClause(rawSentence);

    // 1. Board wipe (todos los aliados)
    if (/\btodos los aliados\b/.test(effectPart)) {
      if (/destruid|destruye|destruir/.test(effectPart)) {
        keys.add("board_wipe");
        keys.add("destroy_opponent");
      }
      if (/destierra|desterrad|desterrar/.test(effectPart)) {
        keys.add("board_wipe");
        keys.add("exile_opponent");
      }
      if (/baraja|barajad/.test(effectPart)) {
        keys.add("board_wipe");
        keys.add("shuffle_or_bounce_opponent");
      }
    }

    // 2. Destrucción oponente
    const isSelfDestroyOnly =
      /\bdestruyelo\b/.test(effectPart) ||
      /\bes destruido\b/.test(effectPart) ||
      /\bsi pierde la habilidad es destruido\b/.test(effectPart);
    if (!isSelfDestroyOnly && /\bdestru(?:ye|ir|idos)\b/.test(effectPart)) {
      const hitsOpponent =
        /\boponentes?\b/.test(effectPart) ||
        /una carta en juego/.test(effectPart) ||
        /\btodos los aliados\b/.test(effectPart);
      if (hitsOpponent) {
        keys.add("destroy_opponent");
      }
    }

    // 3. Destierro oponente (excluir autodestierro y costes de desterrar propia carta)
    const isSelfExileSentence =
      /\bdestierralo\b/.test(rawSentence) ||
      /\bdesterrarla\b/.test(rawSentence) ||
      /\bdebe ser desterrado\b/.test(rawSentence) ||
      (normName.length > 0 && new RegExp(`desterr(?:ar|a)\\s+(?:a\\s+)?${normName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(rawSentence));
    if (!isSelfExileSentence && /\bdest(?:ierra|errar|errados)\b/.test(effectPart)) {
      const hitsOpponent =
        /\boponentes?\b/.test(effectPart) ||
        /\btodos los aliados\b/.test(effectPart) ||
        /cartas?\s+en juego\s+que no sean/.test(effectPart);
      if (hitsOpponent) {
        keys.add("exile_opponent");
      }
    }

    // 4. Barajar o devolver cartas oponentes
    if (
      /\bbaraj(?:a|ar|ada|ado)\b/.test(effectPart) &&
      (/\boponentes?\b/.test(effectPart) || /en su mazo castillo/.test(effectPart))
    ) {
      keys.add("shuffle_or_bounce_opponent");
    }
    if (/\bdevuelve\b/.test(effectPart) && /\boponentes?\b/.test(effectPart)) {
      keys.add("shuffle_or_bounce_opponent");
    }

    // 5. Anulación de talismanes
    if (/\banul(?:a|ar)\s+(?:un\s+)?talisman/.test(effectPart)) {
      keys.add("negate_talisman");
    }

    // 6. Cancelar ataque/bloqueo o habilidad
    if (
      /cancela el ataque/.test(effectPart) ||
      /pierda su habilidad/.test(effectPart) ||
      /no pueda atacar ni bloquear/.test(effectPart)
    ) {
      keys.add("cancel_attack_or_ability");
    }

    // 7. Debuff oponente (reducción de fuerza)
    if (
      /aliados?\s+oponentes?\s+(?:para que\s+)?pierd(?:a|an|e|en)\s+\d+\s+a la fuerza/.test(effectPart) ||
      (/pierd(?:a|an|e|en)\s+\d+\s+a la fuerza/.test(effectPart) && /oponente/.test(effectPart))
    ) {
      keys.add("debuff_opponent");
    }

    // 8. Mill / descarte oponente
    if (/oponente\s+bote\s+\d+/.test(effectPart)) {
      keys.add("mill_opponent");
    }
    if (/oponente\s+descart(?:a|e)/.test(effectPart)) {
      keys.add("discard_opponent");
    }

    // 9. Ventaja de cartas: robo
    if (/\brob(?:a|ar)\s+(?:una|\d+)\s+cartas?/.test(effectPart)) {
      keys.add("draw");
    }

    // 10. Aceleración de oro (gold_ramp) vs Tutor
    const isGoldRampSearch = /busca(?:r)?\s+un\s+oro\s+en\s+tu\s+mazo\s+castillo/.test(effectPart);
    if (/\bgenera(?:r)?\s+\d+\s+oros?\b/.test(effectPart) || isGoldRampSearch) {
      keys.add("gold_ramp");
    } else if (/\bbusca(?:r)?\s+(?:un|una|\d+)\s+.*en\s+tu\s+mazo\s+castillo/.test(effectPart)) {
      keys.add("tutor");
    }

    // 11. Recursión de cementerio (poner en mano o juego desde tu cementerio)
    if (
      /esta en tu cementerio/.test(rawSentence) &&
      (/ponerlo en tu mano/.test(rawSentence) || /pon(?:erlo|lo) en juego/.test(rawSentence))
    ) {
      keys.add("graveyard_recursion");
    }

    // 12. Reciclaje del cementerio al mazo castillo
    if (/baraj(?:a|ar)\s+(?:una|\d+)\s+cartas?\s+de\s+tu\s+cementerio\s+en\s+tu\s+mazo\s+castillo/.test(rawSentence)) {
      keys.add("recycle_deck");
    }

    // 13. Proactivo: ataque inmediato (haste)
    if (/(?:puede|debe)\s+atacar\s+(?:el turno que|cuando)\s+entra\s+en\s+juego/.test(rawSentence)) {
      keys.add("haste");
    }

    // 14. Proactivo: imbloqueable
    if (/\bimbloqueable\b/.test(rawSentence)) {
      keys.add("unblockable");
    }

    // 15. Proactivo: buff de fuerza
    if (/\bgana\s+\d+\s+a la fuerza\b/.test(effectPart) || /\bduplicar su fuerza\b/.test(effectPart)) {
      keys.add("buff");
    }

    // 16. Proactivo: protección (indestructible o bloqueador sorpresa)
    if (/\bindestructibles?\b/.test(effectPart) || /consideralo como un aliado bloqueador/.test(effectPart)) {
      keys.add("protection");
    }

    // 17. Prevención de daño
    if (/reducir todo el dano a 0/.test(effectPart) || /previene(?:n)?\s+(?:todo\s+)?el dano/.test(effectPart)) {
      keys.add("prevent_damage");
    }
  }

  return {
    keys: [...keys],
    speed: detectSpeed(card, normText, keys),
    targets: detectTargets(normText, keys),
    deadWithout: detectDeadWithout(normText),
  };
}
