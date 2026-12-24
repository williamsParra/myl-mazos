/**
 * Señales en vivo del mazo: métricas rápidas y alertas priorizadas para el editor.
 */
import type { CardDTO, CardTypeScope, DeckCardEntry, DeckFormatMode } from "../types/myl";
// Import de valor con extensión .ts: Node (--experimental-strip-types) resuelve los
// imports en runtime con la extensión exacta; tsc lo admite por allowImportingTsExtensions.
import { classifyCardTacticalRole, type TacticalRoleKey } from "./tacticalRoles.ts";

export type LiveSignalSeverity = "ok" | "warn" | "danger" | "info";

export type LiveSignalStatus = "ok" | "warn" | "danger";

export interface DeckLiveAlert {
  id: string;
  severity: LiveSignalSeverity;
  label: string;
  detail: string;
  focusRole?: TacticalRoleKey;
}

export interface DeckLiveSignals {
  totalCards: number;
  goldCount: number;
  hasOroInicial: boolean;
  allyCount: number;
  removalCount: number;
  negateCount: number;
  drawEngineCount: number;
  heavyCurveCount: number;
  avgPowerScore: number | null;
  roleCounts: Record<TacticalRoleKey, number>;
  goldStatus: LiveSignalStatus;
  allyStatus: LiveSignalStatus;
  alerts: DeckLiveAlert[];
}

const GOLD_OPTIMAL_MIN = 14;
const GOLD_OPTIMAL_MAX = 17;
const MIN_CARDS_FOR_GOLD_RANGE = 25;
const MIN_CARDS_FOR_ORO_INICIAL = 10;
const MIN_CARDS_FOR_ALLIES = 30;
const MIN_ALLIES_RACIAL_EDICION = 16;
const MIN_CARDS_FOR_INTERACTION = 35;
const MIN_REMOVAL_COPIES = 6;
const MIN_DRAW_ENGINE_COPIES = 3;
const MIN_CARDS_FOR_CURVE = 30;
const HEAVY_COST_MIN = 4;
const HEAVY_CURVE_ALERT_THRESHOLD = 10;
const MIN_CARDS_FOR_OK_SIGNAL = 40;
const MAX_ALERTS = 3;

const SEVERITY_RANK: Record<LiveSignalSeverity, number> = {
  danger: 0,
  warn: 1,
  info: 2,
  ok: 3,
};

const CARD_TYPE_LABELS: Record<CardTypeScope, string> = {
  aliado: "aliados",
  talisman: "talismanes",
  arma: "armas",
  totem: "tótems",
  oro: "oros",
  any: "cartas",
};

function createEmptyRoleCounts(): Record<TacticalRoleKey, number> {
  return {
    ramp_gold: 0,
    negate_control: 0,
    removal: 0,
    draw_tutor: 0,
    graveyard_engine: 0,
    threats_aggro: 0,
    support_other: 0,
  };
}

function joinSpanish(items: string[], conjunction: "y" | "o"): string {
  if (items.length === 0) return "";
  const last = items.at(-1) ?? "";
  if (items.length === 1) return last;
  return `${items.slice(0, -1).join(", ")} ${conjunction} ${last}`;
}

interface DeadConditionalGold {
  name: string;
  missingTypes: CardTypeScope[];
}

/** Oros cuya habilidad exige un tipo de carta que el mazo no incluye. */
function findDeadConditionalGolds(
  goldCards: CardDTO[],
  typeCounts: Map<string, number>,
): DeadConditionalGold[] {
  const dead: DeadConditionalGold[] = [];
  const seenNames = new Set<string>();

  for (const card of goldCards) {
    if (seenNames.has(card.name)) continue;
    const missingTypes = (card.semantics?.restrictions?.requiresCardTypes ?? []).filter(
      (type) => type !== "any" && (typeCounts.get(type) ?? 0) === 0,
    );
    if (missingTypes.length === 0) continue;
    seenNames.add(card.name);
    dead.push({ name: card.name, missingTypes });
  }

  return dead;
}

export function computeDeckLiveSignals(
  entries: DeckCardEntry[],
  format: DeckFormatMode,
): DeckLiveSignals {
  const active = entries.filter((entry) => entry.quantity > 0);

  let totalCards = 0;
  let goldCount = 0;
  let hasOroInicial = false;
  let allyCount = 0;
  let heavyCurveCount = 0;
  let powerScoreSum = 0;
  let powerScoreWeight = 0;
  const roleCounts = createEmptyRoleCounts();
  const typeCounts = new Map<string, number>();
  const goldCards: CardDTO[] = [];

  for (const { card, quantity } of active) {
    totalCards += quantity;
    roleCounts[classifyCardTacticalRole(card)] += quantity;
    typeCounts.set(card.typeSlug, (typeCounts.get(card.typeSlug) ?? 0) + quantity);

    if (card.typeSlug === "oro") {
      goldCount += quantity;
      goldCards.push(card);
      if (card.isOroInicial) hasOroInicial = true;
    } else {
      if (card.typeSlug === "aliado") allyCount += quantity;
      if ((card.cost ?? 0) >= HEAVY_COST_MIN) heavyCurveCount += quantity;
    }

    const score = card.powerScore;
    if (typeof score === "number" && Number.isFinite(score)) {
      powerScoreSum += score * quantity;
      powerScoreWeight += quantity;
    }
  }

  const removalCount = roleCounts.removal;
  const negateCount = roleCounts.negate_control;
  const drawEngineCount = roleCounts.draw_tutor;
  const deadGolds = findDeadConditionalGolds(goldCards, typeCounts);

  const goldDeficit = totalCards >= MIN_CARDS_FOR_GOLD_RANGE && goldCount < GOLD_OPTIMAL_MIN;
  const goldExcess = totalCards >= MIN_CARDS_FOR_GOLD_RANGE && goldCount > GOLD_OPTIMAL_MAX;
  const missingOroInicial = totalCards >= MIN_CARDS_FOR_ORO_INICIAL && !hasOroInicial;
  const alliesLow =
    format === "racial-edicion" &&
    totalCards >= MIN_CARDS_FOR_ALLIES &&
    allyCount < MIN_ALLIES_RACIAL_EDICION;
  const removalLow = totalCards >= MIN_CARDS_FOR_INTERACTION && removalCount < MIN_REMOVAL_COPIES;
  const negateMissing = totalCards >= MIN_CARDS_FOR_INTERACTION && negateCount === 0;
  const curveHeavy =
    totalCards >= MIN_CARDS_FOR_CURVE && heavyCurveCount >= HEAVY_CURVE_ALERT_THRESHOLD;
  const drawLow = totalCards >= MIN_CARDS_FOR_INTERACTION && drawEngineCount < MIN_DRAW_ENGINE_COPIES;

  const goldRangeHint = `lo óptimo es entre ${GOLD_OPTIMAL_MIN} y ${GOLD_OPTIMAL_MAX} oros`;
  const alerts: DeckLiveAlert[] = [];

  if (goldDeficit) {
    alerts.push({
      id: "gold-deficit",
      severity: "danger",
      label: "Déficit de Oros",
      detail: `Llevas ${goldCount} oros; ${goldRangeHint}.`,
      focusRole: "ramp_gold",
    });
  }
  if (goldExcess) {
    alerts.push({
      id: "gold-excess",
      severity: "warn",
      label: "Exceso de Oros",
      detail: `Llevas ${goldCount} oros; ${goldRangeHint}.`,
      focusRole: "ramp_gold",
    });
  }
  if (missingOroInicial) {
    alerts.push({
      id: "gold-inicial-missing",
      severity: "warn",
      label: "Falta Oro Inicial",
      detail: "Tu mazo no incluye ningún Oro Inicial para asegurar la primera jugada.",
      focusRole: "ramp_gold",
    });
  }
  if (alliesLow) {
    alerts.push({
      id: "allies-low",
      severity: "danger",
      label: "Faltan Aliados",
      detail: `Llevas ${allyCount} aliados; el mínimo en Racial Edición es ${MIN_ALLIES_RACIAL_EDICION}.`,
      focusRole: "threats_aggro",
    });
  }
  if (deadGolds.length > 0) {
    const names = deadGolds.map((gold) => gold.name);
    const types = Array.from(new Set(deadGolds.flatMap((gold) => gold.missingTypes)));
    alerts.push({
      id: "gold-conditional-dead",
      severity: "warn",
      label: "Oro condicional inactivo",
      detail: `${joinSpanish(names, "y")} ${names.length === 1 ? "requiere" : "requieren"} ${joinSpanish(types.map((type) => CARD_TYPE_LABELS[type]), "o")} en juego, pero el mazo no incluye cartas de ese tipo.`,
      focusRole: "ramp_gold",
    });
  }
  if (removalLow) {
    alerts.push({
      id: "removal-low",
      severity: "warn",
      label: "Poca remoción",
      detail: `Llevas ${removalCount} cartas de remoción; se recomiendan al menos ${MIN_REMOVAL_COPIES}.`,
      focusRole: "removal",
    });
  }
  if (negateMissing) {
    alerts.push({
      id: "negate-missing",
      severity: "info",
      label: "Sin anulación",
      detail: "Tu mazo no incluye cartas de anulación ni protección.",
      focusRole: "negate_control",
    });
  }
  if (curveHeavy) {
    alerts.push({
      id: "curve-heavy",
      severity: "warn",
      label: "Curva pesada",
      detail: `${heavyCurveCount} cartas cuestan ${HEAVY_COST_MIN} o más; el mazo puede quedarse sin jugadas tempranas.`,
    });
  }
  if (drawLow) {
    alerts.push({
      id: "draw-low",
      severity: "info",
      label: "Poco robo/tutor",
      detail: `Llevas ${drawEngineCount} cartas de robo o búsqueda; se recomiendan al menos ${MIN_DRAW_ENGINE_COPIES}.`,
      focusRole: "draw_tutor",
    });
  }

  // El sort es estable: a igual severidad se conserva el orden de las reglas.
  const prioritized = alerts
    .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity])
    .slice(0, MAX_ALERTS);

  if (totalCards >= MIN_CARDS_FOR_OK_SIGNAL && prioritized.length === 0) {
    prioritized.push({
      id: "balance-ok",
      severity: "ok",
      label: "Balance táctico sólido",
      detail: "No se detectaron desbalances tácticos en el mazo.",
    });
  }

  const goldStatus: LiveSignalStatus = goldDeficit
    ? "danger"
    : goldExcess || missingOroInicial
      ? "warn"
      : "ok";
  const allyStatus: LiveSignalStatus = alliesLow ? "danger" : "ok";

  return {
    totalCards,
    goldCount,
    hasOroInicial,
    allyCount,
    removalCount,
    negateCount,
    drawEngineCount,
    heavyCurveCount,
    avgPowerScore: powerScoreWeight > 0 ? powerScoreSum / powerScoreWeight : null,
    roleCounts,
    goldStatus,
    allyStatus,
    alerts: prioritized,
  };
}
