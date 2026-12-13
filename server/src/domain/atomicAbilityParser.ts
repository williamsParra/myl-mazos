import { normalizeCardName } from "./cardClassifier.js";
import type {
  AbilityCondition,
  AbilityTiming,
  AtomicAbility,
  AtomicAbilityCost,
  AtomicAbilityEffect,
  AtomicSideEffect,
  CardTypeScope,
  EffectScaleMode,
  TargetScope,
} from "../types/domain.js";
import type { SemanticCardInput } from "./cardSemanticsParser.js";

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
];

const GENERIC_QUALIFIERS = new Set([
  "de", "del", "en", "al", "con", "sin", "que", "por", "para", "oponente", "rival",
  "mas", "menos", "igual", "menor", "mayor", "copia", "primera", "segunda", "tercera",
  "unica", "aliado", "aliados", "arma", "armas", "talisman", "talismanes", "totem",
  "totems", "oro", "oros", "carta", "cartas", "coste", "fuerza", "raza", "juego",
  "mano", "cementerio", "mazo", "destierro", "tipo", "otro", "otra", "propia", "propio",
  "basico", "inicial", "adicional", "mostrada", "descartada", "elegida", "elegido",
]);

function extractRaces(text: string): string[] {
  const out: string[] = [];
  for (const r of KNOWN_RACES) if (r.pattern.test(text)) out.push(r.slug);
  return out;
}

function extractSubtypes(text: string): string[] {
  const out: string[] = [];
  for (const s of KNOWN_SUBTYPES) if (s.pattern.test(text)) out.push(s.label);
  return out;
}

function extractNameToken(text: string): string | null {
  const m = /\b(?:una|un|dos|tres|\d+)?\s*cartas?\s+([a-z]{4,})\b/.exec(text);
  if (!m?.[1]) return null;
  const tok = m[1];
  if (GENERIC_QUALIFIERS.has(tok)) return null;
  if (KNOWN_RACES.some((r) => r.pattern.test(tok))) return null;
  if (KNOWN_SUBTYPES.some((s) => s.pattern.test(tok))) return null;
  return tok;
}

function parseTargetScope(text: string): TargetScope {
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

  let minCost: number | null = null;
  let maxCost: number | null = null;
  const minM = /\bcoste\s+(\d+)\s+o\s+mas\b/.exec(text);
  if (minM) minCost = Number.parseInt(minM[1]!, 10);
  const maxM = /\bcoste\s+(\d+)\s+o\s+menos\b/.exec(text);
  if (maxM) maxCost = Number.parseInt(maxM[1]!, 10);
  const eqM = /\bcoste\s+(\d+)\b(?!\s+o\s+(?:mas|menos))/.exec(text);
  if (eqM && minCost === null && maxCost === null) {
    const c = Number.parseInt(eqM[1]!, 10);
    minCost = c;
    maxCost = c;
  }

  return {
    cardTypes: [...cardTypes],
    races: extractRaces(text),
    subtypes: extractSubtypes(text),
    minCost,
    maxCost,
    requiredNameToken: extractNameToken(text),
  };
}

function detectTiming(clause: string, normName: string): AbilityTiming {
  if (/\bsi\s+este\s+\w+\s+esta\s+en\s+tu\s+cementerio\b|\bdesde\s+tu\s+cementerio\b/.test(clause)) {
    return "from_graveyard";
  }
  if (/\bcuando\s+(?:[^,]{0,30}\s+)?(?:sale|salga)\s+del\s+juego\b|\bcuando\s+entre\s+o\s+salga\b|\bal\s+salir\s+del\s+juego\b/.test(clause)) {
    return "on_leave_any";
  }
  if (/\b(?:cuando|si)\s+[^,]{0,35}\s+(?:es|sea|fuera)\s+(?:destruid|barajad|desterrad)/.test(clause) && !/\bno\s+puede|preven/.test(clause)) {
    const hasDestroy = /\bdestruid/.test(clause);
    const hasShuffle = /\bbarajad/.test(clause);
    const hasExile = /\bdesterrad/.test(clause);
    if (hasDestroy && !hasShuffle && !hasExile) return "on_leave_destroy";
    if (hasShuffle && !hasDestroy && !hasExile) return "on_leave_shuffle";
    if (hasExile && !hasDestroy && !hasShuffle) return "on_leave_exile";
    return "on_leave_destroy"; // si combina destroy+shuffle se complementa en leaveTriggerEvents
  }
  if (/\b(?:cuando|si)\s+(?:[^,]{0,30}\s+)?(?:es|sea)\s+declarad[oa]\s+atacante\b|\bal\s+atacar\b/.test(clause)) {
    return "on_attack";
  }
  if (/\bsi\s+(?:[^,]{0,25}\s+)?(?:hizo|hace)\s+dano\s+al\s+mazo\b/.test(clause)) {
    return "on_damage";
  }
  if (/\bcuando\s+(?:[^,]{0,30}\s+)?entr[ea](?:n)?\s+en\s+juego\b/.test(clause)) {
    return "on_enter";
  }
  if (/\bsea\s+descartad[oa]\s+de\s+tu\s+mano\b/.test(clause)) {
    return "on_discard";
  }
  if (/\ben\s+respuesta\b|\bguerra\s+de\s+talismanes\b/.test(clause)) {
    return "war_response";
  }
  if (/\ben\s+tu\s+fase\s+de\s+vigilia\b/.test(clause)) {
    return "vigilia_activated";
  }
  if (/\ben\s+(?:tu|la)\s+fase\s+final\b|\bal\s+final\s+de(?:l|\s+este)\s+turno\b/.test(clause)) {
    return "final_phase";
  }
  if (normName && /\buna\s+vez\s+por\s+turno\b/.test(clause)) {
    return "vigilia_activated";
  }
  return "static";
}

function detectCondition(clause: string): AbilityCondition {
  const cond: AbilityCondition = {};

  const onlyRaceM = /\bsolo\s+control(?:as|abas)\s+aliados\s+(?:de\s+raza\s+)?([a-z]+)/.exec(clause);
  if (onlyRaceM?.[1]) {
    const r = extractRaces(onlyRaceM[1])[0];
    if (r) cond.onlyRace = r;
  }

  const minRaceM = /\bsi\s+controlas\s+(\d+)\s+o\s+mas\s+aliados\s+(?:de\s+raza\s+)?([a-z]+)/.exec(
    clause,
  );
  if (minRaceM?.[1] && minRaceM[2]) {
    const r = extractRaces(minRaceM[2])[0];
    if (r) cond.minAlliesOfRace = { race: r, count: Number.parseInt(minRaceM[1], 10) };
  }

  const minTypeM = /\bsi\s+controlas\s+(?:(\d+|un|uno|una)\s+o\s+mas\s+)?(totems?|armas?)\b/.exec(
    clause,
  );
  if (minTypeM?.[2]) {
    const cnt = minTypeM[1] ? Number.parseInt(minTypeM[1], 10) || 1 : 1;
    cond.minCardsOfType = {
      type: minTypeM[2].startsWith("arma") ? "arma" : "totem",
      count: cnt,
    };
  }

  const subM = /\bsi\s+controlas\s+[^,]{0,25}\b(draco|sir|sidhe|minotauro|amazona|goblin|musa|crom)s?\b/.exec(
    clause,
  );
  if (subM?.[1]) {
    cond.requiresSubtype = extractSubtypes(subM[1])[0] ?? null;
  }

  const oppMinM = /\bsi\s+tu\s+oponente\s+controla\s+(\d+)\s+o\s+mas\s+aliados\b/.exec(clause);
  if (oppMinM?.[1]) {
    cond.opponentMinAllies = Number.parseInt(oppMinM[1], 10);
  }

  const nameTok = extractNameToken(clause);
  if (nameTok) cond.requiresNameToken = nameTok;

  return cond;
}

function detectScaling(clause: string, normName: string): EffectScaleMode | null {
  if (/\bcomo\s+coste\s+tenga\s+la\s+carta\s+descartada\b/.test(clause)) {
    return "per_discarded_cost";
  }
  const firstTok = normName.split(/\s+/).find((w) => w.length >= 4);
  if (firstTok && new RegExp(`\\bpor\\s+cada\\s+${firstTok.slice(0, 5)}`).test(clause)) {
    return "per_copy_in_play";
  }
  if (/\bpor\s+cada\s+aliado\s+en\s+tu\s+linea\s+de\s+ataque\b|\bpor\s+cada\s+aliado\s+declarado\s+atacante\b/.test(clause)) {
    return "per_ally_attacking";
  }
  if (/\bpor\s+cada\s+aliado\b/.test(clause)) {
    return "per_ally_race";
  }
  if (/\bpor\s+cada\s+oro\b/.test(clause)) {
    return "per_gold";
  }
  return null;
}

function detectSideEffects(clause: string, normName: string): AtomicSideEffect[] {
  const out: AtomicSideEffect[] = [];

  if (/\bsi\s+pierde\s+(?:su|la)\s+habilidad\s+es\s+destruid/.test(clause)) {
    out.push({ kind: "destroy_if_silenced", appliesTo: "self" });
  }

  // Salidas forzadas en Fase Final sobre el aliado afectado por la habilidad (ej. Cruz Templaria, Nathair-Teine)
  if (
    /\b(?:el\s+aliado|ese\s+aliado|esa\s+carta)\s+(?:debe\s+ser|es)\s+desterrad[oa]\b/.test(clause) &&
    /\bfinal\b/.test(clause)
  ) {
    out.push({ kind: "forced_exile_end_turn", appliesTo: "affected_target" });
  } else if (
    /\b(?:el\s+aliado|ese\s+aliado|esa\s+carta)\s+(?:debe\s+ser|es)\s+destruid[oa]\b/.test(clause) &&
    /\bfinal\b/.test(clause)
  ) {
    out.push({ kind: "forced_destroy_end_turn", appliesTo: "affected_target" });
  } else if (
    /\b(?:el\s+aliado|ese\s+aliado|esa\s+carta)\s+(?:debe\s+ser|es)\s+barajad[oa]\b/.test(clause) &&
    /\bfinal\b/.test(clause)
  ) {
    out.push({ kind: "forced_shuffle_end_turn", appliesTo: "affected_target" });
  } else {
    // Salidas forzadas en Fase Final sobre SÍ MISMO (ej. Orium, Dragón Demonio)
    const isSelfSubject =
      /\b(?:destierral[oa]|destruyel[oa]|barajal[oa]|este\s+aliado|esta\s+carta)\b/.test(clause) ||
      (normName.length >= 4 && clause.includes(normName.split(/\s+/)[0]!.slice(0, 5)));

    if (isSelfSubject && /\bfinal\b/.test(clause)) {
      if (/\b(?:destierral[oa]|sea\s+desterrad[oa]|es\s+desterrad[oa])\b/.test(clause)) {
        out.push({ kind: "forced_exile_end_turn", appliesTo: "self" });
      }
      if (/\b(?:destruyel[oa]|destruye\s+este|sea\s+destruid[oa]|es\s+destruid[oa])\b/.test(clause)) {
        out.push({ kind: "forced_destroy_end_turn", appliesTo: "self" });
      }
      if (/\b(?:barajal[oa]|sea\s+barajad[oa]|es\s+barajad[oa])\b/.test(clause)) {
        out.push({ kind: "forced_shuffle_end_turn", appliesTo: "self" });
      }
    }
  }

  return out;
}

function extractCosts(clause: string, normName: string): AtomicAbilityCost[] {
  if (/\btu\s+oponente\s+puede\b/.test(clause)) return [];
  const costs: AtomicAbilityCost[] = [];
  const prePara = clause.split(" para ")[0] ?? clause;
  const firstTok = normName.split(/\s+/).find((w) => w.length >= 4);
  const stem = firstTok ? firstTok.slice(0, Math.min(6, firstTok.length)) : "";

  // Auto-destierro / auto-sacrificio / auto-barajeo
  if (
    /\b(?:cuando\s+juegues\s+este\s+talisman,\s*destierralo|destierra\s+esta\s+carta|desterrar\s+este\s+(?:oro|totem|aliado|arma)|destierral[oa]\s+de\s+tu\s+reserva)\b/.test(
      clause,
    ) ||
    (stem && new RegExp(`\\bdest(?:ierra|errar)\\s+(?:a\\s+)?${stem}`).test(prePara)) ||
    (/\ben\s+tu\s+cementerio\b/.test(prePara) && /\bpuedes\s+desterrarl[oa]\b/.test(prePara))
  ) {
    costs.push({ kind: "exile_self" });
  }
  if (stem && new RegExp(`\\bpuedes\\s+destruir\\s+(?:a\\s+)?${stem}`).test(prePara)) {
    costs.push({ kind: "destroy_self" });
  }
  if (/\bpuedes\s+barajarl[oa]\s+en\s+tu\s+mazo\b|\bbarajar\s+este\s+(?:oro|totem|aliado)\b/.test(prePara)) {
    costs.push({ kind: "shuffle_self" });
  }

  // Sacrificio / remoción de OTRA carta propia controlada
  if (
    /\b(?:destruir|destruye(?:s)?)\s+(?:este\s+u\s+otro\s+|otro\s+|un\s+|uno\s+de\s+tus\s+)?aliado(?:s)?[^,]{0,25}(?:que\s+controles|de\s+tus\s+aliados)\b|\bdestruye\s+uno\s+de\s+tus\s+aliados\b/.test(
      prePara,
    )
  ) {
    costs.push({ kind: "destroy_own", target: parseTargetScope(prePara) });
  }
  if (/\b(?:desterrar|destierra(?:s)?)\s+(?:un|uno|otro)?\s*aliado(?:s)?[^,]{0,25}que\s+controles\b/.test(prePara)) {
    costs.push({ kind: "exile_own", target: parseTargetScope(prePara) });
  }
  if (/\b(?:barajar|baraja)\s+(?:un|uno|otro)?\s*aliado(?:s)?[^,]{0,25}que\s+controles\b/.test(prePara)) {
    costs.push({ kind: "shuffle_own", target: parseTargetScope(prePara) });
  }
  if (/\b(?:subir|sube|devolver|devuelve)\s+(?:un|uno|otro)?\s*aliado(?:s)?[^,]{0,25}que\s+controles\b/.test(prePara)) {
    costs.push({ kind: "bounce_own", target: parseTargetScope(prePara) });
  }

  // Descarte de mano / self-mill / reciclaje / destierro cementerio propio
  if (
    !/\b(?:oponente|rival|cada\s+jugador)\b/.test(clause) &&
    !/\bde\s+tu\s+mazo\b/.test(clause) &&
    /\bdescarta(?:r|s)?\s+(?:\d+|un|una|dos|tres)\s*carta(?:s)?(?:\s+de\s+tu\s+mano)?\b/.test(clause)
  ) {
    costs.push({ kind: "discard_hand" });
  }
  if (/\bbota(?:r)?\s+(\d+|un|una|dos|tres)\s+carta(?:s)?\s+de\s+tu\s+mazo\b/.test(prePara)) {
    costs.push({ kind: "self_mill" });
  }
  if (/\bbaraja(?:r)?\s+(?:\d+|un|una|dos|tres)?\s*[^.]*?de\s+tu\s+cementerio\s+en\s+tu\s+mazo\b/.test(prePara)) {
    costs.push({ kind: "recycle_own_graveyard" });
  }
  if (/\b(?:desterrar|destierra)\s+[^.]*?de\s+tu\s+cementerio\b/.test(prePara)) {
    costs.push({ kind: "exile_own_graveyard" });
  }
  if (/\bpagar\s+(?:\d+|un|una|este|el\s+coste|a\s+\w+)\b/.test(prePara)) {
    costs.push({ kind: "pay_gold" });
  }

  return costs;
}

function extractEffects(
  clause: string,
  card: SemanticCardInput,
  normName: string,
  normFull: string,
): AtomicAbilityEffect[] {
  if (/\btu\s+oponente\s+puede\b/.test(clause)) return [];
  const effects: AtomicAbilityEffect[] = [];
  const scalesWith = detectScaling(clause, normName);

  // 1. Jugar desde Cementerio / Mazo Castillo sin pagar coste (ej. Nathair-Teine, Cruz Templaria, Tormenta de Dragón, La Llama Fría)
  const putsIntoPlay =
    /\b(?:juegal[oa]|jugar(?:lo|la)?(?:\s+sin\s+pagar)?|sin\s+pagar\s+su\s+coste|pon(?:er)?(?:lo|la)?\s+en\s+(?:juego|tu\s+linea))\b/.test(
      clause,
    );
  const putsIntoHand =
    /\b(?:pon(?:er)?(?:lo|la)?|devolv(?:er|el[oa]))\s+[^.]*?(?:en|a)\s+tu\s+mano\b/.test(clause);
  const entersAttacking = /\ben\s+tu\s+linea\s+de\s+ataque\b|\bdeclarado\s+atacante\b/.test(clause) && putsIntoPlay;
  const costRelative: AtomicAbilityEffect["costRelative"] =
    /\bcueste\s+1\s+oro\s+mas\b/.test(clause)
      ? "cost+1"
      : /\bigual\s+o\s+menor\s+coste\b/.test(clause)
        ? "lte_cost"
        : null;

  const isSelfExhume =
    /\b(?:si\s+este\s+\w+\s+esta\s+en\s+tu\s+cementerio|puedes\s+jugar(?:lo|la|\s+[^,.]{1,35})?\s+desde\s+tu\s+cementerio)\b/.test(
      normFull,
    );

  if (
    !isSelfExhume &&
    /\btu\s+(?:mazo\s+castillo\s+o\s+)?cementerio\b/.test(clause) &&
    !/\bcementerio\s+oponente\b/.test(clause) &&
    !/\bbaraja(?:r)?\b[^.]*?\ben\s+tu\s+mazo\b/.test(clause)
  ) {
    if (putsIntoPlay) {
      effects.push({
        action: "play_from_graveyard",
        owner: "own",
        target: parseTargetScope(clause),
        entersAttacking,
        costRelative,
        scalesWith,
      });
    } else if (putsIntoHand) {
      effects.push({
        action: "return_from_graveyard_to_hand",
        owner: "own",
        target: parseTargetScope(clause),
        costRelative,
        scalesWith,
      });
    }
  } else if (
    /\bbusca(?:r)?\b/.test(clause) &&
    /\btu\s+mazo\s+castillo\b/.test(clause) &&
    !/\bmazo\s+castillo\s+oponente\b/.test(clause) &&
    !/\bbusca(?:r)?\s+(?:\d+|un|una)\s+oro\b/.test(clause)
  ) {
    // Usar el segmento posterior a "para buscar" si existe para no contaminar el scope con el coste previo (ej. Tormenta de Dragón)
    const searchSeg = clause.slice(clause.search(/\bbusca(?:r)?\b/));
    if (putsIntoPlay) {
      effects.push({
        action: "play_from_deck",
        owner: "own",
        target: parseTargetScope(searchSeg),
        entersAttacking,
        costRelative,
        scalesWith,
      });
    } else if (putsIntoHand) {
      effects.push({
        action: "tutor_to_hand",
        owner: "own",
        target: parseTargetScope(searchSeg),
        costRelative,
        scalesWith,
      });
    }
  }

  // 2. Ramp de Oros
  const genM = /\bgenera(?:r)?\s+(\d+|un|una|dos|tres)\s+oros?(.*)$/.exec(clause);
  if (genM) {
    const rawAmt = genM[1]!;
    const amount = rawAmt === "un" || rawAmt === "una" ? 1 : rawAmt === "dos" ? 2 : rawAmt === "tres" ? 3 : Number.parseInt(rawAmt, 10) || 1;
    const tail = (genM[2] ?? "").trim();
    const paraM = /\bpara\s+(?:jugar|pagar|bajar|aliados|armas|totems?|talism)?(.*)$/.exec(tail);
    effects.push({
      action: "generate_gold",
      owner: "own",
      amount,
      target: paraM
        ? parseTargetScope(paraM[0])
        : { cardTypes: ["any"], races: [], subtypes: [], minCost: null, maxCost: null, requiredNameToken: null },
    });
  } else if (
    /\bbusca(?:r)?\s+(?:\d+|un|una)\s+oro\s+[^.]*?poner(?:lo)?\s+en\s+juego\b/.test(clause) ||
    /\bpon(?:er)?\s+(?:\d+|un|una)\s+oro\s+[^.]*?en\s+juego\b/.test(clause)
  ) {
    effects.push({
      action: "put_gold_in_play",
      owner: "own",
      amount: 1,
      target: { cardTypes: ["any"], races: [], subtypes: [], minCost: null, maxCost: null, requiredNameToken: null },
    });
  }

  // 3. Otorgar Imbloqueable / Buff de Fuerza / Protección
  if (
    /\bimbloqueable\b/.test(clause) &&
    (card.typeSlug !== "aliado" ||
      /\b(?:otro\s+aliado|un\s+aliado|tus\s+(?:demas\s+)?aliados?|hasta\s+dos\s+aliados?)[^.]*?\bimbloqueable/.test(
        clause,
      ))
  ) {
    effects.push({
      action: "grant_unblockable",
      owner: "own",
      target: parseTargetScope(clause),
    });
  }

  const buffM = /\b(?:gana(?:n|r)?|gane(?:n)?)\s+(\d+|un|una|dos|tres|tant[ao]s?)\s+(?:a\s+la\s+fuerza|de\s+fuerza|fuerza)\b/.exec(
    clause,
  );
  if (buffM || /\+\d+\s+(?:a\s+la\s+)?fuerza\b/.test(clause)) {
    const raw = buffM?.[1] ?? "1";
    const amount = raw === "un" || raw === "una" ? 1 : raw === "dos" ? 2 : raw === "tres" ? 3 : Number.parseInt(raw, 10) || null;
    const isSelf = /\beste\s+aliado\b/.test(clause) && card.typeSlug === "aliado";
    effects.push({
      action: "buff_strength",
      owner: isSelf ? "self" : "own",
      amount,
      target: isSelf ? null : parseTargetScope(clause),
      scalesWith,
    });
  }

  // 4. Robo / Mill oponente / Removal oponente
  if (/\brob(?:a(?:n|r)?|e(?:n)?)\s+(\d+|un|una|dos|tres|cuatro)/.test(clause)) {
    effects.push({ action: "draw", owner: "own", scalesWith });
  }
  if (/\b(?:tu\s+)?oponente\s+(?:debe\s+)?(?:bota(?:r)?|bote(?:n)?)\b/.test(clause)) {
    effects.push({ action: "mill_opponent", owner: "opponent", scalesWith });
  }
  if (
    /\b(?:dest(?:ierra|errar|ierre)[^.]*?(?:oponente|todos\s+los\s+aliados|carta\s+oponente))\b/.test(
      clause,
    )
  ) {
    effects.push({ action: "exile", owner: "opponent", target: parseTargetScope(clause) });
  }
  if (
    /\b(?:destru(?:ye|ir|ya)[^.]*?(?:oponente|en\s+juego))\b/.test(clause) &&
    !/\bque\s+controles\b/.test(clause.split(" para ")[0] ?? "")
  ) {
    effects.push({ action: "destroy", owner: "opponent", target: parseTargetScope(clause) });
  }
  if (/\b(?:reduc(?:ir|e)\s+(?:todo\s+)?el\s+dano\s+a\s+0|preven(?:ir)?\s+que)\b/.test(clause)) {
    effects.push({ action: "prevent_damage", owner: "own" });
  }

  return effects;
}

/**
 * Parsea la habilidad de una carta en una lista estructurada de habilidades atómicas
 * (`[Cuándo] + [Condición] + [Coste] → [Efecto] + [Desventaja/SideEffect]`).
 */
export function parseAtomicAbilities(card: SemanticCardInput): AtomicAbility[] {
  const raw = (card.ability ?? "").trim();
  if (card.isBasicGold || !raw) return [];

  const normFull = normalizeCardName(raw);
  const normName = normalizeCardName(card.name);
  const sentences = normFull
    .split(/[.!;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const abilities: AtomicAbility[] = [];

  for (const sentence of sentences) {
    // Saltar cláusulas meramente informativas sin efecto mecánico ("Carta única", "Sólo puedes tener un X en juego", "No puede ser usado como oro inicial")
    if (
      /^(?:carta\s+unica|unica|solo\s+puedes\s+tener\s+un|no\s+puede\s+ser\s+usado\s+como\s+oro\s+inicial|solo\s+puede\s+ser\s+jugado\s+desde\s+tu\s+mano)$/.test(
        sentence,
      )
    ) {
      continue;
    }

    const sideEffects = detectSideEffects(sentence, normName);
    const costs = extractCosts(sentence, normName);
    const effects = extractEffects(sentence, card, normName, normFull);

    // Si la oración es SOLO una consecuencia/desventaja sobre el aliado afectado por la habilidad anterior
    // (ej. "El Aliado debe ser desterrado al final del turno" en Cruz Templaria,
    // o "En tu Fase Final, ese Aliado debe ser destruido" en Nathair-Teine), adjuntarla a esa habilidad!
    if (
      sideEffects.some((se) => se.appliesTo === "affected_target") &&
      effects.length === 0 &&
      costs.length === 0 &&
      abilities.length > 0
    ) {
      abilities[abilities.length - 1]!.sideEffects.push(...sideEffects);
      continue;
    }

    const timing = detectTiming(sentence, normName);
    const condition = detectCondition(sentence);

    if (
      costs.length === 0 &&
      effects.length === 0 &&
      sideEffects.length === 0 &&
      timing === "static"
    ) {
      continue;
    }

    abilities.push({
      timing,
      condition: Object.keys(condition).length > 0 ? condition : undefined,
      costs,
      effects,
      sideEffects,
    });
  }

  return abilities;
}

export interface QualityGateResult {
  passed: boolean;
  warnings: string[];
}

/**
 * Quality Gate automático: audita que las habilidades atómicas (`AtomicAbility[]`)
 * no contradigan ni omitan restricciones literales críticas del texto de la carta.
 */
export function validateAtomicAbilitiesQuality(
  card: SemanticCardInput,
  abilities: AtomicAbility[],
): QualityGateResult {
  const warnings: string[] = [];
  const norm = normalizeCardName(card.ability ?? "");
  if (!norm || card.isBasicGold) return { passed: true, warnings };

  const allEffects = abilities.flatMap((a) => a.effects);
  const allSideEffects = abilities.flatMap((a) => a.sideEffects);

  // 1. Verificar "coste N o menos" en efectos propios de búsqueda/reanimación/ramp
  const maxCostM = /\bcoste\s+(\d+)\s+o\s+menos\b/.exec(norm);
  if (
    maxCostM &&
    allEffects.some((e) =>
      ["play_from_graveyard", "play_from_deck", "tutor_to_hand", "return_from_graveyard_to_hand", "generate_gold"].includes(
        e.action,
      ),
    )
  ) {
    const expected = Number.parseInt(maxCostM[1]!, 10);
    if (!allEffects.some((e) => e.target?.maxCost === expected)) {
      warnings.push(`Texto indica "coste ${expected} o menos" pero ningún efecto tiene target.maxCost=${expected}.`);
    }
  }

  // 2. Verificar "coste N o más"
  const minCostM = /\bcoste\s+(\d+)\s+o\s+mas\b/.exec(norm);
  if (
    minCostM &&
    allEffects.some((e) =>
      ["play_from_graveyard", "play_from_deck", "tutor_to_hand", "return_from_graveyard_to_hand", "generate_gold"].includes(
        e.action,
      ),
    )
  ) {
    const expected = Number.parseInt(minCostM[1]!, 10);
    if (!allEffects.some((e) => e.target?.minCost === expected)) {
      warnings.push(`Texto indica "coste ${expected} o más" pero ningún efecto tiene target.minCost=${expected}.`);
    }
  }

  // 3. Verificar desventaja de destierro en Fase Final
  if (/\b(?:debe\s+ser\s+desterrad[oa]\s+al\s+final|al\s+final\s+de(?:l|\s+este)\s+turno,?\s*destierral[oa])\b/.test(norm)) {
    if (!allSideEffects.some((se) => se.kind === "forced_exile_end_turn")) {
      warnings.push(`Texto exige destierro al final del turno pero falta sideEffect forced_exile_end_turn.`);
    }
  }

  // 4. Verificar desventaja de destrucción en Fase Final
  if (/\b(?:debe\s+ser\s+destruid[oa]\b[^.]*final|final[^.]*debe\s+ser\s+destruid[oa]|destruyel[oa]\s+en\s+la\s+fase\s+final)\b/.test(norm)) {
    if (!allSideEffects.some((se) => se.kind === "forced_destroy_end_turn")) {
      warnings.push(`Texto exige destrucción en Fase Final pero falta sideEffect forced_destroy_end_turn.`);
    }
  }

  // 5. Verificar trigger on_attack
  if (/\b(?:cuando|si)\s+(?:[^,]{0,30}\s+)?(?:es|sea)\s+declarad[oa]\s+atacante\b/.test(norm)) {
    if (!abilities.some((a) => a.timing === "on_attack")) {
      warnings.push(`Texto tiene disparador al atacar pero falta habilidad con timing="on_attack".`);
    }
  }

  return { passed: warnings.length === 0, warnings };
}
