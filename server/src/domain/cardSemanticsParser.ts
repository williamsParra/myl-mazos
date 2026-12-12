import { normalizeCardName } from "./cardClassifier.js";
import type {
  ActivationCostType,
  CardSemantics,
  FunctionalRole,
  KeywordTag,
  SynergySignal,
  TriggerType,
  ZoneTag,
} from "../types/domain.js";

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
  { label: string; category: "removal" | "ventaja" | "combate" | "motor"; shortLabel: string }
> = {
  destroy: { label: "Destruir", category: "removal", shortLabel: "Destruir" },
  exile: { label: "Desterrar", category: "removal", shortLabel: "Desterrar" },
  bounce_shuffle: { label: "Barajar / Rebotar", category: "removal", shortLabel: "Barajar/Subir" },
  negate_cancel: { label: "Anular / Cancelar", category: "removal", shortLabel: "Anular/Cancelar" },
  draw: { label: "Robar / Acelerar", category: "ventaja", shortLabel: "Robo" },
  tutor: { label: "Buscar (Tutor)", category: "ventaja", shortLabel: "Tutor" },
  gold_ramp: { label: "Ramp / Oros", category: "ventaja", shortLabel: "Ramp Oro" },
  graveyard_recursion: { label: "Recursión Cementerio", category: "motor", shortLabel: "Recursión Cem." },
  recycle_deck: { label: "Reciclar al Mazo", category: "motor", shortLabel: "Reciclar" },
  sacrifice_outlet: { label: "Motor de Sacrificio", category: "motor", shortLabel: "Sacrificio" },
  leave_trigger: { label: "Disparo al Salir", category: "motor", shortLabel: "Al Salir" },
  self_mill_discard: { label: "Alimentar Cementerio", category: "motor", shortLabel: "Self-Mill" },
  buff: { label: "Subir Fuerza (Buff)", category: "combate", shortLabel: "+Fuerza" },
  debuff: { label: "Debuff / Freno", category: "combate", shortLabel: "-Fuerza/Freno" },
  mill_opponent: { label: "Daño Directo / Mill", category: "combate", shortLabel: "Botar/Mill" },
  protection: { label: "Protección / Prevención", category: "combate", shortLabel: "Protección" },
};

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

// Sacrificio explícito de un Aliado propio (habilita combos con leave_trigger de Aliados)
const OWN_SACRIFICE_ALLY_REGEX =
  /\b(?:destruir|destruye(?:s|ndo)?)\s+(?:este\s+u\s+otro\s+|otro\s+|un\s+|uno\s+de\s+tus\s+|una\s+|dos\s+|hasta\s+\w+\s+)?aliado(?:s)?(?:\s+(?:de\s+raza\s+\w+|\w+))?\s+que\s+control(?:es|as)|\bdestruye\s+(?:uno|un)\s+de\s+tus\s+aliados\b/;

// Sacrificio propio de cartas que NO son Aliado de mesa (Arma/Tótem/Oro/auto-destrucción)
// Evita falsos positivos de removal `destroy` sin generar combos falsos de sacrificio de Aliados
const OWN_SACRIFICE_OTHER_REGEX =
  /\b(?:destruir|destruye(?:s|ndo)?)\s+(?:un|uno|una|otro|otra|este|esta)?\s*(?:(?:arma|totem|oro|carta(?:s)?)\s+que\s+control(?:es|as)|(?:este\s+(?:aliado|oro|totem|arma)|esta\s+carta))/;

const OWN_EXILE_ALLY_REGEX =
  /\b(?:desterrar|destierra(?:s)?)\s+(?:este\s+u\s+otro\s+|un\s+|uno\s+de\s+tus\s+|una\s+|otro\s+)?aliado(?:s)?(?:\s+(?:de\s+raza\s+\w+|\w+))?\s+que\s+control(?:es|as)\b/;

const OWN_BOUNCE_ALLY_REGEX =
  /\b(?:subir|sube|devolver|devuelve|barajar|baraja)\s+(?:un|uno|una|otro|otra)?\s*(?:de\s+tus\s+)?aliado(?:s)?(?:\s+(?:de\s+raza\s+\w+|\w+))?\s+que\s+control(?:es|as)\b/;

const SELF_EXILE_REGEX =
  /\b(?:cuando\s+juegues\s+este\s+talisman,\s*destierralo|si\s+lo\s+haces\s+destierralo|destierra\s+esta\s+carta|desterrar\s+este\s+(?:oro|totem|aliado|arma|talisman)|destierralo\s+de\s+tu\s+reserva|puedes\s+desterrarlo)\b/;

const SELF_SHUFFLE_REGEX =
  /\b(?:puedes\s+barajarlo\s+en\s+tu\s+mazo|baraja\s+esta\s+carta\s+en\s+tu\s+mazo|barajar\s+este\s+(?:oro|totem|aliado))\b/;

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

function splitClauses(normAbility: string): string[] {
  return normAbility
    .split(/[.!;\n:]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isCostOnlyDestroyClause(clause: string): boolean {
  if (!OWN_SACRIFICE_ALLY_REGEX.test(clause) && !OWN_SACRIFICE_OTHER_REGEX.test(clause)) {
    return false;
  }
  const paraIdx = clause.indexOf(" para ");
  if (paraIdx !== -1) {
    const afterPara = clause.slice(paraIdx + 6);
    if (/\b(?:destru(?:ye|ir|ya|yel[oa]s?|irl[oa]s?)|sea(?:n)?\s+destruid[oa]s?)\b/.test(afterPara)) {
      return false;
    }
  }
  return true;
}

function isCostOnlyExileClause(clause: string): boolean {
  const hasOwnExile =
    OWN_EXILE_ALLY_REGEX.test(clause) ||
    SELF_EXILE_REGEX.test(clause) ||
    EXILE_OWN_GRAVEYARD_REGEX.test(clause) ||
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

function buildCompactSummary(
  roles: FunctionalRole[],
  keywords: KeywordTag[],
  typeSlug: string,
  isBasicGold: boolean,
): string {
  if (isBasicGold) return "Oro básico sin habilidad";
  const parts: string[] = [];
  if (keywords.includes("imbloqueable")) parts.push("Imbloqueable");
  if (keywords.includes("furia")) parts.push("Furia");
  for (const role of roles.slice(0, 3)) {
    parts.push(FUNCTIONAL_ROLE_META[role].shortLabel);
  }
  if (parts.length === 0) {
    return typeSlug === "oro" ? "Oro con habilidad pasiva" : "Efecto utilitario";
  }
  return parts.join(" · ");
}

/**
 * Parser semántico determinista para textos oficiales de Mitos y Leyendas Primer Bloque.
 * Extrae roles funcionales, disparadores, costes de activación, zonas, keywords y señales
 * produce/consume para detección de combos y recomendaciones.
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

  if (card.isBasicGold || norm.length === 0) {
    return {
      roles: [],
      triggers: [],
      activationCosts: [],
      keywords: [...keywords],
      zones: card.typeSlug === "oro" ? ["reserva_oros"] : [],
      produces: card.typeSlug === "aliado" && (card.cost ?? 99) <= 3 ? ["tribal_board"] : [],
      consumes: card.typeSlug === "aliado" && (card.cost ?? 0) >= 5 ? ["gold_ramp"] : [],
      referencedSubtypes: [...referencedSubtypes],
      summary: buildCompactSummary([], [...keywords], card.typeSlug, Boolean(card.isBasicGold)),
    };
  }

  // =========================================================================
  // 1. KEYWORDS Y ZONAS
  // =========================================================================
  if (/\bimbloqueable\b/.test(norm)) keywords.add("imbloqueable");
  if (/\bpuede(?:n)?\s+atacar\s+(?:cuando|en\s+el\s+turno\s+que)\s+entra(?:n)?\s+en\s+juego\b|\bfuria\b/.test(norm)) {
    keywords.add("furia");
  }
  if (/\bindestructible\b/.test(norm)) keywords.add("indestructible");
  if (/\bindesterrable\b/.test(norm)) keywords.add("indesterrable");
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
  // 2. DISPARADORES (TRIGGERS) Y COSTES POR CLÁUSULA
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
  if (/\ben\s+tu\s+fase\s+de\s+vigilia\b|\buna\s+vez\s+por\s+turno\b/.test(norm)) {
    triggers.add("vigilia_activated");
  }
  if (/\ben\s+respuesta\b|\bguerra\s+de\s+talismanes\b/.test(norm)) {
    triggers.add("response_war");
  }
  if (/\ben\s+(?:tu|la)\s+fase\s+final\b/.test(norm)) {
    triggers.add("final_phase");
  }
  if (keywords.has("exhumar_cementerio")) {
    triggers.add("from_graveyard");
  }
  if (/\bmientras\s+[^.]{0,40}\s+este\s+en\s+juego\b|\bsi\s+este\s+oro\s+esta\s+en\s+tu\s+reserva\b/.test(norm)) {
    triggers.add("static_aura");
  }

  // Costes globales independientes del oponente
  if (OWN_EXILE_ALLY_REGEX.test(norm)) {
    activationCosts.add("exile_ally_own");
  }
  if (OWN_BOUNCE_ALLY_REGEX.test(norm)) {
    activationCosts.add("bounce_ally_own");
  }
  if (EXILE_OWN_GRAVEYARD_REGEX.test(norm)) {
    activationCosts.add("exile_graveyard");
  }
  if (
    /\bbota(?:r)?\s+(?:\d+|un|una|dos|tres|cuatro)\s+carta(?:s)?\s+de\s+tu\s+mazo\b|\bdesterrar\s+la\s+primera\s+carta\s+de\s+tu\s+mazo\b/.test(
      norm,
    )
  ) {
    activationCosts.add("self_mill");
  }
  if (SELF_EXILE_REGEX.test(norm)) {
    activationCosts.add("exile_self");
  }
  if (SELF_SHUFFLE_REGEX.test(norm)) {
    activationCosts.add("shuffle_self");
  }
  if (/\bsolo\s+controlas\s+aliados\s+de\s+raza\b|\bsi\s+todos\s+tus\s+aliados\s+son\s+de\s+raza\b/.test(norm)) {
    activationCosts.add("require_tribal_only");
  }

  // =========================================================================
  // 3. ANÁLISIS POR CLÁUSULA (ROLES, TRIGGERS DE SALIDA Y COSTES DEPENDIENTES)
  // =========================================================================
  for (const clause of clauses) {
    const isOpponentOptional = OPPONENT_OPTIONAL_CLAUSE_REGEX.test(clause);

    // Trigger de salida propio por cláusula (excluyendo prevenciones y triggers sobre cartas oponentes)
    if (
      LEAVE_TRIGGER_CLAUSE_REGEX.test(clause) &&
      !PREVENTION_DESTROY_REGEX.test(clause) &&
      !PREVENTION_EXILE_REGEX.test(clause) &&
      !/\b(?:cuando|si)\s+[^,]{0,30}\boponente\b/.test(clause)
    ) {
      triggers.add("on_leave_or_destroy");
    }

    // Sacrificio propio de Aliado por cláusula (descartando sujeto oponente)
    if (
      !isOpponentOptional &&
      !/\boponente\b[^,]{0,25}\bdestru/.test(clause) &&
      OWN_SACRIFICE_ALLY_REGEX.test(clause)
    ) {
      activationCosts.add("sac_ally_own");
    }

    // Costes por cláusula (evitando cláusulas opcionales del oponente como Nudo de Isis / Loch Lein)
    if (
      !isOpponentOptional &&
      /\bpagar\s+(?:\d+|un|una|este|el\s+coste|cualquier|dos|tres)\b|\bmover\s+este\s+oro\s+a\s+tu\s+zona\s+de\s+oro\s+pagado\b/.test(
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

    // DESTRUIR (evitar falsos positivos de prevención, trigger al ser destruido y sacrificio propio puro)
    if (
      /\b(?:destru(?:ye(?:n)?|ir|ya(?:n)?|ira(?:n)?|yel[oa]s?|irl[oa]s?)|sea(?:n)?\s+destruid[oa]s?)\b/.test(
        clause,
      ) &&
      !PREVENTION_DESTROY_REGEX.test(clause) &&
      !isCostOnlyDestroyClause(clause) &&
      !/\b(?:si|cuando)\s+[^,]{0,35}\s+(?:es|sea|fuera)\s+destruid/.test(clause)
    ) {
      roles.add("destroy");
    }

    // DESTERRAR (evitar falsos positivos de auto-destierro, prevención y coste propio puro)
    if (
      /\bdest(?:ierra|errar|ierre|ierral[oa]s?|errarl[oa]s?)\b/.test(clause) &&
      !PREVENTION_EXILE_REGEX.test(clause) &&
      !isCostOnlyExileClause(clause)
    ) {
      roles.add("exile");
    }

    // BARAJAR / REBOTAR / FONDO DEL MAZO (removal no-destructor; excluir reciclaje, re-barajeo y mano propia)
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

    // ANULAR / CANCELAR HABILIDAD (excluir cláusula opcional del oponente para desactivar tu propia carta)
    if (
      !isOpponentOptional &&
      ((/\banul(?:a(?:n|r|lo|la)?|e(?:n)?)\b/.test(clause) && !PREVENTION_NEGATE_REGEX.test(clause)) ||
        /\bcancela(?:r)?\s+la\s+habilidad\b/.test(clause) ||
        /\bpierd[ae](?:n)?\s+su(?:s)?\s+habilidad/.test(clause))
    ) {
      roles.add("negate_cancel");
    }

    // ROBAR / ACELERAR MANO
    if (
      /\brob(?:a(?:n|r)?|e(?:n)?)\s+(?:\d+|un|una|dos|tres|cuatro|tantas)?\s*carta/.test(clause) ||
      (/\bmira(?:r)?\s+las\s+\d+\s+primeras\s+cartas\s+de\s+tu\s+mazo/.test(clause) &&
        /\b(?:en|a)\s+tu\s+mano\b/.test(clause)) ||
      (/\bmostra(?:r)?\s+las\s+\d+\s+primeras\s+cartas\s+de\s+tu\s+mazo/.test(clause) &&
        /\b(?:en|a)\s+tu\s+mano\b/.test(clause))
    ) {
      roles.add("draw");
    }

    // BUSCAR / TUTOR (en tu mazo castillo o jugando una carta del mazo oponente bajo tu control)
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

    // RAMP / GENERACIÓN DE OROS / REDUCCIÓN DE COSTE / JUGAR GRATIS
    if (
      /\bgenera(?:r)?\s+(?:\d+|un|una|dos|tres)\s+oro/.test(clause) ||
      /\bbusca(?:r)?\s+(?:\d+|un|una)\s+oro\s+[^.]*?poner(?:lo)?\s+en\s+juego\b/.test(clause) ||
      /\bpon(?:er)?\s+(?:\d+|un|una)\s+oro\s+[^.]*?en\s+juego\b/.test(clause) ||
      /\bcuesta(?:n)?\s+\d+\s+oro(?:s)?\s+menos\b/.test(clause) ||
      /\breduce(?:n)?\s+(?:en\s+\d+\s+)?el\s+coste\b/.test(clause) ||
      /\bsin\s+pagar\s+su\s+coste\b/.test(clause) ||
      /\bagrupa(?:r)?\s+(?:\d+|un|una|todos|hasta)?\s*(?:tus\s+)?oro/.test(clause)
    ) {
      roles.add("gold_ramp");
    }

    // BUFF DE FUERZA (incluye subjuntivo gane/ganen)
    if (
      /\b(?:gana(?:n|r)?|gane(?:n)?)\s+(?:\d+|un|una|dos|tres|x)\s+(?:a\s+la\s+fuerza|de\s+fuerza)\b/.test(
        clause,
      ) ||
      /\+\d+\s+(?:a\s+la\s+)?fuerza\b/.test(clause) ||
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

    // RECURSIÓN DE CEMENTERIO (incluye "elegir ... en tu Cementerio y jugarlo")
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

    // DAÑO DIRECTO / BOTAR / DESCARTE OPONENTE (incluye subjuntivo bote/descarte y "elegir entre descartar o botar")
    if (
      !isOpponentOptional &&
      (/\b(?:tu\s+)?oponente\s+(?:debe\s+)?(?:bota(?:r)?|bote(?:n)?|descarta(?:r)?|descarte(?:n)?|destierr[ae])\b/.test(
        clause,
      ) ||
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
      (/\bbota(?:r)?\s+(?:\d+|un|una)\s+carta(?:s)?\s+de\s+tu\s+mazo\b/.test(clause) ||
        /\bponer(?:la|lo|las|los)?\s+en\s+tu\s+cementerio\b/.test(clause) ||
        (/\bdescarta(?:r)?\s+(?:\d+|un|una)\s+carta(?:s)?\s+de\s+tu\s+mano\b/.test(clause) &&
          !/\boponente\b/.test(clause)) ||
        /\bpon\s+una\s+en\s+tu\s+mano\s+y\s+la\s+otra\s+en\s+tu\s+cementerio\b/.test(clause))
    ) {
      roles.add("self_mill_discard");
    }

    // PROTECCIÓN / PREVENCIÓN
    if (
      /\b(?:indestructible|indesterrable|inafectable|no\s+puede(?:n)?\s+ser\s+(?:afectad|destruid|desterrad|anulad|bloquead)|preven(?:ir)?\s+que)\b/.test(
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

  // ROLES DERIVADOS DE TRIGGERS / COSTES
  if (
    activationCosts.has("sac_ally_own") ||
    activationCosts.has("exile_ally_own") ||
    activationCosts.has("bounce_ally_own")
  ) {
    roles.add("sacrifice_outlet");
  }
  if (triggers.has("on_leave_or_destroy")) {
    roles.add("leave_trigger");
  }

  // =========================================================================
  // 4. SEÑALES PRODUCE / CONSUME PARA EL MOTOR DE SINERGIAS
  // =========================================================================
  const isAlly = card.typeSlug === "aliado";
  const cost = card.cost ?? 0;

  if (triggers.has("on_leave_or_destroy")) {
    produces.add("leave_or_death_value");
  }
  if (
    activationCosts.has("sac_ally_own") ||
    activationCosts.has("exile_ally_own") ||
    activationCosts.has("bounce_ally_own")
  ) {
    produces.add("sac_ally_outlet");
    consumes.add("leave_or_death_value");
  }

  if (
    roles.has("self_mill_discard") ||
    activationCosts.has("sac_ally_own") ||
    activationCosts.has("discard_hand") ||
    activationCosts.has("self_mill")
  ) {
    produces.add("graveyard_fuel");
  }
  if (
    roles.has("graveyard_recursion") ||
    roles.has("recycle_deck") ||
    keywords.has("exhumar_cementerio") ||
    activationCosts.has("exile_graveyard")
  ) {
    produces.add("graveyard_payoff");
    consumes.add("graveyard_fuel");
  }

  if (roles.has("gold_ramp")) {
    produces.add("gold_ramp");
  }
  if (card.typeSlug !== "oro" && cost >= 5) {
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
  const reanimatesOtherAlly =
    roles.has("graveyard_recursion") &&
    !keywords.has("exhumar_cementerio") &&
    /\b(?:un|otro|una|hasta\s+\w+)\s+aliado(?:s)?\b/.test(norm);
  if (activationCosts.has("bounce_ally_own") || reanimatesOtherAlly) {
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
  if (roles.has("buff") || triggers.has("on_attack") || triggers.has("on_block_or_damage")) {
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

  return {
    roles: rolesList,
    triggers: [...triggers],
    activationCosts: [...activationCosts],
    keywords: keywordsList,
    zones: [...zones],
    produces: [...produces],
    consumes: [...consumes],
    referencedSubtypes: [...referencedSubtypes],
    summary: buildCompactSummary(rolesList, keywordsList, card.typeSlug, Boolean(card.isBasicGold)),
  };
}
