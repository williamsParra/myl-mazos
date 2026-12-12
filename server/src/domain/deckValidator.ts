import { PRIMER_BLOQUE_DECK_SIZE } from "./cardClassifier.js";
import type { DeckCardEntry, DeckValidationIssue, DeckValidationResult } from "../types/domain.js";

const GOLD_TYPE_ID = 5;
const GOLD_TYPE_SLUG = "oro";

function isGoldCard(entry: DeckCardEntry): boolean {
  return entry.card.typeId === GOLD_TYPE_ID || entry.card.typeSlug === GOLD_TYPE_SLUG;
}

export function validatePrimerBloqueDeck(entries: DeckCardEntry[]): DeckValidationResult {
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
    if (!Number.isInteger(entry.quantity) || entry.quantity <= 0) {
      issues.push({
        code: "INVALID_QUANTITY",
        severity: "error",
        message: `La cantidad de "${entry.card.name}" debe ser un entero positivo.`,
        cardName: entry.card.name,
        currentCount: entry.quantity,
      });
    }
  }

  const copiesByCard = new Map<string, DeckCardEntry[]>();
  for (const entry of entries) {
    const group = copiesByCard.get(entry.card.normalizedName);
    if (group) {
      group.push(entry);
    } else {
      copiesByCard.set(entry.card.normalizedName, [entry]);
    }
  }

  for (const group of copiesByCard.values()) {
    const currentCount = group.reduce((sum, entry) => sum + entry.quantity, 0);
    const maxAllowed = Math.min(...group.map((entry) => entry.card.maxCopies));
    if (currentCount > maxAllowed) {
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
  }

  const goldCount = entries.reduce(
    (sum, entry) => sum + (isGoldCard(entry) ? entry.quantity : 0),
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
    totalCards,
    requiredCards: PRIMER_BLOQUE_DECK_SIZE,
    issues,
  };
}
