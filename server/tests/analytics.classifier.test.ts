import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { classifyCard } from "../src/domain/analytics/abilityClassifier.js";
import type { CardDTO, DeckCardEntry } from "../src/types/domain.js";

const FIXTURES_DIR = path.resolve(import.meta.dirname, "fixtures");

interface DeckFixture {
  name: string;
  format: string;
  cards: DeckCardEntry[];
}

interface GoldenSpec {
  keys: string[];
  speed?: string;
  targets?: string[];
  deadWithout?: string;
}

function loadFixture(file: string): DeckFixture {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, file), "utf8")) as DeckFixture;
}

function makeSyntheticCard(overrides: Partial<CardDTO> & { name: string; ability: string }): CardDTO {
  return {
    id: 999999,
    edid: "SYN-1",
    slug: overrides.name.toLowerCase().replace(/\s+/g, "-"),
    normalizedName: overrides.name.toLowerCase(),
    editionId: 19,
    editionSlug: "espada-sagrada",
    editionTitle: "Espada Sagrada",
    typeId: 1,
    typeSlug: "aliado",
    typeName: "Aliado",
    raceId: 11,
    raceSlug: "dragon",
    raceName: "Dragón",
    rarityId: 4,
    raritySlug: "real",
    rarityName: "Real",
    cost: 2,
    damage: 2,
    flavour: "",
    keywordsMask: 0,
    isUnique: false,
    isBasicGold: false,
    isRework: false,
    isOroInicial: false,
    banStatus: "legal",
    banLimit: null,
    subtypes: "",
    sourceTag: "test",
    printings: [],
    maxCopies: 3,
    imageUrl: "",
    ...overrides,
  };
}

test("classifyCard cumple 100% con el golden set en ambos mazos reales", () => {
  const goldenRaw = JSON.parse(
    fs.readFileSync(path.join(FIXTURES_DIR, "classification-golden.json"), "utf8"),
  ) as Record<string, GoldenSpec | string>;

  const decks = [loadFixture("deck-nuevo-draco.json"), loadFixture("deck-mazo-actual.json")];
  const cardByName = new Map<string, CardDTO>();
  for (const deck of decks) {
    for (const entry of deck.cards) {
      cardByName.set(entry.card.name, entry.card);
    }
  }

  let checked = 0;
  for (const [cardName, spec] of Object.entries(goldenRaw)) {
    if (cardName === "_doc" || typeof spec === "string") continue;
    const card = cardByName.get(cardName);
    assert.ok(card, `Carta del golden no encontrada en fixtures: ${cardName}`);
    const result = classifyCard(card);
    checked++;

    assert.deepEqual(
      new Set(result.keys),
      new Set(spec.keys),
      `keys incorrectas para "${cardName}": obtenido=${JSON.stringify(result.keys)} esperado=${JSON.stringify(spec.keys)}`,
    );

    if (spec.speed !== undefined) {
      assert.equal(result.speed, spec.speed, `speed incorrecta para "${cardName}"`);
    }
    if (spec.targets !== undefined) {
      assert.deepEqual(
        new Set(result.targets),
        new Set(spec.targets),
        `targets incorrectos para "${cardName}"`,
      );
    }
    if (spec.deadWithout !== undefined) {
      assert.equal(result.deadWithout, spec.deadWithout, `deadWithout incorrecto para "${cardName}"`);
    }
  }

  assert.ok(checked >= 30, `Se esperaban >= 30 cartas verificadas, fueron ${checked}`);
});

test("autodestierro propio no cuenta como exile_opponent", () => {
  const card = makeSyntheticCard({
    name: "Bestia Efimera",
    ability: "Al final de este turno, destiérralo.",
  });
  const res = classifyCard(card);
  assert.ok(!res.keys.includes("exile_opponent"));
});

test("destruir aliado propio y oponente sí cuenta como destroy_opponent", () => {
  const card = makeSyntheticCard({
    name: "Duelo Justo",
    typeSlug: "talisman",
    ability: "Destruye uno de tus Aliados y un oponente de igual fuerza.",
  });
  const res = classifyCard(card);
  assert.ok(res.keys.includes("destroy_opponent"));
  assert.equal(res.speed, "respuesta");
  assert.deepEqual(res.targets, ["aliado"]);
});

test("buscar un oro en el mazo castillo cuenta como gold_ramp y no como tutor", () => {
  const card = makeSyntheticCard({
    name: "Explorador Dorado",
    ability: "Cuando entra en juego, puedes buscar un oro en tu Mazo Castillo y ponerlo en juego.",
  });
  const res = classifyCard(card);
  assert.ok(res.keys.includes("gold_ramp"));
  assert.ok(!res.keys.includes("tutor"));
});

test("oro que genera recursos solo para tótems marca deadWithout='totem'", () => {
  const card = makeSyntheticCard({
    name: "Piedra Rúnica",
    typeSlug: "oro",
    cost: null,
    damage: null,
    ability: "En tu fase de vigilia, genera 2 oros para jugar tótems.",
  });
  const res = classifyCard(card);
  assert.ok(res.keys.includes("gold_ramp"));
  assert.equal(res.deadWithout, "totem");
});

test("talisman restringido a fase de vigilia tiene speed='vigilia'", () => {
  const card = makeSyntheticCard({
    name: "Juicio Lento",
    typeSlug: "talisman",
    ability: "Sólo puede ser jugado en tu fase de vigilia. Destruye un Aliado oponente.",
  });
  const res = classifyCard(card);
  assert.ok(res.keys.includes("destroy_opponent"));
  assert.equal(res.speed, "vigilia");
});

test("descarte al oponente detecta discard_opponent", () => {
  const card = makeSyntheticCard({
    name: "Pesadilla",
    typeSlug: "talisman",
    ability: "Tu oponente descarta 2 cartas de su mano al azar.",
  });
  const res = classifyCard(card);
  assert.ok(res.keys.includes("discard_opponent"));
  assert.equal(res.speed, "respuesta");
});
