import type {
  CardDTO,
  DeckCardEntry,
  DeckCoverageItemDTO,
  DeckCoverageResult,
  InventoryItemDTO,
  InventorySummaryDTO,
} from "../types/domain.js";

// Mismo orden de tipos que la exportación de mazos (deckTextCodec)
const TYPE_ORDER = ["aliado", "talisman", "arma", "totem", "oro"] as const;

const TYPE_ORDER_INDEX = new Map<string, number>(TYPE_ORDER.map((slug, index) => [slug, index]));

export interface ForSaleListText {
  text: string;
  totalForSaleCopies: number;
  totalEstimatedClp: number;
}

interface SaleEditionGroup {
  editionId: number;
  title: string;
  count: number;
  items: InventoryItemDTO[];
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Formatea un monto en pesos chilenos con separador de miles '.', p. ej. 1500 -> "$1.500". */
function formatClp(amount: number): string {
  const digits = Math.round(amount).toString();
  return `$${digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

function typeOrderIndex(typeSlug: string): number {
  return TYPE_ORDER_INDEX.get(typeSlug) ?? TYPE_ORDER.length;
}

function compareByTypeAndName(a: DeckCoverageItemDTO, b: DeckCoverageItemDTO): number {
  const typeDelta = typeOrderIndex(a.card.typeSlug) - typeOrderIndex(b.card.typeSlug);
  if (typeDelta !== 0) return typeDelta;
  const nameDelta = a.card.name.localeCompare(b.card.name);
  if (nameDelta !== 0) return nameDelta;
  return a.card.id - b.card.id;
}

function compareByCardName(a: InventoryItemDTO, b: InventoryItemDTO): number {
  return a.card.name.localeCompare(b.card.name) || a.cardId - b.cardId;
}

export function buildInventorySummary(items: InventoryItemDTO[]): InventorySummaryDTO {
  const distinctCardIds = new Set<number>();
  let totalOwnedCopies = 0;
  let distinctForSaleCards = 0;
  let totalForSaleCopies = 0;
  let totalForSaleValueClp = 0;

  for (const item of items) {
    distinctCardIds.add(item.cardId);
    totalOwnedCopies += item.ownedQty;

    if (item.forSaleQty <= 0) continue;

    distinctForSaleCards += 1;
    totalForSaleCopies += item.forSaleQty;
    totalForSaleValueClp += item.forSaleQty * (item.unitPriceClp ?? 0);
  }

  return {
    distinctCards: distinctCardIds.size,
    totalOwnedCopies,
    distinctForSaleCards,
    totalForSaleCopies,
    totalForSaleValueClp,
  };
}

export function computeDeckCoverage(
  deckEntries: DeckCardEntry[],
  inventoryByCardId: ReadonlyMap<number, number>,
): DeckCoverageResult {
  // Une entradas repetidas de la misma carta para que la cobertura sea exacta por carta
  const requiredByCardId = new Map<number, { card: CardDTO; requiredQty: number }>();
  for (const entry of deckEntries) {
    if (entry.quantity <= 0) continue;
    const current = requiredByCardId.get(entry.card.id);
    if (current) {
      current.requiredQty += entry.quantity;
    } else {
      requiredByCardId.set(entry.card.id, { card: entry.card, requiredQty: entry.quantity });
    }
  }

  let totalRequired = 0;
  let totalOwned = 0;
  const missingItems: DeckCoverageItemDTO[] = [];

  for (const [cardId, { card, requiredQty }] of requiredByCardId) {
    const ownedQty = Math.min(requiredQty, inventoryByCardId.get(cardId) ?? 0);
    const missingQty = requiredQty - ownedQty;

    totalRequired += requiredQty;
    totalOwned += ownedQty;

    if (missingQty > 0) {
      missingItems.push({ card, requiredQty, ownedQty, missingQty });
    }
  }

  missingItems.sort(compareByTypeAndName);

  return {
    totalRequired,
    totalOwned,
    totalMissing: totalRequired - totalOwned,
    coveragePct: totalRequired > 0 ? round((totalOwned / totalRequired) * 100, 1) : 0,
    missingItems,
    missingText: missingItems.map((item) => `${item.missingQty}x ${item.card.name}`).join("\n"),
  };
}

function formatSaleLine(item: InventoryItemDTO): string {
  const segments = [`${item.forSaleQty}x ${item.card.name} (${item.condition})`];
  if (item.unitPriceClp !== null) {
    segments.push(`${formatClp(item.unitPriceClp)} c/u`);
  }
  let line = segments.join(" — ");
  const note = item.note.trim();
  if (note) {
    line += ` · ${note}`;
  }
  return line;
}

export function formatForSaleListText(items: InventoryItemDTO[]): ForSaleListText {
  const groups = new Map<number, SaleEditionGroup>();
  let totalForSaleCopies = 0;
  let totalEstimatedClp = 0;

  for (const item of items) {
    if (item.forSaleQty <= 0) continue;

    totalForSaleCopies += item.forSaleQty;
    totalEstimatedClp += item.forSaleQty * (item.unitPriceClp ?? 0);

    let group = groups.get(item.card.editionId);
    if (!group) {
      group = {
        editionId: item.card.editionId,
        title: item.card.editionTitle || item.card.editionSlug,
        count: 0,
        items: [],
      };
      groups.set(item.card.editionId, group);
    }
    group.count += item.forSaleQty;
    group.items.push(item);
  }

  const lines: string[] = [];
  const orderedGroups = [...groups.values()].sort((a, b) => a.editionId - b.editionId);
  for (const group of orderedGroups) {
    lines.push(`# ${group.title} (${group.count})`);
    group.items.sort(compareByCardName);
    for (const item of group.items) {
      lines.push(formatSaleLine(item));
    }
  }
  if (lines.length > 0) {
    lines.push(`Total estimado: ${formatClp(totalEstimatedClp)}`);
  }

  return { text: lines.join("\n"), totalForSaleCopies, totalEstimatedClp };
}
