import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeCardName,
  UNIQUE_MAX_COPIES,
  UNLIMITED_MAX_COPIES,
} from "../src/domain/cardClassifier.js";
import { validatePrimerBloqueDeck } from "../src/domain/deckValidator.js";
import type { CardDTO, DeckCardEntry } from "../src/types/domain.js";

function makeCard(overrides: Partial<CardDTO> = {}): CardDTO {
  return {
    id: 1,
    edid: "ed-1",
    slug: "carta",
    name: "Carta",
    normalizedName: "carta",
    editionId: 1,
    editionSlug: "edicion-1",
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
    maxCopies: 3,
    imageUrl: "",
    ...overrides,
  };
}

function makeEntry(name: string, quantity: number, overrides: Partial<CardDTO> = {}): DeckCardEntry {
  return {
    card: makeCard({
      name,
      normalizedName: normalizeCardName(name),
      ...overrides,
    }),
    quantity,
  };
}

function makeGoldEntry(name: string, quantity: number): DeckCardEntry {
  return makeEntry(name, quantity, {
    typeId: 5,
    typeSlug: "oro",
    typeName: "Oro",
    maxCopies: UNLIMITED_MAX_COPIES,
    isBasicGold: true,
  });
}

function buildEntries(quantities: number[], goldCards = 0): DeckCardEntry[] {
  return quantities.map((quantity, index) =>
    index < goldCards
      ? makeGoldEntry(`Oro ${index + 1}`, quantity)
      : makeEntry(`Aliado ${index + 1}`, quantity),
  );
}

function makeValidDeck(): DeckCardEntry[] {
  return buildEntries([10, ...Array.from({ length: 13 }, () => 3), 1], 1);
}

test("acepta un mazo válido de 50 cartas", () => {
  const result = validatePrimerBloqueDeck(makeValidDeck());

  assert.equal(result.isValid, true);
  assert.equal(result.totalCards, 50);
  assert.equal(result.requiredCards, 50);
  assert.deepEqual(result.issues, []);
});

test("rechaza un mazo con un tamaño distinto de 50 cartas", () => {
  const deck = makeValidDeck();
  deck[0]!.quantity = 9;

  const result = validatePrimerBloqueDeck(deck);
  const issue = result.issues.find((item) => item.code === "DECK_SIZE_MISMATCH");

  assert.equal(result.isValid, false);
  assert.equal(result.totalCards, 49);
  assert.ok(issue);
  assert.equal(issue.severity, "error");
  assert.equal(issue.currentCount, 49);
  assert.equal(issue.maxAllowed, 50);
});

test("rechaza exceso de copias sumando reimpresiones de dos ediciones", () => {
  const deck = buildEntries([...Array.from({ length: 15 }, () => 3), 1]);
  deck.push(
    makeEntry("Espada Larga", 2, { editionId: 1, editionSlug: "edicion-1", editionTitle: "Edición 1" }),
    makeEntry("Espada Larga", 2, { editionId: 2, editionSlug: "edicion-2", editionTitle: "Edición 2" }),
  );

  const result = validatePrimerBloqueDeck(deck);
  const issue = result.issues.find((item) => item.code === "COPY_LIMIT_EXCEEDED");

  assert.equal(result.totalCards, 50);
  assert.equal(result.isValid, false);
  assert.ok(issue);
  assert.equal(issue.severity, "error");
  assert.equal(issue.cardName, "Espada Larga");
  assert.equal(issue.currentCount, 4);
  assert.equal(issue.maxAllowed, 3);
});

test("respeta el máximo de 1 copia para una Carta Única", () => {
  const deck = buildEntries([2, ...Array.from({ length: 16 }, () => 3)]);
  deck[0] = {
    card: makeCard({
      name: "Carta Única",
      normalizedName: normalizeCardName("Carta Única"),
      isUnique: true,
      maxCopies: UNIQUE_MAX_COPIES,
    }),
    quantity: 2,
  };

  const result = validatePrimerBloqueDeck(deck);
  const issue = result.issues.find((item) => item.code === "COPY_LIMIT_EXCEEDED");

  assert.equal(result.totalCards, 50);
  assert.equal(result.isValid, false);
  assert.ok(issue);
  assert.equal(issue.cardName, "Carta Única");
  assert.equal(issue.currentCount, 2);
  assert.equal(issue.maxAllowed, 1);
});

test("permite más de 3 copias de un Oro básico", () => {
  const result = validatePrimerBloqueDeck(makeValidDeck());

  assert.equal(result.totalCards, 50);
  assert.equal(result.isValid, true);
  assert.equal(result.issues.some((item) => item.code === "COPY_LIMIT_EXCEEDED"), false);
});

test("emite warnings de Oro sin invalidar el mazo", () => {
  const withoutGold = validatePrimerBloqueDeck(buildEntries([...Array.from({ length: 16 }, () => 3), 2]));
  const lowGold = validatePrimerBloqueDeck(
    buildEntries([9, ...Array.from({ length: 13 }, () => 3), 2], 1),
  );
  const highGold = validatePrimerBloqueDeck(
    buildEntries([21, ...Array.from({ length: 9 }, () => 3), 2], 1),
  );

  assert.equal(withoutGold.isValid, true);
  assert.ok(withoutGold.issues.some((item) => item.code === "MISSING_GOLD"));
  assert.ok(withoutGold.issues.every((item) => item.severity === "warning"));

  assert.equal(lowGold.isValid, true);
  assert.ok(lowGold.issues.some((item) => item.code === "LOW_GOLD_RATIO"));
  assert.ok(lowGold.issues.every((item) => item.severity === "warning"));

  assert.equal(highGold.isValid, true);
  assert.ok(highGold.issues.some((item) => item.code === "HIGH_GOLD_RATIO"));
  assert.ok(highGold.issues.every((item) => item.severity === "warning"));
});
