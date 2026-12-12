import assert from "node:assert/strict";
import test from "node:test";
import { parseCardSemantics } from "../src/domain/cardSemanticsParser.js";

test("parseCardSemantics parsea Draig Ifanc (robo al entrar + trigger de salida que rampea Oro)", () => {
  const sem = parseCardSemantics({
    name: "Draig Ifanc",
    typeSlug: "aliado",
    raceSlug: "dragon",
    cost: 3,
    damage: 2,
    ability:
      "Cuando entra en juego, puedes robar 1 carta. Si es destruido o barajado del juego y sólo controlas Aliados de raza Dragón, puedes buscar 1 Oro en tu Mazo Castillo y ponerlo en juego.",
  });

  assert.ok(sem.roles.includes("draw"));
  assert.ok(sem.roles.includes("tutor"));
  assert.ok(sem.roles.includes("gold_ramp"));
  assert.ok(sem.roles.includes("leave_trigger"));
  assert.ok(!sem.roles.includes("destroy"));
  assert.ok(sem.triggers.includes("on_enter"));
  assert.ok(sem.triggers.includes("on_leave_or_destroy"));
  assert.ok(sem.produces.includes("leave_or_death_value"));
  assert.ok(sem.produces.includes("gold_ramp"));
});

test("parseCardSemantics parsea Lady Calvaur (desterrar oponente + sacrificio propio desde cementerio, sin falso positivo de destroy)", () => {
  const sem = parseCardSemantics({
    name: "Lady Calvaur",
    typeSlug: "aliado",
    raceSlug: "dragon",
    cost: 7,
    damage: 7,
    ability:
      "Imbloqueable. Cuando entra en juego, destierra hasta 2 cartas oponentes en juego que no sean Oros. En tu Fase de Vigilia, si este Aliado está en tu Cementerio, puedes destruir un Aliado de raza Dragón que controles para ponerlo en tu Mano.",
  });

  assert.ok(sem.keywords.includes("imbloqueable"));
  assert.ok(sem.keywords.includes("exhumar_cementerio"));
  assert.ok(sem.roles.includes("exile"));
  assert.ok(sem.roles.includes("graveyard_recursion"));
  assert.ok(sem.roles.includes("sacrifice_outlet"));
  assert.ok(!sem.roles.includes("destroy"));
  assert.ok(sem.activationCosts.includes("sac_ally_own"));
  assert.ok(sem.produces.includes("sac_ally_outlet"));
  assert.ok(sem.consumes.includes("leave_or_death_value"));
  assert.ok(sem.consumes.includes("gold_ramp"));
});

test("parseCardSemantics parsea Estrella de Belén y Draco Pútrido de Lootbox PB 2025", () => {
  const estrella = parseCardSemantics({
    name: "Estrella de Belén",
    typeSlug: "oro",
    raceSlug: "noraza",
    cost: null,
    damage: null,
    ability:
      "Cuando entra en juego, puedes mostrar las 3 primeras cartas de tu Mazo Castillo. Si entre esas cartas hay un Oro, puedes ponerlo en tu Mano. Luego, baraja las demás cartas en tu Mazo Castillo.",
  });
  assert.ok(estrella.roles.includes("draw"));
  assert.ok(!estrella.roles.includes("bounce_shuffle"));

  const dracoPutrido = parseCardSemantics({
    name: "Draco Pútrido",
    typeSlug: "aliado",
    raceSlug: "dragon",
    cost: 3,
    damage: 3,
    subtypes: "Draco",
    ability:
      "Puede atacar cuando entra en juego. Cuando salga del juego, puedes desterrar un Aliado oponente de coste 4 o menos.",
  });
  assert.ok(dracoPutrido.keywords.includes("furia"));
  assert.ok(dracoPutrido.roles.includes("leave_trigger"));
  assert.ok(dracoPutrido.roles.includes("exile"));
  assert.ok(dracoPutrido.produces.includes("leave_or_death_value"));
  assert.ok(dracoPutrido.referencedSubtypes.includes("Draco"));
});

test("parseCardSemantics no marca protección/prevención como removal ni como trigger de salida", () => {
  const soteira = parseCardSemantics({
    name: "Soteira",
    typeSlug: "oro",
    raceSlug: "noraza",
    cost: null,
    damage: null,
    ability:
      "Si este Oro está en tu Reserva de Oros, puedes desterrarlo para prevenir que un Aliado que controles sea destruido por daño de combate. Si lo haces, ese Aliado gana 1 a la fuerza permanentemente.",
  });

  assert.ok(soteira.roles.includes("protection"));
  assert.ok(soteira.roles.includes("buff"));
  assert.ok(!soteira.roles.includes("destroy"));
  assert.ok(!soteira.roles.includes("exile"));
  assert.ok(!soteira.roles.includes("leave_trigger"));
});

test("parseCardSemantics maneja Oros básicos sin habilidad limpiamente", () => {
  const oroBasico = parseCardSemantics({
    name: "Oro Inicial Azul",
    typeSlug: "oro",
    raceSlug: "noraza",
    cost: null,
    damage: null,
    ability: "",
    isBasicGold: true,
    isOroInicial: true,
  });

  assert.deepEqual(oroBasico.roles, []);
  assert.ok(oroBasico.keywords.includes("oro_inicial"));
  assert.equal(oroBasico.summary, "Oro básico sin habilidad");
});

test("parseCardSemantics cubre edge cases de auditoría (subjuntivos, enclíticos, dos puntos, sacrificio no-aliado, coste oponente)", () => {
  // Enclítico + pasiva: Ceangal an Fhanaigh y Robar el Vellocino
  const ceangal = parseCardSemantics({
    name: "Ceangal an Fhanaigh",
    typeSlug: "oro",
    raceSlug: "noraza",
    cost: null,
    damage: null,
    ability:
      "Cuando entra en juego, puedes mover este Oro a tu Zona de Oro Pagado y pagar el coste de una carta en juego que no sea Oro para destruirla.",
  });
  assert.ok(ceangal.roles.includes("destroy"));

  const vellocino = parseCardSemantics({
    name: "Robar el Vellocino",
    typeSlug: "talisman",
    raceSlug: "noraza",
    cost: 3,
    damage: null,
    ability:
      "Si controlas menos Aliados que tu oponente, este Talismán no puede ser anulado. Elige una carta de coste 4 o menos en juego que no sea Oro para que pierda su habilidad y sea destruida.",
  });
  assert.ok(vellocino.roles.includes("destroy"));
  assert.ok(vellocino.roles.includes("negate_cancel"));

  // Subjuntivo buff (Tótem del Lobo) y mill oponente sin falso discard propio (Loch Lein)
  const totemLobo = parseCardSemantics({
    name: "Tótem del Lobo",
    typeSlug: "totem",
    raceSlug: "noraza",
    cost: 2,
    damage: null,
    ability:
      "En tu Fase de Vigilia, una vez por turno, puedes desterrar la primera carta de tu Mazo Castillo, para que un Aliado en juego gane 1 a la fuerza permanentemente.",
  });
  assert.ok(totemLobo.roles.includes("buff"));
  assert.ok(!totemLobo.roles.includes("exile"));

  const lochLein = parseCardSemantics({
    name: "Loch Lein",
    typeSlug: "totem",
    raceSlug: "noraza",
    cost: 2,
    damage: null,
    ability:
      "Sólo puedes tener un Loch Lein en juego. Mientras este Tótem esté en juego, una vez por turno, cuando un Aliado entra en juego bajo tu control, tu oponente debe elegir entre descartar una carta de su Mano o botar 2 cartas.",
  });
  assert.ok(lochLein.roles.includes("mill_opponent"));
  assert.ok(!lochLein.activationCosts.includes("discard_hand"));

  // Cláusula opcional del oponente (Nudo de Isis) no debe marcar negate_cancel ni pay_gold propio
  const nudoIsis = parseCardSemantics({
    name: "Nudo de Isis",
    typeSlug: "oro",
    raceSlug: "noraza",
    cost: null,
    damage: null,
    ability:
      "Si este Oro está en tu Reserva de Oros, los jugadores no pueden barajar cartas de su Cementerio en su Mazo Castillo. Una vez por turno, tu oponente puede pagar 2 Oros o botar 3 cartas para que este Oro y todas sus copias en juego pierdan su habilidad hasta la Fase Final.",
  });
  assert.ok(!nudoIsis.roles.includes("negate_cancel"));
  assert.ok(!nudoIsis.activationCosts.includes("pay_gold"));

  // Sacrificio de Arma propia (Lady Rachel) no debe emitir sac_ally_outlet
  const ladyRachel = parseCardSemantics({
    name: "Lady Rachel",
    typeSlug: "aliado",
    raceSlug: "caballero",
    cost: 2,
    damage: 2,
    ability: "En tu Fase de Vigilia, puedes destruir un Arma que controles para robar 2 cartas.",
  });
  assert.ok(ladyRachel.roles.includes("draw"));
  assert.ok(!ladyRachel.roles.includes("destroy"));
  assert.ok(!ladyRachel.produces.includes("sac_ally_outlet"));

  // Separador ":" coste propio + destrucción oponente
  const colonCard = parseCardSemantics({
    name: "Ritual de Prueba",
    typeSlug: "aliado",
    raceSlug: "dragon",
    cost: 3,
    damage: 2,
    ability: "Destruye un Aliado que controles: Destruye una carta oponente en juego.",
  });
  assert.ok(colonCard.roles.includes("sacrifice_outlet"));
  assert.ok(colonCard.roles.includes("destroy"));
});

test("parseCardSemantics v5 separa auto-destierros de removal rival y extrae restricciones estrictas de Herrero, Dragones y Bendición Siniestra", () => {
  const herrero = parseCardSemantics({
    name: "Herrero",
    typeSlug: "oro",
    raceSlug: "noraza",
    cost: null,
    damage: null,
    ability: "En tu fase de vigilia, Herrero genera 2 oros para jugar armas. Si pierde la habilidad es destruido.",
  });
  assert.ok(herrero.roles.includes("gold_ramp"));
  assert.ok(!herrero.roles.includes("leave_trigger"));
  assert.deepEqual(herrero.rampSpecs?.[0]?.scope.cardTypes, ["arma"]);
  assert.ok(herrero.restrictions?.requiresCardTypes.includes("arma"));

  const dragones = parseCardSemantics({
    name: "Dragones",
    typeSlug: "oro",
    raceSlug: "noraza",
    cost: null,
    damage: null,
    ability:
      "Sólo puedes tener un Dragones en juego. Sólo puede ser jugado desde tu mano. En tu Fase de Vigilia, puedes pagar este Oro para generar 2 oros para pagar Aliados de raza Dragón de coste 4 o más.",
  });
  assert.deepEqual(dragones.rampSpecs?.[0]?.scope.cardTypes, ["aliado"]);
  assert.deepEqual(dragones.rampSpecs?.[0]?.scope.races, ["dragon"]);
  assert.equal(dragones.rampSpecs?.[0]?.scope.minCost, 4);

  const bendicion = parseCardSemantics({
    name: "Bendicion Siniestra",
    typeSlug: "talisman",
    raceSlug: "noraza",
    cost: 3,
    damage: null,
    ability:
      "Cuando juegues este Talismán, destiérralo. Baraja un Aliado de raza Faerie que controles para desterrar un Aliado oponente. Luego, puedes robar una carta de tu Mazo Castillo o pon un Oro de tu Cementerio en tu Mano.",
  });
  assert.ok(bendicion.restrictions?.requiredRaces.includes("faerie"));
  assert.deepEqual(bendicion.sacrificeOutlets?.[0]?.targetRaces, ["faerie"]);

  const codex = parseCardSemantics({
    name: "Codex Arturicus",
    typeSlug: "oro",
    raceSlug: "noraza",
    cost: null,
    damage: null,
    ability:
      "En la fase de asignación de daño, destierra Codex Artúricos para reducir todo el daño a 0. No puede ser usado como oro inicial. Carta Única.",
  });
  assert.ok(codex.roles.includes("protection"));
  assert.ok(!codex.roles.includes("exile"));
  assert.equal(codex.selfExileCost, true);

  const corona = parseCardSemantics({
    name: "Corona de Arturo",
    typeSlug: "oro",
    raceSlug: "noraza",
    cost: null,
    damage: null,
    ability:
      "Mientras controles 2 o más Aliados, los Oros son indestructibles. Si Corona de Arturo esta en tu Cementerio, puedes desterrarla para robar una carta de tu Mazo Castillo.",
  });
  assert.ok(corona.roles.includes("protection"));
  assert.ok(corona.roles.includes("draw"));
  assert.ok(!corona.roles.includes("exile"));

  const cruz = parseCardSemantics({
    name: "Cruz Templaria",
    typeSlug: "oro",
    raceSlug: "noraza",
    cost: null,
    damage: null,
    ability:
      "En tu fase de vigilia, puedes desterrar a Cruz Templaria, para buscar un Aliado en tu mazo castillo y ponerlo en tu línea de defensa. El Aliado debe ser desterrado al final del turno. Carta única.",
  });
  assert.ok(cruz.roles.includes("tutor"));
  assert.ok(cruz.roles.includes("gold_ramp"));
  assert.ok(!cruz.roles.includes("exile"));

  const dragonDemonio = parseCardSemantics({
    name: "Dragon Demonio",
    typeSlug: "aliado",
    raceSlug: "dragon",
    cost: 0,
    damage: 5,
    ability:
      "Dragón Demonio debe atacar cuando entra en juego. No puede ser afectado por Talismanes. Al final de este turno, destiérralo. Carta Única.",
  });
  assert.ok(dragonDemonio.roles.includes("haste_aggro"));
  assert.ok(dragonDemonio.roles.includes("protection"));
  assert.ok(!dragonDemonio.roles.includes("exile"));

  const capa = parseCardSemantics({
    name: "Capa de Invisibilidad",
    typeSlug: "talisman",
    raceSlug: "noraza",
    cost: 2,
    damage: null,
    ability:
      "En respuesta a que tu oponente baje una carta, ésta es barajada en su mazo castillo. Esta habilidad no afecta a los oros.",
  });
  assert.ok(capa.roles.includes("bounce_shuffle"));

  const mowa = parseCardSemantics({
    name: "Tesoro de Mowa",
    typeSlug: "oro",
    raceSlug: "noraza",
    cost: null,
    damage: null,
    ability:
      "Si controlas 2 o más Aliados de una misma raza, puedes pagar a Tesoro de Mowa para que un Aliado sea imbloqueable hasta la Fase Final.",
  });
  assert.ok(mowa.roles.includes("evasion_unblockable"));
  assert.equal(mowa.grantsUnblockable, true);

  const cuna = parseCardSemantics({
    name: "Cuna de Wurms",
    typeSlug: "talisman",
    raceSlug: "noraza",
    cost: 2,
    damage: null,
    ability: "Baraja un Aliado de raza Dragón que controles para robar 2.",
  });
  assert.ok(cuna.roles.includes("draw"));
  assert.ok(cuna.roles.includes("sacrifice_outlet"));
  assert.ok(cuna.restrictions?.requiredRaces.includes("dragon"));
});
