export const KEYWORD_UNICA_FLAG = 1;
export const KEYWORD_MERCENARIO_FLAG = 65536;

export const PRIMER_BLOQUE_DECK_SIZE = 50;
export const DEFAULT_MAX_COPIES = 3;
export const UNIQUE_MAX_COPIES = 1;
export const UNLIMITED_MAX_COPIES = 50;

const LOWERCASE_WORDS = new Set(["de", "del", "la", "las", "el", "los", "y", "e", "o", "a", "en", "con", "sin", "por", "para"]);
const ROMAN_NUMERALS = new Set(["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"]);

export function normalizeCardName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function makeCanonicalPairKey(cardAId: number, cardBId: number): string {
  const minId = Math.min(cardAId, cardBId);
  const maxId = Math.max(cardAId, cardBId);
  return `${minId}:${maxId}`;
}

function capitalizeSegment(segment: string, isFirstWord: boolean): string {
  const lower = segment.toLowerCase();
  if (ROMAN_NUMERALS.has(lower)) {
    return lower.toUpperCase();
  }
  if (!isFirstWord && LOWERCASE_WORDS.has(lower)) {
    return lower;
  }
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function formatCardName(rawName: string): string {
  const cleaned = rawName.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  return cleaned
    .split(" ")
    .map((word, index) => {
      if (word.includes("-")) {
        return word
          .split("-")
          .map((part, pIdx) => capitalizeSegment(part, index === 0 || pIdx > 0))
          .join("-");
      }
      return capitalizeSegment(word, index === 0);
    })
    .join(" ");
}

export function cleanText(value: string | null | undefined): string {
  if (!value) return "";
  return value.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

export function parseNullableInt(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number.parseInt(String(value), 10);
  return Number.isNaN(parsed) ? null : parsed;
}

export interface CardClassificationInput {
  typeId: number;
  rarityId: number;
  ability: string;
  keywordsMask: number;
}

export interface CardClassification {
  isBasicGold: boolean;
  isUnique: boolean;
  isMercenary: boolean;
  maxCopies: number;
}

export function classifyPrimerBloqueCard(input: CardClassificationInput): CardClassification {
  const abilityText = cleanText(input.ability);
  const isGold = input.typeId === 5;
  const isBasicGold = isGold && (input.rarityId === 7 || abilityText.length === 0);

  const hasUniqueBit = (input.keywordsMask & KEYWORD_UNICA_FLAG) === KEYWORD_UNICA_FLAG;
  const hasUniqueClause = /(?:^|[.\n;!])\s*carta\s+[uú]nica(?:\.|\s*$)/i.test(abilityText);
  const isUnique = !isBasicGold && (hasUniqueBit || hasUniqueClause);

  const isMercenary = (input.keywordsMask & KEYWORD_MERCENARIO_FLAG) === KEYWORD_MERCENARIO_FLAG;

  let maxCopies = DEFAULT_MAX_COPIES;
  if (isBasicGold || isMercenary) {
    maxCopies = UNLIMITED_MAX_COPIES;
  } else if (isUnique) {
    maxCopies = UNIQUE_MAX_COPIES;
  }

  return {
    isBasicGold,
    isUnique,
    isMercenary,
    maxCopies,
  };
}
