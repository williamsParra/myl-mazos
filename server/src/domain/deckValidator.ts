import {
  DEFAULT_MAX_COPIES,
  KEYWORD_MERCENARIO_FLAG,
  PRIMER_BLOQUE_DECK_SIZE,
  UNIQUE_MAX_COPIES,
  UNLIMITED_MAX_COPIES,
} from "./cardClassifier.js";
import type {
  CardDTO,
  DeckCardEntry,
  DeckFormatMode,
  DeckValidationIssue,
  DeckValidationResult,
} from "../types/domain.js";

export const MIN_ALLIES_RACIAL_EDICION = 16;

const GOLD_TYPE_ID = 5;
const GOLD_TYPE_SLUG = "oro";
const ALLY_TYPE_ID = 1;
const ALLY_TYPE_SLUG = "aliado";
const NO_RACE_ID = 0;
const NO_RACE_SLUG = "noraza";
const SPECIAL_SIX_MAX_COPIES = 6;

function isGoldCard(card: CardDTO): boolean {
  return card.typeId === GOLD_TYPE_ID || card.typeSlug === GOLD_TYPE_SLUG;
}

function isAllyCard(card: CardDTO): boolean {
  return card.typeId === ALLY_TYPE_ID || card.typeSlug === ALLY_TYPE_SLUG;
}

function hasDefinedRace(card: CardDTO): boolean {
  return card.raceId !== NO_RACE_ID && card.raceSlug !== NO_RACE_SLUG;
}

function isValidQuantity(entry: DeckCardEntry): boolean {
  return Number.isInteger(entry.quantity) && entry.quantity > 0;
}

function isBannedForRacialEdicion(card: CardDTO): boolean {
  return card.banStatus === "banned" || card.maxCopies === 0;
}

function libreMaxCopies(card: CardDTO): number {
  const isMercenary = (card.keywordsMask & KEYWORD_MERCENARIO_FLAG) === KEYWORD_MERCENARIO_FLAG;
  if (card.isBasicGold || isMercenary) {
    return UNLIMITED_MAX_COPIES;
  }
  if (card.banStatus === "special-6") {
    return SPECIAL_SIX_MAX_COPIES;
  }
  if (card.isUnique) {
    return UNIQUE_MAX_COPIES;
  }
  return DEFAULT_MAX_COPIES;
}

function groupEntriesByCard(entries: DeckCardEntry[]): Map<string, DeckCardEntry[]> {
  const groups = new Map<string, DeckCardEntry[]>();
  for (const entry of entries) {
    const group = groups.get(entry.card.normalizedName);
    if (group) {
      group.push(entry);
    } else {
      groups.set(entry.card.normalizedName, [entry]);
    }
  }
  return groups;
}

function pushCopyLimitIssue(
  issues: DeckValidationIssue[],
  group: DeckCardEntry[],
  maxAllowed: number,
): void {
  const currentCount = group.reduce((sum, entry) => sum + entry.quantity, 0);
  if (currentCount <= maxAllowed) {
    return;
  }
  const cardName = group[0]!.card.name;
  issues.push({
    code: "COPY_LIMIT_EXCEEDED",
    severity: "error",
    message: `"${cardName}" supera el límite de ${maxAllowed} copias; actualmente tiene ${currentCount}.`,
    cardName,
    currentCount,
    maxAllowed,
  });
}

function validateRacialEdicionCopies(
  entries: DeckCardEntry[],
  issues: DeckValidationIssue[],
): void {
  const validEntries = entries.filter((entry) => isValidQuantity(entry));

  for (const group of groupEntriesByCard(validEntries).values()) {
    if (group.some((entry) => isBannedForRacialEdicion(entry.card))) {
      const currentCount = group.reduce((sum, entry) => sum + entry.quantity, 0);
      const cardName = group[0]!.card.name;
      issues.push({
        code: "BANNED_CARD",
        severity: "error",
        message: `"${cardName}" está prohibida en Primer Bloque Racial Edición (TAR/DAR Dic 2026) y no puede incluirse en el mazo.`,
        cardName,
        currentCount,
        maxAllowed: 0,
      });
      continue;
    }

    const maxAllowed = Math.min(...group.map((entry) => entry.card.maxCopies));
    pushCopyLimitIssue(issues, group, maxAllowed);
  }
}

function validateLibreCopies(entries: DeckCardEntry[], issues: DeckValidationIssue[]): void {
  const copyableEntries = entries.filter((entry) => isValidQuantity(entry));

  for (const group of groupEntriesByCard(copyableEntries).values()) {
    const maxAllowed = Math.min(...group.map((entry) => libreMaxCopies(entry.card)));
    pushCopyLimitIssue(issues, group, maxAllowed);
  }
}

export function validatePrimerBloqueDeck(
  entries: DeckCardEntry[],
  format: DeckFormatMode = "racial-edicion",
): DeckValidationResult {
  const issues: DeckValidationIssue[] = [];

  const totalCards = entries.reduce((sum, entry) => sum + entry.quantity, 0);

  if (totalCards !== PRIMER_BLOQUE_DECK_SIZE) {
    issues.push({
      code: "DECK_SIZE_MISMATCH",
      severity: "error",
      message: `El mazo debe tener exactamente ${PRIMER_BLOQUE_DECK_SIZE} cartas; actualmente tiene ${totalCards}.`,
      currentCount: totalCards,
      maxAllowed: PRIMER_BLOQUE_DECK_SIZE,
    });
  }

  for (const entry of entries) {
    if (!isValidQuantity(entry)) {
      issues.push({
        code: "INVALID_QUANTITY",
        severity: "error",
        message: `La cantidad de "${entry.card.name}" debe ser un entero positivo.`,
        cardName: entry.card.name,
        currentCount: entry.quantity,
      });
    }
  }

  const allyEntries = entries.filter(
    (entry) => entry.quantity > 0 && isAllyCard(entry.card),
  );
  const allyCount = allyEntries.reduce((sum, entry) => sum + entry.quantity, 0);
  const detectedRaces = [
    ...new Set(
      allyEntries
        .filter((entry) => hasDefinedRace(entry.card))
        .map((entry) => entry.card.raceName),
    ),
  ].sort((a, b) => a.localeCompare(b));

  if (format === "racial-edicion") {
    validateRacialEdicionCopies(entries, issues);

    if (allyCount < MIN_ALLIES_RACIAL_EDICION) {
      issues.push({
        code: "MIN_ALLIES_NOT_MET",
        severity: "error",
        message: `Racial Edición (TAR/DAR) requiere al menos ${MIN_ALLIES_RACIAL_EDICION} Aliados; actualmente tienes ${allyCount}.`,
        currentCount: allyCount,
        maxAllowed: MIN_ALLIES_RACIAL_EDICION,
      });
    }

    const hasRacelessAlly = allyEntries.some((entry) => !hasDefinedRace(entry.card));
    if (hasRacelessAlly) {
      issues.push({
        code: "MIXED_ALLY_RACES",
        severity: "error",
        message: "En Racial Edición todos los Aliados deben pertenecer a una raza definida (no se permiten Aliados Sin Raza).",
      });
    } else if (detectedRaces.length > 1) {
      issues.push({
        code: "MIXED_ALLY_RACES",
        severity: "error",
        message: `En Racial Edición todos los Aliados deben ser de una sola raza (detectadas: ${detectedRaces.join(", ")}).`,
      });
    }
  } else {
    validateLibreCopies(entries, issues);
  }

  const goldCount = entries.reduce(
    (sum, entry) => sum + (isGoldCard(entry.card) ? entry.quantity : 0),
    0,
  );

  if (totalCards > 0 && goldCount === 0) {
    issues.push({
      code: "MISSING_GOLD",
      severity: "warning",
      message: "El mazo no incluye cartas de Oro.",
      currentCount: goldCount,
    });
  }

  if (totalCards >= 40 && goldCount >= 1 && goldCount <= 9) {
    issues.push({
      code: "LOW_GOLD_RATIO",
      severity: "warning",
      message: `El mazo tiene pocas cartas de Oro (${goldCount} de ${totalCards}).`,
      currentCount: goldCount,
    });
  }

  if (totalCards >= 40 && goldCount > 20) {
    issues.push({
      code: "HIGH_GOLD_RATIO",
      severity: "warning",
      message: `El mazo tiene demasiadas cartas de Oro (${goldCount} de ${totalCards}).`,
      currentCount: goldCount,
    });
  }

  return {
    isValid: !issues.some((issue) => issue.severity === "error"),
    format,
    totalCards,
    requiredCards: PRIMER_BLOQUE_DECK_SIZE,
    allyCount,
    detectedRaces,
    issues,
  };
}
