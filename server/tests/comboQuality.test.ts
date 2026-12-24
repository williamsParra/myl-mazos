import assert from "node:assert/strict";
import test from "node:test";
import { KITS_BATALLA_AND_JO_2026_CARDS } from "../src/data/kitsBatallaAndJo2026.js";
import { validateAtomicAbilitiesQuality } from "../src/domain/atomicAbilityParser.js";
import { parseCardSemantics } from "../src/domain/cardSemanticsParser.js";
import {
  detectMultiCardEnginesForDeck,
  exploreEnginesForCard,
} from "../src/domain/multiCardEngine.js";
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

test("Golden Set v8 (Feedback real del usuario) — 8 reglas mecánicas verificadas", () => {
  const JURAMENTO_FEERICO = card({
    id: 201,
    name: "Juramento Feerico",
    typeSlug: "talisman",
    typeName: "Talismán",
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 2,
    damage: null,
    ability:
      "Busca un Arma en tu Mazo Castillo o Cementerio y juégala en un Aliado que controles reduciendo su coste en 1 Oro. El Aliado portador puedes ser declarado atacante este turno.",
  });
  const DRAGON_DEMONIO = card({
    id: 202,
    name: "Dragon Demonio",
    cost: 0,
    damage: 5,
    ability:
      "Dragón Demonio debe atacar cuando entra en juego. No puede ser afectado por Talismanes. Al final de este turno, destiérralo. Carta Única.",
  });
  const TORRE_CAMPANA = card({
    id: 203,
    name: "Torre de Campaña",
    typeSlug: "arma",
    typeName: "Arma",
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 3,
    damage: null,
    ability:
      "El portador de torre de Campaña se considera imbloqueable. Después de atacar, este aliado es barajado en el Mazo Castillo y el Arma es destruida.",
  });
  const HECHIZO_NIEBLA = card({
    id: 204,
    name: "Hechizo de Niebla",
    typeSlug: "talisman",
    typeName: "Talismán",
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 2,
    damage: null,
    ability: "Un Aliado oponente no puede bloquear durante este turno.",
  });
  const CRUZADAS = card({
    id: 205,
    name: "Cruzadas",
    typeSlug: "talisman",
    typeName: "Talismán",
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 3,
    damage: null,
    ability:
      "En respuesta a declarar un ataque, elige uno de tus Aliados para que gane 2 a la fuerza y sea imbloqueable.",
  });
  const BALLESTA_FRANCA = card({
    id: 206,
    name: "Ballesta Franca",
    typeSlug: "arma",
    typeName: "Arma",
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 3,
    damage: null,
    ability:
      "El portador de Ballesta Franca gana + 2 a la fuerza y no puede ser bloqueado por aliados oponentes que tengan menor fuerza que él.",
  });
  const ESPADA_CABALLERO = card({
    id: 207,
    name: "Espada de Caballero",
    typeSlug: "arma",
    typeName: "Arma",
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 2,
    damage: null,
    ability:
      "Si el portador es de raza Caballero gana 2 a la fuerza. Si el portador hace daño al Mazo Castillo oponente, tu oponente no podrá barajar cartas en su Mazo Castillo en su próximo turno.",
  });
  const ESPADA_DENTADA = card({
    id: 208,
    name: "Espada Dentada",
    typeSlug: "arma",
    typeName: "Arma",
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 2,
    damage: null,
    ability:
      "Si su portador es un Dragón, gana + 2 a la fuerza. Si su portador no es un Dragón, gana + 1 a la fuerza.",
  });
  const ESCUDO_DEL_LAGO = card({
    id: 209,
    name: "Escudo del Lago",
    typeSlug: "arma",
    typeName: "Arma",
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 2,
    damage: null,
    ability:
      "El portador gana 1 a la fuerza. En tu fase Vigilia, una vez por turno, puedes generar 1 Oro para jugar Armas.",
  });
  const ALABARDA = card({
    id: 210,
    name: "Alabarda",
    typeSlug: "arma",
    typeName: "Arma",
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 2,
    damage: null,
    ability: "Destierra a Alabarda, para que su portador gane + 2 a la fuerza permanentemente.",
  });
  const AURA_BENDITA = card({
    id: 211,
    name: "Aura Bendita",
    typeSlug: "talisman",
    typeName: "Talismán",
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 1,
    damage: null,
    ability:
      "Puedes jugar este Talismán desde tu Cementerio, si lo haces destiérralo. Hasta 3 Aliados declarados bloqueadores ganan 1 a la Fuerza hasta la Fase Final.",
  });
  const GUERREROS_DRAGON = card({
    id: 212,
    name: "Guerreros del Dragon",
    cost: 2,
    damage: 2,
    ability: "Si es destruida, Guerreros del Dragón, debes desterrarla.",
  });
  const GRIFO_SACRO = card({
    id: 213,
    name: "Grifo Sacro",
    raceSlug: "caballero",
    raceName: "Caballero",
    cost: 2,
    damage: 3,
    ability:
      "Cuando sea destruido, puedes desterrarlo para buscar una copia de esta carta en tu Mazo Castillo y jugarla sin pagar su coste.",
  });
  const JUSTA = card({
    id: 214,
    name: "Justa",
    typeSlug: "talisman",
    typeName: "Talismán",
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 0,
    damage: null,
    ability: "Destruye uno de tus Aliados y un oponente de igual fuerza.",
  });
  const CRUZADA_POBRES = card({
    id: 215,
    name: "Cruzada de los Pobres",
    typeSlug: "talisman",
    typeName: "Talismán",
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 3,
    damage: null,
    ability:
      "En tu fase de vigilia, si todos tus aliados en juego tienen fuerza 2 ó menos, puedes destruirlos y tu oponente no podrá atacar el próximo turno.",
  });
  const DRAGON_NIVAL = card({
    id: 216,
    name: "Dragon Nival",
    cost: 4,
    damage: 3,
    ability:
      "Cuando Dragón Nival entra en juego, deben ser destruidos todos los Aliados de fuerza 2 o menos.",
  });
  const DRAGON_COBRIZO = card({
    id: 217,
    name: "Dragon Cobrizo",
    cost: 3,
    damage: 2,
    ability: "En tu fase de vigilia, genera 2 oros para bajar Dragones.",
  });
  const PRODUCIR_TERREMOTO = card({
    id: 218,
    name: "Producir Terremoto",
    typeSlug: "talisman",
    typeName: "Talismán",
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 2,
    damage: null,
    ability: "Cada jugador bota 4 cartas de su Mazo Castillo. Producir Terremoto no puede ser Anulado.",
  });
  const TOTEM_LOBO = card({
    id: 219,
    name: "Tótem del Lobo",
    typeSlug: "totem",
    typeName: "Tótem",
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 2,
    damage: null,
    ability:
      "En tu Fase de Vigilia, una vez por turno, puedes desterrar la primera carta de tu Mazo Castillo, para que un Aliado en juego gane 1 a la fuerza permanentemente.",
  });

  // 1. Juramento Feérico SOLO busca/reduce Armas, jamás revive Aliados
  assert.equal(evaluateCardPair(JURAMENTO_FEERICO, JURAMENTO_FEERICO.semantics!, ORIUM, ORIUM.semantics!), null);
  assert.equal(evaluateCardPair(JURAMENTO_FEERICO, JURAMENTO_FEERICO.semantics!, DRAGON_NIVAL, DRAGON_NIVAL.semantics!), null);
  assert.ok(evaluateCardPair(JURAMENTO_FEERICO, JURAMENTO_FEERICO.semantics!, EXCALIBUR, EXCALIBUR.semantics!));

  // 2. Dragón Demonio (efímero + Única): SÍ con Hechizo de Niebla (afecta bloqueador rival),
  // NO con Armas de coste >= 1 (Torre de Campaña, Espada Dentada, Ballesta Franca, Espada de Caballero, Escudo del Lago)
  assert.equal(evaluateCardPair(DRAGON_DEMONIO, DRAGON_DEMONIO.semantics!, TORRE_CAMPANA, TORRE_CAMPANA.semantics!), null);
  assert.ok(evaluateCardPair(DRAGON_DEMONIO, DRAGON_DEMONIO.semantics!, HECHIZO_NIEBLA, HECHIZO_NIEBLA.semantics!));
  assert.equal(evaluateCardPair(DRAGON_DEMONIO, DRAGON_DEMONIO.semantics!, ESPADA_DENTADA, ESPADA_DENTADA.semantics!), null);

  // Dragón Demonio: NO con Cruzadas, Ballesta Franca, Espada de Caballero, Escudo del Lago, Aura Bendita
  assert.equal(evaluateCardPair(DRAGON_DEMONIO, DRAGON_DEMONIO.semantics!, CRUZADAS, CRUZADAS.semantics!), null);
  assert.equal(evaluateCardPair(DRAGON_DEMONIO, DRAGON_DEMONIO.semantics!, BALLESTA_FRANCA, BALLESTA_FRANCA.semantics!), null);
  assert.equal(evaluateCardPair(DRAGON_DEMONIO, DRAGON_DEMONIO.semantics!, ESPADA_CABALLERO, ESPADA_CABALLERO.semantics!), null);
  assert.equal(evaluateCardPair(DRAGON_DEMONIO, DRAGON_DEMONIO.semantics!, ESCUDO_DEL_LAGO, ESCUDO_DEL_LAGO.semantics!), null);
  assert.equal(evaluateCardPair(DRAGON_DEMONIO, DRAGON_DEMONIO.semantics!, AURA_BENDITA, AURA_BENDITA.semantics!), null);

  // 3. Orium (efímero) NO con Alabarda (buff permanente)
  assert.equal(evaluateCardPair(ORIUM, ORIUM.semantics!, ALABARDA, ALABARDA.semantics!), null);

  // 4. Guerreros del Dragón NO es leave_trigger positivo, Grifo Sacro SÍ lo es
  assert.equal(evaluateCardPair(LADY_CALVAUR, LADY_CALVAUR.semantics!, GUERREROS_DRAGON, GUERREROS_DRAGON.semantics!), null);
  assert.ok(evaluateCardPair(JUSTA, JUSTA.semantics!, GRIFO_SACRO, GRIFO_SACRO.semantics!));

  // 5. Cruzada de los Pobres (F<=2): SÍ con Draig Ifanc (F2), NO con Draco Pútrido (F3)
  assert.ok(evaluateCardPair(CRUZADA_POBRES, CRUZADA_POBRES.semantics!, DRAIG_IFANC, DRAIG_IFANC.semantics!));
  assert.equal(evaluateCardPair(CRUZADA_POBRES, CRUZADA_POBRES.semantics!, DRACO_PUTRIDO, DRACO_PUTRIDO.semantics!), null);

  // 6. Anti-sinergia board-wipe: Dragón Nival (mata F<=2) NO con Dragón Cobrizo (F2), y Draig Ifanc NO ramp genérico con Ma Arrat
  assert.equal(evaluateCardPair(DRAGON_NIVAL, DRAGON_NIVAL.semantics!, DRAGON_COBRIZO, DRAGON_COBRIZO.semantics!), null);
  assert.equal(evaluateCardPair(DRAIG_IFANC, DRAIG_IFANC.semantics!, MA_ARRAT, MA_ARRAT.semantics!), null);

  // 7. Motor de Cementerio: NO Producir Terremoto ni Tótem del Lobo con Lady Calvaur
  assert.equal(evaluateCardPair(LADY_CALVAUR, LADY_CALVAUR.semantics!, PRODUCIR_TERREMOTO, PRODUCIR_TERREMOTO.semantics!), null);
  assert.equal(evaluateCardPair(LADY_CALVAUR, LADY_CALVAUR.semantics!, TOTEM_LOBO, TOTEM_LOBO.semantics!), null);
});

test("Motor Multi-Carta (3+ cartas) detecta cadenas completas y piezas faltantes del catálogo", () => {
  const deckEntries = [
    { card: NATHAIR_TEINE, quantity: 3 },
    { card: ORIUM, quantity: 3 },
    { card: LADY_CALVAUR, quantity: 2 },
    { card: DRAIG_IFANC, quantity: 3 },
  ];
  const catalog = [
    TESORO_DE_MOWA,
    DRACO_AGUILA,
    DRACO_INVERNESS,
    EXCALIBUR,
    DRACO_PUTRIDO,
    DRAGONES,
    FIESTA_DE_MAYO,
    HERRERO,
  ];

  const engines = detectMultiCardEnginesForDeck(
    deckEntries,
    catalog,
    "racial-edicion",
    "dragon",
    "espada-sagrada",
    6,
  );

  assert.ok(engines.length >= 2, `Esperaba al menos 2 motores multi-carta, encontré ${engines.length}`);

  const nathairEngine = engines.find((e) => e.anchorCardId === NATHAIR_TEINE.id);
  assert.ok(nathairEngine, "Debe detectar el Motor Nathair-Teine: Ciclo Protegido");
  assert.equal(nathairEngine!.archetype, "Motor de Ataque Protegido + Ciclo");
  assert.ok(nathairEngine!.pieces.length >= 4);
  assert.ok(nathairEngine!.pieces.some((p) => p.card.name === "Tesoro de Mowa" && !p.inDeck));
  assert.ok(nathairEngine!.pieces.some((p) => p.card.name === "Orium" && p.inDeck));
  assert.ok(nathairEngine!.chainSteps.length >= 3);

  const ladyEngine = engines.find((e) => e.anchorCardId === LADY_CALVAUR.id);
  assert.ok(ladyEngine, "Debe detectar la Cadena Lady Calvaur: Cementerio y Salida");
  assert.equal(ladyEngine!.archetype, "Cadena Cementerio → Sacrificio → Salida");
  assert.ok(ladyEngine!.pieces.some((p) => p.card.name === "Excalibur"));
  assert.ok(ladyEngine!.pieces.some((p) => p.card.name === "Draig Ifanc" && p.inDeck));

  // Explorar desde una pieza (Orium) descubre el Motor Nathair-Teine completo (3+ cartas)
  const oriumEngines = exploreEnginesForCard(
    ORIUM,
    [NATHAIR_TEINE, TESORO_DE_MOWA, DRACO_AGUILA, DRACO_INVERNESS, FIESTA_DE_MAYO],
    "racial-edicion",
    4,
  );
  assert.ok(
    oriumEngines.some((e) => e.anchorCardId === NATHAIR_TEINE.id && e.pieces.length >= 4),
    "Explorar Orium debe descubrir el Motor Nathair-Teine completo",
  );
});

test("Suplemento Kits de Batalla LPB 4.0 + JO PB 2026 + CRPB26 faltantes: integridad y semántica v8", () => {
  assert.equal(KITS_BATALLA_AND_JO_2026_CARDS.length, 40);

  const codes = new Set(KITS_BATALLA_AND_JO_2026_CARDS.map((c) => c.code));
  const names = new Set(KITS_BATALLA_AND_JO_2026_CARDS.map((c) => c.name.toLowerCase()));
  assert.equal(codes.size, 40, "Todos los códigos deben ser únicos");
  assert.equal(names.size, 40, "Todos los nombres deben ser únicos");

  // Verificar regresión reportada en BD: Draco Lich solo reanima Aliados Draco (no Nathair-Teine)
  const dracoLichData = KITS_BATALLA_AND_JO_2026_CARDS.find((c) => c.name === "Draco Lich");
  assert.ok(dracoLichData, "Draco Lich debe existir");
  const dracoLichCard = card({
    id: 950,
    name: dracoLichData.name,
    editionSlug: dracoLichData.editionSlug,
    typeSlug: dracoLichData.typeSlug,
    raceSlug: dracoLichData.raceSlug,
    cost: dracoLichData.cost,
    damage: dracoLichData.damage,
    ability: dracoLichData.ability,
    subtypes: dracoLichData.subtypes ?? "",
  });
  const nathairClean = card({
    id: 951,
    name: "Nathair-Teine",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "dragon",
    cost: 2,
    damage: 2,
    ability:
      "Puede atacar cuando entra en juego. Cuando es declarado atacante, puedes elegir un Aliado de raza Dragón de coste 1 o menos en tu Cementerio y jugarlo sin pagar su coste en tu Línea de Ataque como un Aliado declarado atacante. En tu Fase Final, ese Aliado debe ser destruido.",
    subtypes: "",
  });
  const dracoLichCombos = exploreCombosForCard(dracoLichCard, [dracoLichCard, nathairClean], "racial-edicion", 10);
  assert.ok(
    !dracoLichCombos.some((c) => c.partner.id === nathairClean.id),
    "Draco Lich no debe sugerir combo de reanimación Draco con Nathair-Teine",
  );

  const voluntad = KITS_BATALLA_AND_JO_2026_CARDS.find((c) => c.name === "Voluntad de Caballero");
  assert.ok(voluntad, "Voluntad de Caballero debe existir");
  assert.equal(voluntad.editionSlug, "espada-sagrada");
  assert.equal(voluntad.typeSlug, "talisman");
  assert.equal(voluntad.cost, 1);

  const voluntadSem = parseCardSemantics({
    name: voluntad.name,
    typeSlug: voluntad.typeSlug,
    raceSlug: voluntad.raceSlug,
    cost: voluntad.cost,
    damage: voluntad.damage,
    ability: voluntad.ability,
    subtypes: voluntad.subtypes,
  });
  assert.ok(voluntadSem.roles.includes("buff"));

  const hechizoRework = KITS_BATALLA_AND_JO_2026_CARDS.find((c) => c.name === "Hechizo de Niebla");
  assert.ok(hechizoRework);
  assert.equal(hechizoRework.cost, 1);
  const hechizoCard = card({
    id: 901,
    name: hechizoRework.name,
    editionSlug: hechizoRework.editionSlug,
    typeSlug: hechizoRework.typeSlug,
    raceSlug: hechizoRework.raceSlug,
    cost: hechizoRework.cost,
    damage: hechizoRework.damage,
    ability: hechizoRework.ability,
  });
  assert.ok(hechizoCard.semantics!.roles.includes("draw"));
  assert.ok(hechizoCard.semantics!.grantsUnblockable);

  const dragonDemonio = card({
    id: 902,
    name: "Dragón Demonio",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "dragon",
    cost: 4,
    damage: 4,
    ability: "No puede ser afectado por Talismanes. Cuando es declarado atacante, puedes robar 1 carta.",
  });
  const pair = evaluateCardPair(
    hechizoCard,
    hechizoCard.semantics!,
    dragonDemonio,
    dragonDemonio.semantics!,
  );
  assert.ok(pair, "Hechizo de Niebla rework afecta bloqueador oponente, compatible con Dragón Demonio");
});

test("Explorador de Combos anti-challa: Dragón Demonio (efímero + Única) descarta armas/tótems/ciclo ajeno y prioriza soportes reales", () => {
  const dragonDemonio = card({
    id: 950,
    name: "Dragón Demonio",
    cost: 0,
    damage: 5,
    isUnique: true,
    powerScore: 88,
    ability:
      "Dragón Demonio debe atacar cuando entra en juego. No puede ser afectado por Talismanes. Al final de este turno, destiérralo. Carta Única.",
  });
  const caballoLigero = card({
    id: 951,
    name: "Caballo Ligero",
    typeId: 3,
    typeSlug: "arma",
    typeName: "Arma",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 2,
    damage: null,
    powerScore: 34,
    ability: "El portador es Imbloqueable.",
  });
  const torreCampana = card({
    id: 952,
    name: "Torre de Campaña",
    typeId: 3,
    typeSlug: "arma",
    typeName: "Arma",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 3,
    damage: null,
    powerScore: 41,
    ability:
      "El portador es Imbloqueable. Después de atacar, este aliado es barajado en el Mazo Castillo.",
  });
  const totemLobo = card({
    id: 953,
    name: "Tótem del Lobo",
    typeId: 4,
    typeSlug: "totem",
    typeName: "Tótem",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 2,
    damage: null,
    powerScore: 38,
    ability: "Todos tus Aliados ganan +1 a la fuerza.",
  });
  const totemDraco = card({
    id: 954,
    name: "Tótem del Draco",
    typeId: 4,
    typeSlug: "totem",
    typeName: "Tótem",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 2,
    damage: null,
    powerScore: 45,
    ability: "Tus Aliados Dragón ganan +1 a la fuerza.",
  });
  const hechizoNiebla = card({
    id: 955,
    name: "Hechizo de Niebla",
    typeId: 2,
    typeSlug: "talisman",
    typeName: "Talismán",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 1,
    damage: null,
    powerScore: 76,
    ability:
      "Un Aliado oponente no puede ser declarado bloqueador hasta la Fase Final. Roba 1 carta.",
  });
  const tesoroMowaHigh = { ...TESORO_DE_MOWA, powerScore: 80 };
  const nathairHigh = { ...NATHAIR_TEINE, powerScore: 85 };
  const oriumHigh = { ...ORIUM, powerScore: 74 };
  const dracoAguilaHigh = { ...DRACO_AGUILA, powerScore: 78 };

  const pool = [
    caballoLigero,
    torreCampana,
    totemLobo,
    totemDraco,
    hechizoNiebla,
    tesoroMowaHigh,
    nathairHigh,
    oriumHigh,
    dracoAguilaHigh,
  ];

  const combos = exploreCombosForCard(dragonDemonio, pool, "racial-edicion", 20);
  const comboNames = combos.map((c) => c.partner.name);

  assert.ok(comboNames.includes("Tesoro de Mowa"), "Debe sugerir Tesoro de Mowa");
  assert.ok(comboNames.includes("Hechizo de Niebla"), "Debe sugerir Hechizo de Niebla");
  assert.ok(comboNames.includes("Nathair-Teine"), "Debe sugerir Nathair-Teine como reanimación puntual");
  const nathairMatch = combos.find((c) => c.partner.name === "Nathair-Teine");
  assert.equal(
    nathairMatch?.category,
    "Tutor / Reanimación",
    "Nathair-Teine + Dragón Demonio no es Ciclo Auto-Alimentado porque se destierra",
  );

  assert.ok(!comboNames.includes("Caballo Ligero"), "NO debe sugerir Caballo Ligero");
  assert.ok(!comboNames.includes("Torre de Campaña"), "NO debe sugerir Torre de Campaña");
  assert.ok(!comboNames.includes("Tótem del Lobo"), "NO debe sugerir Tótem del Lobo");
  assert.ok(!comboNames.includes("Tótem del Draco"), "NO debe sugerir Tótem del Draco");

  // Motores: Dragón Demonio NO debe arrastrar el Motor Nathair-Teine con Orium y Draco Águila
  const engines = exploreEnginesForCard(dragonDemonio, pool, "racial-edicion", 4);
  const hasNathairCycleWithUnrelated = engines.some(
    (e) =>
      e.title.includes("Nathair-Teine") &&
      e.pieces.some((p) => p.card.name === "Orium" || p.card.name === "Draco Águila"),
  );
  assert.equal(
    hasNathairCycleWithUnrelated,
    false,
    "Explorar Dragón Demonio no debe mostrar el motor de Orium / Draco Águila",
  );
});
