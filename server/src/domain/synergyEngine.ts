import {
  DEFAULT_MAX_COPIES,
  KEYWORD_MERCENARIO_FLAG,
  UNIQUE_MAX_COPIES,
  UNLIMITED_MAX_COPIES,
} from "./cardClassifier.js";
import { resolveCardSemanticsWithCache } from "./cardSemanticsCache.js";
import { FUNCTIONAL_ROLE_META, SEMANTICS_SCHEMA_VERSION } from "./cardSemanticsParser.js";
import type {
  CardDTO,
  CardSemantics,
  CardTypeScope,
  CatalogRecommendation,
  DeckCardEntry,
  DeckDiagnosticItem,
  DeckFormatMode,
  FunctionalRole,
  InternalSynergyPair,
  LeaveEventType,
  RampEffectSpec,
  RecursionOrTutorSpec,
  SacrificeOutletSpec,
  SynergyCategory,
  SynergySignal,
  TargetScope,
} from "../types/domain.js";

export function ensureCardSemantics(card: CardDTO): CardSemantics {
  if (
    card.semantics &&
    card.semantics.schemaVersion === SEMANTICS_SCHEMA_VERSION &&
    Array.isArray(card.semantics.roles) &&
    Array.isArray(card.semantics.produces) &&
    Array.isArray(card.semantics.consumes)
  ) {
    return card.semantics;
  }
  return resolveCardSemanticsWithCache({
    name: card.name,
    typeSlug: card.typeSlug,
    raceSlug: card.raceSlug,
    cost: card.cost,
    damage: card.damage,
    ability: card.ability,
    subtypes: card.subtypes,
    isUnique: card.isUnique,
    isBasicGold: card.isBasicGold,
    isOroInicial: card.isOroInicial,
  });
}

interface PairEvaluation {
  score: number;
  category: SynergyCategory;
  signals: SynergySignal[];
  explanation: string;
}

interface DeckCompatibilityContext {
  primaryRaceSlug: string | null;
  typeCounts: Map<string, number>;
  subtypeCounts: Map<string, number>;
  deckCards: DeckCardEntry[];
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function abilityMentionsWord(text: string, word: string): boolean {
  const re = new RegExp(`\\b${escapeRegExp(word)}\\b`, "i");
  return re.test(text);
}

function cardHasSubtype(card: CardDTO, subtype: string): boolean {
  if (card.subtypes && abilityMentionsWord(card.subtypes, subtype)) return true;
  return abilityMentionsWord(card.name, subtype);
}

function getSharedSubtypes(semA: CardSemantics, semB: CardSemantics): string[] {
  if (semA.referencedSubtypes.length === 0 || semB.referencedSubtypes.length === 0) return [];
  const setB = new Set(semB.referencedSubtypes);
  return semA.referencedSubtypes.filter((st) => setB.has(st));
}

/**
 * Comprueba matemáticamente si `target` cumple el alcance (`TargetScope`) de un efecto:
 * tipo de carta, raza, subtipo, familia por nombre (ej. "fiesta"), coste mínimo y coste máximo.
 */
export function scopeMatchesCard(scope: TargetScope, target: CardDTO): boolean {
  if (
    scope.cardTypes.length > 0 &&
    !scope.cardTypes.includes("any") &&
    !scope.cardTypes.includes(target.typeSlug as CardTypeScope)
  ) {
    return false;
  }

  if (scope.races.length > 0) {
    if (target.typeSlug !== "aliado" || !scope.races.includes(target.raceSlug)) {
      return false;
    }
  }

  if (scope.subtypes.length > 0) {
    if (!scope.subtypes.some((st) => cardHasSubtype(target, st))) {
      return false;
    }
  }

  if (scope.requiredNameToken) {
    if (!abilityMentionsWord(target.normalizedName, scope.requiredNameToken)) {
      return false;
    }
  }

  if (scope.minCost !== null && (target.cost === null || target.cost < scope.minCost)) {
    return false;
  }
  if (scope.maxCost !== null && (target.cost === null || target.cost > scope.maxCost)) {
    return false;
  }

  return true;
}

function isRestrictionCompatibleWithAlly(sem: CardSemantics, ally: CardDTO): boolean {
  const reqRaces = sem.restrictions?.requiredRaces ?? [];
  if (reqRaces.length > 0 && ally.typeSlug === "aliado" && !reqRaces.includes(ally.raceSlug)) {
    return false;
  }
  return true;
}

function isCandidateCompatibleWithDeck(
  candSem: CardSemantics,
  ctx: DeckCompatibilityContext,
): boolean {
  const res = candSem.restrictions;
  if (!res) return true;

  if (res.requiredRaces.length > 0 && ctx.primaryRaceSlug) {
    if (!res.requiredRaces.includes(ctx.primaryRaceSlug)) {
      return false;
    }
  }

  for (const reqType of res.requiresCardTypes) {
    if (reqType === "any") continue;
    if ((ctx.typeCounts.get(reqType) ?? 0) === 0) {
      return false;
    }
  }

  if (res.requiredSubtypes.length > 0) {
    const hasSome = res.requiredSubtypes.some((st) => (ctx.subtypeCounts.get(st) ?? 0) >= 2);
    if (!hasSome) return false;
  }

  // Filtro duro de familia por nombre (ej. "carta Fiesta" en Fiesta de Mayo requiere cartas Fiesta en el mazo)
  if (res.requiredNameToken) {
    const matchingCopies = ctx.deckCards.reduce(
      (sum, e) =>
        abilityMentionsWord(e.card.normalizedName, res.requiredNameToken!) ? sum + e.quantity : sum,
      0,
    );
    if (matchingCopies < 2) return false;
  }

  return true;
}

function findMatchingRampSpec(rampSem: CardSemantics, target: CardDTO): RampEffectSpec | null {
  const specs = rampSem.rampSpecs ?? [];
  for (const spec of specs) {
    if (scopeMatchesCard(spec.scope, target)) {
      return spec;
    }
  }
  return null;
}

/**
 * Busca un outlet de sacrificio compatible en tipo, raza Y evento exacto de salida.
 * Ej.: Tormenta de Dragón (action: "exile") NO dispara Draig Ifanc (leaveTriggerEvents: ["destroy", "shuffle"]),
 * pero SÍ dispara Draco Pútrido (leaveTriggerEvents: ["leave_any"]).
 */
function findMatchingSacrificeOutlet(
  sacSem: CardSemantics,
  target: CardDTO,
  targetLeaveEvents: LeaveEventType[],
): SacrificeOutletSpec | null {
  if (targetLeaveEvents.length === 0) return null;
  const outlets = sacSem.sacrificeOutlets ?? [];
  for (const out of outlets) {
    if (out.targetType !== "any" && out.targetType !== target.typeSlug) continue;
    if (out.targetRaces.length > 0 && !out.targetRaces.includes(target.raceSlug)) continue;
    const eventMatches =
      targetLeaveEvents.includes("leave_any") || targetLeaveEvents.includes(out.action);
    if (!eventMatches) continue;
    return out;
  }
  return null;
}

function findMatchingRecursionSpec(
  loopSem: CardSemantics,
  target: CardDTO,
): RecursionOrTutorSpec | null {
  const specs = loopSem.recursionSpecs ?? [];
  for (const spec of specs) {
    if (!scopeMatchesCard(spec.scope, target)) continue;
    return spec;
  }
  return null;
}

function describeRampScope(spec: RampEffectSpec): string {
  const parts: string[] = [];
  if (spec.kind === "play_free") {
    parts.push("baja sin pagar coste");
  } else if (spec.kind === "put_gold_in_play") {
    parts.push("pone Oro adicional en juego");
  } else if (spec.kind === "reduce_cost") {
    parts.push(`reduce coste en ${spec.amount}`);
  } else if (spec.kind === "untap_gold") {
    parts.push("agrupa Oros");
  } else {
    parts.push(`genera ${spec.amount} Oros`);
  }

  const scopeBits: string[] = [];
  if (!spec.scope.cardTypes.includes("any")) {
    scopeBits.push(spec.scope.cardTypes.join("/"));
  }
  if (spec.scope.races.length > 0) {
    scopeBits.push(`raza ${spec.scope.races.join("/")}`);
  }
  if (spec.scope.minCost !== null) {
    scopeBits.push(`coste ${spec.scope.minCost}+`);
  }
  if (spec.scope.maxCost !== null) {
    scopeBits.push(`coste ≤${spec.scope.maxCost}`);
  }
  if (scopeBits.length > 0) {
    parts.push(`para ${scopeBits.join(" ")}`);
  }
  return parts.join(" ");
}

function describeLeavePayoff(sem: CardSemantics): string {
  const effects: string[] = [];
  if (sem.roles.includes("gold_ramp")) effects.push("rampear Oro");
  if (sem.roles.includes("draw")) effects.push("robar carta");
  if (sem.roles.includes("exile")) effects.push("desterrar amenaza oponente");
  if (sem.roles.includes("destroy")) effects.push("destruir carta oponente");
  if (sem.roles.includes("tutor")) effects.push("buscar en tu Mazo Castillo");
  if (sem.roles.includes("bounce_shuffle")) effects.push("barajar/rebotar");
  return effects.length > 0 ? effects.join(" y ") : "disparar su habilidad de salida";
}

function evaluateCardPair(
  cardA: CardDTO,
  semA: CardSemantics,
  cardB: CardDTO,
  semB: CardSemantics,
): PairEvaluation | null {
  if (cardA.id === cardB.id || cardA.normalizedName === cardB.normalizedName) return null;
  if (cardA.isBasicGold || cardB.isBasicGold) return null;

  if (!isRestrictionCompatibleWithAlly(semA, cardB) || !isRestrictionCompatibleWithAlly(semB, cardA)) {
    return null;
  }

  let bestScore = 0;
  let bestCategory: SynergyCategory = "Sinergia Tribal / Subtipo";
  let bestExplanation = "";
  const matchedSignals = new Set<SynergySignal>();
  let totalScore = 0;

  const register = (
    points: number,
    category: SynergyCategory,
    signals: SynergySignal[],
    explanation: string,
  ) => {
    totalScore += points;
    for (const s of signals) matchedSignals.add(s);
    if (points > bestScore) {
      bestScore = points;
      bestCategory = category;
      bestExplanation = explanation;
    }
  };

  const registerBestDirection = (
    evalDir: (
      first: CardDTO,
      firstSem: CardSemantics,
      second: CardDTO,
      secondSem: CardSemantics,
    ) => { points: number; category: SynergyCategory; signals: SynergySignal[]; explanation: string } | null,
  ) => {
    const ab = evalDir(cardA, semA, cardB, semB);
    const ba = evalDir(cardB, semB, cardA, semA);
    const chosen = ab && ba ? (ab.points >= ba.points ? ab : ba) : (ab ?? ba);
    if (chosen) {
      register(chosen.points, chosen.category, chosen.signals, chosen.explanation);
    }
  };

  // 1. SACRIFICIO PROPIO ↔ DISPARO POSITIVO AL SALIR (contrato estricto de acción + evento exacto + raza)
  registerBestDirection((sacCard, sacSem, leaveCard, leaveSem) => {
    if (!leaveSem.roles.includes("leave_trigger") || leaveCard.typeSlug !== "aliado") return null;
    const leaveEvents = leaveSem.leaveTriggerEvents ?? [];
    const outlet = findMatchingSacrificeOutlet(sacSem, leaveCard, leaveEvents);
    if (!outlet) return null;

    let pts = 52;
    if (outlet.fromGraveyard) pts += 12;
    if (leaveSem.roles.includes("gold_ramp") || leaveSem.roles.includes("draw")) pts += 10;
    if (leaveSem.roles.includes("gold_ramp") && (sacCard.cost ?? 0) >= 5) pts += 8;

    const verb =
      outlet.action === "shuffle"
        ? "barajar"
        : outlet.action === "bounce"
          ? "subir a la mano"
          : outlet.action === "exile"
            ? "desterrar"
            : "destruir";
    const fromGyNote = outlet.fromGraveyard ? " desde el Cementerio" : "";
    const leavePayoff = describeLeavePayoff(leaveSem);
    const costRampNote =
      leaveSem.roles.includes("gold_ramp") && (sacCard.cost ?? 0) >= 5
        ? ` Además, el Oro extra te acerca a pagar el coste ${sacCard.cost} de ${sacCard.name}.`
        : "";

    return {
      points: pts,
      category: "Sacrificio + Salida",
      signals: ["sac_ally_outlet", "leave_or_death_value"],
      explanation: `${sacCard.name} puede ${verb} a ${leaveCard.name}${fromGyNote}, disparando exactamente su efecto al salir del juego para ${leavePayoff}.${costRampNote}`,
    };
  });

  // 2. MOTOR DE CEMENTERIO ESTRICTO:
  // SOLO alimentador real (descarte de mano / self-mill) ↔ payoff real de cementerio (exhumar como Lady Calvaur / Joya de Dragón)
  // Excluye recicladores genéricos como Kilgharrah y sacrificadores ocasionales como Lady Calvaur actuando de "fuel"
  registerBestDirection((fuelCard, fuelSem, payCard, paySem) => {
    const isRealFuel =
      fuelSem.roles.includes("self_mill_discard") ||
      fuelSem.activationCosts.includes("discard_hand") ||
      fuelSem.activationCosts.includes("self_mill");
    const isRealPayoff =
      paySem.keywords.includes("exhumar_cementerio") ||
      paySem.activationCosts.includes("exile_graveyard");

    if (!isRealFuel || !isRealPayoff) return null;

    const pts = 34 + (paySem.keywords.includes("exhumar_cementerio") ? 8 : 0);
    const fuelMethod = fuelSem.activationCosts.includes("discard_hand")
      ? "descartar cartas de tu Mano"
      : "enviar cartas a tu Cementerio";

    return {
      points: pts,
      category: "Motor de Cementerio",
      signals: ["graveyard_fuel", "graveyard_payoff"],
      explanation: `${fuelCard.name} permite ${fuelMethod} para poner a ${payCard.name} en el Cementerio y activar su habilidad desde allí.`,
    };
  });

  // 3. REANIMACIÓN / TUTOR DIRIGIDO / REBOTE CON SCOPE ESTRICTO
  // Valida exactamente minCost, maxCost, raza, tipo y requiredNameToken (ej. Nathair-Teine C≤1, Arco Montadragón C≥4, Fiesta de Mayo "fiesta")
  registerBestDirection((loopCard, loopSem, targetCard, targetSem) => {
    const spec = findMatchingRecursionSpec(loopSem, targetCard);
    if (!spec) return null;

    if (spec.kind === "reanimate" || spec.kind === "play_from_deck") {
      const hasStrongPayoff =
        targetSem.produces.includes("etb_value") ||
        (targetCard.damage ?? 0) >= 4 ||
        (targetCard.cost ?? 0) >= 4;
      if (!hasStrongPayoff) return null;

      const pts =
        38 +
        (targetSem.produces.includes("etb_value") ? 6 : 0) +
        ((targetCard.damage ?? 0) >= 5 ? 6 : 0);
      const zoneLabel = spec.fromZone === "cementerio" ? "desde el Cementerio" : "desde tu Mazo Castillo";
      return {
        points: pts,
        category: "Repetir Entrada (ETB)",
        signals: ["bounce_or_reanimate_ally", "etb_value"],
        explanation: `${loopCard.name} puede jugar a ${targetCard.name} (Coste ${targetCard.cost ?? 0}) ${zoneLabel} sin pagar su coste.`,
      };
    }

    if (spec.kind === "bounce_own") {
      if (!targetSem.produces.includes("etb_value")) return null;
      return {
        points: 36,
        category: "Repetir Entrada (ETB)",
        signals: ["bounce_or_reanimate_ally", "etb_value"],
        explanation: `${loopCard.name} devuelve a ${targetCard.name} a tu Mano para repetir su efecto al entrar en juego (${targetSem.summary}).`,
      };
    }

    // Tutor dirigido a la mano: solo puntuar si el tutor es selectivo (coste específico o busca en cementerio) y el objetivo es pieza clave
    if (spec.kind === "tutor_to_hand") {
      const isSelective =
        spec.scope.minCost !== null ||
        spec.scope.maxCost !== null ||
        spec.fromZone === "cementerio" ||
        spec.scope.subtypes.length > 0;
      const isKeyTarget =
        (targetCard.cost ?? 0) >= 5 ||
        targetSem.produces.includes("etb_value") ||
        targetSem.roles.includes("leave_trigger");
      if (!isSelective || !isKeyTarget) return null;

      const pts = 32 + (spec.fromZone === "cementerio" ? 6 : 0);
      const zoneLabel =
        spec.fromZone === "cementerio"
          ? "en tu Cementerio o Mazo Castillo"
          : "en tu Mazo Castillo";
      return {
        points: pts,
        category: "Repetir Entrada (ETB)",
        signals: ["bounce_or_reanimate_ally", "etb_value"],
        explanation: `${loopCard.name} busca a ${targetCard.name} (Coste ${targetCard.cost ?? 0}) ${zoneLabel} y lo pone en tu Mano.`,
      };
    }

    return null;
  });

  // 4. RAMP DE OROS ↔ FINISHER / OBJETIVO COMPATIBLE (VERIFICACIÓN ESTRICTA DE SCOPE)
  registerBestDirection((rampCard, rampSem, bigCard) => {
    if (bigCard.typeSlug === "oro" || bigCard.cost === null) return null;
    const matchedSpec = findMatchingRampSpec(rampSem, bigCard);
    if (!matchedSpec) return null;

    // Si es un efecto play_free que ya fue evaluado como Reanimación/Tutor con scope, evitar doble conteo inflado
    if (
      matchedSpec.kind === "play_free" &&
      (rampSem.recursionSpecs ?? []).some((r) => scopeMatchesCard(r.scope, bigCard))
    ) {
      return null;
    }

    const isSpecializedScope =
      !matchedSpec.scope.cardTypes.includes("any") ||
      matchedSpec.scope.races.length > 0 ||
      matchedSpec.scope.minCost !== null;
    const minInterestingCost =
      matchedSpec.scope.cardTypes.includes("arma") || matchedSpec.scope.cardTypes.includes("totem")
        ? 2
        : isSpecializedScope
          ? 4
          : 5;

    if (bigCard.cost < minInterestingCost) return null;

    const pts =
      26 +
      (bigCard.cost >= 6 ? 10 : bigCard.cost >= 5 ? 6 : 3) +
      (isSpecializedScope ? 8 : 0) +
      (rampCard.typeSlug === "oro" ? 4 : 0);

    const desc = describeRampScope(matchedSpec);
    return {
      points: pts,
      category: "Ramp + Finisher",
      signals: ["gold_ramp", "high_cost_finisher"],
      explanation: `${rampCard.name} (${desc}) acelera directamente la bajada de ${bigCard.name} (Coste ${bigCard.cost}).`,
    };
  });

  // 5. SUBTIPO COMPARTIDO (Draco, Sir, Minotauro, Sidhe, etc.) con pertenencia real
  const sharedSubtypes = getSharedSubtypes(semA, semB);
  if (sharedSubtypes.length > 0) {
    const aMatchedSubtype = sharedSubtypes.find(
      (st) => abilityMentionsWord(cardA.ability, st) && cardHasSubtype(cardB, st),
    );
    const bMatchedSubtype = sharedSubtypes.find(
      (st) => abilityMentionsWord(cardB.ability, st) && cardHasSubtype(cardA, st),
    );
    if (aMatchedSubtype || bMatchedSubtype) {
      const payoff = aMatchedSubtype ? cardA : cardB;
      const partner = aMatchedSubtype ? cardB : cardA;
      const subtypeLabel = aMatchedSubtype ?? bMatchedSubtype!;
      const pts = 30 + (aMatchedSubtype && bMatchedSubtype ? 8 : 0);
      register(
        pts,
        "Sinergia Tribal / Subtipo",
        ["tribal_board", "tribal_payoff"],
        `${payoff.name} potencia o interactúa directamente con el subtipo ${subtypeLabel} de ${partner.name}.`,
      );
    }
  }

  // 6. COMBATE Y EVASIÓN
  registerBestDirection((enablerCard, enablerSem, allyCard, allySem) => {
    if (allyCard.typeSlug !== "aliado") return null;

    if (
      enablerSem.grantsUnblockable &&
      !allySem.keywords.includes("imbloqueable") &&
      (allyCard.damage ?? 0) >= 4
    ) {
      const pts = 26 + ((allyCard.damage ?? 0) >= 5 ? 6 : 0);
      return {
        points: pts,
        category: "Combate y Evasión",
        signals: ["combat_evasion_or_haste", "combat_buff_or_attack_trigger"],
        explanation: `${enablerCard.name} otorga Imbloqueable a ${allyCard.name} (Fuerza ${allyCard.damage}) para conectar daño directo al Mazo Castillo rival.`,
      };
    }

    if (
      allySem.produces.includes("combat_evasion_or_haste") &&
      enablerSem.roles.includes("buff") &&
      (enablerCard.typeSlug === "arma" ||
        enablerCard.typeSlug === "talisman" ||
        enablerCard.typeSlug === "totem" ||
        enablerCard.typeSlug === "oro")
    ) {
      const kw = allySem.keywords.includes("imbloqueable") ? "Imbloqueable" : "Furia";
      return {
        points: 24,
        category: "Combate y Evasión",
        signals: ["combat_evasion_or_haste", "combat_buff_or_attack_trigger"],
        explanation: `${enablerCard.name} amplifica la fuerza de ${allyCard.name} (${kw}) para acelerar el cierre de partida.`,
      };
    }

    return null;
  });

  // 7. SOPORTE ESPECIALIZADO (Armas / Tótems)
  if (
    (cardA.typeSlug === "arma" && semB.consumes.includes("weapon_synergy")) ||
    (cardB.typeSlug === "arma" && semA.consumes.includes("weapon_synergy"))
  ) {
    const weapon = cardA.typeSlug === "arma" ? cardA : cardB;
    const enabler = cardA.typeSlug === "arma" ? cardB : cardA;
    register(
      30,
      "Soporte Especializado",
      ["weapon_synergy"],
      `${enabler.name} busca, acelera o aprovecha directamente el Arma ${weapon.name}.`,
    );
  }
  if (
    (cardA.typeSlug === "totem" && semB.consumes.includes("totem_synergy")) ||
    (cardB.typeSlug === "totem" && semA.consumes.includes("totem_synergy"))
  ) {
    const totem = cardA.typeSlug === "totem" ? cardA : cardB;
    const enabler = cardA.typeSlug === "totem" ? cardB : cardA;
    register(
      30,
      "Soporte Especializado",
      ["totem_synergy"],
      `${enabler.name} sinergiza directamente con el Tótem ${totem.name}.`,
    );
  }

  if (totalScore < 22 || !bestExplanation) return null;

  return {
    score: Math.min(100, totalScore),
    category: bestCategory,
    signals: [...matchedSignals],
    explanation: bestExplanation,
  };
}

/**
 * Detecta combinaciones internas reales entre las cartas presentes en el mazo,
 * validando estrictamente contratos de evento, raza, tipo de carta y coste.
 */
export function detectInternalSynergies(
  entries: DeckCardEntry[],
  limit: number = 15,
): InternalSynergyPair[] {
  const uniqueCards = entries
    .filter((e) => e.quantity > 0 && !e.card.isBasicGold)
    .map((e) => ({ card: e.card, sem: ensureCardSemantics(e.card), quantity: e.quantity }));

  const pairs: InternalSynergyPair[] = [];

  for (let i = 0; i < uniqueCards.length; i++) {
    for (let j = i + 1; j < uniqueCards.length; j++) {
      const a = uniqueCards[i]!;
      const b = uniqueCards[j]!;
      const evalRes = evaluateCardPair(a.card, a.sem, b.card, b.sem);
      if (!evalRes) continue;

      const consistencyBonus = Math.min(8, Math.floor((a.quantity + b.quantity) / 2));

      pairs.push({
        cardA: {
          id: a.card.id,
          name: a.card.name,
          imageUrl: a.card.imageUrl,
          typeName: a.card.typeName,
          cost: a.card.cost,
        },
        cardB: {
          id: b.card.id,
          name: b.card.name,
          imageUrl: b.card.imageUrl,
          typeName: b.card.typeName,
          cost: b.card.cost,
        },
        category: evalRes.category,
        score: Math.min(100, evalRes.score + consistencyBonus),
        signals: evalRes.signals,
        explanation: evalRes.explanation,
      });
    }
  }

  pairs.sort((x, y) => {
    if (y.score !== x.score) return y.score - x.score;
    return `${x.cardA.name}${x.cardB.name}`.localeCompare(`${y.cardA.name}${y.cardB.name}`);
  });

  const selected: InternalSynergyPair[] = [];
  const cardAppearances = new Map<number, number>();
  for (const pair of pairs) {
    const countA = cardAppearances.get(pair.cardA.id) ?? 0;
    const countB = cardAppearances.get(pair.cardB.id) ?? 0;
    if (countA >= 4 || countB >= 4) continue;
    selected.push(pair);
    cardAppearances.set(pair.cardA.id, countA + 1);
    cardAppearances.set(pair.cardB.id, countB + 1);
    if (selected.length >= limit) break;
  }

  return selected;
}

/**
 * Recomienda cartas legales y 100% compatibles con la raza, tipos, costes y plan del mazo actual.
 */
export function recommendSynergisticCards(
  entries: DeckCardEntry[],
  candidates: CardDTO[],
  format: DeckFormatMode,
  diagnostics: DeckDiagnosticItem[],
  primaryRaceSlug: string | null = null,
  limit: number = 12,
): CatalogRecommendation[] {
  const activeEntries = entries.filter((e) => e.quantity > 0);
  if (activeEntries.length === 0 || candidates.length === 0) return [];

  const deckQtyByNorm = new Map<string, number>();
  const typeCounts = new Map<string, number>();
  const subtypeCounts = new Map<string, number>();

  for (const e of activeEntries) {
    deckQtyByNorm.set(
      e.card.normalizedName,
      (deckQtyByNorm.get(e.card.normalizedName) ?? 0) + e.quantity,
    );
    typeCounts.set(e.card.typeSlug, (typeCounts.get(e.card.typeSlug) ?? 0) + e.quantity);
  }

  const deckWithSem = activeEntries
    .filter((e) => !e.card.isBasicGold)
    .map((e) => ({ card: e.card, sem: ensureCardSemantics(e.card), qty: e.quantity }));

  for (const item of deckWithSem) {
    for (const st of item.sem.referencedSubtypes) {
      if (cardHasSubtype(item.card, st)) {
        subtypeCounts.set(st, (subtypeCounts.get(st) ?? 0) + item.qty);
      }
    }
  }

  const compatCtx: DeckCompatibilityContext = {
    primaryRaceSlug,
    typeCounts,
    subtypeCounts,
    deckCards: activeEntries,
  };

  const neededRoles = new Set<FunctionalRole>();
  for (const diag of diagnostics) {
    if (diag.severity === "warning" && diag.targetRoles) {
      for (const r of diag.targetRoles) neededRoles.add(r);
    }
  }

  const primarySubtypes = [...subtypeCounts.entries()]
    .filter(([, count]) => count >= 4)
    .map(([st]) => st);

  const isTar = format === "racial-edicion" || format === "racial-libre";
  const scored: Array<CatalogRecommendation & { _rawScore: number }> = [];

  for (const candidate of candidates) {
    if (candidate.isBasicGold) continue;
    if (isTar && (candidate.banStatus === "banned" || candidate.maxCopies <= 0)) continue;

    const currentCopies = deckQtyByNorm.get(candidate.normalizedName) ?? 0;
    const isMercenary =
      (candidate.keywordsMask & KEYWORD_MERCENARIO_FLAG) === KEYWORD_MERCENARIO_FLAG;
    const effectiveMax = isTar
      ? candidate.maxCopies
      : isMercenary
        ? UNLIMITED_MAX_COPIES
        : candidate.banStatus === "special-6"
          ? 6
          : candidate.isUnique
            ? UNIQUE_MAX_COPIES
            : DEFAULT_MAX_COPIES;

    if (currentCopies >= effectiveMax) continue;

    const candSem = ensureCardSemantics(candidate);
    if (
      candSem.roles.length === 0 &&
      candSem.produces.length === 0 &&
      candSem.consumes.length === 0
    ) {
      continue;
    }

    if (!isCandidateCompatibleWithDeck(candSem, compatCtx)) {
      continue;
    }

    let score = 0;
    const matchedCards: Array<{ name: string; score: number; reason: string }> = [];
    const fillsRoles: FunctionalRole[] = [];
    const reasons: string[] = [];

    for (const deckItem of deckWithSem) {
      if (deckItem.card.normalizedName === candidate.normalizedName) continue;
      const evalRes = evaluateCardPair(candidate, candSem, deckItem.card, deckItem.sem);
      if (!evalRes) continue;
      const weighted = Math.round(evalRes.score * (0.7 + Math.min(0.45, deckItem.qty * 0.15)));
      matchedCards.push({
        name: deckItem.card.name,
        score: weighted,
        reason: evalRes.explanation,
      });
    }

    matchedCards.sort((a, b) => b.score - a.score);
    const topMatches = matchedCards.slice(0, 3);
    if (topMatches.length > 0) {
      score += topMatches[0]!.score;
      if (topMatches[1]) score += Math.round(topMatches[1].score * 0.45);
      if (topMatches[2]) score += Math.round(topMatches[2].score * 0.25);
      reasons.push(topMatches[0]!.reason);
    }

    for (const role of candSem.roles) {
      if (neededRoles.has(role)) {
        fillsRoles.push(role);
        score += 24;
      }
    }
    if (fillsRoles.length > 0) {
      const labels = fillsRoles.map((r) => FUNCTIONAL_ROLE_META[r].shortLabel).join(", ");
      reasons.push(`Refuerza áreas con baja cobertura en tu mazo: ${labels}.`);
    }

    if (
      primaryRaceSlug &&
      candidate.typeSlug !== "aliado" &&
      (candSem.restrictions?.requiredRaces ?? []).includes(primaryRaceSlug)
    ) {
      score += 18;
      if (reasons.length < 2) {
        reasons.push(`Carta de soporte diseñada específicamente para tu raza.`);
      }
    }

    const matchedSubtype = primarySubtypes.find(
      (st) => cardHasSubtype(candidate, st) || abilityMentionsWord(candidate.ability, st),
    );
    if (matchedSubtype) {
      score += 18;
      if (reasons.length < 2) {
        reasons.push(`Encaja directamente con tu núcleo de subtipo ${matchedSubtype}.`);
      }
    }

    if (candidate.typeSlug === "oro" && candSem.roles.length > 0) {
      score += 10;
    } else if (candidate.cost !== null && candidate.cost <= 3 && candSem.roles.length >= 2) {
      score += 12;
    }

    if (currentCopies > 0) {
      score -= 14;
      reasons.push(
        `Actualmente llevas ${currentCopies}/${effectiveMax} copias; puedes reforzar consistencia.`,
      );
    }

    if (score < 28 || reasons.length === 0) continue;

    scored.push({
      card: candidate,
      score: Math.min(99, Math.round((score / (score + 55)) * 120)),
      matchedDeckCards: topMatches.map((m) => m.name),
      fillsRoles,
      reasons: reasons.slice(0, 3),
      _rawScore: score,
    });
  }

  scored.sort((a, b) => {
    if (b._rawScore !== a._rawScore) return b._rawScore - a._rawScore;
    return a.card.name.localeCompare(b.card.name);
  });

  const selected: CatalogRecommendation[] = [];
  const typeCount = new Map<string, number>();
  for (const rec of scored) {
    const currentTypeCnt = typeCount.get(rec.card.typeSlug) ?? 0;
    if (currentTypeCnt >= 5 && selected.length < limit) continue;
    const { _rawScore: _ignored, ...publicRec } = rec;
    selected.push(publicRec);
    typeCount.set(rec.card.typeSlug, currentTypeCnt + 1);
    if (selected.length >= limit) break;
  }

  return selected;
}
