import type {
  DeckSnapshotCardEntry,
  DeckSnapshotDiffEntry,
  DeckSnapshotDiffResult,
} from "../types/domain.js";

/**
 * Compara un snapshot base (`before`) contra otro estado del mazo (`after`),
 * devolviendo entradas agregadas, eliminadas y modificadas en cantidad.
 */
export function computeSnapshotDiff(
  beforeCards: DeckSnapshotCardEntry[],
  afterCards: DeckSnapshotCardEntry[],
): DeckSnapshotDiffResult {
  const beforeMap = new Map<number, DeckSnapshotCardEntry>();
  for (const item of beforeCards) {
    if (item.quantity <= 0) continue;
    const prev = beforeMap.get(item.cardId);
    beforeMap.set(item.cardId, {
      ...item,
      quantity: (prev?.quantity ?? 0) + item.quantity,
    });
  }

  const afterMap = new Map<number, DeckSnapshotCardEntry>();
  for (const item of afterCards) {
    if (item.quantity <= 0) continue;
    const prev = afterMap.get(item.cardId);
    afterMap.set(item.cardId, {
      ...item,
      quantity: (prev?.quantity ?? 0) + item.quantity,
    });
  }

  const added: DeckSnapshotDiffEntry[] = [];
  const removed: DeckSnapshotDiffEntry[] = [];
  const changed: DeckSnapshotDiffEntry[] = [];
  let unchangedCount = 0;

  const allIds = new Set<number>([...beforeMap.keys(), ...afterMap.keys()]);
  for (const cardId of allIds) {
    const b = beforeMap.get(cardId);
    const a = afterMap.get(cardId);
    const beforeQty = b?.quantity ?? 0;
    const afterQty = a?.quantity ?? 0;
    const ref = a ?? b!;

    if (beforeQty === 0 && afterQty > 0) {
      added.push({
        cardId,
        cardName: ref.cardName,
        typeSlug: ref.typeSlug,
        cost: ref.cost,
        beforeQty: 0,
        afterQty,
        delta: afterQty,
      });
    } else if (beforeQty > 0 && afterQty === 0) {
      removed.push({
        cardId,
        cardName: ref.cardName,
        typeSlug: ref.typeSlug,
        cost: ref.cost,
        beforeQty,
        afterQty: 0,
        delta: -beforeQty,
      });
    } else if (beforeQty !== afterQty) {
      changed.push({
        cardId,
        cardName: ref.cardName,
        typeSlug: ref.typeSlug,
        cost: ref.cost,
        beforeQty,
        afterQty,
        delta: afterQty - beforeQty,
      });
    } else {
      unchangedCount += 1;
    }
  }

  const byName = (x: DeckSnapshotDiffEntry, y: DeckSnapshotDiffEntry) =>
    x.cardName.localeCompare(y.cardName, "es");
  added.sort(byName);
  removed.sort(byName);
  changed.sort(byName);

  const beforeTotal = [...beforeMap.values()].reduce((s, c) => s + c.quantity, 0);
  const afterTotal = [...afterMap.values()].reduce((s, c) => s + c.quantity, 0);

  return {
    added,
    removed,
    changed,
    unchangedCount,
    totalDelta: afterTotal - beforeTotal,
  };
}
