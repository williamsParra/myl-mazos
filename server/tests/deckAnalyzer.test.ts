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

test("synergyEngine v6 aplica contratos estrictos: sin Kilgharrah+Lady, sin Fiesta de Mayo, sin Nathair->C7, sin Arco->C3, sin Tormenta->Draig Ifanc", () => {
  const kilgharrah = makeCard({
    id: 40,
    name: "Kilgharrah",
    cost: 6,
    damage: 6,
    ability:
      "Sólo puedes tener un Kilgharra en juego. Imbloqueable, Kilgharra puede atacar el turno que entra en juego. En tu Fase de Vigilia, una vez por turno, puedes barajar 2 cartas de tu Cementerio en tu Mazo Castillo para robar 2 cartas.",
  });
  const ladyCalvaur = makeCard({
    id: 41,
    name: "Lady Calvaur",
    cost: 7,
    damage: 7,
    ability:
      "Imbloqueable. Cuando entra en juego, destierra hasta dos cartas oponentes en juego que no sean Oros. En tu Fase de Vigilia, si este Aliado está en tu Cementerio, puedes destruir un Aliado de raza Dragón que controles para ponerlo en tu Mano.",
  });
  const draigIfanc = makeCard({
    id: 42,
    name: "Draig Ifanc",
    cost: 3,
    damage: 2,
    ability:
      "Cuando Draig Ifanc entra en juego, puedes robar una carta. Si Draig Ifanc es destruido o barajado del juego y sólo controlabas Aliados Dragón, puedes buscar un oro en tu Mazo Castillo y ponerlo en juego.",
  });
  const dragonDemonio = makeCard({
    id: 43,
    name: "Dragon Demonio",
    cost: 0,
    damage: 5,
    ability:
      "Dragón Demonio debe atacar cuando entra en juego. No puede ser afectado por Talismanes. Al final de este turno, destiérralo. Carta Única.",
  });

  // Candidatos a evaluar
  const fiestaDeMayo = makeCard({
    id: 50,
    name: "Fiesta de Mayo",
    typeId: 2,
    typeSlug: "talisman",
    typeName: "Talismán",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 4,
    damage: null,
    ability:
      "Cuando juegues esta carta, destiérrala. Busca una carta Fiesta, que no sea Fiesta de Mayo, en tu Cementerio y juégala sin pagar su coste. Luego, puedes buscar una carta Fiesta en tu Mazo Castillo y ponerla en tu Mano.",
  });
  const nathairTeine = makeCard({
    id: 51,
    name: "Nathair-Teine",
    cost: 2,
    damage: 2,
    subtypes: "Draco",
    ability:
      "Puede atacar cuando entra en juego. Cuando es declarado atacante, puedes elegir un Aliado de raza Dragón de coste 1 o menos en tu Cementerio y jugarlo sin pagar su coste en tu Línea de Ataque como un Aliado declarado atacante.",
  });
  const arcoMontadragon = makeCard({
    id: 52,
    name: "Arco Montadragon",
    typeId: 3,
    typeSlug: "arma",
    typeName: "Arma",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 2,
    damage: null,
    ability:
      "El portador de Arco Montadragón gana 2 a la fuerza. Cuando entra en juego, puedes buscar un Aliado de raza Dragón de coste 4 o más en tu Mazo Castillo o Cementerio y ponerlo en tu mano.",
  });
  const tormentaDeDragon = makeCard({
    id: 53,
    name: "Tormenta de Dragon",
    typeId: 2,
    typeSlug: "talisman",
    typeName: "Talismán",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 3,
    damage: null,
    ability:
      "Cuando juegues este Talismán, destiérralo. Destierra un Aliado que controles para buscar en tu Mazo Castillo un Aliado de raza Dragón que cueste 1 Oro más que el Aliado desterrado y juegalo sin pagar su coste.",
  });
  const cultistas = makeCard({
    id: 54,
    name: "Cultistas del Dragon",
    cost: 2,
    damage: 2,
    ability:
      "Puedes destruir a Cultista del Dragón, para ver la mano de tu oponente y barajar en su mazo castillo una carta de Aliado de su mano.",
  });

  const analysis = analyzeDeckDeep(
    [
      { card: kilgharrah, quantity: 2 },
      { card: ladyCalvaur, quantity: 3 },
      { card: draigIfanc, quantity: 3 },
      { card: dragonDemonio, quantity: 1 },
    ],
    "racial-edicion",
    [fiestaDeMayo, nathairTeine, arcoMontadragon, tormentaDeDragon, cultistas],
  );

  const pairKeys = analysis.internalSynergies.map((p) =>
    [p.cardA.name, p.cardB.name].sort().join(" <-> "),
  );

  // 1. Kilgharrah + Lady Calvaur NO tienen sinergia real
  assert.ok(!pairKeys.includes("Kilgharrah <-> Lady Calvaur"));

  const recsByName = new Map(analysis.recommendations.map((r) => [r.card.name, r]));

  // 2. Fiesta de Mayo bloqueada en mazo sin cartas Fiesta
  assert.ok(!recsByName.has("Fiesta de Mayo"));

  // 3. Nathair-Teine (C<=1) SOLO puede emparejar con Dragon Demonio (C:0), JAMÁS con Lady Calvaur (C:7) ni Draig Ifanc (C:3)
  const nathairRec = recsByName.get("Nathair-Teine");
  if (nathairRec) {
    assert.ok(!nathairRec.matchedDeckCards.includes("Lady Calvaur"));
    assert.ok(!nathairRec.matchedDeckCards.includes("Draig Ifanc"));
    assert.ok(nathairRec.matchedDeckCards.includes("Dragon Demonio"));
  }

  // 4. Arco Montadragón (C>=4) SÍ empareja con Lady Calvaur / Kilgharrah, JAMÁS con Draig Ifanc (C:3)
  const arcoRec = recsByName.get("Arco Montadragon");
  assert.ok(arcoRec !== undefined);
  assert.ok(!arcoRec!.matchedDeckCards.includes("Draig Ifanc"));
  assert.ok(
    arcoRec!.matchedDeckCards.includes("Lady Calvaur") ||
      arcoRec!.matchedDeckCards.includes("Kilgharrah"),
  );

  // 5. Tormenta de Dragón (destierra) NO dispara Draig Ifanc (destroy/shuffle)
  const tormentaRec = recsByName.get("Tormenta de Dragon");
  if (tormentaRec) {
    assert.ok(!tormentaRec.reasons.some((r) => r.includes("Draig Ifanc") && r.includes("salir")));
  }

  // 6. Cultistas del Dragón (auto-sacrificio activado) NO es leave_trigger ni sinergiza con Lady Calvaur
  assert.ok(!recsByName.has("Cultistas del Dragon"));
});
