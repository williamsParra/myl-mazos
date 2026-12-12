import assert from "node:assert/strict";
import test from "node:test";
import { parseCardSemantics } from "../src/domain/cardSemanticsParser.js";
import { analyzeDeckDeep, hypergeomAtLeast, hypergeomExact } from "../src/domain/deckAnalyzer.js";
import type { CardDTO, DeckCardEntry } from "../src/types/domain.js";

function makeCard(overrides: Partial<CardDTO> & { id: number; name: string }): CardDTO {
  const base: CardDTO = {
    id: overrides.id,
    edid: `T-${overrides.id}`,
    slug: overrides.name.toLowerCase().replace(/\s+/g, "-"),
    name: overrides.name,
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
    cost: 3,
    damage: 3,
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
    sourceTag: "test",
    printings: ["Espada Sagrada"],
    maxCopies: 3,
    imageUrl: "https://example.com/card.png",
    ...overrides,
  };
  base.semantics = parseCardSemantics({
    name: base.name,
    typeSlug: base.typeSlug,
    raceSlug: base.raceSlug,
    cost: base.cost,
    damage: base.damage,
    ability: base.ability,
    subtypes: base.subtypes,
    isUnique: base.isUnique,
    isBasicGold: base.isBasicGold,
    isOroInicial: base.isOroInicial,
  });
  return base;
}

test("hypergeomAtLeast y hypergeomExact calculan exactamente P(X >= 1) en mano de 8 sobre 49 con 14 Oros", () => {
  // 1 - C(35,8)/C(49,8) = 1 - 23535820 / 450978066 ≈ 0.9478116
  const pAtLeast1 = hypergeomAtLeast(49, 14, 8, 1);
  const pZero = hypergeomExact(49, 14, 8, 0);
  assert.ok(Math.abs(pAtLeast1 - 0.94781) < 0.0002);
  assert.ok(Math.abs(pZero - 0.05219) < 0.0002);
  assert.ok(Math.abs(pAtLeast1 + pZero - 1) < 1e-10);
});

test("analyzeDeckDeep detecta Draig Ifanc ↔ Lady Calvaur como combo principal y filtra recomendaciones legales", () => {
  const draigIfanc = makeCard({
    id: 1,
    name: "Draig Ifanc",
    cost: 3,
    damage: 2,
    ability:
      "Cuando entra en juego, puedes robar 1 carta. Si es destruido o barajado del juego y sólo controlas Aliados de raza Dragón, puedes buscar 1 Oro en tu Mazo Castillo y ponerlo en juego.",
  });
  const ladyCalvaur = makeCard({
    id: 2,
    name: "Lady Calvaur",
    cost: 7,
    damage: 7,
    ability:
      "Imbloqueable. Cuando entra en juego, destierra hasta 2 cartas oponentes en juego que no sean Oros. En tu Fase de Vigilia, si este Aliado está en tu Cementerio, puedes destruir un Aliado de raza Dragón que controles para ponerlo en tu Mano.",
  });
  const bolaDeFuego = makeCard({
    id: 3,
    name: "Bola de Fuego",
    typeId: 2,
    typeSlug: "talisman",
    typeName: "Talismán",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 2,
    damage: null,
    ability: "Destruye un Aliado en juego.",
    banStatus: "limited-2",
    maxCopies: 2,
  });
  const oroInicial = makeCard({
    id: 4,
    name: "Oro Inicial Azul",
    typeId: 5,
    typeSlug: "oro",
    typeName: "Oro",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: null,
    damage: null,
    isBasicGold: true,
    isOroInicial: true,
    maxCopies: 50,
  });
  const espina = makeCard({
    id: 5,
    name: "Espina de Serpiente",
    typeId: 5,
    typeSlug: "oro",
    typeName: "Oro",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: null,
    damage: null,
    ability: "En tu Fase de Vigilia, puedes pagar este Oro para generar 2 Oros para jugar Aliados.",
  });

  const entries: DeckCardEntry[] = [
    { card: draigIfanc, quantity: 3 },
    { card: ladyCalvaur, quantity: 3 },
    { card: bolaDeFuego, quantity: 2 },
    { card: oroInicial, quantity: 1 },
    { card: espina, quantity: 3 },
  ];

  const dracoPutrido = makeCard({
    id: 10,
    name: "Draco Pútrido",
    cost: 3,
    damage: 3,
    subtypes: "Draco",
    ability:
      "Puede atacar cuando entra en juego. Cuando salga del juego, puedes desterrar un Aliado oponente de coste 4 o menos.",
  });
  const juglaresBanned = makeCard({
    id: 11,
    name: "Juglares",
    typeId: 5,
    typeSlug: "oro",
    typeName: "Oro",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: null,
    damage: null,
    banStatus: "banned",
    maxCopies: 0,
    ability: "Cuando entra en juego, roba 2 cartas.",
  });

  const result = analyzeDeckDeep(entries, "racial-edicion", [dracoPutrido, juglaresBanned]);

  assert.equal(result.totalCards, 12);
  assert.equal(result.hasOroInicial, true);
  assert.equal(result.effectiveLibrarySize, 11);
  assert.equal(result.detectedRaceSlug, "dragon");
  assert.equal(result.detectedEditionSlug, "espada-sagrada");

  assert.ok(result.internalSynergies.length > 0);
  const topPair = result.internalSynergies[0]!;
  const pairNames = [topPair.cardA.name, topPair.cardB.name].sort();
  assert.deepEqual(pairNames, ["Draig Ifanc", "Lady Calvaur"]);
  assert.equal(topPair.category, "Sacrificio + Salida");
  assert.ok(topPair.score >= 70);

  const recNames = result.recommendations.map((r) => r.card.name);
  assert.ok(recNames.includes("Draco Pútrido"));
  assert.ok(!recNames.includes("Juglares"));
});

test("synergyEngine v5 bloquea combos falsos: Herrero+Aliado, Dragones+Talismán y Bendición Siniestra en mazo Dragón", () => {
  const herrero = makeCard({
    id: 20,
    name: "Herrero",
    typeId: 5,
    typeSlug: "oro",
    typeName: "Oro",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: null,
    damage: null,
    ability: "En tu fase de vigilia, Herrero genera 2 oros para jugar armas. Si pierde la habilidad es destruido.",
  });
  const dragones = makeCard({
    id: 21,
    name: "Dragones",
    typeId: 5,
    typeSlug: "oro",
    typeName: "Oro",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: null,
    damage: null,
    ability:
      "En tu Fase de Vigilia, puedes pagar este Oro para generar 2 oros para pagar Aliados de raza Dragón de coste 4 o más.",
  });
  const ladyCalvaur = makeCard({
    id: 22,
    name: "Lady Calvaur",
    cost: 7,
    damage: 7,
    ability:
      "Imbloqueable. Cuando entra en juego, destierra hasta dos cartas oponentes en juego que no sean Oros. En tu Fase de Vigilia, si este Aliado está en tu Cementerio, puedes destruir un Aliado de raza Dragón que controles para ponerlo en tu Mano.",
  });
  const maArrat = makeCard({
    id: 23,
    name: "Ma Arrat An-Numan",
    typeId: 2,
    typeSlug: "talisman",
    typeName: "Talismán",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 6,
    damage: null,
    ability: "Destierra todos los aliados en juego.",
  });
  const draigIfanc = makeCard({
    id: 24,
    name: "Draig Ifanc",
    cost: 3,
    damage: 2,
    ability:
      "Cuando Draig Ifanc entra en juego, puedes robar una carta. Si Draig Ifanc es destruido o barajado del juego y sólo controlabas Aliados Dragón, puedes buscar un oro en tu Mazo Castillo y ponerlo en juego.",
  });

  const bendicionSiniestra = makeCard({
    id: 30,
    name: "Bendicion Siniestra",
    typeId: 2,
    typeSlug: "talisman",
    typeName: "Talismán",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 3,
    damage: null,
    ability:
      "Cuando juegues este Talismán, destiérralo. Baraja un Aliado de raza Faerie que controles para desterrar un Aliado oponente.",
  });
  const cunaDeWurms = makeCard({
    id: 31,
    name: "Cuna de Wurms",
    typeId: 2,
    typeSlug: "talisman",
    typeName: "Talismán",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 2,
    damage: null,
    ability: "Baraja un Aliado de raza Dragón que controles para robar 2.",
  });

  const result = analyzeDeckDeep(
    [
      { card: herrero, quantity: 1 },
      { card: dragones, quantity: 1 },
      { card: ladyCalvaur, quantity: 3 },
      { card: maArrat, quantity: 1 },
      { card: draigIfanc, quantity: 3 },
    ],
    "racial-edicion",
    [bendicionSiniestra, cunaDeWurms],
  );

  const pairKeys = result.internalSynergies.map((p) =>
    [p.cardA.name, p.cardB.name].sort().join(" <-> "),
  );

  // Herrero (solo Armas) NO puede emparejarse con Lady Calvaur ni con ningún Aliado
  assert.ok(!pairKeys.includes("Herrero <-> Lady Calvaur"));
  // Dragones (solo Aliados Dragón C4+) SÍ empareja con Lady Calvaur, NO con Ma Arrat An-Numan (Talismán)
  assert.ok(pairKeys.includes("Dragones <-> Lady Calvaur"));
  assert.ok(!pairKeys.includes("Dragones <-> Ma Arrat An-Numan"));

  // Recomendaciones: Bendición Siniestra (Faerie) bloqueada; Cuna de Wurms (Dragón) recomendada
  const recNames = result.recommendations.map((r) => r.card.name);
  assert.ok(!recNames.includes("Bendicion Siniestra"));
  assert.ok(recNames.includes("Cuna de Wurms"));
});
