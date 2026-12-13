import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeCardName,
  UNIQUE_MAX_COPIES,
  UNLIMITED_MAX_COPIES,
} from "../src/domain/cardClassifier.js";
import { MIN_ALLIES_RACIAL_EDICION, validatePrimerBloqueDeck } from "../src/domain/deckValidator.js";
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
    printings: ["Carta"],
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
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Noraza",
    cost: null,
    isBasicGold: true,
    isOroInicial: true,
    maxCopies: UNLIMITED_MAX_COPIES,
  });
}

function makeDragonAlly(name: string, quantity: number, overrides: Partial<CardDTO> = {}): DeckCardEntry {
  return makeEntry(name, quantity, {
    raceId: 3,
    raceSlug: "dragon",
    raceName: "Dragón",
    ...overrides,
  });
}

function makeKnightAlly(name: string, quantity: number, overrides: Partial<CardDTO> = {}): DeckCardEntry {
  return makeEntry(name, quantity, {
    raceId: 4,
    raceSlug: "caballero",
    raceName: "Caballero",
    ...overrides,
  });
}

const VALID_DECK_GOLD_COUNT = 10;

function buildRacialDeck(): DeckCardEntry[] {
  const entries: DeckCardEntry[] = [];
  for (let i = 1; i <= 13; i += 1) {
    entries.push(makeDragonAlly(`Aliado Dragón ${i}`, 3));
  }
  entries.push(makeDragonAlly("Campeón del Fuego", 1));
  for (let i = 1; i <= VALID_DECK_GOLD_COUNT; i += 1) {
    entries.push(makeGoldEntry(`Oro ${i}`, 1));
  }
  return entries;
}

function fillWithDragonAllies(entries: DeckCardEntry[], count: number): void {
  let remaining = count;
  while (remaining >= 3) {
    entries.push(makeDragonAlly(`Aliado Relleno ${entries.length}`, 3));
    remaining -= 3;
  }
  if (remaining > 0) {
    entries.push(makeDragonAlly(`Aliado Relleno ${entries.length}`, remaining));
  }
}

test("exporta el mínimo oficial de Aliados de Racial Edición", () => {
  assert.equal(MIN_ALLIES_RACIAL_EDICION, 16);
});

test("acepta un mazo válido de 50 cartas mono-raza en racial-edicion", () => {
  const result = validatePrimerBloqueDeck(buildRacialDeck());

  assert.equal(result.isValid, true);
  assert.equal(result.format, "racial-edicion");
  assert.equal(result.totalCards, 50);
  assert.equal(result.requiredCards, 50);
  assert.equal(result.allyCount, 40);
  assert.deepEqual(result.detectedRaces, ["Dragón"]);
  assert.deepEqual(result.issues, []);
});

test("rechaza una carta prohibida en racial-edicion pero la permite en libre", () => {
  const deck = buildRacialDeck();
  deck[13] = makeEntry("Juglares", 1, {
    typeId: 2,
    typeSlug: "talisman",
    typeName: "Talismán",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Noraza",
    banStatus: "banned",
    maxCopies: 0,
  });

  const racial = validatePrimerBloqueDeck(deck, "racial-edicion");
  const bannedIssue = racial.issues.find((item) => item.code === "BANNED_CARD");

  assert.equal(racial.isValid, false);
  assert.ok(bannedIssue);
  assert.equal(bannedIssue.severity, "error");
  assert.equal(bannedIssue.cardName, "Juglares");
  assert.equal(bannedIssue.currentCount, 1);
  assert.equal(bannedIssue.maxAllowed, 0);
  assert.match(bannedIssue.message, /prohibida/i);
  assert.equal(
    racial.issues.some(
      (item) => item.code === "COPY_LIMIT_EXCEEDED" && item.cardName === "Juglares",
    ),
    false,
  );

  const libre = validatePrimerBloqueDeck(deck, "libre");

  assert.equal(libre.isValid, true);
  assert.equal(libre.issues.some((item) => item.code === "BANNED_CARD"), false);
  assert.equal(libre.issues.some((item) => item.severity === "error"), false);
});

test("aplica límites de 1, 2 y 6 copias en racial-edicion", () => {
  const buildLimitedDeck = (dracoQuantity: number): DeckCardEntry[] => {
    const entries: DeckCardEntry[] = [
      makeDragonAlly("Taliesin", 2, { banStatus: "limited-1", maxCopies: 1 }),
      makeDragonAlly("Herrero", 3, { banStatus: "limited-2", maxCopies: 2 }),
      makeDragonAlly("Draco Águila", dracoQuantity, { banStatus: "special-6", maxCopies: 6 }),
    ];
    fillWithDragonAllies(entries, 50 - 5 - dracoQuantity);
    return entries;
  };

  const withDracoAtLimit = validatePrimerBloqueDeck(buildLimitedDeck(6));
  const taliesinIssue = withDracoAtLimit.issues.find(
    (item) => item.code === "COPY_LIMIT_EXCEEDED" && item.cardName === "Taliesin",
  );
  const herreroIssue = withDracoAtLimit.issues.find(
    (item) => item.code === "COPY_LIMIT_EXCEEDED" && item.cardName === "Herrero",
  );

  assert.equal(withDracoAtLimit.totalCards, 50);
  assert.equal(withDracoAtLimit.isValid, false);
  assert.ok(taliesinIssue);
  assert.equal(taliesinIssue.maxAllowed, 1);
  assert.equal(taliesinIssue.currentCount, 2);
  assert.ok(herreroIssue);
  assert.equal(herreroIssue.maxAllowed, 2);
  assert.equal(herreroIssue.currentCount, 3);
  assert.equal(
    withDracoAtLimit.issues.some((item) => item.cardName === "Draco Águila"),
    false,
  );

  const withDracoOverLimit = validatePrimerBloqueDeck(buildLimitedDeck(7));
  const dracoIssue = withDracoOverLimit.issues.find(
    (item) => item.code === "COPY_LIMIT_EXCEEDED" && item.cardName === "Draco Águila",
  );

  assert.equal(withDracoOverLimit.totalCards, 50);
  assert.ok(dracoIssue);
  assert.equal(dracoIssue.maxAllowed, 6);
  assert.equal(dracoIssue.currentCount, 7);
});

test("en libre ignora la banlist de Racial Edición y aplica la regla base de copias", () => {
  const deck: DeckCardEntry[] = [
    makeDragonAlly("Taliesin", 2, { banStatus: "limited-1", maxCopies: 1 }),
    makeDragonAlly("Herrero", 3, { banStatus: "limited-2", maxCopies: 2 }),
    makeDragonAlly("Draco Águila", 6, { banStatus: "special-6", maxCopies: 6 }),
    makeEntry("Juglares", 1, {
      typeId: 2,
      typeSlug: "talisman",
      typeName: "Talismán",
      raceId: 0,
      raceSlug: "noraza",
      raceName: "Noraza",
      banStatus: "banned",
      maxCopies: 0,
    }),
    makeDragonAlly("Carta Única Libre", 1, { isUnique: true, maxCopies: UNIQUE_MAX_COPIES }),
  ];
  fillWithDragonAllies(deck, 50 - 13);

  const result = validatePrimerBloqueDeck(deck, "libre");

  assert.equal(result.totalCards, 50);
  assert.equal(result.isValid, true);
  assert.equal(result.issues.some((item) => item.severity === "error"), false);
  assert.equal(result.issues.some((item) => item.code === "BANNED_CARD"), false);
  assert.equal(result.issues.some((item) => item.code === "COPY_LIMIT_EXCEEDED"), false);
});

test("rechaza menos de 16 Aliados en racial-edicion pero no en libre", () => {
  const deck: DeckCardEntry[] = [];
  for (let i = 1; i <= 5; i += 1) {
    deck.push(makeDragonAlly(`Aliado Dragón ${i}`, 1));
  }
  for (let i = 1; i <= 45; i += 1) {
    deck.push(makeGoldEntry(`Oro ${i}`, 1));
  }

  const racial = validatePrimerBloqueDeck(deck, "racial-edicion");
  const alliesIssue = racial.issues.find((item) => item.code === "MIN_ALLIES_NOT_MET");

  assert.equal(racial.allyCount, 5);
  assert.equal(racial.isValid, false);
  assert.ok(alliesIssue);
  assert.equal(alliesIssue.severity, "error");
  assert.equal(alliesIssue.currentCount, 5);
  assert.equal(alliesIssue.maxAllowed, 16);
  assert.match(alliesIssue.message, /16 Aliados/);

  const libre = validatePrimerBloqueDeck(deck, "libre");

  assert.equal(libre.isValid, true);
  assert.equal(libre.issues.some((item) => item.code === "MIN_ALLIES_NOT_MET"), false);
});

test("rechaza la mezcla de razas en racial-edicion pero la permite en libre", () => {
  const deck = buildRacialDeck();
  deck[12] = makeKnightAlly("Caballero Errante", 3);

  const racial = validatePrimerBloqueDeck(deck, "racial-edicion");
  const mixedIssue = racial.issues.find((item) => item.code === "MIXED_ALLY_RACES");

  assert.equal(racial.isValid, false);
  assert.ok(mixedIssue);
  assert.equal(mixedIssue.severity, "error");
  assert.match(mixedIssue.message, /Caballero/);
  assert.match(mixedIssue.message, /Dragón/);
  assert.deepEqual(racial.detectedRaces, ["Caballero", "Dragón"]);

  const libre = validatePrimerBloqueDeck(deck, "libre");

  assert.equal(libre.isValid, true);
  assert.equal(libre.issues.some((item) => item.code === "MIXED_ALLY_RACES"), false);
  assert.equal(libre.issues.some((item) => item.severity === "error"), false);
});

test("rechaza un mazo con un tamaño distinto de 50 cartas", () => {
  const deck = buildRacialDeck();
  deck[0]!.quantity = 2; // 50 - 1 carta => mazo de 49

  const result = validatePrimerBloqueDeck(deck);
  const issue = result.issues.find((item) => item.code === "DECK_SIZE_MISMATCH");

  assert.equal(result.isValid, false);
  assert.equal(result.totalCards, 49);
  assert.ok(issue);
  assert.equal(issue.severity, "error");
  assert.equal(issue.currentCount, 49);
  assert.equal(issue.maxAllowed, 50);

  // Mazo borrador con más de 50 cartas (ej. 65) se acepta para editar/guardar pero se marca inválido
  const overDeck = buildRacialDeck();
  fillWithDragonAllies(overDeck, 15);
  const overResult = validatePrimerBloqueDeck(overDeck);
  const overIssue = overResult.issues.find((item) => item.code === "DECK_SIZE_MISMATCH");
  assert.equal(overResult.isValid, false);
  assert.equal(overResult.totalCards, 65);
  assert.ok(overIssue);
  assert.equal(overIssue.severity, "error");
  assert.match(overIssue.message, /sobran 15/i);
});

test("rechaza cantidades inválidas", () => {
  const deck = buildRacialDeck();
  deck[0] = makeDragonAlly("Cantidad Cero", 0);
  deck[1] = makeDragonAlly("Cantidad Fraccionaria", 1.5);

  const result = validatePrimerBloqueDeck(deck);

  assert.equal(result.isValid, false);
  assert.equal(result.issues.filter((item) => item.code === "INVALID_QUANTITY").length, 2);
  assert.ok(result.issues.every((item) => item.code !== "COPY_LIMIT_EXCEEDED"));
});

test("permite más de 3 copias de un Oro básico", () => {
  const deck: DeckCardEntry[] = [];
  for (let i = 1; i <= 13; i += 1) {
    deck.push(makeDragonAlly(`Aliado Dragón ${i}`, 3));
  }
  deck.push(makeDragonAlly("Campeón del Fuego", 1));
  deck.push(makeGoldEntry("Oro Básico", 10));

  const result = validatePrimerBloqueDeck(deck);

  assert.equal(result.totalCards, 50);
  assert.equal(result.isValid, true);
  assert.equal(result.issues.some((item) => item.code === "COPY_LIMIT_EXCEEDED"), false);
  assert.deepEqual(result.issues, []);
});

test("emite warnings de Oro sin invalidar el mazo", () => {
  const buildDeckWithGolds = (goldCount: number): DeckCardEntry[] => {
    const entries: DeckCardEntry[] = [];
    for (let i = 1; i <= goldCount; i += 1) {
      entries.push(makeGoldEntry(`Oro ${i}`, 1));
    }
    fillWithDragonAllies(entries, 50 - goldCount);
    return entries;
  };

  const withoutGold = validatePrimerBloqueDeck(buildDeckWithGolds(0), "libre");
  const lowGold = validatePrimerBloqueDeck(buildDeckWithGolds(5), "libre");
  const highGold = validatePrimerBloqueDeck(buildDeckWithGolds(25), "libre");

  assert.equal(withoutGold.totalCards, 50);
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

test("valida soporte de misma edición en racial-edicion y permite soporte cruzado en racial-libre", () => {
  const deck = buildRacialDeck();
  // Reemplazar 1 Talismán de Espada Sagrada por un Talismán de Helénica
  const helenicaSupport: DeckCardEntry = {
    card: {
      ...deck[0]!.card,
      id: 9001,
      name: "Caminar las Estrellas",
      normalizedName: "caminar las estrellas",
      editionId: 20,
      editionSlug: "helenica",
      editionTitle: "Helénica",
      typeId: 2,
      typeSlug: "talisman",
      typeName: "Talismán",
      raceId: 0,
      raceSlug: "noraza",
      raceName: "Sin Raza",
      isBasicGold: false,
      banStatus: "legal",
      maxCopies: 3,
    },
    quantity: 1,
  };
  deck[0]!.quantity = 2; // bajar a 2 copias para mantener 50 exactas
  deck.push(helenicaSupport);

  const racialEdicion = validatePrimerBloqueDeck(deck, "racial-edicion");
  assert.equal(racialEdicion.isValid, false);
  assert.equal(racialEdicion.detectedEditionSlug, "espada-sagrada");
  const mismatch = racialEdicion.issues.find((i) => i.code === "SUPPORT_EDITION_MISMATCH");
  assert.ok(mismatch);
  assert.equal(mismatch.cardName, "Caminar las Estrellas");

  // En racial-libre se permite soporte de otra edición PB manteniendo la banlist TAR y mono-raza
  const racialLibre = validatePrimerBloqueDeck(deck, "racial-libre");
  assert.equal(racialLibre.isValid, true);
  assert.equal(
    racialLibre.issues.some((i) => i.code === "SUPPORT_EDITION_MISMATCH"),
    false,
  );
});
