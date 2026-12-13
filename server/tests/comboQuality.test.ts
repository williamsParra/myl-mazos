import assert from "node:assert/strict";
import test from "node:test";
import { validateAtomicAbilitiesQuality } from "../src/domain/atomicAbilityParser.js";
import { parseCardSemantics } from "../src/domain/cardSemanticsParser.js";
import { evaluateCardPair, exploreCombosForCard } from "../src/domain/synergyEngine.js";
import type { CardDTO } from "../src/types/domain.js";

function card(overrides: Partial<CardDTO> & { id: number; name: string }): CardDTO {
  const base: CardDTO = {
    id: overrides.id,
    edid: `G-${overrides.id}`,
    slug: overrides.name.toLowerCase().replace(/\s+/g, "-"),
    name: overrides.name,
    normalizedName: overrides.name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, ""),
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
    sourceTag: "golden-test",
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

const CRUZ_TEMPLARIA = card({
  id: 101,
  name: "Cruz Templaria",
  typeId: 5,
  typeSlug: "oro",
  typeName: "Oro",
  raceId: 0,
  raceSlug: "noraza",
  raceName: "Sin Raza",
  cost: null,
  damage: null,
  ability:
    "En tu fase de vigilia, puedes desterrar a Cruz Templaria, para buscar un Aliado en tu mazo castillo y ponerlo en tu línea de defensa. El Aliado debe ser desterrado al final del turno. Carta única.",
});

const DRACO_PUTRIDO = card({
  id: 102,
  name: "Draco Pútrido",
  cost: 3,
  damage: 3,
  subtypes: "Draco",
  ability:
    "Puede atacar cuando entra en juego. Cuando salga del juego, puedes desterrar un Aliado oponente de coste 4 o menos.",
});

const NATHAIR_TEINE = card({
  id: 103,
  name: "Nathair-Teine",
  cost: 2,
  damage: 2,
  subtypes: "Draco",
  ability:
    "Puede atacar cuando entra en juego. Cuando es declarado atacante, puedes elegir un Aliado de raza Dragón de coste 1 o menos en tu Cementerio y jugarlo sin pagar su coste en tu Línea de Ataque como un Aliado declarado atacante. En tu Fase Final, ese Aliado debe ser destruido.",
});

const ORIUM = card({
  id: 104,
  name: "Orium",
  cost: 1,
  damage: 3,
  ability:
    "Orium puede atacar cuando entra en juego. Si Orium es declarado atacante, destrúyelo en la Fase Final.",
});

const DRACO_INVERNESS = card({
  id: 105,
  name: "Draco de Inverness",
  cost: 1,
  damage: 1,
  subtypes: "Draco",
  ability:
    "Puede atacar cuando entra en juego. Cuando es declarado atacante, si controlas 3 o más Aliados de raza Dragón, este Aliado gana 2 a la fuerza hasta la Fase Final.",
});

const DRACO_AGUILA = card({
  id: 106,
  name: "Draco Águila",
  cost: 1,
  damage: 1,
  subtypes: "Draco",
  banStatus: "special-6",
  maxCopies: 6,
  ability:
    "Puedes tener más de 3 Draco Águila en tu Mazo Castillo. Imbloqueable. Cuando entra en juego, tu oponente bota 1 carta por cada Draco Águila que controles.",
});

const TESORO_DE_MOWA = card({
  id: 107,
  name: "Tesoro de Mowa",
  typeId: 5,
  typeSlug: "oro",
  typeName: "Oro",
  raceId: 0,
  raceSlug: "noraza",
  raceName: "Sin Raza",
  cost: null,
  damage: null,
  ability:
    "Si controlas 2 o más Aliados de una misma raza, puedes pagar a Tesoro de Mowa para que un Aliado sea imbloqueable hasta la Fase Final.",
});

const LADY_CALVAUR = card({
  id: 108,
  name: "Lady Calvaur",
  cost: 7,
  damage: 7,
  ability:
    "Imbloqueable. Cuando entra en juego, destierra hasta dos cartas oponentes en juego que no sean Oros. En tu Fase de Vigilia, si este Aliado está en tu Cementerio, puedes destruir un Aliado de raza Dragón que controles para ponerlo en tu Mano.",
});

const DRAIG_IFANC = card({
  id: 109,
  name: "Draig Ifanc",
  cost: 3,
  damage: 2,
  ability:
    "Cuando Draig Ifanc entra en juego, puedes robar una carta. Si Draig Ifanc es destruido o barajado del juego y sólo controlabas Aliados Dragón, puedes buscar un oro en tu Mazo Castillo y ponerlo en juego.",
});

const EXCALIBUR = card({
  id: 110,
  name: "Excalibur",
  typeId: 3,
  typeSlug: "arma",
  typeName: "Arma",
  raceId: 0,
  raceSlug: "noraza",
  raceName: "Sin Raza",
  cost: 3,
  damage: null,
  ability:
    "El portador de Excalibur gana 3 a la fuerza. Una vez por turno, puedes descartar una carta de tu Mano para que un Aliado que controles gane tanta fuerza hasta la Fase Final como coste tenga la carta descartada.",
});

const KILGHARRAH = card({
  id: 111,
  name: "Kilgharrah",
  cost: 6,
  damage: 6,
  ability:
    "Sólo puedes tener un Kilgharra en juego. Imbloqueable, Kilgharra puede atacar el turno que entra en juego. En tu Fase de Vigilia, una vez por turno, puedes barajar 2 cartas de tu Cementerio en tu Mazo Castillo para robar 2 cartas.",
});

const HERRERO = card({
  id: 112,
  name: "Herrero",
  typeId: 5,
  typeSlug: "oro",
  typeName: "Oro",
  raceId: 0,
  raceSlug: "noraza",
  raceName: "Sin Raza",
  cost: null,
  damage: null,
  ability:
    "En tu fase de vigilia, Herrero genera 2 oros para jugar armas. Si pierde la habilidad es destruido.",
});

const DRAGONES = card({
  id: 113,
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

const MA_ARRAT = card({
  id: 114,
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

const FIESTA_DE_MAYO = card({
  id: 115,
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

const ARCO_MONTADRAGON = card({
  id: 116,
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

const TORMENTA_DE_DRAGON = card({
  id: 117,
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

test("Quality Gate valida al 100% las habilidades atómicas del Golden Set", () => {
  const all = [
    CRUZ_TEMPLARIA,
    DRACO_PUTRIDO,
    NATHAIR_TEINE,
    ORIUM,
    DRACO_INVERNESS,
    DRACO_AGUILA,
    TESORO_DE_MOWA,
    LADY_CALVAUR,
    DRAIG_IFANC,
    EXCALIBUR,
    KILGHARRAH,
    HERRERO,
    DRAGONES,
    ARCO_MONTADRAGON,
    TORMENTA_DE_DRAGON,
  ];

  for (const c of all) {
    const qg = validateAtomicAbilitiesQuality(
      {
        name: c.name,
        typeSlug: c.typeSlug,
        raceSlug: c.raceSlug,
        cost: c.cost,
        damage: c.damage,
        ability: c.ability,
      },
      c.semantics!.abilities ?? [],
    );
    assert.equal(qg.passed, true, `Quality Gate falló para ${c.name}: ${qg.warnings.join("; ")}`);
  }
});

test("Golden Set — PARES OBLIGATORIOS se detectan con la categoría y lógica exacta de MyL", () => {
  // 1. Cruz Templaria + Draco Pútrido -> Desventaja → Ventaja
  const cruzDraco = evaluateCardPair(
    CRUZ_TEMPLARIA,
    CRUZ_TEMPLARIA.semantics!,
    DRACO_PUTRIDO,
    DRACO_PUTRIDO.semantics!,
  );
  assert.ok(cruzDraco, "Debe detectar Cruz Templaria + Draco Pútrido");
  assert.equal(cruzDraco!.category, "Desventaja → Ventaja");
  assert.ok(cruzDraco!.score >= 80);

  // 2. Nathair-Teine + Orium -> Ciclo Auto-Alimentado
  const nathairOrium = evaluateCardPair(
    NATHAIR_TEINE,
    NATHAIR_TEINE.semantics!,
    ORIUM,
    ORIUM.semantics!,
  );
  assert.ok(nathairOrium, "Debe detectar Nathair-Teine + Orium");
  assert.equal(nathairOrium!.category, "Ciclo Auto-Alimentado");
  assert.ok(nathairOrium!.score >= 75);

  // 3. Nathair-Teine + Draco de Inverness -> Ciclo Auto-Alimentado
  const nathairInverness = evaluateCardPair(
    NATHAIR_TEINE,
    NATHAIR_TEINE.semantics!,
    DRACO_INVERNESS,
    DRACO_INVERNESS.semantics!,
  );
  assert.ok(nathairInverness, "Debe detectar Nathair-Teine + Draco de Inverness");
  assert.equal(nathairInverness!.category, "Ciclo Auto-Alimentado");
  assert.ok(nathairInverness!.score >= 65);

  // 4. Nathair-Teine + Draco Águila -> Ciclo Auto-Alimentado
  const nathairAguila = evaluateCardPair(
    NATHAIR_TEINE,
    NATHAIR_TEINE.semantics!,
    DRACO_AGUILA,
    DRACO_AGUILA.semantics!,
  );
  assert.ok(nathairAguila, "Debe detectar Nathair-Teine + Draco Águila");
  assert.equal(nathairAguila!.category, "Ciclo Auto-Alimentado");
  assert.ok(nathairAguila!.score >= 70);

  // 5. Tesoro de Mowa + Nathair-Teine -> Proteger Motor de Ataque
  const mowaNathair = evaluateCardPair(
    TESORO_DE_MOWA,
    TESORO_DE_MOWA.semantics!,
    NATHAIR_TEINE,
    NATHAIR_TEINE.semantics!,
  );
  assert.ok(mowaNathair, "Debe detectar Tesoro de Mowa + Nathair-Teine");
  assert.equal(mowaNathair!.category, "Proteger Motor de Ataque");
  assert.ok(mowaNathair!.score >= 65);

  // 6. Lady Calvaur + Draig Ifanc -> Sacrificio + Salida
  const ladyDraig = evaluateCardPair(
    LADY_CALVAUR,
    LADY_CALVAUR.semantics!,
    DRAIG_IFANC,
    DRAIG_IFANC.semantics!,
  );
  assert.ok(ladyDraig);
  assert.equal(ladyDraig!.category, "Sacrificio + Salida");
  assert.ok(ladyDraig!.score >= 80);

  // 7. Excalibur + Lady Calvaur -> Motor de Cementerio con bonus +7 fuerza
  const excaliburLady = evaluateCardPair(
    EXCALIBUR,
    EXCALIBUR.semantics!,
    LADY_CALVAUR,
    LADY_CALVAUR.semantics!,
  );
  assert.ok(excaliburLady);
  assert.equal(excaliburLady!.category, "Motor de Cementerio");
  assert.ok(excaliburLady!.explanation.includes("+7"));

  // 8. Dragones + Lady Calvaur -> Ramp + Finisher
  const dragonesLady = evaluateCardPair(
    DRAGONES,
    DRAGONES.semantics!,
    LADY_CALVAUR,
    LADY_CALVAUR.semantics!,
  );
  assert.ok(dragonesLady);
  assert.equal(dragonesLady!.category, "Ramp + Finisher");
});

test("Golden Set — PARES PROHIBIDOS jamás se emparejan falsamente", () => {
  // Cruz Templaria + Lady Calvaur: mala jugada porque destierra a Lady Calvaur sin Furia
  assert.equal(
    evaluateCardPair(CRUZ_TEMPLARIA, CRUZ_TEMPLARIA.semantics!, LADY_CALVAUR, LADY_CALVAUR.semantics!),
    null,
  );
  // Kilgharrah + Lady Calvaur: sin sinergia real
  assert.equal(
    evaluateCardPair(KILGHARRAH, KILGHARRAH.semantics!, LADY_CALVAUR, LADY_CALVAUR.semantics!),
    null,
  );
  // Herrero + Lady Calvaur: Herrero solo genera para Armas
  assert.equal(
    evaluateCardPair(HERRERO, HERRERO.semantics!, LADY_CALVAUR, LADY_CALVAUR.semantics!),
    null,
  );
  // Dragones + Ma Arrat: Dragones solo para Aliados Dragón 4+
  assert.equal(
    evaluateCardPair(DRAGONES, DRAGONES.semantics!, MA_ARRAT, MA_ARRAT.semantics!),
    null,
  );
  // Fiesta de Mayo + Lady Calvaur / Draig Ifanc
  assert.equal(
    evaluateCardPair(FIESTA_DE_MAYO, FIESTA_DE_MAYO.semantics!, LADY_CALVAUR, LADY_CALVAUR.semantics!),
    null,
  );
  // Nathair-Teine (C<=1) + Lady Calvaur (C:7) / Draig Ifanc (C:3)
  assert.equal(
    evaluateCardPair(NATHAIR_TEINE, NATHAIR_TEINE.semantics!, LADY_CALVAUR, LADY_CALVAUR.semantics!),
    null,
  );
  assert.equal(
    evaluateCardPair(NATHAIR_TEINE, NATHAIR_TEINE.semantics!, DRAIG_IFANC, DRAIG_IFANC.semantics!),
    null,
  );
  // Arco Montadragón (C>=4) + Draig Ifanc (C:3)
  assert.equal(
    evaluateCardPair(ARCO_MONTADRAGON, ARCO_MONTADRAGON.semantics!, DRAIG_IFANC, DRAIG_IFANC.semantics!),
    null,
  );
  // Tormenta de Dragón (destierra) + Draig Ifanc (destroy/shuffle) NO es Sacrificio + Salida
  const tormentaDraig = evaluateCardPair(
    TORMENTA_DE_DRAGON,
    TORMENTA_DE_DRAGON.semantics!,
    DRAIG_IFANC,
    DRAIG_IFANC.semantics!,
  );
  assert.ok(tormentaDraig === null || tormentaDraig.category !== "Sacrificio + Salida");
});

test("exploreCombosForCard descubre combos ocultos alrededor de Nathair-Teine", () => {
  const pool = [
    ORIUM,
    DRACO_INVERNESS,
    DRACO_AGUILA,
    TESORO_DE_MOWA,
    LADY_CALVAUR,
    FIESTA_DE_MAYO,
    KILGHARRAH,
    DRAIG_IFANC,
  ];
  const matches = exploreCombosForCard(NATHAIR_TEINE, pool, "racial-edicion", 10);
  const names = matches.map((m) => m.partner.name);

  assert.ok(names.includes("Orium"));
  assert.ok(names.includes("Draco Águila"));
  assert.ok(names.includes("Draco de Inverness"));
  assert.ok(names.includes("Tesoro de Mowa"));
  assert.ok(!names.includes("Lady Calvaur"));
  assert.ok(!names.includes("Fiesta de Mayo"));
  assert.ok(!names.includes("Draig Ifanc"));
});
