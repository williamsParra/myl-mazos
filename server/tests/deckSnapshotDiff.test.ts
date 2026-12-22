import assert from "node:assert/strict";
import test from "node:test";
import { computeSnapshotDiff } from "../src/domain/deckSnapshotDiff.js";
import type { DeckSnapshotCardEntry } from "../src/types/domain.js";

function entry(
  cardId: number,
  cardName: string,
  quantity: number,
  typeSlug = "aliado",
  cost: number | null = 2,
): DeckSnapshotCardEntry {
  return { cardId, cardName, quantity, typeSlug, cost };
}

test("computeSnapshotDiff retorna diff vacío para mazos idénticos", () => {
  const base = [
    entry(1, "Caballero Negro", 3),
    entry(2, "Fe sin Límite", 2, "talisman", 1),
  ];
  const diff = computeSnapshotDiff(base, base);

  assert.equal(diff.added.length, 0);
  assert.equal(diff.removed.length, 0);
  assert.equal(diff.changed.length, 0);
  assert.equal(diff.unchangedCount, 2);
  assert.equal(diff.totalDelta, 0);
});

test("computeSnapshotDiff detecta cartas agregadas, quitadas y ajustadas", () => {
  const before = [
    entry(1, "Caballero Negro", 3),
    entry(2, "Fe sin Límite", 2, "talisman", 1),
    entry(3, "Espada Larga", 1, "arma", 2),
  ];
  const after = [
    entry(1, "Caballero Negro", 3),
    entry(2, "Fe sin Límite", 3, "talisman", 1),
    entry(4, "Tótem del Bosque", 2, "totem", 2),
  ];

  const diff = computeSnapshotDiff(before, after);

  assert.equal(diff.unchangedCount, 1);
  assert.equal(diff.added.length, 1);
  assert.equal(diff.added[0]?.cardName, "Tótem del Bosque");
  assert.equal(diff.added[0]?.delta, 2);

  assert.equal(diff.removed.length, 1);
  assert.equal(diff.removed[0]?.cardName, "Espada Larga");
  assert.equal(diff.removed[0]?.delta, -1);

  assert.equal(diff.changed.length, 1);
  assert.equal(diff.changed[0]?.cardName, "Fe sin Límite");
  assert.equal(diff.changed[0]?.beforeQty, 2);
  assert.equal(diff.changed[0]?.afterQty, 3);
  assert.equal(diff.changed[0]?.delta, 1);

  assert.equal(diff.totalDelta, 2);
});

test("computeSnapshotDiff consolida entradas duplicadas e ignora cantidades <= 0", () => {
  const before = [entry(1, "Oro", 5, "oro", null), entry(1, "Oro", 5, "oro", null)];
  const after = [entry(1, "Oro", 10, "oro", null), entry(2, "Cero", 0)];

  const diff = computeSnapshotDiff(before, after);
  assert.equal(diff.added.length, 0);
  assert.equal(diff.removed.length, 0);
  assert.equal(diff.changed.length, 0);
  assert.equal(diff.unchangedCount, 1);
  assert.equal(diff.totalDelta, 0);
});
