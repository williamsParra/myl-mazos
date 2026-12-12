import {
  DEFAULT_MAX_COPIES,
  KEYWORD_MERCENARIO_FLAG,
  UNIQUE_MAX_COPIES,
  UNLIMITED_MAX_COPIES,
} from "./cardClassifier.js";
import { FUNCTIONAL_ROLE_META, parseCardSemantics } from "./cardSemanticsParser.js";
import type {
  CardDTO,
  CardSemantics,
  CatalogRecommendation,
  DeckCardEntry,
  DeckDiagnosticItem,
  DeckFormatMode,
  FunctionalRole,
  InternalSynergyPair,
  SynergyCategory,
  SynergySignal,
} from "../types/domain.js";

export function ensureCardSemantics(card: CardDTO): CardSemantics {
  if (
    card.semantics &&
    Array.isArray(card.semantics.roles) &&
    Array.isArray(card.semantics.produces) &&
    Array.isArray(card.semantics.consumes)
  ) {
    return card.semantics;
  }
  return parseCardSemantics({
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

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function abilityMentionsWord(ability: string, word: string): boolean {
  const re = new RegExp(`\\b${escapeRegExp(word)}\\b`, "i");
  return re.test(ability);
}

function getSharedSubtypes(semA: CardSemantics, semB: CardSemantics): string[] {
  if (semA.referencedSubtypes.length === 0 || semB.referencedSubtypes.length === 0) return [];
  const setB = new Set(semB.referencedSubtypes);
  return semA.referencedSubtypes.filter((st) => setB.has(st));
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

  // Helper para reglas direccionales: evalúa A→B y B→A y registra solo la mejor dirección
  // para evitar doble suma artificial cuando ambas cartas comparten señales simétricas.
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

  // 1. SACRIFICIO PROPIO ↔ DISPARO AL SALIR / SER DESTRUIDO (Combo insignia: Lady Calvaur ↔ Draig Ifanc)
  registerBestDirection((sacCard, sacSem, leaveCard, leaveSem) => {
    if (
      sacSem.produces.includes("sac_ally_outlet") &&
      leaveSem.produces.includes("leave_or_death_value") &&
      leaveCard.typeSlug === "aliado"
    ) {
      let pts = 48;
      if (sacSem.triggers.includes("from_graveyard")) pts += 12;
      if (leaveSem.roles.includes("gold_ramp") || leaveSem.roles.includes("draw")) pts += 10;
      if (leaveSem.roles.includes("gold_ramp") && (sacCard.cost ?? 0) >= 5) pts += 8;

      const leavePayoff = describeLeavePayoff(leaveSem);
      const fromGyNote = sacSem.triggers.includes("from_graveyard") ? " desde el Cementerio" : "";
      const costRampNote =
        leaveSem.roles.includes("gold_ramp") && (sacCard.cost ?? 0) >= 5
          ? ` Además, el Oro extra te acerca a pagar el coste ${sacCard.cost} de ${sacCard.name}.`
          : "";

      return {
        points: pts,
        category: "Sacrificio + Salida",
        signals: ["sac_ally_outlet", "leave_or_death_value"],
        explanation: `${sacCard.name} puede sacrificar/remover a ${leaveCard.name}${fromGyNote}, disparando su efecto al salir del juego para ${leavePayoff}.${costRampNote}`,
      };
    }
    return null;
  });

  // 2. MOTOR DE CEMENTERIO (Alimentador ↔ Payoff / Recursión / Exhumar)
  registerBestDirection((fuelCard, fuelSem, payCard, paySem) => {
    if (
      fuelSem.produces.includes("graveyard_fuel") &&
      paySem.produces.includes("graveyard_payoff") &&
      (fuelSem.roles.includes("self_mill_discard") ||
        fuelSem.activationCosts.includes("discard_hand") ||
        paySem.triggers.includes("from_graveyard") ||
        paySem.roles.includes("graveyard_recursion"))
    ) {
      let pts = 32;
      if (paySem.triggers.includes("from_graveyard")) pts += 8;
      if (fuelSem.roles.includes("self_mill_discard")) pts += 6;
      return {
        points: pts,
        category: "Motor de Cementerio",
        signals: ["graveyard_fuel", "graveyard_payoff"],
        explanation: `${fuelCard.name} alimenta tu Cementerio (descarte/auto-botar/sacrificio) para habilitar el valor de cementerio de ${payCard.name}.`,
      };
    }
    return null;
  });

  // 3. REBOTAR / REANIMAR ALIADO ↔ EFECTO POTENTE AL ENTRAR (ETB)
  registerBestDirection((loopCard, loopSem, etbCard, etbSem) => {
    if (
      loopSem.produces.includes("bounce_or_reanimate_ally") &&
      etbSem.produces.includes("etb_value") &&
      etbCard.typeSlug === "aliado"
    ) {
      const pts = 34 + (etbSem.roles.includes("draw") || etbSem.roles.includes("exile") ? 6 : 0);
      return {
        points: pts,
        category: "Repetir Entrada (ETB)",
        signals: ["bounce_or_reanimate_ally", "etb_value"],
        explanation: `${loopCard.name} permite reutilizar a ${etbCard.name} para volver a disparar su efecto al entrar en juego (${etbSem.summary}).`,
      };
    }
    return null;
  });

  // 4. RAMP DE OROS ↔ FINISHER DE COSTE ALTO (≥ 5)
  registerBestDirection((rampCard, rampSem, bigCard, bigSem) => {
    if (
      rampSem.produces.includes("gold_ramp") &&
      bigSem.produces.includes("high_cost_finisher") &&
      (bigCard.cost ?? 0) >= 5
    ) {
      const pts = 24 + ((bigCard.cost ?? 5) >= 6 ? 8 : 3) + (rampCard.typeSlug === "oro" ? 4 : 0);
      return {
        points: pts,
        category: "Ramp + Finisher",
        signals: ["gold_ramp", "high_cost_finisher"],
        explanation: `${rampCard.name} acelera tus Oros para bajar antes a ${bigCard.name} (Coste ${bigCard.cost}).`,
      };
    }
    return null;
  });

  // 5. SUBTIPO COMPARTIDO (Draco, Sir, Minotauro, Sidhe, etc.) con pertenencia real y límite de palabra
  const sharedSubtypes = getSharedSubtypes(semA, semB);
  if (sharedSubtypes.length > 0) {
    const hasOwnSubtype = (card: CardDTO, st: string): boolean => {
      if (card.subtypes && abilityMentionsWord(card.subtypes, st)) return true;
      return abilityMentionsWord(card.name, st);
    };
    const aMatchedSubtype = sharedSubtypes.find(
      (st) => abilityMentionsWord(cardA.ability, st) && hasOwnSubtype(cardB, st),
    );
    const bMatchedSubtype = sharedSubtypes.find(
      (st) => abilityMentionsWord(cardB.ability, st) && hasOwnSubtype(cardA, st),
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

  // 6. COMBATE Y EVASIÓN (Imbloqueable/Furia ↔ Buff de Fuerza o Arma)
  registerBestDirection((evadeCard, evadeSem, buffCard, buffSem) => {
    if (
      evadeCard.typeSlug === "aliado" &&
      evadeSem.produces.includes("combat_evasion_or_haste") &&
      buffSem.roles.includes("buff") &&
      (buffCard.typeSlug === "arma" ||
        buffCard.typeSlug === "talisman" ||
        buffCard.typeSlug === "totem" ||
        buffCard.typeSlug === "oro")
    ) {
      const kw = evadeSem.keywords.includes("imbloqueable") ? "Imbloqueable" : "Furia";
      return {
        points: 22,
        category: "Combate y Evasión",
        signals: ["combat_evasion_or_haste", "combat_buff_or_attack_trigger"],
        explanation: `${buffCard.name} amplifica el daño directo de ${evadeCard.name} (${kw}) para cerrar partidas más rápido.`,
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
      28,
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
      28,
      "Soporte Especializado",
      ["totem_synergy"],
      `${enabler.name} sinergiza directamente con el Tótem ${totem.name}.`,
    );
  }

  // 8. ROBO / MOTOR DE MANO ↔ COSTES DE DESCARTE
  registerBestDirection((drawCard, drawSem, discCard, discSem) => {
    if (drawSem.roles.includes("draw") && discSem.activationCosts.includes("discard_hand")) {
      return {
        points: 24,
        category: "Motor de Cementerio",
        signals: ["card_draw_engine", "hand_discard_cost"],
        explanation: `${drawCard.name} repone mano para sostener el coste de descarte de ${discCard.name}.`,
      };
    }
    return null;
  });

  if (totalScore < 22 || !bestExplanation) return null;

  return {
    score: Math.min(100, totalScore),
    category: bestCategory,
    signals: [...matchedSignals],
    explanation: bestExplanation,
  };
}

/**
 * Detecta combinaciones internas entre las cartas presentes en el mazo.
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

  // Limitar repetición excesiva de una misma carta en el top para mostrar variedad útil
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
 * Recomienda cartas legales del catálogo que complementen el mazo actual,
 * ponderando sinergias directas con cartas clave + cobertura de brechas detectadas.
 */
export function recommendSynergisticCards(
  entries: DeckCardEntry[],
  candidates: CardDTO[],
  format: DeckFormatMode,
  diagnostics: DeckDiagnosticItem[],
  limit: number = 12,
): CatalogRecommendation[] {
  const activeEntries = entries.filter((e) => e.quantity > 0);
  if (activeEntries.length === 0 || candidates.length === 0) return [];

  const deckQtyByNorm = new Map<string, number>();
  for (const e of activeEntries) {
    deckQtyByNorm.set(
      e.card.normalizedName,
      (deckQtyByNorm.get(e.card.normalizedName) ?? 0) + e.quantity,
    );
  }

  const deckWithSem = activeEntries
    .filter((e) => !e.card.isBasicGold)
    .map((e) => ({ card: e.card, sem: ensureCardSemantics(e.card), qty: e.quantity }));

  const neededRoles = new Set<FunctionalRole>();
  for (const diag of diagnostics) {
    if (diag.severity === "warning" && diag.targetRoles) {
      for (const r of diag.targetRoles) neededRoles.add(r);
    }
  }

  const subtypeCounts = new Map<string, number>();
  for (const item of deckWithSem) {
    for (const st of item.sem.referencedSubtypes) {
      subtypeCounts.set(st, (subtypeCounts.get(st) ?? 0) + item.qty);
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

    const matchedSubtype = primarySubtypes.find((st) => candSem.referencedSubtypes.includes(st));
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

  // Diversificar recomendaciones: máximo 5 del mismo tipo para equilibrar aliados, soporte y oros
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
