import type {
  DeckCardEntry,
  DeckTextParseResult,
  ParsedDeckLine,
} from "../types/domain.js";

const TYPE_ORDER = ["aliado", "talisman", "arma", "totem", "oro", "monumento"] as const;

const TYPE_ORDER_INDEX = new Map<string, number>(TYPE_ORDER.map((slug, index) => [slug, index]));

const TYPE_DISPLAY_NAME: Record<string, string> = {
  aliado: "Aliado",
  talisman: "Talismán",
  arma: "Arma",
  totem: "Tótem",
  oro: "Oro",
  monumento: "Monumento",
};

const MIN_QUANTITY = 1;
const MAX_QUANTITY = 50;

const WITH_X_PATTERN = /^(\d+)\s*[xX]\s*(.*?)(?:\s*\[([^\]]*)\])?$/;
const WITHOUT_X_PATTERN = /^(\d+)\s+(.+?)(?:\s*\[([^\]]*)\])?$/;

interface ExportGroup {
  slug: string;
  name: string;
  order: number;
  count: number;
  lines: string[];
}

export function exportDeckToText(deckName: string, entries: DeckCardEntry[]): string {
  const activeEntries = entries.filter((entry) => entry.quantity > 0);
  const totalCards = activeEntries.reduce((sum, entry) => sum + entry.quantity, 0);

  const groups = new Map<string, ExportGroup>();
  for (const entry of activeEntries) {
    const { card, quantity } = entry;
    let group = groups.get(card.typeSlug);
    if (!group) {
      group = {
        slug: card.typeSlug,
        name: card.typeName || TYPE_DISPLAY_NAME[card.typeSlug] || card.typeSlug,
        order: TYPE_ORDER_INDEX.get(card.typeSlug) ?? TYPE_ORDER.length,
        count: 0,
        lines: [],
      };
      groups.set(card.typeSlug, group);
    }
    group.count += quantity;
    group.lines.push(`${quantity}x ${card.name} [${card.editionSlug}]`);
  }

  const orderedGroups = [...groups.values()].sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    if (a.name < b.name) return -1;
    if (a.name > b.name) return 1;
    return 0;
  });

  const output: string[] = [`# ${deckName} (Total: ${totalCards})`];
  for (const group of orderedGroups) {
    output.push(`# ${group.name} (${group.count})`);
    output.push(...group.lines);
  }

  return output.join("\n");
}

function parseLine(rawLine: string): ParsedDeckLine | { reason: string } {
  const match = WITH_X_PATTERN.exec(rawLine) ?? WITHOUT_X_PATTERN.exec(rawLine);
  if (!match) {
    return {
      reason: 'Formato inválido; se esperaba "<cantidad>x <nombre> [edición]".',
    };
  }

  const quantity = Number.parseInt(match[1]!, 10);
  if (quantity < MIN_QUANTITY || quantity > MAX_QUANTITY) {
    return { reason: `La cantidad debe estar entre ${MIN_QUANTITY} y ${MAX_QUANTITY}.` };
  }

  const cardName = match[2]!.trim();
  if (!cardName) {
    return { reason: "El nombre de la carta no puede estar vacío." };
  }

  const editionSlug = match[3]?.trim();

  const parsed: ParsedDeckLine = {
    quantity,
    cardName,
    rawLine,
    lineNumber: 0,
  };
  if (editionSlug) {
    parsed.editionSlug = editionSlug;
  }
  return parsed;
}

export function parseDeckText(rawText: string): DeckTextParseResult {
  const entries: ParsedDeckLine[] = [];
  const errors: DeckTextParseResult["errors"] = [];

  const lines = rawText.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const rawLine = lines[index]!;
    const trimmed = rawLine.trim();
    const lineNumber = index + 1;

    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//")) {
      continue;
    }

    const parsed = parseLine(trimmed);
    if ("reason" in parsed) {
      errors.push({ lineNumber, rawLine, reason: parsed.reason });
      continue;
    }

    parsed.lineNumber = lineNumber;
    entries.push(parsed);
  }

  return { entries, errors };
}
