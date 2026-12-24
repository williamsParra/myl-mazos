import assert from "node:assert/strict";
import test from "node:test";
import type {
  CardDTO,
  CardSemantics,
  CardTypeScope,
  DeckCardEntry,
  FunctionalRole,
} from "../src/types/myl.ts";
import { computeDeckLiveSignals } from "../src/utils/deckLiveSignals.ts";

let nextId = 1;

function makeCard(overrides: Partial<CardDTO> = {}): CardDTO {
  const id = nextId;
  nextId += 1;
  return {
    id,
    edid: "ES-01",
    slug: "test-card",
    name: "Carta de Prueba",
    normalizedName: "carta de prueba",
    editionId: 1,
    editionSlug: "espada-sagrada",
    editionTitle: "Espada Sagrada",
    typeId: 1,
    typeSlug: "aliado",
    typeName: "Aliado",
    raceId: 1,
    raceSlug: "dragon",
    raceName: "Dragón",
    rarityId: 4,
    raritySlug: "real",
    rarityName: "Real",
    cost: 2,
    damage: 2,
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
    sourceTag: "",
    printings: ["Espada Sagrada"],
    maxCopies: 3,
    imageUrl: "",
    ...overrides,
  };
}

function makeSemantics(
  roles: FunctionalRole[] = [],
  overrides: Partial<CardSemantics> = {},
): CardSemantics {
  return {
    roles,
    triggers: [],
    activationCosts: [],
    keywords: [],
    zones: [],
    produces: [],
    consumes: [],
    referencedSubtypes: [],
    summary: "",
    ...overrides,
  };
}

/** Talismán (sin rol por tipo) con los roles funcionales indicados. */
function withRoles(roles: FunctionalRole[], overrides: Partial<CardDTO> = {}): CardDTO {
  return makeCard({
    typeSlug: "talisman",
    typeName: "Talismán",
    cost: 2,
    ...overrides,
    semantics: makeSemantics(roles, overrides.semantics),
  });
}

function gold(overrides: Partial<CardDTO> = {}): CardDTO {
  return makeCard({ typeSlug: "oro", typeName: "Oro", cost: 0, isBasicGold: true, ...overrides });
}

function ally(overrides: Partial<CardDTO> = {}): CardDTO {
  return makeCard({ typeSlug: "aliado", typeName: "Aliado", cost: 2, ...overrides });
}

/** Totem sin roles: cae en soporte y no cuenta como aliado ni oro. */
function support(overrides: Partial<CardDTO> = {}): CardDTO {
  return makeCard({ typeSlug: "totem", typeName: "Totem", cost: 1, ...overrides });
}

/** Oro con habilidad condicionada a tener en juego cartas de ciertos tipos. */
function conditionalGold(name: string, requiresCardTypes: CardTypeScope[]): CardDTO {
  return gold({
    name,
    isBasicGold: false,
    semantics: makeSemantics(["gold_ramp"], {
      restrictions: {
        requiredRaces: [],
        requiredSubtypes: [],
        requiresCardTypes,
        requiredNameToken: null,
      },
    }),
  });
}

function entry(card: CardDTO, quantity = 1): DeckCardEntry {
  return { card, quantity };
}

/** Mazo simple: oros (el primero es Oro Inicial salvo que se indique lo contrario) y aliados de coste 2. */
function simpleDeck(
  golds: number,
  allies: number,
  options: { oroInicial?: boolean } = {},
): DeckCardEntry[] {
  const entries: DeckCardEntry[] = [];
  const withOroInicial = options.oroInicial !== false;
  for (let index = 0; index < golds; index += 1) {
    entries.push(entry(gold({ name: `Oro ${index + 1}`, isOroInicial: withOroInicial && index === 0 })));
  }
  for (let index = 0; index < allies; index += 1) {
    entries.push(entry(ally({ name: `Aliado ${index + 1}` })));
  }
  return entries;
}

interface HealthyDeckOptions {
  allies?: number;
  removal?: number;
  negate?: number;
  draw?: number;
}

/** Mazo equilibrado: 15 oros (con Oro Inicial), interacción y aliados de coste 2. */
function healthyDeck(options: HealthyDeckOptions = {}): DeckCardEntry[] {
  const { allies = 20, removal = 6, negate = 2, draw = 3 } = options;
  const entries = simpleDeck(15, allies);
  for (let index = 0; index < removal; index += 1) {
    entries.push(entry(withRoles(["destroy"], { name: `Remocion ${index + 1}`, cost: 2 })));
  }
  for (let index = 0; index < negate; index += 1) {
    entries.push(entry(withRoles(["negate_cancel"], { name: `Anula ${index + 1}`, cost: 2 })));
  }
  for (let index = 0; index < draw; index += 1) {
    entries.push(entry(withRoles(["draw"], { name: `Robo ${index + 1}`, cost: 2 })));
  }
  return entries;
}

test("mazo vacío devuelve señales neutras", () => {
  const signals = computeDeckLiveSignals([], "libre");
  assert.equal(signals.totalCards, 0);
  assert.equal(signals.goldCount, 0);
  assert.equal(signals.hasOroInicial, false);
  assert.equal(signals.allyCount, 0);
  assert.equal(signals.removalCount, 0);
  assert.equal(signals.negateCount, 0);
  assert.equal(signals.drawEngineCount, 0);
  assert.equal(signals.heavyCurveCount, 0);
  assert.equal(signals.avgPowerScore, null);
  assert.deepEqual(signals.roleCounts, {
    ramp_gold: 0,
    negate_control: 0,
    removal: 0,
    draw_tutor: 0,
    graveyard_engine: 0,
    threats_aggro: 0,
    support_other: 0,
  });
  assert.equal(signals.goldStatus, "ok");
  assert.equal(signals.allyStatus, "ok");
  assert.deepEqual(signals.alerts, []);
});

test("ignora entradas con cantidad 0 o negativa", () => {
  const signals = computeDeckLiveSignals(
    [
      entry(ally({ name: "Valido" }), 3),
      entry(ally({ name: "Vacio" }), 0),
      entry(gold({ name: "Negativo" }), -2),
    ],
    "libre",
  );
  assert.equal(signals.totalCards, 3);
  assert.equal(signals.goldCount, 0);
  assert.equal(signals.allyCount, 3);
  assert.equal(signals.roleCounts.threats_aggro, 3);
});

test("déficit de oros genera alerta danger con 25 cartas o más", () => {
  const signals = computeDeckLiveSignals(simpleDeck(13, 12), "libre");
  assert.equal(signals.totalCards, 25);
  assert.equal(signals.goldCount, 13);
  assert.equal(signals.goldStatus, "danger");
  assert.equal(signals.alerts.length, 1);
  assert.equal(signals.alerts[0]?.id, "gold-deficit");
  assert.equal(signals.alerts[0]?.severity, "danger");
  assert.equal(signals.alerts[0]?.label, "Déficit de Oros");
  assert.equal(signals.alerts[0]?.focusRole, "ramp_gold");
  assert.match(signals.alerts[0]?.detail ?? "", /13 oros/);
});

test("exceso de oros genera alerta warn por encima de 17", () => {
  const signals = computeDeckLiveSignals(simpleDeck(18, 10), "libre");
  assert.equal(signals.goldCount, 18);
  assert.equal(signals.goldStatus, "warn");
  assert.deepEqual(
    signals.alerts.map((alert) => [alert.id, alert.severity, alert.label]),
    [["gold-excess", "warn", "Exceso de Oros"]],
  );
});

test("entre 14 y 17 oros no hay alertas de oros", () => {
  for (const golds of [14, 15, 17]) {
    const signals = computeDeckLiveSignals(simpleDeck(golds, 12), "libre");
    assert.equal(signals.goldCount, golds);
    assert.equal(signals.goldStatus, "ok");
    assert.deepEqual(signals.alerts, [], `${golds} oros`);
  }
});

test("las alertas de oros respetan los umbrales de tamaño del mazo", () => {
  // Menos de 25 cartas: el rango de oros aún no se evalúa.
  const fewCards = computeDeckLiveSignals(simpleDeck(5, 19), "libre");
  assert.equal(fewCards.totalCards, 24);
  assert.equal(fewCards.goldStatus, "ok");
  assert.deepEqual(fewCards.alerts, []);

  // Menos de 10 cartas: el Oro Inicial aún no se exige.
  const tiny = computeDeckLiveSignals(simpleDeck(5, 4, { oroInicial: false }), "libre");
  assert.equal(tiny.hasOroInicial, false);
  assert.deepEqual(tiny.alerts, []);
});

test("falta el Oro Inicial genera alerta warn a partir de 10 cartas", () => {
  const missing = computeDeckLiveSignals(simpleDeck(15, 19, { oroInicial: false }), "libre");
  assert.equal(missing.totalCards, 34);
  assert.equal(missing.hasOroInicial, false);
  assert.equal(missing.goldStatus, "warn");
  assert.deepEqual(
    missing.alerts.map((alert) => [alert.severity, alert.label]),
    [["warn", "Falta Oro Inicial"]],
  );

  const present = computeDeckLiveSignals(simpleDeck(15, 19), "libre");
  assert.equal(present.hasOroInicial, true);
  assert.deepEqual(present.alerts, []);
});

test("faltan aliados solo se evalúa en Racial Edición con 30 cartas o más", () => {
  const entries = [...simpleDeck(15, 14), entry(support())];
  const racial = computeDeckLiveSignals(entries, "racial-edicion");
  assert.equal(racial.totalCards, 30);
  assert.equal(racial.allyCount, 14);
  assert.equal(racial.allyStatus, "danger");
  assert.deepEqual(
    racial.alerts.map((alert) => [alert.severity, alert.label]),
    [["danger", "Faltan Aliados"]],
  );

  const racialLibre = computeDeckLiveSignals(entries, "racial-libre");
  assert.equal(racialLibre.allyStatus, "ok");
  assert.deepEqual(racialLibre.alerts, []);

  const libre = computeDeckLiveSignals(entries, "libre");
  assert.equal(libre.allyStatus, "ok");
  assert.deepEqual(libre.alerts, []);

  const enough = computeDeckLiveSignals([...simpleDeck(15, 16), entry(support())], "racial-edicion");
  assert.equal(enough.allyCount, 16);
  assert.equal(enough.allyStatus, "ok");
  assert.deepEqual(enough.alerts, []);

  const small = computeDeckLiveSignals(simpleDeck(15, 14), "racial-edicion");
  assert.equal(small.totalCards, 29);
  assert.equal(small.allyStatus, "ok");
  assert.deepEqual(small.alerts, []);
});

test("un oro condicional sin cartas objetivo genera una alerta warn con su nombre", () => {
  const herrero = conditionalGold("Herrero", ["arma"]);
  const entries = [...simpleDeck(13, 19), entry(herrero, 2)];
  const signals = computeDeckLiveSignals(entries, "libre");

  assert.equal(signals.totalCards, 34);
  assert.equal(signals.goldCount, 15);
  assert.equal(signals.alerts.length, 1);
  assert.equal(signals.alerts[0]?.id, "gold-conditional-dead");
  assert.equal(signals.alerts[0]?.severity, "warn");
  assert.equal(signals.alerts[0]?.focusRole, "ramp_gold");
  assert.ok(signals.alerts[0]?.detail.includes("Herrero"));

  // Con armas en el mazo la habilidad del oro ya tiene objetivo.
  const weapon = makeCard({ name: "Espada", typeSlug: "arma", typeName: "Arma", cost: 1 });
  const withWeapons = computeDeckLiveSignals([...entries, entry(weapon, 2)], "libre");
  assert.equal(withWeapons.goldCount, 15);
  assert.equal(withWeapons.alerts.some((alert) => alert.id === "gold-conditional-dead"), false);
});

test("varios oros condicionales muertos se agrupan y 'any' nunca cuenta como muerto", () => {
  const entries = [
    ...simpleDeck(12, 17),
    entry(conditionalGold("Herrero", ["arma"])),
    entry(conditionalGold("Wep Renpet", ["totem"])),
    entry(conditionalGold("Oro Flexible", ["any"])),
  ];
  const signals = computeDeckLiveSignals(entries, "libre");

  assert.equal(signals.alerts.length, 1);
  const alert = signals.alerts[0];
  assert.equal(alert?.id, "gold-conditional-dead");
  assert.ok(alert?.detail.includes("Herrero"));
  assert.ok(alert?.detail.includes("Wep Renpet"));
  assert.equal(alert?.detail.includes("Oro Flexible"), false);
});

test("poca remoción genera warn con 35 cartas o más y desaparece con 6 copias", () => {
  const low = computeDeckLiveSignals(healthyDeck({ removal: 5 }), "libre");
  assert.equal(low.totalCards, 45);
  assert.equal(low.removalCount, 5);
  assert.deepEqual(
    low.alerts.map((alert) => [alert.severity, alert.label, alert.focusRole]),
    [["warn", "Poca remoción", "removal"]],
  );

  const enough = computeDeckLiveSignals(healthyDeck({ removal: 6 }), "libre");
  assert.deepEqual(enough.alerts.map((alert) => alert.id), ["balance-ok"]);

  // Por debajo de 35 cartas la interacción todavía no se evalúa.
  assert.deepEqual(computeDeckLiveSignals(simpleDeck(15, 19), "libre").alerts, []);
});

test("sin anulación y poco robo son señales de tipo info", () => {
  const signals = computeDeckLiveSignals(healthyDeck({ negate: 0, draw: 0 }), "libre");
  assert.equal(signals.negateCount, 0);
  assert.equal(signals.drawEngineCount, 0);
  assert.deepEqual(
    signals.alerts.map((alert) => [alert.id, alert.severity]),
    [
      ["negate-missing", "info"],
      ["draw-low", "info"],
    ],
  );
});

test("curva pesada cuenta cartas no-oro de coste 4 o más", () => {
  const heavyAllies = Array.from({ length: 10 }, (_, index) =>
    entry(ally({ name: `Pesado ${index + 1}`, cost: 5 })),
  );
  const lightAllies = Array.from({ length: 4 }, (_, index) =>
    entry(ally({ name: `Ligero ${index + 1}`, cost: 2 })),
  );
  const entries = [
    ...simpleDeck(15, 0),
    ...heavyAllies,
    ...lightAllies,
    entry(gold({ name: "Oro Caro", cost: 5 })),
  ];
  const signals = computeDeckLiveSignals(entries, "libre");
  assert.equal(signals.totalCards, 30);
  // El oro de coste 5 no cuenta para la curva.
  assert.equal(signals.heavyCurveCount, 10);
  assert.deepEqual(
    signals.alerts.map((alert) => [alert.severity, alert.label]),
    [["warn", "Curva pesada"]],
  );

  const underThreshold = [
    ...simpleDeck(15, 0),
    ...heavyAllies.slice(0, 9),
    ...lightAllies,
    entry(ally({ name: "Sin Coste", cost: null })),
    entry(ally({ name: "Ligero Extra", cost: 1 })),
  ];
  const lighter = computeDeckLiveSignals(underThreshold, "libre");
  assert.equal(lighter.totalCards, 30);
  assert.equal(lighter.heavyCurveCount, 9);
  assert.deepEqual(lighter.alerts, []);
});

test("las alertas se ordenan por severidad y se limitan a 3", () => {
  const entries = [
    ...simpleDeck(5, 0, { oroInicial: false }),
    ...Array.from({ length: 10 }, (_, index) => entry(ally({ name: `Pesado ${index + 1}`, cost: 5 }))),
    ...Array.from({ length: 10 }, (_, index) => entry(ally({ name: `Ligero ${index + 1}`, cost: 2 }))),
    ...Array.from({ length: 10 }, (_, index) => entry(support({ name: `Soporte ${index + 1}`, cost: 4 }))),
  ];
  const signals = computeDeckLiveSignals(entries, "libre");
  assert.equal(signals.totalCards, 35);
  assert.equal(signals.heavyCurveCount, 20);
  assert.equal(signals.alerts.length, 3);
  assert.deepEqual(
    signals.alerts.map((alert) => alert.severity),
    ["danger", "warn", "warn"],
  );
  assert.deepEqual(
    signals.alerts.map((alert) => alert.label),
    ["Déficit de Oros", "Falta Oro Inicial", "Poca remoción"],
  );
  assert.equal(signals.goldStatus, "danger");
  assert.equal(signals.allyStatus, "ok");
});

test("un mazo de 40 cartas o más sin alertas recibe la señal de balance sólido", () => {
  for (const format of ["libre", "racial-edicion", "racial-libre"] as const) {
    const signals = computeDeckLiveSignals(healthyDeck(), format);
    assert.equal(signals.totalCards, 46);
    assert.equal(signals.goldStatus, "ok", format);
    assert.equal(signals.allyStatus, "ok", format);
    assert.deepEqual(
      signals.alerts.map((alert) => [alert.severity, alert.label]),
      [["ok", "Balance táctico sólido"]],
      format,
    );
  }

  const smaller = computeDeckLiveSignals(healthyDeck({ allies: 13 }), "libre");
  assert.equal(smaller.totalCards, 39);
  assert.deepEqual(smaller.alerts, []);
});

test("avgPowerScore pondera por cantidad e ignora cartas sin puntaje", () => {
  const signals = computeDeckLiveSignals(
    [
      entry(ally({ name: "Fuerte", powerScore: 80 }), 2),
      entry(ally({ name: "Media", powerScore: 60 }), 1),
      entry(ally({ name: "Sin Puntaje" }), 3),
    ],
    "libre",
  );
  assert.ok(signals.avgPowerScore !== null);
  assert.ok(Math.abs((signals.avgPowerScore ?? 0) - 220 / 3) < 1e-9);

  assert.equal(computeDeckLiveSignals([entry(ally())], "libre").avgPowerScore, null);
});

test("roleCounts suma copias por rol sin duplicar y alimenta los contadores", () => {
  const signals = computeDeckLiveSignals(healthyDeck(), "libre");
  assert.equal(signals.totalCards, 46);
  assert.equal(Object.values(signals.roleCounts).reduce((total, count) => total + count, 0), 46);
  assert.equal(signals.roleCounts.ramp_gold, 15);
  assert.equal(signals.roleCounts.negate_control, 2);
  assert.equal(signals.roleCounts.removal, 6);
  assert.equal(signals.roleCounts.draw_tutor, 3);
  assert.equal(signals.roleCounts.threats_aggro, 20);
  assert.equal(signals.roleCounts.graveyard_engine, 0);
  assert.equal(signals.roleCounts.support_other, 0);
  assert.equal(signals.negateCount, signals.roleCounts.negate_control);
  assert.equal(signals.removalCount, signals.roleCounts.removal);
  assert.equal(signals.drawEngineCount, signals.roleCounts.draw_tutor);
});
