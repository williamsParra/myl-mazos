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
  PrimerBloqueEditionSlug,
} from "../types/domain.js";

export const MIN_ALLIES_RACIAL_EDICION = 16;

const GOLD_TYPE_ID = 5;
const GOLD_TYPE_SLUG = "oro";
const ALLY_TYPE_ID = 1;
const ALLY_TYPE_SLUG = "aliado";
const NO_RACE_ID = 0;
const NO_RACE_SLUG = "noraza";
const SPECIAL_SIX_MAX_COPIES = 6;

const RACE_TO_EDITION: Record<string, PrimerBloqueEditionSlug> = {
  caballero: "espada-sagrada",
  dragon: "espada-sagrada",
  faerie: "espada-sagrada",
  heroe: "helenica",
  olimpico: "helenica",
  titan: "helenica",
  defensor: "hijos-de-daana",
  desafiante: "hijos-de-daana",
  sombra: "hijos-de-daana",
  eterno: "dominios-de-ra",
  faraon: "dominios-de-ra",
  sacerdote: "dominios-de-ra",
};

const EDITION_LABEL: Record<PrimerBloqueEditionSlug, string> = {
  "espada-sagrada": "Espada Sagrada",
  helenica: "Helénica",
  "hijos-de-daana": "Hijos de Daana",
  "dominios-de-ra": "Dominios de Ra",
};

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

function isBannedForTar(card: CardDTO): boolean {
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

function validateTarCopies(
  entries: DeckCardEntry[],
  formatLabel: string,
  issues: DeckValidationIssue[],
): void {
  const validEntries = entries.filter((entry) => isValidQuantity(entry));

  for (const group of groupEntriesByCard(validEntries).values()) {
    if (group.some((entry) => isBannedForTar(entry.card))) {
      const currentCount = group.reduce((sum, entry) => sum + entry.quantity, 0);
      const cardName = group[0]!.card.name;
      issues.push({
        code: "BANNED_CARD",
        severity: "error",
        message: `"${cardName}" está prohibida en Primer Bloque ${formatLabel} (TAR/DAR Dic 2026) y no puede incluirse en el mazo.`,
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
    const diff = totalCards - PRIMER_BLOQUE_DECK_SIZE;
    issues.push({
      code: "DECK_SIZE_MISMATCH",
      severity: "error",
      message:
        diff > 0
          ? `Mazo inválido: tiene ${totalCards} cartas (sobran ${diff} sobre el límite de ${PRIMER_BLOQUE_DECK_SIZE}). Puedes guardarlo y analizarlo mientras vas sacando cartas.`
          : `El mazo debe tener exactamente ${PRIMER_BLOQUE_DECK_SIZE} cartas; actualmente tiene ${totalCards} (faltan ${-diff}).`,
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

  const allyEntries = entries.filter((entry) => entry.quantity > 0 && isAllyCard(entry.card));
  const allyCount = allyEntries.reduce((sum, entry) => sum + entry.quantity, 0);
  const detectedRaces = [
    ...new Set(
      allyEntries
        .filter((entry) => hasDefinedRace(entry.card))
        .map((entry) => entry.card.raceName),
    ),
  ].sort((a, b) => a.localeCompare(b));

  const detectedRaceSlugs = [
    ...new Set(
      allyEntries
        .filter((entry) => hasDefinedRace(entry.card))
        .map((entry) => entry.card.raceSlug),
    ),
  ];

  let detectedEditionSlug: PrimerBloqueEditionSlug | null = null;
  if (detectedRaceSlugs.length === 1) {
    detectedEditionSlug = RACE_TO_EDITION[detectedRaceSlugs[0]!] ?? null;
  }

  if (format === "racial-edicion" || format === "racial-libre") {
    const formatLabel = format === "racial-edicion" ? "Racial Edición" : "Racial Libre";
    validateTarCopies(entries, formatLabel, issues);

    if (allyCount < MIN_ALLIES_RACIAL_EDICION) {
      issues.push({
        code: "MIN_ALLIES_NOT_MET",
        severity: "error",
        message: `${formatLabel} (TAR/DAR) requiere al menos ${MIN_ALLIES_RACIAL_EDICION} Aliados; actualmente tienes ${allyCount}.`,
        currentCount: allyCount,
        maxAllowed: MIN_ALLIES_RACIAL_EDICION,
      });
    }

    const hasRacelessAlly = allyEntries.some((entry) => !hasDefinedRace(entry.card));
    if (hasRacelessAlly) {
      issues.push({
        code: "MIXED_ALLY_RACES",
        severity: "error",
        message: `En ${formatLabel} todos los Aliados deben pertenecer a una raza definida (no se permiten Aliados Sin Raza).`,
      });
    } else if (detectedRaces.length > 1) {
      issues.push({
        code: "MIXED_ALLY_RACES",
        severity: "error",
        message: `En ${formatLabel} todos los Aliados deben ser de una sola raza (detectadas: ${detectedRaces.join(", ")}).`,
      });
    }

    // Regla oficial Racial Edición: el soporte (no-Aliado y no-Oro básico) debe ser de la misma edición que la raza
    if (format === "racial-edicion" && detectedEditionSlug && !hasRacelessAlly) {
      const expectedEditionLabel = EDITION_LABEL[detectedEditionSlug];
      const mismatchedSupport = new Set<string>();
      for (const entry of entries) {
        if (!isValidQuantity(entry)) continue;
        if (isAllyCard(entry.card)) continue;
        if (entry.card.isBasicGold) continue;
        const cardEd = entry.card.editionSlug;
        // Solo validar si la carta pertenece a uno de los 4 bloques PB
        if (cardEd in EDITION_LABEL && cardEd !== detectedEditionSlug) {
          if (!mismatchedSupport.has(entry.card.normalizedName)) {
            mismatchedSupport.add(entry.card.normalizedName);
            issues.push({
              code: "SUPPORT_EDITION_MISMATCH",
              severity: "error",
              message: `"${entry.card.name}" (${entry.card.editionTitle}) no corresponde al bloque ${expectedEditionLabel} de tu raza ${detectedRaces[0]}. Cambia a Racial Libre si deseas mezclar soporte.`,
              cardName: entry.card.name,
            });
          }
        }
      }
    }
  } else {
    validateLibreCopies(entries, issues);
  }

  // Advertencias informativas de proporción de Oros (no bloquean validez)
  const goldCount = entries
    .filter((entry) => entry.quantity > 0 && isGoldCard(entry.card))
    .reduce((sum, entry) => sum + entry.quantity, 0);

  if (totalCards > 0) {
    if (goldCount === 0) {
      issues.push({
        code: "MISSING_GOLD",
        severity: "warning",
        message: "El mazo no contiene ningún Oro.",
        currentCount: 0,
      });
    } else if (goldCount < 10) {
      issues.push({
        code: "LOW_GOLD_RATIO",
        severity: "warning",
        message: `Tienes solo ${goldCount} Oros; en Primer Bloque suele recomendarse entre 12 y 18 Oros.`,
        currentCount: goldCount,
      });
    } else if (goldCount > 22) {
      issues.push({
        code: "HIGH_GOLD_RATIO",
        severity: "warning",
        message: `Tienes ${goldCount} Oros; podría ser un exceso para un mazo de 50 cartas.`,
        currentCount: goldCount,
      });
    }
  }

  const isValid = issues.every((issue) => issue.severity !== "error");

  return {
    isValid,
    format,
    totalCards,
    requiredCards: PRIMER_BLOQUE_DECK_SIZE,
    allyCount,
    detectedRaces,
    detectedEditionSlug,
    issues,
  };
}
