import { parseAtomicAbilities } from "./atomicAbilityParser.js";
import { normalizeCardName } from "./cardClassifier.js";
import type {
  ActivationCostType,
  CardSemantics,
  CardTypeScope,
  ComboTag,
  DeckRestrictions,
  FunctionalRole,
  KeywordTag,
  LeaveEventType,
  RampEffectSpec,
  RecursionOrTutorSpec,
  SacrificeOutletSpec,
  SynergySignal,
  TargetScope,
  TriggerType,
  ZoneTag,
} from "../types/domain.js";

export const SEMANTICS_SCHEMA_VERSION = 9;

export interface SemanticCardInput {
  name: string;
  typeSlug: string;
  raceSlug: string;
  cost: number | null;
  damage: number | null;
  ability: string;
  subtypes?: string;
  isUnique?: boolean;
  isBasicGold?: boolean;
  isOroInicial?: boolean;
}

export const FUNCTIONAL_ROLE_META: Record<
  FunctionalRole,
  { label: string; category: "presion" | "control" | "motor"; shortLabel: string }
> = {
  // Bloque 1: Presión y Daño al Rival
  evasion_unblockable: {
    label: "Evasión / Imbloqueable",
    category: "presion",
    shortLabel: "Imbloqueable",
  },
  haste_aggro: {
    label: "Furia / Ataque Inmediato",
    category: "presion",
    shortLabel: "Furia",
  },
  buff: { label: "Subir Fuerza (+Fuerza)", category: "presion", shortLabel: "+Fuerza" },
  mill_opponent: {
    label: "Daño Directo / Botar Rival",
    category: "presion",
    shortLabel: "Botar/Mill",
  },

  // Bloque 2: Control y Disrupción Real al Rival (solo efectos sobre el oponente/mesa)
  destroy: { label: "Destruir (Rival/Mesa)", category: "control", shortLabel: "Destruir" },
  exile: { label: "Desterrar (Rival/Mesa)", category: "control", shortLabel: "Desterrar" },
  bounce_shuffle: {
    label: "Barajar / Counter / Rebotar",
    category: "control",
    shortLabel: "Barajar/Counter",
  },
  negate_cancel: {
    label: "Anular / Cancelar Habilidad",
    category: "control",
    shortLabel: "Anular/Cancelar",
  },
  debuff: { label: "Debuff / Freno de Combate", category: "control", shortLabel: "-Fuerza/Freno" },

  // Bloque 3: Motores y Recursos Propios
  draw: { label: "Robar / Acelerar Mano", category: "motor", shortLabel: "Robo" },
  tutor: { label: "Buscar en Mazo (Tutor)", category: "motor", shortLabel: "Tutor" },
  gold_ramp: { label: "Acelerar Oros / Ramp", category: "motor", shortLabel: "Ramp Oro" },
  protection: {
    label: "Protección / Prevención",
    category: "motor",
    shortLabel: "Protección",
  },
  graveyard_recursion: {
    label: "Recursión de Cementerio",
    category: "motor",
    shortLabel: "Recursión Cem.",
  },
  recycle_deck: {
    label: "Reciclar al Mazo Castillo",
    category: "motor",
    shortLabel: "Reciclar",
  },
  sacrifice_outlet: {
    label: "Motor de Sacrificio",
    category: "motor",
    shortLabel: "Sacrificio",
  },
  leave_trigger: {
    label: "Disparo Positivo al Salir",
    category: "motor",
    shortLabel: "Al Salir",
  },
  self_mill_discard: {
    label: "Alimentar Cementerio",
    category: "motor",
    shortLabel: "Self-Mill",
  },
};

const KNOWN_RACES: Array<{ slug: string; pattern: RegExp }> = [
  { slug: "caballero", pattern: /\bcaballeros?\b/ },
  { slug: "dragon", pattern: /\bdragones?\b|\bdragon\b/ },
  { slug: "faerie", pattern: /\bfaer(?:ie|y)s?\b/ },
  { slug: "heroe", pattern: /\bheroes?\b/ },
  { slug: "olimpico", pattern: /\bolimpicos?\b/ },
  { slug: "titan", pattern: /\btitan(?:es)?\b/ },
  { slug: "defensor", pattern: /\bdefensor(?:es)?\b/ },
  { slug: "desafiante", pattern: /\bdesafiantes?\b/ },
  { slug: "sombra", pattern: /\bsombras?\b/ },
  { slug: "eterno", pattern: /\beternos?\b/ },
  { slug: "faraon", pattern: /\bfaraon(?:es)?\b/ },
  { slug: "sacerdote", pattern: /\bsacerdotes?\b/ },
];

const KNOWN_SUBTYPES: Array<{ label: string; pattern: RegExp }> = [
  { label: "Draco", pattern: /\bdracos?\b/ },
  { label: "Sir", pattern: /\bsir\b/ },
  { label: "Sidhe", pattern: /\bsidhe\b/ },
  { label: "Minotauro", pattern: /\bminotauros?\b/ },
  { label: "Amazona", pattern: /\bamazonas?\b/ },
  { label: "Goblin", pattern: /\bgoblins?\b/ },
  { label: "Musa", pattern: /\bmusas?\b/ },
  { label: "Crom", pattern: /\bcrom\b/ },
  { label: "Guerrero", pattern: /\baliados?\s+guerreros?\b/ },
];

const UNIQUE_NORM_REGEX = /(?:^|[.\n;!])\s*(?:carta\s+)?unica(?:\.|;|\n|$)/;

const OWN_SACRIFICE_ALLY_REGEX =
  /\b(?:destruir|destruye(?:s|ndo)?)\s+(?:este\s+u\s+otro\s+|otro\s+|un\s+|uno\s+de\s+tus\s+|una\s+|dos\s+|hasta\s+\w+\s+)?aliado(?:s)?(?:\s+(?:de\s+raza\s+\w+|\w+))?\s+que\s+control(?:es|as)|\bdestruye\s+(?:uno|un)\s+de\s+tus\s+aliados\b|\btus\s+aliados[^.]{0,55}puedes\s+destruirlos\b/;

const OWN_SACRIFICE_OTHER_REGEX =
  /\b(?:destruir|destruye(?:s|ndo)?)\s+(?:un|uno|una|otro|otra|este|esta)?\s*(?:(?:arma|totem|oro|carta(?:s)?)\s+que\s+control(?:es|as)|(?:este\s+(?:aliado|oro|totem|arma)|esta\s+carta))/;

const OWN_EXILE_ALLY_REGEX =
  /\b(?:desterrar|destierra(?:s)?)\s+(?:este\s+u\s+otro\s+|un\s+|uno\s+de\s+tus\s+|una\s+|otro\s+)?aliado(?:s)?(?:\s+(?:de\s+raza\s+\w+|\w+))?\s+que\s+control(?:es|as)\b/;

const OWN_BOUNCE_ALLY_REGEX =
  /\b(?:subir|sube|devolver|devuelve|barajar|baraja)\s+(?:un|uno|una|otro|otra)?\s*(?:de\s+tus\s+)?aliado(?:s)?(?:\s+(?:de\s+raza\s+\w+|\w+))?\s+que\s+control(?:es|as)\b/;

const SELF_EXILE_REGEX =
  /\b(?:cuando\s+juegues\s+este\s+talisman,\s*destierralo|si\s+lo\s+haces\s+destierralo|al\s+final\s+de(?:l|\s+este)\s+turno,?\s*(?:es\s+desterrad[oa]|debe\s+ser\s+desterrad[oa]|destierral[oa])|el\s+aliado\s+debe\s+ser\s+desterrad[oa]|destierra\s+esta\s+carta|desterrar\s+este\s+(?:oro|totem|aliado|arma|talisman)|destierral[oa]\s+de\s+tu\s+reserva|puedes\s+desterrarl[oa])\b/;

const SELF_SHUFFLE_REGEX =
  /\b(?:puedes\s+barajarl[oa]\s+en\s+tu\s+mazo|baraja\s+esta\s+carta\s+en\s+tu\s+mazo|barajar\s+este\s+(?:oro|totem|aliado))\b/;

const EXILE_OWN_GRAVEYARD_REGEX =
  /\b(?:desterrar|destierra(?:s)?)\s+(?:una|un|dos|\d+|cualquier\s+cantidad\s+de)?\s*(?:carta(?:s)?|aliado(?:s)?|arma(?:s)?|totem(?:s)?|oro(?:s)?)(?:\s+\w+){0,2}\s+de\s+tu\s+cementerio\b/;

const PREVENTION_DESTROY_REGEX =
  /\b(?:preven(?:ir)?\s+que\s+[^.]*?\bsea(?:n)?\s+destruid|no\s+puede(?:n)?\s+ser\s+destruid)/;

const PREVENTION_EXILE_REGEX =
  /\b(?:preven(?:ir)?\s+que\s+[^.]*?\bsea(?:n)?\s+desterrad|no\s+puede(?:n)?\s+ser\s+desterrad)/;

const PREVENTION_NEGATE_REGEX = /\bno\s+puede(?:n)?\s+ser\s+anulad/;

const OPPONENT_OPTIONAL_CLAUSE_REGEX = /\btu\s+oponente\s+puede\b/;

const LEAVE_TRIGGER_CLAUSE_REGEX =
  /\b(?:cuando|si)\s+(?:[^,]{0,35}\s+)?(?:es|sea|fuera)\s+(?:destruid|barajad|desterrad)|cuando\s+(?:[^,]{0,30}\s+)?(?:sale|salga)\s+del\s+juego|cuando\s+entre\s+o\s+salga|al\s+salir\s+del\s+juego|al\s+ser\s+destruid/;

// Penalizaciones ("Si pierde la habilidad es destruido") NO son triggers beneficiosos al salir
const NEGATIVE_SELF_DESTROY_REGEX =
  /\bsi\s+pierde\s+(?:su|la)\s+habilidad\s+es\s+destruid|\bal\s+final\s+de(?:l|\s+este)\s+turno[,\s]+(?:es\s+destruid|destruyel|destierral)/;

function splitClauses(normAbility: string): string[] {
  return normAbility
    .split(/[.!;\n:]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Detecta si la cláusula ordena desterrar la PROPIA carta mencionándola por su nombre
 * (incluso con ligeras variaciones de ortografía como "Codex Arturicus" vs "Codex Artúricos"
 * o "desterrar a Cruz Templaria").
 */
function isSelfExileByCardName(clause: string, normCardName: string): boolean {
  if (!/\bdest(?:ierra|errar|ierre|ierral[oa])\b/.test(clause)) return false;
  if (/\boponente\b/.test(clause)) {
    // Si tiene "para" y después destierra oponente, no es solo auto-destierro
    const paraIdx = clause.indexOf(" para ");
    if (paraIdx !== -1 && /\bdest(?:ierra|errar|ierre)\b/.test(clause.slice(paraIdx + 6))) {
      return false;
    }
  }
  const tokens = normCardName
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !/^(para|como|este|esta|los|las|del|con)$/.test(w));
  if (tokens.length === 0) return false;

  // Coincidencia con el primer token significativo del nombre tras "destierra(r) (a)?"
  const stem = tokens[0]!.slice(0, Math.min(6, tokens[0]!.length));
  const re = new RegExp(`\\bdest(?:ierra|errar|ierre)\\s+(?:a\\s+)?${stem}`);
  if (re.test(clause)) return true;

  // Enclítico femenino/masculino cuando la cláusula menciona antes el nombre propio en tu cementerio/reserva
  if (
    /\b(?:en\s+tu\s+cementerio|en\s+tu\s+reserva)\b/.test(clause) &&
    /\bpuedes\s+desterrarl[oa]\b/.test(clause)
  ) {
    return true;
  }

  return false;
}

function isCostOnlyDestroyClause(clause: string): boolean {
  if (!OWN_SACRIFICE_ALLY_REGEX.test(clause) && !OWN_SACRIFICE_OTHER_REGEX.test(clause)) {
    return false;
  }
  const paraIdx = clause.indexOf(" para ");
  if (paraIdx !== -1) {
    const afterPara = clause.slice(paraIdx + 6);
    if (
      /\b(?:destru(?:ye(?:n)?|ir|ya(?:n)?|yel[oa]s?|irl[oa]s?)|sea(?:n)?\s+destruid[oa]s?)\b/.test(
        afterPara,
      )
    ) {
      return false;
    }
  }
  return true;
}

function isCostOnlyExileClause(clause: string, normCardName: string): boolean {
  const hasOwnExile =
    OWN_EXILE_ALLY_REGEX.test(clause) ||
    SELF_EXILE_REGEX.test(clause) ||
    EXILE_OWN_GRAVEYARD_REGEX.test(clause) ||
    isSelfExileByCardName(clause, normCardName) ||
    /\b(?:desterrar|destierra)\s+(?:una|un|dos|\d+)?\s*carta(?:s)?\s+de\s+tu\s+(?:mano|mazo)\b/.test(
      clause,
    ) ||
    /\b(?:desterrar|destierra)\s+la\s+primera\s+carta\s+de\s+tu\s+mazo\b/.test(clause);

  if (!hasOwnExile) return false;

  const paraIdx = clause.indexOf(" para ");
  if (paraIdx !== -1) {
    const afterPara = clause.slice(paraIdx + 6);
    if (/\bdest(?:ierra|errar|ierre|ierral[oa]s?|errarl[oa]s?)\b/.test(afterPara)) {
      return false;
    }
  }
  if (/\bdest(?:ierra|errar|ierre)[^,]*oponente/.test(clause)) {
    return false;
  }
  return true;
}

function extractRacesFromText(text: string): string[] {
  const found: string[] = [];
  for (const r of KNOWN_RACES) {
    if (r.pattern.test(text)) found.push(r.slug);
  }
  return found;
}

function extractSubtypesFromText(text: string): string[] {
  const found: string[] = [];
  for (const st of KNOWN_SUBTYPES) {
    if (st.pattern.test(text)) found.push(st.label);
  }
  return found;
}

const GENERIC_CARD_QUALIFIERS = new Set([
  "de",
  "del",
  "en",
  "al",
  "con",
  "sin",
  "que",
  "por",
  "para",
  "oponente",
  "rival",
  "mas",
  "menos",
  "igual",
  "menor",
  "mayor",
  "copia",
  "primera",
  "segunda",
  "tercera",
  "unica",
  "aliado",
  "aliados",
  "arma",
  "armas",
  "talisman",
  "talismanes",
  "totem",
  "totems",
  "oro",
  "oros",
  "carta",
  "cartas",
  "coste",
  "fuerza",
  "raza",
  "juego",
  "mano",
  "cementerio",
  "mazo",
  "destierro",
  "tipo",
  "otro",
  "otra",
  "propia",
  "propio",
  "basico",
  "inicial",
  "adicional",
  "mostrada",
  "descartada",
  "elegida",
  "elegido",
]);

function extractRequiredNameToken(text: string): string | null {
  // Detecta patrones de arquetipo por nombre como "una carta Fiesta", "cartas Fiesta", "una carta Tótem" (excluyendo genéricos)
  const m = /\b(?:una|un|dos|tres|\d+)?\s*cartas?\s+([a-z]{4,})\b/.exec(text);
  if (!m?.[1]) return null;
  const token = m[1];
  if (GENERIC_CARD_QUALIFIERS.has(token)) return null;
  // Ignorar si es un subtipo o raza ya reconocido
  if (KNOWN_RACES.some((r) => r.pattern.test(token))) return null;
  if (KNOWN_SUBTYPES.some((s) => s.pattern.test(token))) return null;
  return token;
}

function isSelfActionByName(clause: string, normCardName: string): boolean {
  const tokens = normCardName
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !/^(para|como|este|esta|los|las|del|con)$/.test(w));
  if (tokens.length === 0) return false;
  const stem = tokens[0]!.slice(0, Math.min(6, tokens[0]!.length));
  const re = new RegExp(`\\b(?:destru(?:ye|ir)|dest(?:ierra|errar)|baraj(?:a|ar))\\s+(?:a\\s+)?${stem}`);
  return re.test(clause);
}

export function extractLeaveTriggerEvents(clauses: string[], normCardName: string): LeaveEventType[] {
  const events = new Set<LeaveEventType>();

  for (const clause of clauses) {
    if (PREVENTION_DESTROY_REGEX.test(clause) || PREVENTION_EXILE_REGEX.test(clause)) continue;
    if (NEGATIVE_SELF_DESTROY_REGEX.test(clause)) continue;
    if (/\b(?:cuando|si)\s+[^,]{0,30}\boponente\b/.test(clause)) continue;
    if (/\bpuedes\s+destruir\b/.test(clause) && isSelfActionByName(clause, normCardName)) continue;

    if (
      /\bcuando\s+(?:[^,]{0,30}\s+)?(?:sale|salga)\s+del\s+juego\b|\bcuando\s+entre\s+o\s+salga\b|\bal\s+salir\s+del\s+juego\b/.test(
        clause,
      )
    ) {
      events.add("leave_any");
      continue;
    }

    const condMatch =
      /\b(?:cuando|si)\s+(?:[^,]{0,35}\s+)?(?:es|sea|fuera)\s+([^,]{0,45})|\bal\s+ser\s+([^,]{0,35})/.exec(
        clause,
      );
    if (!condMatch) continue;
    const condBody = (condMatch[1] ?? condMatch[2] ?? "").trim();

    // Descartar penalizaciones auto-negativas al morir (ej. Guerreros del Dragón: "Si es destruida, debes desterrarla.")
    // pero preservar triggers con coste de auto-destierro que dan beneficio (ej. Grifo Sacro: "puedes desterrarlo para buscar...")
    const afterCond = clause.slice(condMatch.index + condMatch[0].length);
    const hasPositiveAfter =
      /\b(?:roba|busca|destru|gana|pon|jueg|oponente|oro|baraja|recupera|sube|devuelv|anula|cancela)/.test(
        afterCond,
      );
    if (/\b(?:debes\s+)?desterrarl[oa]\b/.test(afterCond) && !hasPositiveAfter) {
      continue;
    }

    if (/\bdestruid/.test(condBody)) events.add("destroy");
    if (/\bbarajad/.test(condBody)) events.add("shuffle");
    if (/\bdesterrad/.test(condBody)) events.add("exile");
    if (/\bdevuelt|subid/.test(condBody)) events.add("bounce");
  }

  return [...events];
}

function extractScopeFromText(text: string): TargetScope {
  // Evitar contaminar tipos buscados con el portador o el descuento en Oros
  // (ej. Juramento Feérico: "Busca un Arma ... y juégala en un Aliado ... reduciendo su coste en 1 Oro")
  const cleanedForTypes = text
    .replace(/\b(?:en|a|sobre)\s+(?:un|una|el|al)\s+aliado(?:\s+portador)?(?:\s+que\s+controles)?\b/g, "")
    .replace(/\b(?:reduciendo\s+(?:su\s+)?coste\s+en|cuesta(?:n)?)\s+\d+\s+oros?(?:\s+menos)?\b/g, "")
    .replace(/\bgenera(?:r)?\s+\d+\s+oros?\b/g, "");

  const cardTypes = new Set<CardTypeScope>();
  if (/\baliados?\b/.test(cleanedForTypes)) cardTypes.add("aliado");
  if (/\barmas?\b/.test(cleanedForTypes)) cardTypes.add("arma");
  if (/\btalism(?:an|anes)\b/.test(cleanedForTypes)) cardTypes.add("talisman");
  if (/\btotems?\b/.test(cleanedForTypes)) cardTypes.add("totem");
  if (/\boros?\b/.test(cleanedForTypes)) {
    cardTypes.add("oro");
  }
  if (cardTypes.size === 0) cardTypes.add("any");

  const races = extractRacesFromText(text);
  const subtypes = extractSubtypesFromText(text);
  const requiredNameToken = extractRequiredNameToken(text);

  let minCost: number | null = null;
  let maxCost: number | null = null;
  const minMatch = /\bcoste\s+(\d+)\s+o\s+mas\b/.exec(text);
  if (minMatch) minCost = Number.parseInt(minMatch[1]!, 10);
  const maxMatch = /\bcoste\s+(\d+)\s+o\s+menos\b/.exec(text);
  if (maxMatch) maxCost = Number.parseInt(maxMatch[1]!, 10);
  const exactMatch = /\bcoste\s+(\d+)\b(?!\s+o\s+(?:mas|menos))/.exec(text);
  if (exactMatch && minCost === null && maxCost === null) {
    const c = Number.parseInt(exactMatch[1]!, 10);
    minCost = c;
    maxCost = c;
  }

  return {
    cardTypes: [...cardTypes],
    races,
    subtypes,
    minCost,
    maxCost,
    requiredNameToken,
  };
}

export function extractRecursionSpecs(
  clauses: string[],
  card: SemanticCardInput,
  normAbility: string,
): RecursionOrTutorSpec[] {
  const specs: RecursionOrTutorSpec[] = [];
  const isSelfExhume =
    /\b(?:si\s+este\s+\w+\s+esta\s+en\s+tu\s+cementerio|puedes\s+jugar(?:lo|la|\s+[^,.]{1,35})?\s+desde\s+tu\s+cementerio)\b/.test(
      normAbility,
    );

  for (const clause of clauses) {
    if (OPPONENT_OPTIONAL_CLAUSE_REGEX.test(clause)) continue;

    const putsIntoPlay =
      /\b(?:juegal[oa]|jugar(?:lo|la)?(?:\s+sin\s+pagar)?|sin\s+pagar\s+su\s+coste|pon(?:er)?(?:lo|la)?\s+en\s+(?:juego|tu\s+linea))\b/.test(
        clause,
      );
    const putsIntoHand = /\b(?:pon(?:er)?(?:lo|la)?|devolv(?:er|el[oa]))\s+[^.]*?(?:en|a)\s+tu\s+mano\b/.test(
      clause,
    );

    // 1. Reanimar o recuperar OTRA carta de TU Cementerio (a juego o a mano)
    // Excluye auto-exhumación (Lady Calvaur, Levitar Ciudad), cementerio oponente (Siroco) y destierro de cementerio (Martillo de Galehaut)
    const isGyToPlayOrHand =
      !isSelfExhume &&
      /\btu\s+(?:mazo\s+castillo\s+o\s+)?cementerio\b/.test(clause) &&
      !/\bcementerio\s+oponente\b/.test(clause) &&
      !/\bbaraja(?:r)?\b[^.]*?\ben\s+tu\s+mazo\b/.test(clause) &&
      (putsIntoPlay || putsIntoHand);

    if (isGyToPlayOrHand) {
      const scope = extractScopeFromText(clause);
      specs.push({
        kind: putsIntoPlay ? "reanimate" : "tutor_to_hand",
        fromZone: "cementerio",
        scope,
      });
    }

    // 2. Buscar en tu Mazo Castillo (a mano o al juego)
    if (
      /\bbusca(?:r)?\b/.test(clause) &&
      /\btu\s+mazo\s+castillo\b/.test(clause) &&
      !/\bmazo\s+castillo\s+oponente\b/.test(clause) &&
      !/\bbusca(?:r)?\s+(?:\d+|un|una)\s+oro\b/.test(clause) &&
      (putsIntoPlay || putsIntoHand)
    ) {
      const scope = extractScopeFromText(clause);
      const alreadyAddedSame =
        isGyToPlayOrHand &&
        specs.some(
          (s) =>
            s.fromZone === "cementerio" &&
            s.scope.minCost === scope.minCost &&
            s.scope.maxCost === scope.maxCost,
        );
      if (!alreadyAddedSame) {
        specs.push({
          kind: putsIntoPlay ? "play_from_deck" : "tutor_to_hand",
          fromZone: "mazo_castillo",
          scope,
        });
      }
    }

    // 3. Subir un Aliado propio a la mano (rebote reutilizable)
    if (
      OWN_BOUNCE_ALLY_REGEX.test(clause) &&
      /\b(?:subir|sube|devolver|devuelve)\b/.test(clause) &&
      card.typeSlug !== "talisman"
    ) {
      const prePara = clause.split(" para ")[0] ?? clause;
      specs.push({
        kind: "bounce_own",
        fromZone: "juego",
        scope: {
          cardTypes: ["aliado"],
          races: extractRacesFromText(prePara),
          subtypes: extractSubtypesFromText(prePara),
          minCost: null,
          maxCost: null,
          requiredNameToken: null,
        },
      });
    }
  }

  return specs;
}

function extractRampSpecs(clauses: string[]): RampEffectSpec[] {
  const specs: RampEffectSpec[] = [];

  for (const clause of clauses) {
    // 1. "genera(r) N oro(s) [para jugar/pagar ...]"
    const genMatch = /\bgenera(?:r)?\s+(\d+|un|una|dos|tres)\s+oros?(.*)$/.exec(clause);
    if (genMatch) {
      const rawAmt = genMatch[1]!;
      const amount =
        rawAmt === "un" || rawAmt === "una"
          ? 1
          : rawAmt === "dos"
            ? 2
            : rawAmt === "tres"
              ? 3
              : Number.parseInt(rawAmt, 10) || 1;
      const tail = (genMatch[2] ?? "").trim();
      const paraMatch = /\bpara\s+(?:jugar|pagar|bajar|aliados|armas|totems?|talism)?(.*)$/.exec(
        tail,
      );
      const scope = paraMatch
        ? extractScopeFromText(paraMatch[0])
        : { cardTypes: ["any" as const], races: [], subtypes: [], minCost: null, maxCost: null };
      specs.push({ amount, kind: "generate_gold", scope });
      continue;
    }

    // 2. "buscar/poner N oro en juego" (ramp general, aplica a cualquier carta)
    if (
      /\bbusca(?:r)?\s+(?:\d+|un|una)\s+oro\s+[^.]*?poner(?:lo)?\s+en\s+juego\b/.test(clause) ||
      /\bpon(?:er)?\s+(?:\d+|un|una)\s+oro\s+[^.]*?en\s+juego\b/.test(clause)
    ) {
      specs.push({
        amount: 1,
        kind: "put_gold_in_play",
        scope: { cardTypes: ["any"], races: [], subtypes: [], minCost: null, maxCost: null },
      });
      continue;
    }

    // 3. "cuesta(n) N oro(s) menos" / "reduce(n) el coste" / "reduciendo su coste en N oro(s)"
    const redMatch =
      /\b(?:cuesta(?:n)?\s+(\d+)\s+oros?\s+menos|reduce(?:n)?\s+(?:en\s+(\d+)\s+)?el\s+coste|reduciendo\s+(?:su\s+)?coste\s+en\s+(\d+))\b/.exec(
        clause,
      );
    if (redMatch) {
      const amount = Number.parseInt(redMatch[1] ?? redMatch[2] ?? redMatch[3] ?? "1", 10) || 1;
      specs.push({
        amount,
        kind: "reduce_cost",
        scope: extractScopeFromText(clause),
      });
      continue;
    }

    // 4. "sin pagar su coste" o "buscar un Aliado ... ponerlo en tu línea de defensa/juego" (ej. Cruz Templaria)
    if (
      /\bsin\s+pagar\s+su\s+coste\b/.test(clause) ||
      /\bbusca(?:r)?\s+(?:un|una)\s+(?:aliado|totem|arma)[^.]*?\bponer(?:lo|la)\s+en\s+(?:juego|tu\s+linea)\b/.test(
        clause,
      )
    ) {
      specs.push({
        amount: 2,
        kind: "play_free",
        scope: extractScopeFromText(clause),
      });
      continue;
    }

    // 5. "agrupa(r) ... oro(s)"
    if (/\bagrupa(?:r)?\s+(?:\d+|un|una|todos|hasta)?\s*(?:tus\s+)?oro/.test(clause)) {
      specs.push({
        amount: 1,
        kind: "untap_gold",
        scope: { cardTypes: ["any"], races: [], subtypes: [], minCost: null, maxCost: null },
      });
    }
  }

  return specs;
}

function extractSacrificeOutlets(clauses: string[], fromGraveyard: boolean): SacrificeOutletSpec[] {
  const outlets: SacrificeOutletSpec[] = [];

  for (const clause of clauses) {
    if (OPPONENT_OPTIONAL_CLAUSE_REGEX.test(clause)) continue;
    if (/\boponente\b[^,]{0,25}\b(?:destru|destierr|baraj)/.test(clause)) continue;

    const maxStrMatch = /\bfuerza\s+(\d+)\s+o\s+menos\b/.exec(clause);
    const maxStrength = maxStrMatch ? Number.parseInt(maxStrMatch[1]!, 10) : null;

    if (OWN_SACRIFICE_ALLY_REGEX.test(clause)) {
      const prePara = clause.split(" para ")[0] ?? clause;
      outlets.push({
        action: "destroy",
        targetType: "aliado",
        targetRaces: extractRacesFromText(prePara),
        fromGraveyard,
        maxStrength,
      });
    } else if (OWN_EXILE_ALLY_REGEX.test(clause)) {
      const prePara = clause.split(" para ")[0] ?? clause;
      outlets.push({
        action: "exile",
        targetType: "aliado",
        targetRaces: extractRacesFromText(prePara),
        fromGraveyard,
        maxStrength,
      });
    } else if (OWN_BOUNCE_ALLY_REGEX.test(clause)) {
      const prePara = clause.split(" para ")[0] ?? clause;
      const isShuffle = /\bbaraja(?:r)?\b/.test(prePara);
      outlets.push({
        action: isShuffle ? "shuffle" : "bounce",
        targetType: "aliado",
        targetRaces: extractRacesFromText(prePara),
        fromGraveyard,
        maxStrength,
      });
    }
  }

  return outlets;
}

function extractDeckRestrictions(
  card: SemanticCardInput,
  norm: string,
  rampSpecs: RampEffectSpec[],
  sacrificeOutlets: SacrificeOutletSpec[],
): DeckRestrictions {
  const requiredRaces = new Set<string>();
  const requiredSubtypes = new Set<string>();
  const requiresCardTypes = new Set<CardTypeScope>();

  // 1. Condiciones explícitas de raza ("si sólo controlas Aliados de raza X", "si controlas Aliados X")
  const condRaceMatches = norm.matchAll(
    /\bsi\s+(?:solo\s+)?controlas\s+(?:\d+\s+o\s+mas\s+)?aliados?\s+(?:de\s+raza\s+)?([a-z]+)/g,
  );
  for (const m of condRaceMatches) {
    for (const r of extractRacesFromText(m[1] ?? "")) requiredRaces.add(r);
  }

  // 2. Cartas de soporte que solo sirven a una raza ("tus aliados de raza X ganan/son...", "para pagar Aliados de raza X")
  if (card.typeSlug !== "aliado") {
    const supportRaceMatches = norm.matchAll(
      /\b(?:tus\s+(?:demas\s+)?aliados?|para\s+(?:jugar|pagar)\s+aliados?|un\s+aliado)\s+(?:de\s+raza\s+)?([a-z]+)/g,
    );
    for (const m of supportRaceMatches) {
      for (const r of extractRacesFromText(m[1] ?? "")) requiredRaces.add(r);
    }

    // 2b. Armas con restricción de portador ("su portador debe ser un Dragón", "si el portador es de raza Caballero" sin rama "si no es")
    const bearerMustMatch = norm.matchAll(
      /\b(?:el|su)\s+portador\s+debe\s+ser\s+(?:un\s+|una\s+|un\s+aliado\s+)?(?:de\s+raza\s+)?([a-z]+)/g,
    );
    for (const m of bearerMustMatch) {
      for (const r of extractRacesFromText(m[1] ?? "")) requiredRaces.add(r);
    }
    const hasNonBearerFallback = /\bsi\s+(?:el|su)\s+portador\s+no\s+es\b/.test(norm);
    if (!hasNonBearerFallback) {
      const bearerCondMatch = norm.matchAll(
        /\bsi\s+(?:el|su)\s+portador\s+es\s+(?:un\s+|una\s+|un\s+aliado\s+)?(?:de\s+raza\s+)?([a-z]+)/g,
      );
      for (const m of bearerCondMatch) {
        for (const r of extractRacesFromText(m[1] ?? "")) requiredRaces.add(r);
      }
    }
  }

  // 3. Sacrificio de aliado restringido a una raza específica (ej. Bendición Siniestra -> Faerie)
  for (const out of sacrificeOutlets) {
    for (const r of out.targetRaces) requiredRaces.add(r);
  }

  // 4. Ramp restringido únicamente a un tipo de carta (ej. Herrero -> solo Armas; Amenhotep -> Tótem/Sacerdote)
  if (rampSpecs.length > 0) {
    const allSpecificTypes = rampSpecs.every(
      (s) => s.scope.cardTypes.length > 0 && !s.scope.cardTypes.includes("any"),
    );
    if (allSpecificTypes) {
      const uniqueTypes = new Set(rampSpecs.flatMap((s) => s.scope.cardTypes));
      // Solo marcar requerimiento de soporte cuando exige Armas o Tótems (no Aliados, que todo mazo tiene)
      if (uniqueTypes.size === 1 && (uniqueTypes.has("arma") || uniqueTypes.has("totem"))) {
        for (const t of uniqueTypes) requiresCardTypes.add(t);
      }
    }
    for (const s of rampSpecs) {
      if (s.scope.races.length > 0 && s.scope.cardTypes.includes("aliado") && s.scope.cardTypes.length === 1) {
        for (const r of s.scope.races) requiredRaces.add(r);
      }
    }
  }

  // 5. Condiciones de Tótem o Arma explícitas ("si controlas uno o más Tótem", "destruye un Arma que controles")
  if (/\bsi\s+controlas\s+(?:\d+|un|uno|una|dos)(?:\s+o\s+mas)?\s+totems?\b/.test(norm)) {
    requiresCardTypes.add("totem");
  }
  if (
    /\b(?:destruye|destruir|busca(?:r)?)\s+(?:un|una)\s+arma\s+(?:que\s+controles|en\s+tu\s+mazo)\b/.test(
      norm,
    )
  ) {
    requiresCardTypes.add("arma");
  }

  // 6. Condiciones de subtipo ("si controlas 2 o más cartas Sidhe", "tus Aliados Minotauro")
  const subtypeCond = /\b(?:si\s+controlas\s+[^,]{0,25}|tus\s+(?:demas\s+)?aliados?\s+)(draco|sir|sidhe|minotauro|amazona|goblin|musa|crom)s?\b/.exec(
    norm,
  );
  if (subtypeCond) {
    for (const st of extractSubtypesFromText(subtypeCond[1] ?? "")) requiredSubtypes.add(st);
  }

  // 7. Requerimiento de familia por nombre (ej. "carta Fiesta" en Fiesta de Mayo)
  const requiredNameToken = extractRequiredNameToken(norm);

  return {
    requiredRaces: [...requiredRaces],
    requiredSubtypes: [...requiredSubtypes],
    requiresCardTypes: [...requiresCardTypes],
    requiredNameToken,
  };
}

function buildCompactSummary(
  roles: FunctionalRole[],
  keywords: KeywordTag[],
  typeSlug: string,
  isBasicGold: boolean,
): string {
  if (isBasicGold) return "Oro básico sin habilidad";
  const parts: string[] = [];
  if (keywords.includes("imbloqueable") && !roles.includes("evasion_unblockable")) {
    parts.push("Imbloqueable");
  }
  if (keywords.includes("furia") && !roles.includes("haste_aggro")) {
    parts.push("Furia");
  }
  for (const role of roles.slice(0, 4)) {
    const label = FUNCTIONAL_ROLE_META[role].shortLabel;
    if (!parts.includes(label)) parts.push(label);
  }
  if (parts.length === 0) {
    return typeSlug === "oro" ? "Oro con habilidad pasiva" : "Efecto utilitario";
  }
  return parts.join(" · ");
}

/**
 * Parser semántico determinista v5 para textos oficiales de Mitos y Leyendas Primer Bloque.
 * Distingue estrictamente costes propios (auto-destierro, auto-sacrificio) de efectos ofensivos
 * y extrae restricciones de tipo/raza/coste (`restrictions`, `rampSpecs`, `sacrificeOutlets`).
 */
export function parseCardSemantics(card: SemanticCardInput): CardSemantics {
  const rawAbility = (card.ability ?? "").trim();
  const norm = normalizeCardName(rawAbility);
  const normName = normalizeCardName(card.name);
  const clauses = splitClauses(norm);

  const roles = new Set<FunctionalRole>();
  const triggers = new Set<TriggerType>();
  const activationCosts = new Set<ActivationCostType>();
  const keywords = new Set<KeywordTag>();
  const zones = new Set<ZoneTag>();
  const produces = new Set<SynergySignal>();
  const consumes = new Set<SynergySignal>();
  const referencedSubtypes = new Set<string>();

  if (card.isUnique || UNIQUE_NORM_REGEX.test(norm)) keywords.add("unico");
  if (card.isOroInicial) keywords.add("oro_inicial");

  if (card.subtypes) {
    for (const st of card.subtypes.split(",")) {
      const trimmed = st.trim();
      if (trimmed) referencedSubtypes.add(trimmed);
    }
  }
  for (const st of KNOWN_SUBTYPES) {
    if (st.pattern.test(norm) || st.pattern.test(normName)) {
      referencedSubtypes.add(st.label);
    }
  }

  const emptyRestrictions: DeckRestrictions = {
    requiredRaces: [],
    requiredSubtypes: [],
    requiresCardTypes: [],
    requiredNameToken: null,
  };

  if (card.isBasicGold || norm.length === 0) {
    return {
      schemaVersion: SEMANTICS_SCHEMA_VERSION,
      source: "deterministic",
      roles: [],
      triggers: [],
      activationCosts: [],
      keywords: [...keywords],
      zones: card.typeSlug === "oro" ? ["reserva_oros"] : [],
      produces:
        card.typeSlug === "aliado" && card.cost !== null && card.cost <= 3 ? ["tribal_board"] : [],
      consumes: card.typeSlug === "aliado" && (card.cost ?? 0) >= 5 ? ["gold_ramp"] : [],
      referencedSubtypes: [...referencedSubtypes],
      restrictions: emptyRestrictions,
      rampSpecs: [],
      sacrificeOutlets: [],
      leaveTriggerEvents: [],
      recursionSpecs: [],
      abilities: [],
      grantsUnblockable: false,
      selfExileCost: false,
      summary: buildCompactSummary([], [...keywords], card.typeSlug, Boolean(card.isBasicGold)),
    };
  }

  // =========================================================================
  // 1. KEYWORDS Y ZONAS
  // =========================================================================
  let grantsUnblockable = false;
  if (
    /\bimbloqueable\b/.test(norm) ||
    /\b(?:un\s+|los\s+)?aliados?\s+oponentes?\s+no\s+puede(?:n)?\s+(?:ser\s+declarad[oa]s?\s+)?bloquea(?:r|dor(?:es)?)\b/.test(
      norm,
    ) ||
    /\bcancela\s+(?:el\s+ataque\s+o\s+)?(?:el\s+)?bloqueo\s+de\s+un\s+aliado\s+oponente\b/.test(norm)
  ) {
    if (
      card.typeSlug !== "aliado" ||
      /\b(?:otro\s+aliado|un\s+aliado|tus\s+(?:demas\s+)?aliados?|hasta\s+dos\s+aliados?)[^.]*?\bimbloqueable/.test(
        norm,
      ) ||
      /\b(?:un\s+|los\s+)?aliados?\s+oponentes?\s+no\s+puede(?:n)?\s+(?:ser\s+declarad[oa]s?\s+)?bloquea(?:r|dor(?:es)?)\b/.test(
        norm,
      ) ||
      /\bcancela\s+(?:el\s+ataque\s+o\s+)?(?:el\s+)?bloqueo\s+de\s+un\s+aliado\s+oponente\b/.test(norm)
    ) {
      grantsUnblockable = true;
    } else {
      keywords.add("imbloqueable");
    }
    roles.add("evasion_unblockable");
  }

  if (
    /\b(?:puede(?:n)?|debe(?:n)?)\s+atacar\s+(?:cuando|en\s+el\s+turno\s+que|el\s+turno\s+que)\s+entra(?:n)?\s+en\s+juego\b|\bfuria\b/.test(
      norm,
    )
  ) {
    keywords.add("furia");
    roles.add("haste_aggro");
  }
  if (/\bindestructible/.test(norm)) keywords.add("indestructible");
  if (/\bindesterrable/.test(norm)) keywords.add("indesterrable");
  if (/\binafectable\b|\bno\s+puede(?:n)?\s+ser\s+afectad/.test(norm)) keywords.add("inafectable");
  if (
    /\b(?:si\s+este\s+\w+\s+esta\s+en\s+tu\s+cementerio|puedes\s+jugar(?:lo|la|[^.]{1,35})?\s+desde\s+tu\s+cementerio|desde\s+tu\s+cementerio\s+sin\s+pagar)\b/.test(
      norm,
    )
  ) {
    keywords.add("exhumar_cementerio");
  }

  if (/\bmano\b/.test(norm)) zones.add("mano");
  if (/\bcementerio/.test(norm)) zones.add("cementerio");
  if (/\bmazo\s+castillo\b/.test(norm)) zones.add("mazo_castillo");
  if (/\bdestierro\b|\bdesterrad/.test(norm)) zones.add("destierro");
  if (/\breserva\s+de\s+oro|\bzona\s+de\s+oro/.test(norm)) zones.add("reserva_oros");
  if (/\blinea\s+de\s+ataque\b/.test(norm)) zones.add("linea_ataque");
  if (/\blinea\s+de\s+defensa\b/.test(norm)) zones.add("linea_defensa");

  // =========================================================================
  // 2. DISPARADORES (TRIGGERS) Y COSTES
  // =========================================================================
  if (/\bcuando\s+(?:[^.]{0,30}\s+)?entr[ea](?:n)?\s+en\s+juego\b|\bcuando\s+entre\s+o\s+salga\b/.test(norm)) {
    triggers.add("on_enter");
  }
  if (/\bcuando\s+(?:[^.]{0,30}\s+)?(?:es|sea)\s+declarad[oa]\s+atacante\b|\bal\s+atacar\b/.test(norm)) {
    triggers.add("on_attack");
  }
  if (
    /\bsi\s+(?:[^.]{0,25}\s+)?(?:hizo|hace)\s+dano\s+al\s+mazo|\bcuando\s+(?:[^.]{0,25}\s+)?bloque[ae]\b/.test(
      norm,
    )
  ) {
    triggers.add("on_block_or_damage");
  }
  if (/\ben\s+tu\s+fase\s+de\s+vigilia\b/.test(norm)) {
    triggers.add("vigilia_activated");
  }
  if (/\ben\s+respuesta\b|\bguerra\s+de\s+talismanes\b/.test(norm)) {
    triggers.add("response_war");
  }
  if (/\ben\s+(?:tu|la)\s+fase\s+final\b|\bal\s+final\s+de(?:l|\s+este)\s+turno\b/.test(norm)) {
    triggers.add("final_phase");
  }
  if (keywords.has("exhumar_cementerio")) {
    triggers.add("from_graveyard");
  }
  if (/\bmientras\s+[^.]{0,40}\s+(?:este\s+en\s+juego|controles)\b|\bsi\s+este\s+oro\s+esta\s+en\s+tu\s+reserva\b/.test(norm)) {
    triggers.add("static_aura");
  }

  if (OWN_EXILE_ALLY_REGEX.test(norm)) activationCosts.add("exile_ally_own");
  if (OWN_BOUNCE_ALLY_REGEX.test(norm)) activationCosts.add("bounce_ally_own");
  if (EXILE_OWN_GRAVEYARD_REGEX.test(norm)) activationCosts.add("exile_graveyard");
  if (/\bbota(?:r)?\s+(?:\d+|un|una|dos|tres|cuatro)\s+carta(?:s)?\s+de\s+tu\s+mazo\b/.test(norm)) {
    activationCosts.add("self_mill");
  }
  if (SELF_SHUFFLE_REGEX.test(norm)) activationCosts.add("shuffle_self");
  if (/\bsolo\s+controlas\s+aliados\s+(?:de\s+raza\s+)?\w+/.test(norm)) {
    activationCosts.add("require_tribal_only");
  }

  let selfExileCost = false;

  // =========================================================================
  // 3. ANÁLISIS POR CLÁUSULA (COSTE PROPIO vs. EFECTO REAL)
  // =========================================================================
  for (const clause of clauses) {
    const isOpponentOptional = OPPONENT_OPTIONAL_CLAUSE_REGEX.test(clause);

    if (SELF_EXILE_REGEX.test(clause) || isSelfExileByCardName(clause, normName)) {
      activationCosts.add("exile_self");
      selfExileCost = true;
    }

    // Trigger positivo al salir / ser destruido (excluyendo prevenciones, oponentes y penalizaciones como Herrero)
    if (
      LEAVE_TRIGGER_CLAUSE_REGEX.test(clause) &&
      !PREVENTION_DESTROY_REGEX.test(clause) &&
      !PREVENTION_EXILE_REGEX.test(clause) &&
      !NEGATIVE_SELF_DESTROY_REGEX.test(clause) &&
      !/\b(?:cuando|si)\s+[^,]{0,30}\boponente\b/.test(clause)
    ) {
      triggers.add("on_leave_or_destroy");
    }

    // Sacrificio propio de Aliado
    if (
      !isOpponentOptional &&
      !/\boponente\b[^,]{0,25}\bdestru/.test(clause) &&
      OWN_SACRIFICE_ALLY_REGEX.test(clause)
    ) {
      activationCosts.add("sac_ally_own");
    }

    // Pagar Oro / Descartar mano propia
    if (
      !isOpponentOptional &&
      /\bpagar\s+(?:\d+|un|una|este|el\s+coste|cualquier|dos|tres|a\s+\w+)\b|\bmover\s+este\s+oro\s+a\s+tu\s+zona\s+de\s+oro\s+pagado\b/.test(
        clause,
      )
    ) {
      activationCosts.add("pay_gold");
    }
    if (
      !isOpponentOptional &&
      !/\b(?:oponente|rival|cada\s+jugador)\b/.test(clause) &&
      !/\bde\s+tu\s+mazo\b/.test(clause) &&
      /\bdescarta(?:r|s)?\s+(?:\d+|una|un|dos|tres|cuatro)\s*carta(?:s)?(?:\s+de\s+tu\s+mano)?\b/.test(
        clause,
      )
    ) {
      activationCosts.add("discard_hand");
    }

    // DESTRUIR RIVAL/MESA
    if (
      /\b(?:destru(?:ye(?:n)?|ir|ya(?:n)?|ira(?:n)?|yel[oa]s?|irl[oa]s?)|sea(?:n)?\s+destruid[oa]s?)\b/.test(
        clause,
      ) &&
      !PREVENTION_DESTROY_REGEX.test(clause) &&
      !NEGATIVE_SELF_DESTROY_REGEX.test(clause) &&
      !isCostOnlyDestroyClause(clause) &&
      !/\b(?:si|cuando)\s+[^,]{0,35}\s+(?:es|sea|fuera)\s+destruid/.test(clause)
    ) {
      roles.add("destroy");
    }

    // DESTERRAR RIVAL/MESA (excluye estrictamente auto-destierro por nombre, coste o fin de turno)
    if (
      /\bdest(?:ierra|errar|ierre|ierral[oa]s?|errarl[oa]s?)\b/.test(clause) &&
      !PREVENTION_EXILE_REGEX.test(clause) &&
      !isCostOnlyExileClause(clause, normName)
    ) {
      roles.add("exile");
    }

    // BARAJAR / COUNTER / REBOTAR (incluye Capa de Invisibilidad: "esta es barajada en su mazo castillo")
    const isGraveyardRecycle =
      /\bbaraja(?:r|lo|la)?\s+[^.]*?\bde\s+(?:tu|su)\s+cementerio\b/.test(clause) ||
      /\bde\s+tu\s+cementerio\s+en\s+tu\s+mazo\b/.test(clause);
    const isDeckReshuffleAfterLook =
      /\bbaraja(?:r)?\s+(?:tu|su|las\s+cartas\s+mostradas|las\s+demas)\s+[^.]*?mazo\b/.test(clause);
    const isOwnHandShuffle = /\bbaraja(?:r)?\s+[^.]*?\bde\s+tu\s+mano\b/.test(clause);

    if (
      !isGraveyardRecycle &&
      !isDeckReshuffleAfterLook &&
      !isOwnHandShuffle &&
      !SELF_SHUFFLE_REGEX.test(clause) &&
      !OWN_BOUNCE_ALLY_REGEX.test(clause) &&
      (/\bbaraja(?:r)?\s+(?:un|una|uno|todos|hasta|el|la)\s+[^.]*?(?:aliado|carta|arma|totem|oro|en\s+juego|oponente)/.test(
        clause,
      ) ||
        /\bes\s+barajad[oa]\s+en\s+(?:su|el)\s+mazo\b/.test(clause) ||
        /\b(?:sube|subir|devuelve|devolver)\s+(?:un|una|todos|hasta)?\s*[^.]*?(?:oponente|en\s+juego)[^.]*?a\s+la\s+mano\b/.test(
          clause,
        ) ||
        /\bparte\s+inferior\s+del\s+mazo\s+castillo\s+de\s+su\s+dueno\b/.test(clause) ||
        /\bponer(?:lo|la)?\s+en\s+(?:la\s+parte\s+(?:superior|inferior)\s+del\s+mazo\s+castillo\s+(?:oponente|de\s+su\s+dueno)|el\s+mazo\s+castillo\s+oponente)\b/.test(
          clause,
        ))
    ) {
      roles.add("bounce_shuffle");
    }

    // ANULAR / CANCELAR HABILIDAD
    if (
      !isOpponentOptional &&
      ((/\banul(?:a(?:n|r|lo|la)?|e(?:n)?)\b/.test(clause) && !PREVENTION_NEGATE_REGEX.test(clause)) ||
        /\bcancela(?:r)?\s+la\s+habilidad\b/.test(clause) ||
        /\bpierd[ae](?:n)?\s+su(?:s)?\s+habilidad/.test(clause))
    ) {
      roles.add("negate_cancel");
    }

    // ROBAR / ACELERAR MANO (incluye "robar 2" sin la palabra "cartas", como Cuna de Wurms)
    if (
      /\brob(?:a(?:n|r)?|e(?:n)?)\s+(?:\d+|un|una|dos|tres|cuatro|tantas)(?:\s+carta)?/.test(
        clause,
      ) ||
      (/\bmira(?:r)?\s+las\s+\d+\s+primeras\s+cartas\s+de\s+tu\s+mazo/.test(clause) &&
        /\b(?:en|a)\s+tu\s+mano\b/.test(clause)) ||
      (/\bmostra(?:r)?\s+las\s+\d+\s+primeras\s+cartas\s+de\s+tu\s+mazo/.test(clause) &&
        /\b(?:en|a)\s+tu\s+mano\b/.test(clause))
    ) {
      roles.add("draw");
    }

    // BUSCAR / TUTOR
    const isOpponentDeckDisrupt =
      /\bmazo\s+castillo\s+oponente\b/.test(clause) && !/\bbajo\s+tu\s+control\b/.test(clause);
    if (
      !isOpponentDeckDisrupt &&
      (/\bbusca(?:r)?\s+[^.]*?en\s+tu\s+mazo\s+castillo\b/.test(clause) ||
        (/\bbusca(?:r)?\s+[^.]*?mazo\s+castillo\s+oponente\b/.test(clause) &&
          /\bbajo\s+tu\s+control\b/.test(clause)) ||
        (/\bbusca(?:r)?\s+(?:un|una|hasta)\s+(?:aliado|oro|arma|talisman|totem|carta|copia)/.test(
          clause,
        ) &&
          !/\boponente\b/.test(clause)))
    ) {
      roles.add("tutor");
    }

    // BUFF DE FUERZA
    if (
      /\b(?:gana(?:n|r)?|gane(?:n)?)\s+(?:\d+|un|una|dos|tres|x)\s+(?:a\s+la\s+fuerza|de\s+fuerza)\b/.test(
        clause,
      ) ||
      /\+\s*\d+\s+(?:a\s+la\s+)?fuerza\b/.test(clause) ||
      /\baumenta(?:n|r)?\s+(?:su\s+)?fuerza\b/.test(clause)
    ) {
      roles.add("buff");
    }

    // DEBUFF / FRENO DE COMBATE
    if (
      /\bpierd[ae](?:n)?\s+(?:[^.]{0,25}\s+)?(?:\d+\s+a\s+la\s+fuerza|sus\s+modificadores\s+de\s+fuerza|fuerza)\b/.test(
        clause,
      ) ||
      /-\d+\s+(?:a\s+la\s+)?fuerza\b/.test(clause) ||
      /\bno\s+puede(?:n)?\s+(?:atacar|bloquear)\b/.test(clause) ||
      /\bvuelv[ae](?:n)?\s+a\s+la\s+linea\s+de\s+defensa\b/.test(clause) ||
      /\bfuerza\s+(?:pasa\s+a\s+ser|es)\s+[01]\b|\btenga(?:n)?\s+fuerza\s+[01]\b/.test(clause)
    ) {
      roles.add("debuff");
    }

    // RECURSIÓN DE CEMENTERIO
    if (
      /\b(?:si\s+este\s+\w+\s+esta\s+en\s+tu\s+cementerio|jugar(?:lo|la|[^.]{1,35})?\s+desde\s+tu\s+cementerio)\b/.test(
        clause,
      ) ||
      /\bde\s+tu\s+cementerio\s+[^.]*?(?:en\s+tu\s+mano|a\s+tu\s+mano|en\s+juego|en\s+tu\s+linea|sin\s+pagar)\b/.test(
        clause,
      ) ||
      /\b(?:busca(?:r)?|elige|elegir)\s+[^.]*?en\s+tu\s+cementerio\s+[^.]*?(?:en\s+tu\s+mano|en\s+juego|juegal[oa]|jugar(?:lo|la)?|sin\s+pagar)\b/.test(
        clause,
      )
    ) {
      roles.add("graveyard_recursion");
    }

    // RECICLAR DEL CEMENTERIO AL MAZO CASTILLO
    if (
      /\bbaraja(?:r)?\s+[^.]*?de\s+(?:tu|su)\s+cementerio\s+en\s+(?:tu|su)\s+mazo\b/.test(clause) ||
      /\bde\s+tu\s+cementerio\s+en\s+(?:la\s+parte\s+(?:superior|inferior)\s+de\s+)?tu\s+mazo\b/.test(
        clause,
      )
    ) {
      roles.add("recycle_deck");
    }

    // DAÑO DIRECTO / BOTAR / DESCARTE OPONENTE (no confundir "tu oponente destierre una de sus cartas en juego" con mill de mazo)
    if (
      !isOpponentOptional &&
      (/\b(?:tu\s+)?oponente\s+(?:debe\s+)?(?:bota(?:r)?|bote(?:n)?|descarta(?:r)?|descarte(?:n)?)\b/.test(
        clause,
      ) ||
        /\b(?:tu\s+)?oponente\s+destierr[ae]\s+[^.]*?mazo\b/.test(clause) ||
        /\b(?:tu\s+)?oponente\s+debe\s+elegir\s+entre\s+(?:descartar|botar)\b/.test(clause) ||
        /\bcada\s+jugador\s+bota\b/.test(clause) ||
        /\bdescarta(?:r)?\s+[^.]*?mano\s+de\s+tu\s+oponente\b/.test(clause) ||
        /\bdesterrar\s+[^.]*?mazo\s+castillo\s+oponente\b/.test(clause) ||
        /\boponente\s+[^.]*?\b(?:bota|bote)\s+(?:\d+|un|una|tantas)\s+carta/.test(clause))
    ) {
      roles.add("mill_opponent");
    }

    // AUTO-BOTAR / ALIMENTAR CEMENTERIO PROPIO
    if (
      !isOpponentOptional &&
      (/\bbota(?:r)?\s+(?:\d+|un|una|dos|tres)\s+carta(?:s)?\s+de\s+tu\s+mazo\b/.test(clause) ||
        /\bponer(?:la|lo|las|los)?\s+en\s+tu\s+cementerio\b/.test(clause) ||
        (/\bdescarta(?:r)?\s+(?:\d+|un|una|dos|tres)\s+carta(?:s)?\s+de\s+tu\s+mano\b/.test(
          clause,
        ) &&
          !/\boponente\b/.test(clause)) ||
        /\bpon\s+una\s+en\s+tu\s+mano\s+y\s+la\s+otra\s+en\s+tu\s+cementerio\b/.test(clause))
    ) {
      roles.add("self_mill_discard");
    }

    // PROTECCIÓN / PREVENCIÓN DE DAÑO (incluye Codex Arturicus: "reducir todo el daño a 0" y plurales "indestructibles")
    if (
      /\b(?:indestructibles?|indesterrables?|inafectables?|no\s+puede(?:n)?\s+ser\s+(?:afectad|destruid|desterrad|anulad|bloquead)[oa]s?|preven(?:ir)?\s+(?:que|todo\s+el\s+dano|el\s+dano)|reduc(?:ir|e)\s+(?:todo\s+)?el\s+dano\s+a\s+0)\b/.test(
        clause,
      )
    ) {
      roles.add("protection");
    }
  }

  // Regla multi-cláusula: mirar/mostrar cartas superiores del Mazo Castillo y poner en Mano
  if (
    /\b(?:mira(?:r)?|mostra(?:r)?)\s+las\s+(?:\d+|dos|tres|cuatro|cinco)\s+primeras\s+cartas\s+de\s+tu\s+mazo\b/.test(
      norm,
    ) &&
    /\b(?:pon(?:er)?(?:la|lo|una)?\s+[^.]*?(?:en|a)\s+tu\s+mano)\b/.test(norm)
  ) {
    roles.add("draw");
  }

  // =========================================================================
  // 4. EXTRACCIÓN DE ESPECIFICACIONES CON SCOPE (RAMP, SACRIFICIO, SALIDA, RECURSIÓN, RESTRICCIONES)
  // =========================================================================
  const leaveTriggerEvents = extractLeaveTriggerEvents(clauses, normName);
  if (leaveTriggerEvents.length > 0) {
    triggers.add("on_leave_or_destroy");
    roles.add("leave_trigger");
  } else {
    triggers.delete("on_leave_or_destroy");
    roles.delete("leave_trigger");
  }

  const rampSpecs = extractRampSpecs(clauses);
  if (rampSpecs.length > 0) {
    roles.add("gold_ramp");
  }

  const sacrificeOutlets = extractSacrificeOutlets(clauses, triggers.has("from_graveyard"));
  if (sacrificeOutlets.length > 0) {
    roles.add("sacrifice_outlet");
  }

  const recursionSpecs = extractRecursionSpecs(clauses, card, norm);

  const restrictions = extractDeckRestrictions(card, norm, rampSpecs, sacrificeOutlets);

  // =========================================================================
  // 5. SEÑALES PRODUCE / CONSUME PARA EL MOTOR DE SINERGIAS
  // =========================================================================
  const isAlly = card.typeSlug === "aliado";
  const cost = card.cost ?? 0;

  if (leaveTriggerEvents.length > 0) {
    produces.add("leave_or_death_value");
  }
  if (sacrificeOutlets.length > 0) {
    produces.add("sac_ally_outlet");
    consumes.add("leave_or_death_value");
  }

  // graveyard_fuel: SOLO alimentadores reales de cementerio (self-mill o descarte de mano), NO sacrificio ocasional
  if (
    roles.has("self_mill_discard") ||
    activationCosts.has("discard_hand") ||
    activationCosts.has("self_mill")
  ) {
    produces.add("graveyard_fuel");
  }
  // graveyard_payoff: SOLO cartas con valor real desde cementerio (auto-exhumar, reanimación dirigida o desterrar del cementerio)
  // Excluye recicladores genéricos al mazo como Kilgharrah
  const hasRealGyPayoff =
    keywords.has("exhumar_cementerio") ||
    recursionSpecs.some((r) => r.fromZone === "cementerio") ||
    activationCosts.has("exile_graveyard");
  if (hasRealGyPayoff) {
    produces.add("graveyard_payoff");
    consumes.add("graveyard_fuel");
  }

  if (rampSpecs.length > 0) {
    produces.add("gold_ramp");
  }
  if (card.typeSlug !== "oro" && cost >= 4) {
    produces.add("high_cost_finisher");
    consumes.add("gold_ramp");
  }

  if (
    isAlly &&
    triggers.has("on_enter") &&
    (roles.has("draw") ||
      roles.has("tutor") ||
      roles.has("destroy") ||
      roles.has("exile") ||
      roles.has("gold_ramp") ||
      roles.has("bounce_shuffle") ||
      roles.has("mill_opponent"))
  ) {
    produces.add("etb_value");
  }

  if (recursionSpecs.length > 0) {
    produces.add("bounce_or_reanimate_ally");
    consumes.add("etb_value");
  }

  if (isAlly && card.cost !== null && card.cost <= 3) {
    produces.add("tribal_board");
  }
  if (
    activationCosts.has("require_tribal_only") ||
    /\btus\s+(?:demas\s+)?aliados\s+(?:de\s+raza|draco|sir|minotauro|sidhe|amazona|goblin|musa)\b/.test(
      norm,
    ) ||
    /\bpor\s+cada\s+aliado\b/.test(norm) ||
    referencedSubtypes.size > 0
  ) {
    produces.add("tribal_payoff");
    consumes.add("tribal_board");
  }

  if (roles.has("draw") || roles.has("tutor")) {
    produces.add("card_draw_engine");
  }
  if (activationCosts.has("discard_hand")) {
    consumes.add("card_draw_engine");
    produces.add("hand_discard_cost");
  }

  if (keywords.has("imbloqueable") || keywords.has("furia")) {
    produces.add("combat_evasion_or_haste");
  }
  if (
    roles.has("buff") ||
    grantsUnblockable ||
    triggers.has("on_attack") ||
    triggers.has("on_block_or_damage")
  ) {
    produces.add("combat_buff_or_attack_trigger");
    if (roles.has("buff") || card.typeSlug === "arma") {
      consumes.add("combat_evasion_or_haste");
    }
  }

  if (card.typeSlug === "arma" || /\barma(?:s)?\b/.test(norm)) {
    produces.add("weapon_synergy");
    if (/\bporta(?:r)?\s+un\s+arma|\bjugar\s+armas|\bbusca(?:r)?\s+un\s+arma/.test(norm)) {
      consumes.add("weapon_synergy");
    }
  }
  if (card.typeSlug === "totem" || /\btotem(?:s)?\b/.test(norm)) {
    produces.add("totem_synergy");
    if (/\bcontrolas\s+[^.]*?totem|\bjugar\s+totem|\bbusca(?:r)?\s+un\s+totem/.test(norm)) {
      consumes.add("totem_synergy");
    }
  }

  const rolesList = [...roles];
  const keywordsList = [...keywords];
  const abilities = parseAtomicAbilities(card);

  // Etiquetas dirigidas v9 (Enables -> Payoffs) inferidas deterministamente
  const comboEnables = new Set<ComboTag>();
  const comboPayoffs = new Set<ComboTag>();

  if (card.typeSlug === "aliado" && triggers.has("on_enter")) {
    comboPayoffs.add("ally_enter_etb");
    comboEnables.add("ally_enter_etb");
  }
  if (leaveTriggerEvents.length > 0) {
    comboPayoffs.add("ally_leave_value");
  }
  if (sacrificeOutlets.length > 0) {
    comboEnables.add("ally_leave_value");
  }
  if (triggers.has("on_attack") || triggers.has("on_block_or_damage")) {
    comboPayoffs.add("ally_attack_trigger");
  }
  if (roles.has("self_mill_discard") || activationCosts.has("discard_hand") || activationCosts.has("self_mill")) {
    comboEnables.add("graveyard_fill");
    comboEnables.add("hand_discard");
  }
  if (
    roles.has("graveyard_recursion") ||
    keywords.has("exhumar_cementerio") ||
    triggers.has("from_graveyard")
  ) {
    comboPayoffs.add("graveyard_fill");
    comboEnables.add("graveyard_play");
  }
  if (roles.has("gold_ramp") || rampSpecs.some((r) => r.kind === "generate_gold" || r.kind === "put_gold_in_play")) {
    comboEnables.add("gold_acceleration");
  }
  if (rampSpecs.some((r) => r.kind === "reduce_cost" || r.kind === "play_free")) {
    comboEnables.add("cost_reduction");
  }
  if (card.typeSlug === "aliado" && (card.cost ?? 0) >= 4) {
    comboPayoffs.add("gold_acceleration");
    comboPayoffs.add("cost_reduction");
  }
  if (card.typeSlug === "arma") {
    comboEnables.add("weapon_equip");
  } else if (/\barma(?:s)?\b/.test(norm)) {
    comboPayoffs.add("weapon_equip");
  }
  if (card.typeSlug === "totem") {
    comboEnables.add("totem_board");
  } else if (/\btotem(?:s)?\b/.test(norm)) {
    comboPayoffs.add("totem_board");
  }
  if (roles.has("draw")) {
    comboEnables.add("card_draw_engine");
  }
  if (activationCosts.has("discard_hand")) {
    comboPayoffs.add("card_draw_engine");
  }
  if (recursionSpecs.some((r) => r.kind === "bounce_own")) {
    comboEnables.add("bounce_own_ally");
    comboEnables.add("ally_enter_etb");
  }
  if (keywords.has("furia") || roles.has("haste_aggro")) {
    comboEnables.add("furia_extra_attack");
  }
  if (grantsUnblockable || keywords.has("imbloqueable")) {
    comboEnables.add("unblockable_evasion");
  }

  return {
    schemaVersion: SEMANTICS_SCHEMA_VERSION,
    source: "deterministic",
    roles: rolesList,
    triggers: [...triggers],
    activationCosts: [...activationCosts],
    keywords: keywordsList,
    zones: [...zones],
    produces: [...produces],
    consumes: [...consumes],
    comboEnables: [...comboEnables],
    comboPayoffs: [...comboPayoffs],
    referencedSubtypes: [...referencedSubtypes],
    restrictions,
    rampSpecs,
    sacrificeOutlets,
    leaveTriggerEvents,
    recursionSpecs,
    abilities,
    grantsUnblockable,
    selfExileCost,
    summary: buildCompactSummary(rolesList, keywordsList, card.typeSlug, Boolean(card.isBasicGold)),
  };
}
