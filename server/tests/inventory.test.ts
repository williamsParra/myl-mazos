import assert from "node:assert/strict";
import test from "node:test";
import {
  buildInventorySummary,
  computeDeckCoverage,
  formatForSaleListText,
} from "../src/domain/inventoryService.js";
import type { CardDTO, DeckCardEntry, InventoryItemDTO } from "../src/types/domain.js";

function makeCard(overrides: Partial<CardDTO> = {}): CardDTO {
  return {
    id: 1,
    edid: "ed-1",
    slug: "carta",
    name: "Carta",
    normalizedName: "carta",
    editionId: 1,
    editionSlug: "espada-sagrada",
    editionTitle: "Espada Sagrada",
    typeId: 1,
    typeSlug: "aliado",
    typeName: "Aliado",
    raceId: 1,
    raceSlug: "humano",
    raceName: "Humano",
    rarityId: 1,
    raritySlug: "comun",
    rarityName: "Común",
    cost: 1,
    damage: 1,
    ability: "",
    flavour: "",
    keywordsMask: 0,
    isUnique: false,
    isBasicGold: false,
    isRework: false,
    isOroInicial: false,
    banStatus: "legal",
    banLimit: null,
    subtypes: "",
    sourceTag: "canonical",
    printings: ["Espada Sagrada"],
    maxCopies: 3,
    imageUrl: "",
    ...overrides,
  };
}

function makeEntry(card: CardDTO, quantity: number): DeckCardEntry {
  return { card, quantity };
}

function makeInventoryItem(card: CardDTO, overrides: Partial<InventoryItemDTO> = {}): InventoryItemDTO {
  return {
    cardId: card.id,
    card,
    ownedQty: 1,
    forSaleQty: 0,
    unitPriceClp: null,
    condition: "NM",
    note: "",
    variantId: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

const NO_RACE = { raceId: 0, raceSlug: "noraza", raceName: "Noraza" };

const alfa = makeCard({ id: 1, name: "Alfa" });
const beta = makeCard({ id: 2, name: "Beta" });
const gamma = makeCard({ id: 3, name: "Gamma", typeId: 2, typeSlug: "talisman", typeName: "Talismán", ...NO_RACE });
const helenica = makeCard({
  id: 6,
  name: "Delta",
  editionId: 2,
  editionSlug: "helenica",
  editionTitle: "Helénica",
});

test("buildInventorySummary resume cartas distintas, copias y valor a la venta", () => {
  const summary = buildInventorySummary([
    makeInventoryItem(alfa, { ownedQty: 4, forSaleQty: 2, unitPriceClp: 1500 }),
    makeInventoryItem(beta, { ownedQty: 1 }),
    makeInventoryItem(gamma, { ownedQty: 3, forSaleQty: 3, unitPriceClp: null }),
  ]);

  assert.deepEqual(summary, {
    distinctCards: 3,
    totalOwnedCopies: 8,
    distinctForSaleCards: 2,
    totalForSaleCopies: 5,
    totalForSaleValueClp: 3000,
  });
});

test("buildInventorySummary devuelve ceros con el inventario vacío", () => {
  assert.deepEqual(buildInventorySummary([]), {
    distinctCards: 0,
    totalOwnedCopies: 0,
    distinctForSaleCards: 0,
    totalForSaleCopies: 0,
    totalForSaleValueClp: 0,
  });
});

test("computeDeckCoverage calcula cobertura parcial sin contar copias sobrantes", () => {
  const result = computeDeckCoverage(
    [makeEntry(alfa, 3), makeEntry(beta, 2), makeEntry(gamma, 1)],
    new Map<number, number>([
      [1, 1],
      [2, 5],
    ]),
  );

  assert.equal(result.totalRequired, 6);
  assert.equal(result.totalOwned, 3);
  assert.equal(result.totalMissing, 3);
  assert.equal(result.coveragePct, 50);
  assert.deepEqual(
    result.missingItems.map((item) => [
      item.card.name,
      item.requiredQty,
      item.ownedQty,
      item.missingQty,
    ]),
    [
      ["Alfa", 3, 1, 2],
      ["Gamma", 1, 0, 1],
    ],
  );
  assert.equal(result.missingText, "2x Alfa\n1x Gamma");
});

test("computeDeckCoverage devuelve 100% cuando el inventario cubre todo el mazo", () => {
  const result = computeDeckCoverage(
    [makeEntry(alfa, 3), makeEntry(beta, 2)],
    new Map<number, number>([
      [1, 3],
      [2, 4],
    ]),
  );

  assert.equal(result.totalRequired, 5);
  assert.equal(result.totalOwned, 5);
  assert.equal(result.totalMissing, 0);
  assert.equal(result.coveragePct, 100);
  assert.deepEqual(result.missingItems, []);
  assert.equal(result.missingText, "");
});

test("computeDeckCoverage devuelve 0% cuando no hay existencias en inventario", () => {
  const result = computeDeckCoverage([makeEntry(alfa, 3), makeEntry(beta, 1)], new Map<number, number>());

  assert.equal(result.totalRequired, 4);
  assert.equal(result.totalOwned, 0);
  assert.equal(result.totalMissing, 4);
  assert.equal(result.coveragePct, 0);
  assert.deepEqual(
    result.missingItems.map((item) => item.card.name),
    ["Alfa", "Beta"],
  );
});

test("computeDeckCoverage devuelve un resultado vacío para un mazo sin cartas", () => {
  const result = computeDeckCoverage([], new Map<number, number>([[1, 3]]));

  assert.deepEqual(result, {
    totalRequired: 0,
    totalOwned: 0,
    totalMissing: 0,
    coveragePct: 0,
    missingItems: [],
    missingText: "",
  });
});

test("computeDeckCoverage redondea el porcentaje a 1 decimal", () => {
  const oneOfThree = computeDeckCoverage([makeEntry(alfa, 3)], new Map<number, number>([[1, 1]]));
  const twoOfThree = computeDeckCoverage([makeEntry(alfa, 3)], new Map<number, number>([[1, 2]]));

  assert.equal(oneOfThree.coveragePct, 33.3);
  assert.equal(twoOfThree.coveragePct, 66.7);
});

test("computeDeckCoverage ordena los faltantes por tipo y nombre", () => {
  const oro = makeCard({
    id: 4,
    name: "Aureo",
    typeId: 5,
    typeSlug: "oro",
    typeName: "Oro",
    ...NO_RACE,
    isBasicGold: true,
    maxCopies: 50,
  });
  const zeta = makeCard({ id: 5, name: "Zeta" });

  const result = computeDeckCoverage(
    [makeEntry(oro, 5), makeEntry(zeta, 2), makeEntry(alfa, 1)],
    new Map<number, number>(),
  );

  assert.deepEqual(
    result.missingItems.map((item) => item.card.name),
    ["Alfa", "Zeta", "Aureo"],
  );
  assert.equal(result.missingText, "1x Alfa\n2x Zeta\n5x Aureo");
});

test("computeDeckCoverage suma entradas repetidas de la misma carta", () => {
  const result = computeDeckCoverage(
    [makeEntry(alfa, 2), makeEntry(alfa, 2)],
    new Map<number, number>([[1, 3]]),
  );

  assert.equal(result.totalRequired, 4);
  assert.equal(result.totalOwned, 3);
  assert.equal(result.totalMissing, 1);
  assert.equal(result.missingItems.length, 1);
  assert.equal(result.missingItems[0]?.missingQty, 1);
  assert.equal(result.missingText, "1x Alfa");
});

test("formatForSaleListText formatea precios en CLP y agrega el total estimado", () => {
  const result = formatForSaleListText([
    makeInventoryItem(alfa, { ownedQty: 4, forSaleQty: 2, unitPriceClp: 1500 }),
    makeInventoryItem(beta, {
      ownedQty: 1,
      forSaleQty: 1,
      unitPriceClp: 10_000_000,
      condition: "LP",
      note: "Edición original",
    }),
  ]);

  assert.equal(result.totalForSaleCopies, 3);
  assert.equal(result.totalEstimatedClp, 10_003_000);
  assert.deepEqual(result.text.split("\n"), [
    "# Espada Sagrada (3)",
    "2x Alfa (NM) — $1.500 c/u",
    "1x Beta (LP) — $10.000.000 c/u · Edición original",
    "Total estimado: $10.003.000",
  ]);
});

test("formatForSaleListText omite el precio cuando no existe y excluye lo que no está a la venta", () => {
  const result = formatForSaleListText([
    makeInventoryItem(alfa, { ownedQty: 2, forSaleQty: 1, unitPriceClp: null, condition: "MP" }),
    makeInventoryItem(beta, { ownedQty: 5, forSaleQty: 0, unitPriceClp: 5000 }),
  ]);

  assert.equal(result.totalForSaleCopies, 1);
  assert.equal(result.totalEstimatedClp, 0);
  assert.deepEqual(result.text.split("\n"), ["# Espada Sagrada (1)", "1x Alfa (MP)", "Total estimado: $0"]);
  assert.doesNotMatch(result.text, /c\/u|null|undefined|Beta/);
});

test("formatForSaleListText agrupa las líneas por edición", () => {
  const result = formatForSaleListText([
    makeInventoryItem(helenica, { ownedQty: 1, forSaleQty: 1, unitPriceClp: 800 }),
    makeInventoryItem(beta, { ownedQty: 2, forSaleQty: 2, unitPriceClp: 1200 }),
    makeInventoryItem(alfa, { ownedQty: 1, forSaleQty: 1, unitPriceClp: 900 }),
  ]);

  assert.equal(result.totalForSaleCopies, 4);
  assert.equal(result.totalEstimatedClp, 4100);
  assert.deepEqual(result.text.split("\n"), [
    "# Espada Sagrada (3)",
    "1x Alfa (NM) — $900 c/u",
    "2x Beta (NM) — $1.200 c/u",
    "# Helénica (1)",
    "1x Delta (NM) — $800 c/u",
    "Total estimado: $4.100",
  ]);
});

test("formatForSaleListText devuelve texto vacío cuando no hay cartas a la venta", () => {
  const empty = { text: "", totalForSaleCopies: 0, totalEstimatedClp: 0 };

  assert.deepEqual(formatForSaleListText([]), empty);
  assert.deepEqual(
    formatForSaleListText([makeInventoryItem(alfa, { ownedQty: 2, forSaleQty: 0, unitPriceClp: 1500 })]),
    empty,
  );
});
