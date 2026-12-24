import assert from "node:assert/strict";
import test from "node:test";
import type { CardDTO, CardSemantics, DeckCardEntry, FunctionalRole } from "../src/types/myl.ts";
import {
  classifyCardTacticalRole,
  groupDeckByTacticalRole,
  TACTICAL_ROLE_SECTIONS,
  type TacticalRoleKey,
} from "../src/utils/tacticalRoles.ts";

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

function entry(card: CardDTO, quantity = 1): DeckCardEntry {
  return { card, quantity };
}

test("TACTICAL_ROLE_SECTIONS define los 7 roles en orden y con textos en español", () => {
  assert.deepEqual(
    TACTICAL_ROLE_SECTIONS.map((section) => section.key),
    [
      "ramp_gold",
      "negate_control",
      "removal",
      "draw_tutor",
      "graveyard_engine",
      "threats_aggro",
      "support_other",
    ],
  );
  assert.equal(new Set(TACTICAL_ROLE_SECTIONS.map((section) => section.key)).size, 7);
  for (const section of TACTICAL_ROLE_SECTIONS) {
    assert.ok(section.label.length > 0, section.key);
    assert.ok(section.shortLabel.length > 0, section.key);
    assert.ok(section.description.length > 0, section.key);
  }
});

test("classifyCardTacticalRole clasifica cada carta en un único rol por prioridad", () => {
  // 1. Oros y aceleración ganan a cualquier otro rol.
  assert.equal(classifyCardTacticalRole(makeCard({ typeSlug: "oro", typeName: "Oro" })), "ramp_gold");
  assert.equal(
    classifyCardTacticalRole(makeCard({ typeSlug: "oro", semantics: makeSemantics(["destroy", "draw"]) })),
    "ramp_gold",
  );
  assert.equal(classifyCardTacticalRole(withRoles(["gold_ramp"])), "ramp_gold");

  // 2. Anulación y protección van antes que la remoción.
  assert.equal(classifyCardTacticalRole(withRoles(["negate_cancel", "destroy"])), "negate_control");
  assert.equal(classifyCardTacticalRole(withRoles(["protection"])), "negate_control");

  // 3. Remoción va antes que el robo.
  assert.equal(classifyCardTacticalRole(withRoles(["destroy", "draw"])), "removal");
  for (const role of ["destroy", "exile", "bounce_shuffle", "debuff"] as const) {
    assert.equal(classifyCardTacticalRole(withRoles([role])), "removal", role);
  }

  // 4. Robo y búsqueda van antes que el cementerio.
  assert.equal(classifyCardTacticalRole(withRoles(["draw", "graveyard_recursion"])), "draw_tutor");
  for (const role of ["draw", "tutor", "recycle_deck"] as const) {
    assert.equal(classifyCardTacticalRole(withRoles([role])), "draw_tutor", role);
  }

  // 5. El cementerio va antes que las amenazas.
  assert.equal(classifyCardTacticalRole(withRoles(["self_mill_discard", "haste_aggro"])), "graveyard_engine");
  for (const role of [
    "graveyard_recursion",
    "sacrifice_outlet",
    "leave_trigger",
    "self_mill_discard",
  ] as const) {
    assert.equal(classifyCardTacticalRole(withRoles([role])), "graveyard_engine", role);
  }

  // 6. Amenazas: roles agresivos, aliados y armas.
  for (const role of ["haste_aggro", "evasion_unblockable", "buff", "mill_opponent"] as const) {
    assert.equal(classifyCardTacticalRole(withRoles([role])), "threats_aggro", role);
  }
  assert.equal(classifyCardTacticalRole(makeCard()), "threats_aggro");
  assert.equal(classifyCardTacticalRole(makeCard({ typeSlug: "arma", typeName: "Arma" })), "threats_aggro");

  // 7. El resto es soporte.
  assert.equal(classifyCardTacticalRole(withRoles([])), "support_other");
  assert.equal(
    classifyCardTacticalRole(withRoles([], { typeSlug: "totem", typeName: "Totem" })),
    "support_other",
  );
});

test("todo rol funcional se asigna a un rol táctico", () => {
  const expectedByRole: Record<FunctionalRole, TacticalRoleKey> = {
    evasion_unblockable: "threats_aggro",
    haste_aggro: "threats_aggro",
    destroy: "removal",
    exile: "removal",
    bounce_shuffle: "removal",
    draw: "draw_tutor",
    tutor: "draw_tutor",
    gold_ramp: "ramp_gold",
    buff: "threats_aggro",
    debuff: "removal",
    negate_cancel: "negate_control",
    graveyard_recursion: "graveyard_engine",
    recycle_deck: "draw_tutor",
    mill_opponent: "threats_aggro",
    self_mill_discard: "graveyard_engine",
    sacrifice_outlet: "graveyard_engine",
    leave_trigger: "graveyard_engine",
    protection: "negate_control",
  };

  for (const [role, expected] of Object.entries(expectedByRole) as Array<[FunctionalRole, TacticalRoleKey]>) {
    assert.equal(classifyCardTacticalRole(withRoles([role])), expected, role);
  }
});

test("groupDeckByTacticalRole con mazo vacío no devuelve secciones", () => {
  assert.deepEqual(groupDeckByTacticalRole([]), []);
});

test("groupDeckByTacticalRole respeta el orden de secciones y omite las vacías", () => {
  const groups = groupDeckByTacticalRole([
    entry(withRoles(["destroy"], { name: "Rayo" })),
    entry(makeCard({ name: "Aliado" })),
    entry(makeCard({ name: "Oro", typeSlug: "oro", typeName: "Oro", cost: 0 })),
  ]);

  assert.deepEqual(
    groups.map((group) => group.key),
    ["ramp_gold", "removal", "threats_aggro"],
  );
  for (const group of groups) {
    const section = TACTICAL_ROLE_SECTIONS.find((candidate) => candidate.key === group.key);
    assert.ok(section);
    assert.equal(group.label, section.label);
    assert.equal(group.shortLabel, section.shortLabel);
    assert.equal(group.description, section.description);
  }
});

test("groupDeckByTacticalRole suma copias y ordena por coste ascendente y nombre", () => {
  const groups = groupDeckByTacticalRole([
    entry(makeCard({ name: "Dragon Caro", cost: 6 }), 1),
    entry(makeCard({ name: "Caballero", cost: 1 }), 2),
    entry(makeCard({ name: "Arquero", cost: 1 }), 3),
    entry(makeCard({ name: "Oro", typeSlug: "oro", typeName: "Oro", cost: 0 }), 14),
    entry(makeCard({ name: "Sombra", cost: null }), 1),
  ]);

  assert.deepEqual(
    groups.map((group) => [group.key, group.count]),
    [
      ["ramp_gold", 14],
      ["threats_aggro", 7],
    ],
  );
  const threats = groups.find((group) => group.key === "threats_aggro");
  assert.ok(threats);
  // Las cartas sin coste se ordenan primero, igual que en el resto del editor.
  assert.deepEqual(
    threats.items.map((item) => item.card.name),
    ["Sombra", "Arquero", "Caballero", "Dragon Caro"],
  );
});

test("groupDeckByTacticalRole ignora entradas sin copias y no duplica conteos", () => {
  const groups = groupDeckByTacticalRole([
    entry(makeCard({ name: "Aliado 1" }), 3),
    entry(makeCard({ name: "Aliado 2" }), 0),
    entry(withRoles(["draw"], { name: "Robo" }), -1),
    entry(makeCard({ name: "Oro", typeSlug: "oro", typeName: "Oro", cost: 0 }), 15),
  ]);

  const names = groups.flatMap((group) => group.items.map((item) => item.card.name)).sort();
  assert.deepEqual(names, ["Aliado 1", "Oro"]);
  assert.equal(groups.reduce((total, group) => total + group.count, 0), 18);
  assert.equal(groups.reduce((total, group) => total + group.items.length, 0), 2);
});
