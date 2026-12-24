import {
  DEFAULT_MAX_COPIES,
  KEYWORD_MERCENARIO_FLAG,
  UNIQUE_MAX_COPIES,
  UNLIMITED_MAX_COPIES,
  normalizeCardName,
} from "./cardClassifier.js";
import { computeCardPowerScore } from "./cardPowerScore.js";
import { resolveCardSemanticsWithCache } from "./cardSemanticsCache.js";
import { FUNCTIONAL_ROLE_META, SEMANTICS_SCHEMA_VERSION } from "./cardSemanticsParser.js";
import type {
  AtomicAbility,
  AtomicAbilityEffect,
  AtomicSideEffect,
  CardComboMatch,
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

export function getEffectivePowerScore(card: CardDTO, sem?: CardSemantics): number {
  if (typeof card.powerScore === "number" && Number.isFinite(card.powerScore)) {
    return card.powerScore;
  }
  const resolvedSem = sem ?? ensureCardSemantics(card);
  return computeCardPowerScore({
    typeSlug: card.typeSlug,
    cost: card.cost,
    damage: card.damage,
    ability: card.ability,
    isUnique: card.isUnique,
    isBasicGold: card.isBasicGold,
    isRework: card.isRework,
    isOroInicial: card.isOroInicial,
    banStatus: card.banStatus,
    semantics: resolvedSem,
  });
}

function getPowerQualityMultiplier(powerScore: number): number {
  if (powerScore >= 75) return 1.12;
  if (powerScore >= 60) return 1.0;
  if (powerScore >= 48) return 0.85;
  if (powerScore >= 36) return 0.62;
  return 0.4;
}

export function ensureCardSemantics(card: CardDTO): CardSemantics {
  if (
    card.semantics &&
    card.semantics.schemaVersion === SEMANTICS_SCHEMA_VERSION &&
    Array.isArray(card.semantics.roles) &&
    Array.isArray(card.semantics.abilities)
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

const NOMINAL_ALLY_SUBTYPES = new Set([
  "draco",
  "sir",
  "goblin",
  "amazona",
  "musa",
  "minotauro",
  "sidhe",
]);

function cardHasSubtype(card: CardDTO, subtype: string): boolean {
  const normSubtype = normalizeCardName(subtype);
  // En MyL Primer Bloque, para Aliados los subtipos nominales (Draco, Sir, Goblin, etc.)
  // exigen que el nombre del aliado contenga el término (ej. "Draco Águila"), evitando
  // falsos positivos con aliados de la misma raza como Nathair-Teine (Dragón, no Draco).
  if (card.typeSlug === "aliado" && NOMINAL_ALLY_SUBTYPES.has(normSubtype)) {
    return (
      abilityMentionsWord(card.normalizedName, normSubtype) ||
      abilityMentionsWord(card.name, subtype)
    );
  }
  if (card.subtypes && abilityMentionsWord(card.subtypes, subtype)) return true;
  return abilityMentionsWord(card.name, subtype);
}

function getSharedSubtypes(semA: CardSemantics, semB: CardSemantics): string[] {
  if (semA.referencedSubtypes.length === 0 || semB.referencedSubtypes.length === 0) return [];
  const setB = new Set(semB.referencedSubtypes);
  return semA.referencedSubtypes.filter((st) => setB.has(st));
}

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

function hasSelfDestructSideEffect(sem: CardSemantics): AtomicSideEffect | null {
  for (const ab of sem.abilities ?? []) {
    for (const se of ab.sideEffects) {
      if (se.appliesTo === "self" && se.kind === "forced_destroy_end_turn") {
        return se;
      }
    }
  }
  return null;
}

function hasSelfExileEndTurnSideEffect(sem: CardSemantics): boolean {
  for (const ab of sem.abilities ?? []) {
    for (const se of ab.sideEffects) {
      if (se.appliesTo === "self" && se.kind === "forced_exile_end_turn") {
        return true;
      }
    }
  }
  return false;
}

function isEphemeralAlly(sem: CardSemantics): boolean {
  for (const ab of sem.abilities ?? []) {
    for (const se of ab.sideEffects) {
      if (
        se.appliesTo === "self" &&
        (se.kind === "forced_exile_end_turn" ||
          se.kind === "forced_destroy_end_turn" ||
          se.kind === "forced_shuffle_end_turn")
      ) {
        return true;
      }
    }
  }
  return false;
}

function isImmuneToTalismans(card: CardDTO): boolean {
  const norm = normalizeCardName(card.ability);
  return /\bno\s+puede\s+ser\s+afectad[oa]\s+por\s+talismanes\b/.test(norm);
}

function affectsOpponentBlocker(card: CardDTO): boolean {
  const norm = normalizeCardName(card.ability);
  return (
    /\b(?:un\s+|los\s+)?aliados?\s+oponentes?\s+no\s+puede(?:n)?\s+(?:ser\s+declarad[oa]s?\s+)?bloquea(?:r|dor(?:es)?)\b/.test(
      norm,
    ) ||
    /\bcancela\s+(?:el\s+ataque\s+o\s+)?(?:el\s+)?bloqueo\s+de\s+un\s+aliado\s+oponente\b/.test(norm)
  );
}

function isBlockerOnlyBuff(card: CardDTO): boolean {
  const norm = normalizeCardName(card.ability);
  return /\bdeclarad[oa]s?\s+bloqueador(?:es)?\b/.test(norm) && !/\batacante\b/.test(norm);
}

function isMinorFlatBuff(card: CardDTO): boolean {
  const norm = normalizeCardName(card.ability);
  return (
    /\bgane\s+\+?1\s+a\s+la\s+fuerza\b/.test(norm) &&
    !/\bpor\s+cada\b/.test(norm) &&
    !/\+\s*[2-9]\b|\bgan[ae]\s+[2-9]\b/.test(norm)
  );
}
function isSustainedOrPermanentWeapon(card: CardDTO, sem: CardSemantics): boolean {
  if (card.typeSlug !== "arma") return false;
  const norm = normalizeCardName(card.ability);
  if (/\bpermanentemente\b/.test(norm)) return true;
  if ((sem.rampSpecs ?? []).some((rs) => rs.kind === "generate_gold")) return true;
  return false;
}

function isControlledGraveyardFuel(card: CardDTO, sem: CardSemantics, payCard: CardDTO): boolean {
  if (sem.activationCosts.includes("discard_hand")) return true;
  const norm = normalizeCardName(card.ability);
  // Entomb dirigido: busca en tu Mazo Castillo y ponla en tu Cementerio (ej. Melchor -> solo Arma)
  const entombMatch = /\bbusca(?:r)?\s+(?:un|una)\s+(arma|aliado|totem|talisman|oro|carta)\b[^.]*?\bpon(?:er)?(?:la|lo)?\s+en\s+tu\s+cementerio\b/.exec(
    norm,
  );
  if (entombMatch) {
    const kind = entombMatch[1]!;
    if (kind === "carta" || kind === payCard.typeSlug) return true;
  }
  return false;
}

function wipesPartnerAllyOnEnter(bigCard: CardDTO, partner: CardDTO, partnerSem: CardSemantics): boolean {
  if (partner.typeSlug !== "aliado") return false;
  const norm = normalizeCardName(bigCard.ability);

  // Destierro masivo de aliados (ej. Ma Arrat An-Numan: "Destierra todos los aliados en juego")
  if (/\bdestierra\s+todos\s+los\s+aliados\b/.test(norm)) {
    const triggersExile =
      (partnerSem.leaveTriggerEvents ?? []).includes("exile") ||
      (partnerSem.leaveTriggerEvents ?? []).includes("leave_any");
    return !triggersExile;
  }

  // Destrucción masiva de aliados por fuerza (ej. Dragón Nival: "destruidos todos los Aliados de fuerza 2 o menos")
  const strWipe = /\bdestruid[oa]s?\s+todos\s+los\s+aliados\s+de\s+fuerza\s+(\d+)\s+o\s+menos\b/.exec(
    norm,
  );
  if (strWipe && partner.damage !== null) {
    const maxStr = Number.parseInt(strWipe[1]!, 10);
    if (partner.damage <= maxStr) {
      const triggersDestroy =
        (partnerSem.leaveTriggerEvents ?? []).includes("destroy") ||
        (partnerSem.leaveTriggerEvents ?? []).includes("leave_any");
      return !triggersDestroy;
    }
  }

  return false;
}

function findPlayEffectWithTarget(
  sem: CardSemantics,
  actions: Array<AtomicAbilityEffect["action"]>,
  target: CardDTO,
): { ability: AtomicAbility; effect: AtomicAbilityEffect } | null {
  for (const ab of sem.abilities ?? []) {
    for (const eff of ab.effects) {
      if (!actions.includes(eff.action)) continue;
      if (!eff.target || !scopeMatchesCard(eff.target, target)) continue;
      return { ability: ab, effect: eff };
    }
  }
  return null;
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
    if (
      out.maxStrength !== undefined &&
      out.maxStrength !== null &&
      (target.damage === null || target.damage > out.maxStrength)
    ) {
      continue;
    }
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

/**
 * Evaluador v7 basado en el Grafo de Habilidades Atómicas (`AtomicAbility[]`).
 * Implementa los 7 patrones reales de negocio de Mitos y Leyendas Primer Bloque:
 *   1. Desventaja → Ventaja (ej. Cruz Templaria + Draco Pútrido; penaliza Cruz Templaria + Lady Calvaur)
 *   2. Ciclo Auto-Alimentado / Reanimación en Ataque (ej. Nathair-Teine + Orium / Draco Águila / Draco de Inverness)
 *   3. Proteger Motor de Ataque (ej. Tesoro de Mowa + Nathair-Teine)
 *   4. Sacrificio Activo + Disparo de Salida (ej. Lady Calvaur + Draig Ifanc)
 *   5. Descarte / Valor por Coste → Cementerio (ej. Excalibur + Lady Calvaur)
 *   6. Escalera de Curva cost+1 (ej. Tormenta de Dragón)
 *   7. Ramp Exacto / Tutor Dirigido / Combate / Subtipo
 */
export function evaluateCardPair(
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

  // =========================================================================
  // PATRÓN 1: DESVENTAJA → VENTAJA (Downside-to-Upside)
  // Ej.: Cruz Templaria (destierra aliado al final del turno) + Draco Pútrido (Furia + al salir destierra aliado rival)
  // =========================================================================
  registerBestDirection((enabler, enablerSem, target, targetSem) => {
    const hit = findPlayEffectWithTarget(
      enablerSem,
      ["play_from_deck", "play_from_graveyard"],
      target,
    );
    if (!hit) return null;

    const forcedExit = hit.ability.sideEffects.find(
      (se) =>
        se.appliesTo === "affected_target" &&
        (se.kind === "forced_exile_end_turn" || se.kind === "forced_destroy_end_turn"),
    );
    if (!forcedExit) return null;

    const targetLeaveEvents = targetSem.leaveTriggerEvents ?? [];
    const exitEvent: LeaveEventType =
      forcedExit.kind === "forced_exile_end_turn" ? "exile" : "destroy";
    const triggersLeave =
      targetLeaveEvents.includes("leave_any") || targetLeaveEvents.includes(exitEvent);

    if (!triggersLeave) return null;

    const hasHaste = targetSem.keywords.includes("furia") || targetSem.roles.includes("haste_aggro");
    const pts = 72 + (hasHaste ? 14 : 0) + (hit.effect.entersAttacking ? 8 : 0);
    const exitLabel =
      exitEvent === "exile"
        ? "su destierro obligatorio al final del turno"
        : "su destrucción obligatoria en Fase Final";
    const hasteNote = hasHaste ? " ataca ese mismo turno (Furia) y" : "";
    const leavePayoff = describeLeavePayoff(targetSem);

    return {
      points: pts,
      category: "Desventaja → Ventaja",
      signals: ["leave_or_death_value", "bounce_or_reanimate_ally"],
      explanation: `${enabler.name} baja gratis a ${target.name} (Coste ${target.cost ?? 0}):${hasteNote} ${exitLabel} gatilla el efecto al salir de ${target.name} para ${leavePayoff}.`,
    };
  });

  // =========================================================================
  // PATRÓN 2: CICLO AUTO-ALIMENTADO / REANIMACIÓN OFENSIVA EN ATAQUE
  // Ej.: Nathair-Teine + Orium (C:1 F:3 se auto-destruye y vuelve cada turno gratis)
  // Ej.: Nathair-Teine + Draco Águila (C:1 Imbloqueable + mill ETB repetible)
  // Ej.: Nathair-Teine + Draco de Inverness (C:1 entra atacando y gana +2 fuerza en mesa Dragón)
  // =========================================================================
  registerBestDirection((reanimator, reanSem, target, targetSem) => {
    const hit = findPlayEffectWithTarget(reanSem, ["play_from_graveyard"], target);
    if (!hit) return null;

    const targetSelfDestructs = hasSelfDestructSideEffect(targetSem) !== null;
    const targetSelfExiles = hasSelfExileEndTurnSideEffect(targetSem);
    const reanDestroysAtEnd = hit.ability.sideEffects.some(
      (se) => se.appliesTo === "affected_target" && se.kind === "forced_destroy_end_turn",
    );
    const hasOnAttack = (targetSem.abilities ?? []).some(
      (a) => a.timing === "on_attack" && a.effects.length > 0,
    );
    const hasEtb = targetSem.produces.includes("etb_value");
    const isUnblockable = targetSem.keywords.includes("imbloqueable");
    const highStrengthRatio =
      target.typeSlug === "aliado" &&
      target.damage !== null &&
      target.cost !== null &&
      target.damage / Math.max(1, target.cost) >= 2;

    if (!targetSelfDestructs && !hasOnAttack && !hasEtb && !isUnblockable && !highStrengthRatio) {
      return null;
    }

    // Si el aliado se auto-destierra al final del turno (ej. Dragón Demonio), NO forma un
    // "Ciclo Auto-Alimentado" con el Cementerio (al jugarse normalmente va al Destierro).
    // Solo aporta una reanimación puntual si llegó al Cementerio (descarte/destrucción).
    if (targetSelfExiles) {
      return {
        points: 34,
        category: "Tutor / Reanimación",
        signals: ["bounce_or_reanimate_ally", "graveyard_payoff"],
        explanation: `Si ${target.name} llega al Cementerio (por descarte o destrucción), ${reanimator.name} puede revivirlo gratis${hit.effect.entersAttacking ? " directo a Línea de Ataque" : ""} (Fuerza ${target.damage ?? 0}); ten en cuenta que al jugarse normalmente se destierra en Fase Final.`,
      };
    }

    let pts = 44;
    const highlights: string[] = [];

    if (targetSelfDestructs) {
      pts += 34;
      highlights.push(
        `${target.name} se destruye solo al atacar alimentando tu Cementerio, y ${reanimator.name} lo revive gratis cada turno sin que su destrucción final sea una pérdida`,
      );
    }
    if (isUnblockable && hasEtb) {
      pts += 28;
      highlights.push(
        `entra atacando como Imbloqueable y vuelve a disparar su efecto al entrar (${targetSem.summary})`,
      );
    } else if (isUnblockable) {
      pts += 16;
      highlights.push(`entra atacando como Imbloqueable para daño directo garantizado`);
    } else if (hasEtb) {
      pts += 16;
      highlights.push(`vuelve a disparar su efecto al entrar (${targetSem.summary})`);
    }
    if (hasOnAttack && hit.effect.entersAttacking) {
      pts += 24;
      highlights.push(
        `entra en Línea de Ataque aprovechando su habilidad de ataque (presión extra cada turno)`,
      );
    }
    if (highStrengthRatio && !targetSelfDestructs) {
      pts += 14;
      highlights.push(`aporta alta Fuerza (${target.damage}) para su Coste ${target.cost}`);
    }
    if (reanDestroysAtEnd && !targetSelfDestructs) {
      pts += 6;
      highlights.push(`al destruirse en Fase Final vuelve al Cementerio para repetir el ciclo`);
    }

    const explanation =
      targetSelfDestructs
        ? `${highlights[0]} (Fuerza ${target.damage ?? 0} por Coste ${target.cost ?? 0}).`
        : `${reanimator.name} revive a ${target.name} (Coste ${target.cost ?? 0}) desde el Cementerio${hit.effect.entersAttacking ? " directo a Línea de Ataque" : ""}: ${highlights.join("; ")}.`;

    return {
      points: pts,
      category: "Ciclo Auto-Alimentado",
      signals: ["bounce_or_reanimate_ally", "graveyard_payoff"],
      explanation,
    };
  });

  // =========================================================================
  // PATRÓN 3: PROTEGER / HABILITAR MOTOR DE ATAQUE (`on_attack` / `on_damage`)
  // Ej.: Tesoro de Mowa + Nathair-Teine (vuelve Imbloqueable al motor para que sobreviva y repita cada turno)
  // =========================================================================
  registerBestDirection((enabler, enablerSem, attacker, attackerSem) => {
    if (attacker.typeSlug !== "aliado") return null;
    if (!enablerSem.grantsUnblockable) return null;
    if (attackerSem.keywords.includes("imbloqueable")) return null;
    if (hasSelfDestructSideEffect(attackerSem)) return null;
    if (!isRestrictionCompatibleWithAlly(enablerSem, attacker)) return null;

    // Respetar inmunidad a Talismanes (ej. Dragón Demonio no puede ser afectado por Cruzadas, pero sí aprovecha Hechizo de Niebla sobre el bloqueador rival)
    if (
      enabler.typeSlug === "talisman" &&
      isImmuneToTalismans(attacker) &&
      !affectsOpponentBlocker(enabler)
    ) {
      return null;
    }

    // Para aliados efímeros que se auto-destierran o mueren en Fase Final (ej. Dragón Demonio):
    // NUNCA sugerir Armas de coste >= 1 (se pierden al final del turno -> 2x1 en contra, ej. Caballo Ligero / Torre de Campaña)
    // ni Talismanes caros (coste >= 3). Priorizar Oros reutilizables (Tesoro de Mowa) o Talismanes baratos (Hechizo de Niebla).
    if (isEphemeralAlly(attackerSem)) {
      if (enabler.typeSlug === "arma" && (enabler.cost ?? 0) >= 1) {
        return null;
      }
      if (enabler.typeSlug === "talisman" && (enabler.cost ?? 0) >= 3) {
        return null;
      }
    }

    const attackEngineAbility = (attackerSem.abilities ?? []).find(
      (a) =>
        (a.timing === "on_attack" || a.timing === "on_damage") &&
        a.effects.some((e) =>
          [
            "play_from_graveyard",
            "play_from_deck",
            "draw",
            "tutor_to_hand",
            "mill_opponent",
            "destroy",
            "exile",
            "recycle_gy_to_deck",
          ].includes(e.action),
        ),
    );

    if (attackEngineAbility) {
      const revivesAllies = attackEngineAbility.effects.some(
        (e) => e.action === "play_from_graveyard" || e.action === "play_from_deck",
      );
      const pts = 56 + (revivesAllies ? 14 : 0);
      const extraNote = revivesAllies
        ? " y obliga al rival a gastar bloqueadores en los aliados revividos descartables"
        : "";
      return {
        points: pts,
        category: "Proteger Motor de Ataque",
        signals: ["combat_evasion_or_haste", "combat_buff_or_attack_trigger"],
        explanation: `${enabler.name} vuelve Imbloqueable a ${attacker.name} para disparar su motor al atacar sin morir bloqueado${extraNote}.`,
      };
    }

    // Si no es motor de ataque pero tiene alta fuerza (≥ 5), sigue siendo un buen combo de Combate y Evasión (ej. Dragón Demonio / Vouivre)
    if ((attacker.damage ?? 0) >= 5) {
      const reusableBonus = enabler.typeSlug === "oro" ? 14 : (enabler.cost ?? 3) <= 1 ? 8 : 0;
      return {
        points: 34 + reusableBonus,
        category: "Combate y Evasión",
        signals: ["combat_evasion_or_haste", "combat_buff_or_attack_trigger"],
        explanation: `${enabler.name} otorga Imbloqueable a ${attacker.name} (Fuerza ${attacker.damage}) para conectar daño directo al Mazo Castillo rival.`,
      };
    }

    return null;
  });

  // =========================================================================
  // PATRÓN 4: SACRIFICIO ACTIVO ↔ DISPARO POSITIVO AL SALIR
  // Ej.: Lady Calvaur + Draig Ifanc, Vouivre + Draig Ifanc, Aliento de Luz + Draig Ifanc, Lady Calvaur + Draco Pútrido
  // =========================================================================
  registerBestDirection((sacCard, sacSem, leaveCard, leaveSem) => {
    if (!leaveSem.roles.includes("leave_trigger") || leaveCard.typeSlug !== "aliado") return null;
    const leaveEvents = leaveSem.leaveTriggerEvents ?? [];
    const outlet = findMatchingSacrificeOutlet(sacSem, leaveCard, leaveEvents);
    if (!outlet) return null;

    let pts = 54;
    if (outlet.fromGraveyard) pts += 14;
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

  // =========================================================================
  // PATRÓN 5: MOTOR DE CEMENTERIO (Descarte controlado / Entomb → Payoff desde Cementerio)
  // Incluye bonus especial para Excalibur (fuerza = coste descartado) + Lady Calvaur (C:7 -> +7 fuerza + lista en Cementerio)
  // Excluye mill aleatorio simétrico (ej. Producir Terremoto) y falsos mill al oponente
  // =========================================================================
  registerBestDirection((fuelCard, fuelSem, payCard, paySem) => {
    const isRealPayoff =
      paySem.keywords.includes("exhumar_cementerio") ||
      paySem.activationCosts.includes("exile_graveyard");

    if (!isRealPayoff) return null;

    const isControlled = isControlledGraveyardFuel(fuelCard, fuelSem, payCard);
    if (!isControlled) return null;

    const scalesWithDiscardedCost = (fuelSem.abilities ?? []).some((a) =>
      a.effects.some((e) => e.scalesWith === "per_discarded_cost"),
    );

    if (scalesWithDiscardedCost && (payCard.cost ?? 0) >= 5) {
      return {
        points: 64,
        category: "Motor de Cementerio",
        signals: ["graveyard_fuel", "graveyard_payoff"],
        explanation: `Descartar a ${payCard.name} (Coste ${payCard.cost}) con ${fuelCard.name} otorga +${payCard.cost} a la fuerza y además deja a ${payCard.name} en el Cementerio lista para activar su habilidad desde allí.`,
      };
    }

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

  // =========================================================================
  // PATRÓN 6: ESCALERA DE CURVA (`cost+1` — ej. Tormenta de Dragón)
  // =========================================================================
  registerBestDirection((ladderCard, ladderSem, target) => {
    if (target.typeSlug !== "aliado" || target.cost === null) return null;
    const ladderHit = (ladderSem.abilities ?? []).find((a) =>
      a.effects.some(
        (e) =>
          e.action === "play_from_deck" &&
          e.costRelative === "cost+1" &&
          e.target &&
          scopeMatchesCard(e.target, target),
      ),
    );
    if (!ladderHit || target.cost < 5) return null;

    return {
      points: 36 + (target.cost >= 6 ? 6 : 0),
      category: "Escalera de Curva",
      signals: ["bounce_or_reanimate_ally", "high_cost_finisher"],
      explanation: `${ladderCard.name} permite escalar desterrando un Aliado de Coste ${target.cost - 1} para bajar directo del Mazo Castillo a ${target.name} (Coste ${target.cost}) sin pagar su coste.`,
    };
  });

  // =========================================================================
  // PATRÓN 7: TUTOR DIRIGIDO / PLAY FROM DECK (con penalización si impone destierro a finisher sin Furia!)
  // =========================================================================
  registerBestDirection((loopCard, loopSem, targetCard, targetSem) => {
    // Si ya tiene efecto play_from_graveyard (Patrón 2) o costRelative cost+1 (Patrón 6), no duplicar aquí
    const isCostLadder = (loopSem.abilities ?? []).some((a) =>
      a.effects.some((e) => e.costRelative === "cost+1"),
    );
    if (isCostLadder) return null;

    const spec = findMatchingRecursionSpec(loopSem, targetCard);
    if (!spec || spec.kind === "reanimate") return null;

    if (spec.kind === "play_from_deck") {
      // Comprobar si la habilidad impone destierro al final del turno sobre el objetivo (ej. Cruz Templaria)
      const deckHit = findPlayEffectWithTarget(loopSem, ["play_from_deck"], targetCard);
      const exilesAtEnd = deckHit?.ability.sideEffects.some(
        (se) => se.appliesTo === "affected_target" && se.kind === "forced_exile_end_turn",
      );
      const hasHaste =
        targetSem.keywords.includes("furia") || targetSem.roles.includes("haste_aggro");
      const triggersExileLeave =
        (targetSem.leaveTriggerEvents ?? []).includes("leave_any") ||
        (targetSem.leaveTriggerEvents ?? []).includes("exile");

      if (exilesAtEnd) {
        // Ya fue puntuado en Patrón 1 si tiene leave_trigger; si NO lo tiene y es un finisher caro sin Furia (ej. Lady Calvaur), DESCARTAR!
        if (triggersExileLeave) return null;
        if (!hasHaste) return null;
        if ((targetCard.damage ?? 0) < 4) return null;
        return {
          points: 34,
          category: "Tutor / Reanimación",
          signals: ["bounce_or_reanimate_ally", "combat_evasion_or_haste"],
          explanation: `${loopCard.name} baja a ${targetCard.name} (Fuerza ${targetCard.damage}, Furia) directo desde el Mazo Castillo para atacar ese mismo turno antes de ser desterrado.`,
        };
      }

      // Tutor al juego SIN destierro al final (ej. La Llama Fría): solo tiene sentido para cartas más caras o igual que el talismán
      const minWorthCost = Math.max(4, loopCard.cost ?? 0);
      if ((targetCard.cost ?? 0) < minWorthCost) return null;

      return {
        points: 42 + ((targetCard.cost ?? 0) >= 6 ? 8 : 0),
        category: "Tutor / Reanimación",
        signals: ["bounce_or_reanimate_ally", "high_cost_finisher"],
        explanation: `${loopCard.name} baja gratis a ${targetCard.name} (Coste ${targetCard.cost}) desde tu Mazo Castillo generando ventaja de Oros.`,
      };
    }

    if (spec.kind === "bounce_own") {
      if (!targetSem.produces.includes("etb_value")) return null;
      return {
        points: 38,
        category: "Repetir Entrada (ETB)",
        signals: ["bounce_or_reanimate_ally", "etb_value"],
        explanation: `${loopCard.name} devuelve a ${targetCard.name} a tu Mano para repetir su efecto al entrar en juego (${targetSem.summary}).`,
      };
    }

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

      const pts = 34 + (spec.fromZone === "cementerio" ? 6 : 0);
      const zoneLabel =
        spec.fromZone === "cementerio"
          ? "en tu Cementerio o Mazo Castillo"
          : "en tu Mazo Castillo";
      return {
        points: pts,
        category: "Tutor / Reanimación",
        signals: ["bounce_or_reanimate_ally", "etb_value"],
        explanation: `${loopCard.name} busca a ${targetCard.name} (Coste ${targetCard.cost ?? 0}) ${zoneLabel} y lo pone en tu Mano.`,
      };
    }

    return null;
  });

  // =========================================================================
  // RAMP DE OROS ↔ FINISHER COMPATIBLE (alcance estricto)
  // =========================================================================
  registerBestDirection((rampCard, rampSem, bigCard) => {
    if (bigCard.typeSlug === "oro" || bigCard.cost === null) return null;
    const matchedSpec = findMatchingRampSpec(rampSem, bigCard);
    if (!matchedSpec) return null;

    if (matchedSpec.kind === "play_free") return null;

    // No emparejar aliados que solo rampean condicionalmente al morir/salir (ej. Draig Ifanc)
    // con cartas caras genéricas al azar (Siroco, Ma Arrat An-Numan, Totem de Hobgoblin)
    if (
      rampCard.typeSlug === "aliado" &&
      (rampSem.leaveTriggerEvents?.length ?? 0) > 0 &&
      matchedSpec.kind === "put_gold_in_play"
    ) {
      return null;
    }

    // Anti-sinergia: si el finisher al entrar destruye o destierra al propio acelerador (ej. Dragón Nival F<=2 vs Dragón Cobrizo F2)
    if (wipesPartnerAllyOnEnter(bigCard, rampCard, rampSem)) {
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

  // =========================================================================
  // SUBTIPO COMPARTIDO (Draco, Sir, Minotauro, Sidhe, etc.)
  // =========================================================================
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

  // =========================================================================
  // ETIQUETAS DIRIGIDAS v9 (comboEnables -> comboPayoffs)
  // Descubre cadenas de valor no cubiertas por las reglas literales anteriores
  // =========================================================================
  registerBestDirection((enabler, enablerSem, payoff, payoffSem) => {
    const enables = new Set(enablerSem.comboEnables ?? []);
    const payoffs = new Set(payoffSem.comboPayoffs ?? []);
    if (enables.size === 0 || payoffs.size === 0) return null;
    if (enabler.typeSlug === "aliado" && payoff.typeSlug === "aliado" && enabler.raceSlug !== payoff.raceSlug) {
      return null;
    }

    if (enables.has("graveyard_fill") && payoffs.has("graveyard_fill") && payoffSem.comboEnables?.includes("graveyard_play")) {
      return {
        points: 27,
        category: "Motor de Cementerio",
        signals: ["graveyard_fuel", "graveyard_payoff"],
        explanation: `${enabler.name} alimenta el Cementerio para habilitar el juego desde Cementerio de ${payoff.name}.`,
      };
    }

    if (enables.has("card_draw_engine") && payoffs.has("card_draw_engine") && payoffSem.activationCosts.includes("discard_hand")) {
      return {
        points: 26,
        category: "Soporte Especializado",
        signals: ["card_draw_engine", "hand_discard_cost"],
        explanation: `${enabler.name} repone tu Mano para sostener el coste de descarte de ${payoff.name}.`,
      };
    }

    if (enables.has("totem_board") && payoffs.has("totem_board") && enabler.typeSlug === "totem") {
      return {
        points: 26,
        category: "Soporte Especializado",
        signals: ["totem_synergy"],
        explanation: `${enabler.name} aporta presencia de Tótem en juego que activa o potencia a ${payoff.name}.`,
      };
    }

    if (
      (enables.has("unblockable_evasion") || enables.has("furia_extra_attack")) &&
      payoffs.has("ally_attack_trigger") &&
      enabler.typeSlug !== "aliado" &&
      payoff.typeSlug === "aliado"
    ) {
      return {
        points: 27,
        category: "Combate y Evasión",
        signals: ["combat_evasion_or_haste", "combat_buff_or_attack_trigger"],
        explanation: `${enabler.name} habilita un ataque inmediato o imbloqueable para disparar la habilidad de combate de ${payoff.name}.`,
      };
    }

    return null;
  });

  // =========================================================================
  // BUFF DE COMBATE / SOPORTE ESPECIALIZADO (Armas / Tótems)
  // =========================================================================
  registerBestDirection((buffCard, buffSem, allyCard, allySem) => {
    if (allyCard.typeSlug !== "aliado") return null;
    if (!isRestrictionCompatibleWithAlly(buffSem, allyCard)) return null;
    if (isBlockerOnlyBuff(buffCard)) return null;
    if (buffCard.typeSlug === "talisman" && isImmuneToTalismans(allyCard)) return null;

    // Un buff menor de +1 genérico (ej. Tótem del Lobo) no es sinergia destacada con finishers caros ni aliados efímeros/Únicos
    if (isMinorFlatBuff(buffCard) && ((allyCard.cost ?? 0) >= 5 || isEphemeralAlly(allySem) || allyCard.isUnique)) {
      return null;
    }

    // Aliados efímeros que mueren/se destierran en Fase Final (Dragón Demonio, Orium):
    // descartar cualquier Arma de coste >= 1 (se pierde junto al aliado), Tótems de buff genérico y armas permanentes.
    if (isEphemeralAlly(allySem)) {
      if (buffCard.typeSlug === "arma" && (buffCard.cost ?? 0) >= 1) return null;
      if (buffCard.typeSlug === "totem") return null;
      if (isSustainedOrPermanentWeapon(buffCard, buffSem)) return null;
    }

    // Cartas Únicas (1 copia en mazo de 50): no sugerir Armas o Tótems de buff genérico de nicho
    if (allyCard.isUnique && (buffCard.typeSlug === "arma" || buffCard.typeSlug === "totem")) {
      return null;
    }

    if (
      allySem.produces.includes("combat_evasion_or_haste") &&
      buffSem.roles.includes("buff") &&
      (buffCard.typeSlug === "arma" ||
        buffCard.typeSlug === "talisman" ||
        buffCard.typeSlug === "totem" ||
        buffCard.typeSlug === "oro")
    ) {
      const kw = allySem.keywords.includes("imbloqueable") ? "Imbloqueable" : "Furia";
      return {
        points: 24,
        category: "Combate y Evasión",
        signals: ["combat_evasion_or_haste", "combat_buff_or_attack_trigger"],
        explanation: `${buffCard.name} amplifica la fuerza de ${allyCard.name} (${kw}) para acelerar el cierre de partida.`,
      };
    }
    return null;
  });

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

  if (totalScore < 24 || !bestExplanation) return null;

  return {
    score: Math.min(100, totalScore),
    category: bestCategory,
    signals: [...matchedSignals],
    explanation: bestExplanation,
  };
}

/**
 * Detecta combinaciones internas reales entre las cartas presentes en el mazo.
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
 * Explorador de Combos por Carta: dada cualquier carta del catálogo (ej. Nathair-Teine o Cruz Templaria),
 * descubre todas las cartas legales compatibles que generan combos reales con ella (incluidas cartas poco usadas).
 */
export function exploreCombosForCard(
  sourceCard: CardDTO,
  candidates: CardDTO[],
  format: DeckFormatMode,
  limit: number = 24,
): CardComboMatch[] {
  if (sourceCard.isBasicGold) return [];
  const sourceSem = ensureCardSemantics(sourceCard);
  const isTar = format === "racial-edicion" || format === "racial-libre";
  const sourceRace =
    sourceCard.typeSlug === "aliado" && sourceCard.raceSlug !== "noraza"
      ? sourceCard.raceSlug
      : (sourceSem.restrictions?.requiredRaces?.[0] ?? null);

  const matches: CardComboMatch[] = [];

  for (const cand of candidates) {
    if (cand.id === sourceCard.id || cand.normalizedName === sourceCard.normalizedName) continue;
    if (cand.isBasicGold) continue;
    if (isTar && (cand.banStatus === "banned" || cand.maxCopies <= 0)) continue;

    // Respetar compatibilidad racial en formatos TAR
    if (isTar && sourceRace) {
      if (cand.typeSlug === "aliado" && cand.raceSlug !== sourceRace) continue;
    }

    const candSem = ensureCardSemantics(cand);
    const candReqRaces = candSem.restrictions?.requiredRaces ?? [];
    if (sourceRace && candReqRaces.length > 0 && !candReqRaces.includes(sourceRace)) continue;

    if (candSem.restrictions?.requiredNameToken) {
      if (!abilityMentionsWord(sourceCard.normalizedName, candSem.restrictions.requiredNameToken)) {
        continue;
      }
    }

    const candPower = getEffectivePowerScore(cand, candSem);
    const hasSharedSubtype = getSharedSubtypes(sourceSem, candSem).length > 0;
    // Piso anti-challa competitivo en el Explorador de Combos (salvo vínculo directo de subtipo)
    if (candPower < 45 && !hasSharedSubtype) continue;

    const evalRes = evaluateCardPair(sourceCard, sourceSem, cand, candSem);
    if (!evalRes) continue;

    // Asimetría de carta Única / Efímera: no mostrar soportes genéricos mediocres (Armas/Tótems o Combate/Soporte de bajo poder)
    const isGenericCombatOrSupport =
      evalRes.category === "Combate y Evasión" || evalRes.category === "Soporte Especializado";
    if (
      (sourceCard.isUnique || isEphemeralAlly(sourceSem)) &&
      isGenericCombatOrSupport &&
      candPower < 58 &&
      !hasSharedSubtype
    ) {
      continue;
    }

    const adjustedScore = Math.min(
      99,
      Math.round(evalRes.score * getPowerQualityMultiplier(candPower)),
    );
    if (adjustedScore < 28) continue;

    matches.push({
      partner: cand,
      category: evalRes.category,
      score: adjustedScore,
      explanation: evalRes.explanation,
      signals: evalRes.signals,
    });
  }

  matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.partner.name.localeCompare(b.partner.name);
  });

  return matches.slice(0, limit);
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
      candSem.consumes.length === 0 &&
      (candSem.abilities?.length ?? 0) === 0
    ) {
      continue;
    }

    if (!isCandidateCompatibleWithDeck(candSem, compatCtx)) {
      continue;
    }

    const candPower = getEffectivePowerScore(candidate, candSem);
    const matchesPrimarySubtype = primarySubtypes.some(
      (st) => cardHasSubtype(candidate, st) || abilityMentionsWord(candidate.ability, st),
    );
    if (candPower < 32 && !matchesPrimarySubtype) {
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

    score = Math.round(score * getPowerQualityMultiplier(candPower));

    if (score < 32 || reasons.length === 0) continue;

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
