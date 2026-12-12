import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCardName } from "../src/domain/cardClassifier.js";
import { calculateDeckStats } from "../src/domain/deckStats.js";
import { exportDeckToText, parseDeckText } from "../src/domain/deckTextCodec.js";
import type { CardDTO, DeckCardEntry } from "../src/types/domain.js";

function makeCard(overrides: Partial<CardDTO> = {}): CardDTO {
  return {
    id: 1,
    edid: "ed-1",
    slug: "carta",
    name: "Carta",
    normalizedName: "carta",
    editionId: 1,
    editionSlug: "ed-1",
    editionTitle: "Edición 1",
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
    damage: null,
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

function makeEntry(
  name: string,
  quantity: number,
  overrides: Partial<CardDTO> = {},
): DeckCardEntry {
  return {
    card: makeCard({
      name,
      normalizedName: normalizeCardName(name),
      ...overrides,
    }),
    quantity,
  };
}

function makeGold(quantity: number): DeckCardEntry {
  return makeEntry("Oro Básico", quantity, {
    typeId: 5,
    typeSlug: "oro",
    typeName: "Oro",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Noraza",
    cost: null,
    isBasicGold: true,
    maxCopies: 50,
  });
}

function buildStatsEntries(): DeckCardEntry[] {
  return [
    makeEntry("Alfa", 3, { cost: 2, damage: 3 }),
    makeEntry("Beta", 2, { cost: 4, damage: 5 }),
    makeEntry("Gamma", 1, {
      cost: 7,
      damage: null,
      raceId: 2,
      raceSlug: "elfo",
      raceName: "Elfo",
      editionId: 2,
      editionSlug: "ed-2",
      editionTitle: "Edición 2",
    }),
    makeEntry("Delta", 2, {
      cost: 1,
      typeId: 2,
      typeSlug: "talisman",
      typeName: "Talismán",
      raceId: 0,
      raceSlug: "noraza",
      raceName: "Noraza",
    }),
    makeGold(5),
  ];
}

test("calculateDeckStats resume totales, Oros y promedios ponderados", () => {
  const stats = calculateDeckStats(buildStatsEntries());

  assert.equal(stats.totalCards, 13);
  assert.equal(stats.uniqueCards, 5);
  assert.equal(stats.goldCount, 5);
  assert.equal(stats.basicGoldCount, 5);
  assert.equal(stats.abilityGoldCount, 0);
  assert.equal(stats.nonGoldCount, 8);
  assert.equal(stats.averageCost, 2.88);
  assert.equal(stats.averageAllyDamage, 3.8);
});

test("calculateDeckStats construye la curva con bucket 6+", () => {
  const stats = calculateDeckStats(buildStatsEntries());

  assert.equal(stats.costCurve.length, 7);
  assert.deepEqual(
    stats.costCurve.map((bucket) => bucket.label),
    ["0", "1", "2", "3", "4", "5", "6+"],
  );
  assert.deepEqual(
    stats.costCurve.map((bucket) => bucket.count),
    [0, 2, 3, 0, 2, 0, 1],
  );
  assert.equal(stats.costCurve[6]!.cost, 6);
});

test("calculateDeckStats agrupa y ordena categorías con porcentajes", () => {
  const stats = calculateDeckStats(buildStatsEntries());

  assert.deepEqual(stats.byType, [
    { slug: "aliado", name: "Aliado", count: 6, percentage: 46.2 },
    { slug: "oro", name: "Oro", count: 5, percentage: 38.5 },
    { slug: "talisman", name: "Talismán", count: 2, percentage: 15.4 },
  ]);

  assert.deepEqual(stats.byRace, [
    { slug: "humano", name: "Humano", count: 5, percentage: 38.5 },
    { slug: "elfo", name: "Elfo", count: 1, percentage: 7.7 },
  ]);

  assert.deepEqual(stats.byEdition, [
    { slug: "ed-1", name: "Edición 1", count: 12, percentage: 92.3 },
    { slug: "ed-2", name: "Edición 2", count: 1, percentage: 7.7 },
  ]);
});

test("calculateDeckStats ignora cantidades no positivas", () => {
  const entries = buildStatsEntries();
  entries.push(makeEntry("Cero", 0, { cost: 10, damage: 10 }));
  entries.push(makeEntry("Negativa", -2, { cost: 10, damage: 10 }));

  const stats = calculateDeckStats(entries);

  assert.equal(stats.totalCards, 13);
  assert.equal(stats.uniqueCards, 5);
  assert.equal(stats.averageCost, 2.88);
  assert.deepEqual(
    stats.costCurve.map((bucket) => bucket.count),
    [0, 2, 3, 0, 2, 0, 1],
  );
});

test("calculateDeckStats devuelve promedios 0 y porcentajes 0 sin cartas válidas", () => {
  const stats = calculateDeckStats([makeEntry("Vacía", 0)]);

  assert.equal(stats.totalCards, 0);
  assert.equal(stats.averageCost, 0);
  assert.equal(stats.averageAllyDamage, 0);
  assert.equal(stats.costCurve.length, 7);
  assert.deepEqual(stats.byType, []);
  assert.deepEqual(stats.byRace, []);
  assert.deepEqual(stats.byEdition, []);
});

test("exportDeckToText agrupa por tipo en el orden esperado", () => {
  const entries = [makeGold(5), ...buildStatsEntries().slice(0, 4)];
  const text = exportDeckToText("Mazo de Prueba", entries);
  const lines = text.split("\n");

  assert.equal(lines[0], "# Mazo de Prueba (Total: 13)");
  assert.ok(lines.includes("# Aliado (6)"));
  assert.ok(lines.includes("# Talismán (2)"));
  assert.ok(lines.includes("# Oro (5)"));
  assert.ok(lines.includes("3x Alfa [ed-1]"));
  assert.ok(lines.includes("1x Gamma [ed-2]"));
  assert.ok(lines.includes("5x Oro Básico [ed-1]"));

  const allyIndex = lines.indexOf("# Aliado (6)");
  const talismanIndex = lines.indexOf("# Talismán (2)");
  const goldIndex = lines.indexOf("# Oro (5)");
  assert.ok(allyIndex < talismanIndex);
  assert.ok(talismanIndex < goldIndex);
});

test("exportDeckToText y parseDeckText hacen round-trip", () => {
  const text = exportDeckToText("Mazo de Prueba", buildStatsEntries());
  const result = parseDeckText(text);

  assert.deepEqual(result.errors, []);
  assert.equal(result.entries.length, 5);

  const byName = new Map(result.entries.map((entry) => [entry.cardName, entry]));
  assert.equal(byName.get("Alfa")!.quantity, 3);
  assert.equal(byName.get("Alfa")!.editionSlug, "ed-1");
  assert.equal(byName.get("Gamma")!.quantity, 1);
  assert.equal(byName.get("Gamma")!.editionSlug, "ed-2");
  assert.equal(byName.get("Oro Básico")!.quantity, 5);
  assert.equal(byName.get("Oro Básico")!.lineNumber, 9);
});

test("parseDeckText ignora comentarios y acepta ambos formatos de cantidad", () => {
  const text = [
    "# comentario de cabecera",
    "// otro comentario",
    "",
    "3x Carta Buena [ed-1]",
    "2 Carta Sin X",
    "4x Carta Sin Edición",
  ].join("\n");

  const result = parseDeckText(text);

  assert.deepEqual(result.errors, []);
  assert.deepEqual(
    result.entries.map((entry) => ({
      lineNumber: entry.lineNumber,
      quantity: entry.quantity,
      cardName: entry.cardName,
      editionSlug: entry.editionSlug,
    })),
    [
      { lineNumber: 4, quantity: 3, cardName: "Carta Buena", editionSlug: "ed-1" },
      { lineNumber: 5, quantity: 2, cardName: "Carta Sin X", editionSlug: undefined },
      { lineNumber: 6, quantity: 4, cardName: "Carta Sin Edición", editionSlug: undefined },
    ],
  );
});

test("parseDeckText registra líneas malformadas con motivo en español", () => {
  const text = [
    "3x Carta Válida [ed-1]",
    "0x Cantidad Cero",
    "51x Cantidad Alta",
    "3x ",
    "sin formato",
  ].join("\n");

  const result = parseDeckText(text);

  assert.equal(result.entries.length, 1);
  assert.equal(result.errors.length, 4);

  const byLine = new Map(result.errors.map((error) => [error.lineNumber, error]));
  assert.match(byLine.get(2)!.reason, /cantidad/i);
  assert.match(byLine.get(3)!.reason, /cantidad/i);
  assert.match(byLine.get(4)!.reason, /nombre/i);
  assert.match(byLine.get(5)!.reason, /formato/i);
  assert.equal(byLine.get(2)!.rawLine, "0x Cantidad Cero");
  assert.equal(byLine.get(4)!.rawLine, "3x ");
});
