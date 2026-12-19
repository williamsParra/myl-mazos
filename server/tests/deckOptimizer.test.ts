import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { compareDecksAnalytics } from "../src/domain/analytics/index.js";
import { normalizeCardName, UNLIMITED_MAX_COPIES } from "../src/domain/cardClassifier.js";
import {
  optimizeDeck,
  type DeckAutocompletePlan,
  type SmartSwapSuggestion,
  type SwapImpactMetric,
} from "../src/domain/deckOptimizer.js";
import { MIN_ALLIES_RACIAL_EDICION, validatePrimerBloqueDeck } from "../src/domain/deckValidator.js";
import type { CardDTO, DeckCardEntry, DeckFormatMode } from "../src/types/domain.js";

// ---------------------------------------------------------------------------
// Fixtures y fábricas de cartas
// ---------------------------------------------------------------------------

interface DeckFixture {
  name: string;
  format: DeckFormatMode;
  cards: DeckCardEntry[];
}

const FIXTURES_DIR = path.resolve(import.meta.dirname, "fixtures");

function loadFixture(file: string): DeckFixture {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, file), "utf8")) as DeckFixture;
}

let nextCardId = 900_000;

function makeCard(overrides: Partial<CardDTO> & { name: string }): CardDTO {
  const { name, ...rest } = overrides;
  const id = rest.id ?? nextCardId++;
  return {
    id,
    edid: `T-${id}`,
    slug: normalizeCardName(name).replace(/\s+/g, "-"),
    name,
    normalizedName: normalizeCardName(name),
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
    printings: [],
    maxCopies: 3,
    imageUrl: "",
    ...rest,
  };
}

const KNIGHT = { raceId: 4, raceSlug: "caballero", raceName: "Caballero" };
const NO_RACE = { raceId: 0, raceSlug: "noraza", raceName: "Noraza" };

function makeDragonAlly(name: string, overrides: Partial<CardDTO> = {}): CardDTO {
  return makeCard({ name, ...overrides });
}

function makeKnightAlly(name: string, overrides: Partial<CardDTO> = {}): CardDTO {
  return makeCard({ name, ...KNIGHT, ...overrides });
}

function makeTalisman(name: string, overrides: Partial<CardDTO> = {}): CardDTO {
  return makeCard({
    name,
    typeId: 2,
    typeSlug: "talisman",
    typeName: "Talismán",
    ...NO_RACE,
    cost: 1,
    damage: null,
    ...overrides,
  });
}

function makeWeapon(name: string, overrides: Partial<CardDTO> = {}): CardDTO {
  return makeCard({
    name,
    typeId: 3,
    typeSlug: "arma",
    typeName: "Arma",
    ...NO_RACE,
    damage: null,
    ...overrides,
  });
}

function makeBasicGold(name: string, overrides: Partial<CardDTO> = {}): CardDTO {
  return makeCard({
    name,
    typeId: 5,
    typeSlug: "oro",
    typeName: "Oro",
    ...NO_RACE,
    cost: null,
    damage: null,
    isBasicGold: true,
    maxCopies: UNLIMITED_MAX_COPIES,
    ...overrides,
  });
}

function entry(card: CardDTO, quantity: number): DeckCardEntry {
  return { card, quantity };
}

/** Mazo sintético válido de 50 cartas: 15 Oros, 18 Aliados, 8 removal, 2 anulaciones y 7 soporte. */
function buildBalancedDeck(): DeckCardEntry[] {
  return [
    entry(makeBasicGold("Oro Inicial Sintetico", { isOroInicial: true }), 1),
    entry(makeBasicGold("Oro Basico Sintetico"), 14),
    entry(makeDragonAlly("Dragon Veloz Uno", { cost: 1, damage: 2 }), 3),
    entry(makeDragonAlly("Dragon Veloz Dos", { cost: 1, damage: 1 }), 3),
    entry(makeDragonAlly("Dragon Medio Uno", { cost: 2, damage: 3 }), 3),
    entry(makeDragonAlly("Dragon Medio Dos", { cost: 2, damage: 2 }), 3),
    entry(makeDragonAlly("Dragon Curva Uno", { cost: 3, damage: 3 }), 3),
    entry(makeDragonAlly("Dragon Curva Dos", { cost: 3, damage: 2 }), 3),
    entry(makeTalisman("Talisman Destructor", { cost: 2, ability: "Destruye un Aliado oponente." }), 3),
    entry(makeTalisman("Talisman Desterrador", { cost: 2, ability: "Destierra un Aliado oponente." }), 3),
    entry(makeTalisman("Talisman Barajador", { ability: "Baraja un Aliado oponente." }), 2),
    entry(makeTalisman("Talisman Anulador", { ability: "Anula un Talismán oponente." }), 2),
    entry(makeTalisman("Talisman Robo", { ability: "Roba una carta." }), 3),
    entry(makeTalisman("Talisman Bufo", { ability: "Los Aliados que controlas ganan 1 a la fuerza." }), 1),
    entry(makeWeapon("Arma de Apoyo", { cost: 2, ability: "El portador gana 2 a la fuerza." }), 3),
  ];
}

/** Soporte de relleno sin interacción, para construir variantes del mazo equilibrado. */
function makeFillerSupport(name: string): CardDTO {
  return makeTalisman(name, { ability: "Los Aliados que controlas ganan 1 a la fuerza." });
}

/** Catálogo sintético: todas las cartas del mazo equilibrado, las del mazo dado y relleno barato extra. */
function syntheticCatalog(deck: DeckCardEntry[]): CardDTO[] {
  return [
    ...buildBalancedDeck().map((e) => e.card),
    ...deck.map((e) => e.card),
    makeDragonAlly("Dragon de Catalogo", { cost: 1, damage: 2 }),
    makeDragonAlly("Dragon de Catalogo Dos", { cost: 2, damage: 3 }),
    makeFillerSupport("Talisman de Catalogo"),
    makeFillerSupport("Talisman de Catalogo Dos"),
  ];
}

/** Catálogo para los mazos reales: cartas de ambos fixtures más reemplazos legales sencillos. */
function catalogForFixtures(): CardDTO[] {
  return [
    ...loadFixture("deck-nuevo-draco.json").cards.map((e) => e.card),
    ...loadFixture("deck-mazo-actual.json").cards.map((e) => e.card),
    makeBasicGold("Oro de Reserva"),
    makeDragonAlly("Draco Veloz", {
      cost: 1,
      damage: 2,
      ability: "Puede atacar cuando entra en juego.",
    }),
    makeTalisman("Anulacion Prudente", {
      ability: "En cualquier momento, anula un Talismán oponente.",
    }),
    makeTalisman("Flecha Certera", {
      ability: "Destruye un Aliado oponente de fuerza 2 o menor.",
    }),
  ];
}

// ---------------------------------------------------------------------------
// Helpers de aserción
// ---------------------------------------------------------------------------

function totalCards(entries: DeckCardEntry[]): number {
  return entries.reduce((sum, e) => sum + e.quantity, 0);
}

function countByType(entries: DeckCardEntry[], typeSlug: string): number {
  return entries.filter((e) => e.card.typeSlug === typeSlug).reduce((sum, e) => sum + e.quantity, 0);
}

/** Texto de las cartas de removal sintéticas (destruir, desterrar o barajar un Aliado oponente). */
function isRemovalText(ability: string): boolean {
  return /destruye un aliado oponente|destierra un aliado oponente|baraja un aliado oponente/i.test(ability);
}

/** Aplica los cambios sugeridos sobre una copia del mazo, tal como haría el editor. */
function applySwaps(entries: DeckCardEntry[], swaps: SmartSwapSuggestion[]): DeckCardEntry[] {
  let deck = entries.map((e) => ({ ...e }));
  for (const swap of swaps) {
    let toRemove = swap.remove.quantity;
    deck = deck.flatMap((e) => {
      if (toRemove > 0 && e.card.normalizedName === swap.remove.card.normalizedName) {
        const removed = Math.min(toRemove, e.quantity);
        toRemove -= removed;
        return e.quantity - removed > 0 ? [{ ...e, quantity: e.quantity - removed }] : [];
      }
      return [e];
    });
    const existing = deck.find((e) => e.card.normalizedName === swap.add.card.normalizedName);
    if (existing) existing.quantity += swap.add.quantity;
    else deck.push({ card: swap.add.card, quantity: swap.add.quantity });
  }
  return deck;
}

function applyAdditions(
  entries: DeckCardEntry[],
  additions: DeckAutocompletePlan["additions"],
): DeckCardEntry[] {
  const deck = entries.map((e) => ({ ...e }));
  for (const addition of additions) {
    const existing = deck.find((e) => e.card.normalizedName === addition.card.normalizedName);
    if (existing) existing.quantity += addition.quantity;
    else deck.push({ card: addition.card, quantity: addition.quantity });
  }
  return deck;
}

function assertRealImpacts(impacts: SwapImpactMetric[]): void {
  const keys = new Set<string>();
  for (const impact of impacts) {
    assert.ok(Number.isFinite(impact.before) && Number.isFinite(impact.after), `${impact.key}: finitos`);
    assert.ok(Number.isFinite(impact.delta) && impact.delta !== 0, `${impact.key}: delta real != 0`);
    assert.ok(
      Math.abs(impact.after - impact.before - impact.delta) < 1e-6,
      `${impact.key}: delta = after - before`,
    );
    assert.ok(["higher", "lower", "neutral"].includes(impact.betterWhen));
    assert.ok(impact.label.length > 0 && impact.unit.length > 0);
    assert.equal(keys.has(impact.key), false, `${impact.key}: sin duplicados`);
    keys.add(impact.key);
  }
}

const PRIORITY_ORDER = ["alta", "media", "baja"];

/** Métricas de intención que el optimizador antepone a los deltas de la comparación. */
const INTENT_IMPACT_KEYS = ["illegal_copies", "dead_ability_golds", "synergy_partners"];

function assertSwapsAreConsistent(swaps: SmartSwapSuggestion[], maxSwaps: number): void {
  assert.ok(swaps.length <= maxSwaps, `no supera maxSwaps=${maxSwaps}`);
  const outgoing = new Set<string>();
  const incoming = new Set<string>();
  let lastPriority = 0;
  for (const swap of swaps) {
    assert.ok(swap.id.length > 0 && swap.title.length > 0 && swap.reason.length > 0);
    assert.ok(swap.remove.quantity > 0 && swap.add.quantity > 0);
    assert.equal(outgoing.has(swap.remove.card.normalizedName), false, "carta saliente única");
    assert.equal(incoming.has(swap.add.card.normalizedName), false, "carta entrante única");
    assert.equal(
      incoming.has(swap.remove.card.normalizedName) || outgoing.has(swap.add.card.normalizedName),
      false,
      "ninguna carta entra y sale a la vez",
    );
    outgoing.add(swap.remove.card.normalizedName);
    incoming.add(swap.add.card.normalizedName);
    const rank = PRIORITY_ORDER.indexOf(swap.priority);
    assert.ok(rank >= lastPriority, "prioridades ordenadas de alta a baja");
    lastPriority = rank;
    assert.ok(swap.impacts.length <= 4, "máximo 4 impactos por cambio");
    assertRealImpacts(swap.impacts);
  }
}

// ---------------------------------------------------------------------------
// Mazos reales
// ---------------------------------------------------------------------------

test("contrato del resultado para mazos reales de 50 cartas: identidad, tamaño y sin autocompletado", () => {
  for (const file of ["deck-nuevo-draco.json", "deck-mazo-actual.json"]) {
    const fixture = loadFixture(file);
    const result = optimizeDeck({
      entries: fixture.cards,
      format: fixture.format,
      candidates: catalogForFixtures(),
    });

    assert.equal(result.format, "racial-edicion");
    assert.equal(result.deckCardCount, 50);
    assert.equal(result.targetDeckSize, 50);
    assert.equal(result.detectedRaceSlug, "dragon");
    assert.equal(result.detectedEditionSlug, "espada-sagrada");
    assert.equal(result.autocomplete, null);
    assert.equal(typeof result.summary, "string");
    assert.match(result.summary, /50\/50/);
    assert.match(result.summary, /Racial Edición/);
    assertSwapsAreConsistent(result.swaps, 6);
  }
});

test("detecta el Oro muerto (Herrero) y propone sustituirlo por un Oro sano con prioridad alta", () => {
  const expectedCopies: Record<string, number> = { "deck-mazo-actual.json": 1, "deck-nuevo-draco.json": 2 };

  for (const [file, copies] of Object.entries(expectedCopies)) {
    const fixture = loadFixture(file);
    const result = optimizeDeck({
      entries: fixture.cards,
      format: fixture.format,
      candidates: catalogForFixtures(),
      maxSwaps: 1,
    });

    assert.equal(result.swaps.length, 1, `${fixture.name}: el Oro muerto es el primer cambio`);
    const swap = result.swaps[0]!;
    assert.equal(swap.priority, "alta");
    assert.equal(swap.category, "economia");
    assert.equal(swap.remove.card.name, "Herrero");
    assert.equal(swap.remove.quantity, copies);
    assert.equal(swap.add.card.typeSlug, "oro");
    assert.equal(swap.add.quantity, copies, "el cambio es 1 a 1: no altera el tamaño del mazo");
    assert.equal(swap.add.card.isOroInicial, false, "no propone un segundo Oro Inicial");
    assert.match(swap.reason, /armas/i);

    const deadGolds = swap.impacts.find((impact) => impact.key === "dead_ability_golds");
    assert.ok(deadGolds, "el impacto refleja la intención del cambio");
    assert.equal(deadGolds.before, copies);
    assert.equal(deadGolds.after, 0);
    assert.equal(deadGolds.delta, -copies);
    assert.equal(deadGolds.betterWhen, "lower");
    assertRealImpacts(swap.impacts);

    const after = applySwaps(fixture.cards, result.swaps);
    assert.equal(totalCards(after), 50);
    assert.equal(countByType(after, "oro"), countByType(fixture.cards, "oro"));
  }
});

test("reemplaza una carta prohibida y ajusta al límite de copias con prioridad alta (legalidad)", () => {
  const fixture = loadFixture("deck-mazo-actual.json");
  const banned = fixture.cards.map((e) =>
    e.card.name === "Toque de Percival"
      ? entry({ ...e.card, banStatus: "banned", maxCopies: 0 }, e.quantity)
      : e,
  );
  assert.equal(validatePrimerBloqueDeck(banned, "racial-edicion").isValid, false);

  const bannedResult = optimizeDeck({
    entries: banned,
    format: "racial-edicion",
    candidates: catalogForFixtures(),
    maxSwaps: 1,
  });
  const bannedSwap = bannedResult.swaps[0];
  assert.ok(bannedSwap);
  assert.equal(bannedSwap.priority, "alta");
  assert.equal(bannedSwap.category, "legalidad");
  assert.equal(bannedSwap.remove.card.name, "Toque de Percival");
  assert.equal(bannedSwap.remove.quantity, 1, "retira todas las copias prohibidas");
  assert.equal(bannedSwap.add.card.typeSlug, "talisman", "lo sustituye por soporte del mismo tipo");
  assert.equal(bannedSwap.add.card.editionSlug, "espada-sagrada");
  assert.equal(bannedSwap.add.card.banStatus, "legal");
  assert.match(bannedSwap.reason, /prohibida/i);
  const illegal = bannedSwap.impacts.find((impact) => impact.key === "illegal_copies");
  assert.ok(illegal);
  assert.equal(illegal.before, 1);
  assert.equal(illegal.after, 0);
  assertRealImpacts(bannedSwap.impacts);
  assert.equal(validatePrimerBloqueDeck(applySwaps(banned, bannedResult.swaps), "racial-edicion").isValid, true);

  // Sobre el límite de copias: 2 copias de una carta limitada a 1 → se retira exactamente 1 copia.
  const overLimit = fixture.cards.map((e) =>
    e.card.name === "Toque de Percival"
      ? entry({ ...e.card, banStatus: "limited-1", maxCopies: 1 }, 2)
      : e.card.name === "Dragon Nube"
        ? entry(e.card, 1)
        : e,
  );
  const overLimitResult = optimizeDeck({
    entries: overLimit,
    format: "racial-edicion",
    candidates: catalogForFixtures(),
    maxSwaps: 1,
  });
  const overLimitSwap = overLimitResult.swaps[0];
  assert.ok(overLimitSwap);
  assert.equal(overLimitSwap.category, "legalidad");
  assert.equal(overLimitSwap.remove.card.name, "Toque de Percival");
  assert.equal(overLimitSwap.remove.quantity, 1);
  assert.equal(overLimitSwap.add.quantity, 1);
  const afterOverLimit = applySwaps(overLimit, overLimitResult.swaps);
  assert.equal(totalCards(afterOverLimit), 50);
  assert.equal(validatePrimerBloqueDeck(afterOverLimit, "racial-edicion").isValid, true);

  // En formato libre la banlist de Racial Edición no aplica: la carta prohibida no genera cambio de legalidad.
  const libreResult = optimizeDeck({
    entries: banned,
    format: "libre",
    candidates: catalogForFixtures(),
    maxSwaps: 6,
  });
  assert.equal(libreResult.swaps.some((swap) => swap.category === "legalidad"), false);
  assert.equal(libreResult.detectedRaceSlug, "dragon");
});

test("una carta prohibida sin reemplazo legal en el catálogo se informa en el resumen", () => {
  const fixture = loadFixture("deck-mazo-actual.json");
  const banned = fixture.cards.map((e) =>
    e.card.name === "Toque de Percival"
      ? entry({ ...e.card, banStatus: "banned", maxCopies: 0 }, e.quantity)
      : e,
  );

  const result = optimizeDeck({ entries: banned, format: "racial-edicion", candidates: [] });

  assert.deepEqual(result.swaps, []);
  assert.match(result.summary, /1 carta ilegal no tiene reemplazo legal/);
});

test("cambia cartas de alto riesgo en curva por cartas de coste ≤ 2 con prioridad media", () => {
  const fixture = loadFixture("deck-mazo-actual.json");
  const result = optimizeDeck({
    entries: fixture.cards,
    format: fixture.format,
    candidates: catalogForFixtures(),
  });

  const curveSwaps = result.swaps.filter((swap) => swap.category === "curva");
  assert.ok(curveSwaps.length >= 3);
  assert.ok(curveSwaps.every((swap) => swap.priority === "media"));

  const ladyCalvaur = curveSwaps.find((swap) => swap.remove.card.name === "Lady Calvaur");
  assert.ok(ladyCalvaur, "Lady Calvaur (coste 7) es de alto riesgo");
  assert.equal(ladyCalvaur.remove.quantity, 2, "de 3 copias conserva 1 como finisher");
  assert.ok(ladyCalvaur.add.quantity <= 2 && ladyCalvaur.add.card.cost !== null && ladyCalvaur.add.card.cost <= 2);
  assert.match(ladyCalvaur.reason, /Lady Calvaur/);

  for (const swap of curveSwaps) {
    assert.ok(swap.remove.card.cost !== null && swap.remove.card.cost >= 5, "sale una carta cara");
    assert.ok(swap.add.card.cost !== null && swap.add.card.cost <= 2, "entra una carta barata");
    assert.ok(swap.add.card.typeSlug === "aliado" || swap.add.card.typeSlug === "talisman");
    const avgCost = swap.impacts.find((impact) => impact.key === "avg_cost");
    if (avgCost) assert.ok(avgCost.after < avgCost.before, "el cambio abarata la curva");
  }
  assert.ok(
    curveSwaps.some((swap) =>
      swap.impacts.some((impact) => impact.key === "avg_cost" && impact.delta < 0),
    ),
    "algún cambio reduce el coste medio",
  );
  assert.ok(
    curveSwaps.some((swap) =>
      swap.impacts.some((impact) => impact.key === "high_risk_cards" && impact.delta < 0),
    ),
    "algún cambio reduce las cartas de alto riesgo",
  );
});

test("calcula impactos reales con compareDecksAnalytics: sin NaN, con delta != 0 y como máximo 4", () => {
  for (const file of ["deck-nuevo-draco.json", "deck-mazo-actual.json"]) {
    const fixture = loadFixture(file);
    const result = optimizeDeck({
      entries: fixture.cards,
      format: fixture.format,
      candidates: catalogForFixtures(),
      maxSwaps: 12,
    });

    assert.ok(result.swaps.length > 0);
    assertSwapsAreConsistent(result.swaps, 12);

    // Cada impacto coincide con la comparación real entre el mazo original y el mazo mutado.
    for (const swap of result.swaps) {
      const mutated = applySwaps(fixture.cards, [swap]);
      const comparison = compareDecksAnalytics({
        a: { entries: fixture.cards, format: fixture.format },
        b: { entries: mutated, format: fixture.format },
        includeSimulation: false,
      });
      assert.equal(comparison.a.simulation, null);
      assert.equal(comparison.b.simulation, null);
      for (const impact of swap.impacts) {
        const delta = comparison.deltas.find((d) => d.key === impact.key);
        if (!delta) {
          // Las únicas métricas ajenas a la comparación son conteos reales de la intención del cambio.
          assert.ok(INTENT_IMPACT_KEYS.includes(impact.key), `${swap.id}:${impact.key} proviene de la comparación`);
          continue;
        }
        assert.equal(impact.before, delta.a, `${swap.id}:${impact.key}`);
        assert.equal(impact.after, delta.b, `${swap.id}:${impact.key}`);
        assert.equal(impact.delta, delta.delta, `${swap.id}:${impact.key}`);
        assert.equal(impact.betterWhen, delta.betterWhen);
        assert.equal(impact.unit, delta.unit);
      }
      assert.ok(swap.impacts.length > 0, `${swap.id}: un cambio tiene al menos un impacto real`);
    }

    // El primer cambio es siempre el de mayor prioridad: en ambos fixtures, el Oro muerto.
    const firstSwap = result.swaps[0]!;
    assert.equal(firstSwap.priority, "alta");
    assert.equal(firstSwap.remove.card.name, "Herrero");
  }
});

test("respeta maxSwaps, ordena por prioridad y no repite cartas salientes ni entrantes", () => {
  const fixture = loadFixture("deck-mazo-actual.json");
  const candidates = catalogForFixtures();

  const full = optimizeDeck({ entries: fixture.cards, format: fixture.format, candidates, maxSwaps: 20 });
  assertSwapsAreConsistent(full.swaps, 20);
  assert.ok(full.swaps.length > 3);
  assert.equal(full.swaps.filter((swap) => swap.priority === "alta").length, 1);
  assert.ok(full.swaps.some((swap) => swap.priority === "media"));
  assert.ok(full.swaps.some((swap) => swap.priority === "baja" && swap.category === "sinergia"));

  const limited = optimizeDeck({ entries: fixture.cards, format: fixture.format, candidates, maxSwaps: 3 });
  assert.equal(limited.swaps.length, 3);
  assert.deepEqual(limited.swaps, full.swaps.slice(0, 3), "los primeros cambios son los más prioritarios");

  const none = optimizeDeck({ entries: fixture.cards, format: fixture.format, candidates, maxSwaps: 0 });
  assert.deepEqual(none.swaps, []);
  assert.equal(none.autocomplete, null);
});

// ---------------------------------------------------------------------------
// Base de Oros e interacción (mazo sintético)
// ---------------------------------------------------------------------------

test("un mazo equilibrado no genera cambios de alta ni media prioridad", () => {
  const deck = buildBalancedDeck();
  assert.equal(totalCards(deck), 50);
  assert.equal(validatePrimerBloqueDeck(deck, "racial-edicion").isValid, true);

  const result = optimizeDeck({ entries: deck, format: "racial-edicion", candidates: deck.map((e) => e.card) });

  assert.deepEqual(result.swaps, []);
  assert.equal(result.autocomplete, null);
});

test("corrige el déficit de Oros (< 14) con cambios de prioridad alta sin tocar el removal", () => {
  const deck = buildBalancedDeck()
    .filter((e) => e.card.name !== "Oro Basico Sintetico")
    .concat([
      entry(makeBasicGold("Oro Basico Sintetico"), 9),
      entry(makeDragonAlly("Dragon Extra Uno", { cost: 3, damage: 3 }), 3),
      entry(makeDragonAlly("Dragon Extra Dos", { cost: 3, damage: 3 }), 2),
    ]);
  assert.equal(totalCards(deck), 50);
  assert.equal(countByType(deck, "oro"), 10);

  const result = optimizeDeck({
    entries: deck,
    format: "racial-edicion",
    candidates: syntheticCatalog(deck),
    maxSwaps: 2,
  });

  // Un cambio retira como máximo las copias de una carta (3 en TAR) y no repite la carta entrante.
  assert.equal(result.swaps.length, 1);
  const swap = result.swaps[0]!;
  assert.equal(swap.priority, "alta");
  assert.equal(swap.category, "economia");
  assert.equal(swap.add.card.typeSlug, "oro");
  assert.equal(swap.add.card.isOroInicial, false);
  assert.equal(swap.remove.card.typeSlug !== "oro", true);
  assert.equal(isRemovalText(swap.remove.card.ability), false, "no retira removal para hacer sitio");
  assert.equal(swap.remove.quantity, 3);
  assert.equal(swap.add.quantity, 3);
  assert.equal(swap.title, "Ampliar la base de Oros: 10 → 13");
  assert.match(swap.reason, /aún 1 por debajo del mínimo de 14/);
  assert.equal(swap.impacts.find((impact) => impact.key === "total_golds")?.delta, 3);

  const after = applySwaps(deck, result.swaps);
  assert.equal(totalCards(after), 50);
  assert.equal(countByType(after, "oro"), 13);
  assert.ok(countByType(after, "aliado") >= MIN_ALLIES_RACIAL_EDICION, "no baja del mínimo de Aliados");
  assertSwapsAreConsistent(result.swaps, 2);
});

test("corrige el exceso de Oros (> 17) retirando Oros sobrantes, nunca el Oro Inicial", () => {
  const deck = buildBalancedDeck()
    .filter((e) => !["Talisman Bufo", "Arma de Apoyo"].includes(e.card.name))
    .concat([entry(makeBasicGold("Oro Basico Sintetico"), 4)]);
  assert.equal(totalCards(deck), 50);
  assert.equal(countByType(deck, "oro"), 19);

  const result = optimizeDeck({
    entries: deck,
    format: "racial-edicion",
    candidates: syntheticCatalog(deck),
    maxSwaps: 6,
  });

  const excess = result.swaps.filter((swap) => swap.category === "economia");
  assert.equal(excess.length, 1);
  assert.equal(excess[0]!.priority, "alta");
  assert.equal(excess[0]!.remove.card.typeSlug, "oro");
  assert.equal(excess[0]!.remove.card.isOroInicial, false);
  assert.equal(excess[0]!.remove.quantity, 2, "retira exactamente el exceso");
  assert.equal(excess[0]!.add.card.typeSlug !== "oro", true);
  assert.equal(excess[0]!.add.quantity, 2);
  assert.equal(excess[0]!.impacts.find((impact) => impact.key === "total_golds")?.delta, -2);

  const after = applySwaps(deck, result.swaps);
  assert.equal(totalCards(after), 50);
  assert.equal(countByType(after, "oro"), 17);
  assert.equal(after.find((e) => e.card.isOroInicial)?.quantity, 1);
});

test("propone interacción (prioridad media) cuando falta removal (< 6) o anulación (< 2)", () => {
  const deck = buildBalancedDeck()
    .filter((e) => !/Talisman (Destructor|Desterrador|Barajador)/.test(e.card.name))
    .concat([
      entry(makeFillerSupport("Talisman Relleno Uno"), 3),
      entry(makeFillerSupport("Talisman Relleno Dos"), 2),
      entry(makeWeapon("Arma de Apoyo Dos", { cost: 2, ability: "El portador gana 1 a la fuerza." }), 3),
    ]);
  assert.equal(totalCards(deck), 50);
  assert.equal(countByType(deck, "aliado"), 18);

  const result = optimizeDeck({
    entries: deck,
    format: "racial-edicion",
    candidates: syntheticCatalog(deck),
    maxSwaps: 6,
  });
  const removalSwaps = result.swaps.filter((swap) => swap.category === "interaccion");
  assert.ok(removalSwaps.length >= 2);
  assert.ok(removalSwaps.every((swap) => swap.priority === "media"));
  assert.ok(removalSwaps.every((swap) => swap.add.card.typeSlug === "talisman"));
  assert.ok(
    removalSwaps.some((swap) =>
      swap.impacts.some((impact) => impact.key === "total_removal" && impact.delta > 0),
    ),
  );

  const after = applySwaps(deck, result.swaps);
  assert.equal(totalCards(after), 50);
  assert.ok(countByType(after, "aliado") >= MIN_ALLIES_RACIAL_EDICION);
  const removalAfter = after
    .filter((e) => isRemovalText(e.card.ability))
    .reduce((sum, e) => sum + e.quantity, 0);
  assert.ok(removalAfter >= 6, `removal real tras los cambios: ${removalAfter}`);

  const noNegate = buildBalancedDeck()
    .filter((e) => e.card.name !== "Talisman Anulador")
    .concat([entry(makeFillerSupport("Talisman Relleno Dos"), 2)]);
  const negateResult = optimizeDeck({
    entries: noNegate,
    format: "racial-edicion",
    candidates: syntheticCatalog(noNegate),
    maxSwaps: 6,
  });
  const negateSwap = negateResult.swaps.find((swap) => swap.category === "interaccion");
  assert.ok(negateSwap);
  assert.equal(negateSwap.priority, "media");
  assert.equal(negateSwap.add.card.name, "Talisman Anulador");
  assert.equal(negateSwap.impacts.find((impact) => impact.key === "negate_copies")?.delta, 2);
  assert.equal(totalCards(applySwaps(noNegate, negateResult.swaps)), 50);
});

test("las mejoras de sinergia son de prioridad baja y solo entran si ganan sinergias reales", () => {
  const fixture = loadFixture("deck-nuevo-draco.json");
  const result = optimizeDeck({
    entries: fixture.cards,
    format: fixture.format,
    candidates: catalogForFixtures(),
    maxSwaps: 12,
  });

  const synergySwaps = result.swaps.filter((swap) => swap.category === "sinergia");
  assert.ok(synergySwaps.length >= 1);
  for (const swap of synergySwaps) {
    assert.equal(swap.priority, "baja");
    assert.equal(swap.add.card.typeSlug !== "oro", true, "la base de Oros se ajusta con cambios propios");
    const partners = swap.impacts.find((impact) => impact.key === "synergy_partners");
    assert.ok(partners, "cuantifica las sinergias ganadas");
    assert.ok(partners.delta > 0);
    assert.equal(partners.betterWhen, "higher");
  }
  assert.equal(result.swaps.filter((swap) => swap.priority === "baja").length, synergySwaps.length);
});

// ---------------------------------------------------------------------------
// Autocompletado
// ---------------------------------------------------------------------------

interface AutocompleteScenario {
  deck: DeckCardEntry[];
  pool: CardDTO[];
}

/**
 * Mazo incompleto legal de 21 cartas (raza Dragón, Espada Sagrada): 4 Oros (1 inicial), 12 Aliados,
 * 2 removal, 3 soporte. Faltan 29 cartas para llegar a 50.
 */
function buildAutocompleteScenario(): AutocompleteScenario {
  const deck = [
    entry(makeBasicGold("Oro Inicial de Prueba", { isOroInicial: true }), 1),
    entry(makeDragonAlly("Dragon Dos A", { cost: 2, damage: 3 }), 3),
    entry(makeDragonAlly("Dragon Tres A", { cost: 3, damage: 3 }), 3),
    entry(makeDragonAlly("Dragon Cuatro A", { cost: 4, damage: 4 }), 3),
    entry(makeDragonAlly("Dragon Dos B", { cost: 2, damage: 2 }), 3),
    entry(
      makeTalisman("Removal de Prueba", { ability: "Destruye un Aliado oponente de fuerza 2 o menor." }),
      2,
    ),
    entry(makeTalisman("Soporte de Prueba", { ability: "Roba una carta." }), 3),
    entry(
      makeCard({
        name: "Oro con Robo",
        typeId: 5,
        typeSlug: "oro",
        typeName: "Oro",
        ...NO_RACE,
        cost: null,
        damage: null,
        ability: "Cuando entra en juego, roba una carta.",
      }),
      3,
    ),
  ];
  const pool: CardDTO[] = [
    makeBasicGold("Oro Basico de Prueba"),
    makeDragonAlly("Dragon Uno", { cost: 1, damage: 2 }),
    makeDragonAlly("Dragon Dos", { cost: 2, damage: 3 }),
    makeDragonAlly("Dragon Tres", { cost: 3, damage: 4 }),
    makeDragonAlly("Dragon Unico", { isUnique: true, maxCopies: 1, keywordsMask: 1, damage: 5 }),
    makeDragonAlly("Dragon Limitado", { banStatus: "limited-2", maxCopies: 2, damage: 4 }),
    makeKnightAlly("Caballero Intruso", { cost: 2, damage: 9 }),
    makeTalisman("Soporte Helenico", {
      editionId: 20,
      editionSlug: "helenica",
      editionTitle: "Helénica",
      ability: "Los Aliados oponentes pierden 1 a la fuerza.",
    }),
    makeTalisman("Talisman Prohibido", {
      banStatus: "banned",
      maxCopies: 0,
      ability: "Anula un Talismán oponente.",
    }),
    makeTalisman("Anulador de Prueba", { ability: "En cualquier momento, anula un Talismán oponente." }),
    makeTalisman("Destruccion de Prueba", { cost: 2, ability: "Destruye un Aliado oponente." }),
    makeWeapon("Arma de Prueba", { cost: 2, ability: "El portador gana 2 a la fuerza." }),
  ];
  return { deck, pool };
}

test("autocompleta exactamente a 50 cartas respetando maxCopies, banlist, raza y edición en racial-edicion", () => {
  const { deck, pool } = buildAutocompleteScenario();
  assert.equal(totalCards(deck), 21);
  const copyIssues = validatePrimerBloqueDeck(deck, "racial-edicion").issues.filter(
    (issue) => issue.code === "BANNED_CARD" || issue.code === "COPY_LIMIT_EXCEEDED",
  );
  assert.deepEqual(copyIssues, [], "el mazo de partida respeta los límites de copias");

  const result = optimizeDeck({
    entries: deck,
    format: "racial-edicion",
    candidates: [...pool, ...deck.map((e) => e.card)],
    maxSwaps: 0,
  });

  const plan = result.autocomplete;
  assert.ok(plan, "un mazo incompleto siempre tiene plan de autocompletado");
  assert.equal(result.deckCardCount, 21);
  assert.equal(plan.missingCards, 29);
  assert.deepEqual(result.swaps, []);
  assert.equal(
    plan.additions.reduce((sum, addition) => sum + addition.quantity, 0),
    29,
    "propone exactamente las cartas que faltan",
  );

  for (const addition of plan.additions) {
    assert.ok(Number.isInteger(addition.quantity) && addition.quantity > 0);
    assert.ok(["oro", "aliado", "interaccion", "soporte"].includes(addition.role));
    assert.ok(addition.reason.length > 0);
    assert.equal(addition.card.banStatus !== "banned", true, "no propone cartas prohibidas");
    if (addition.card.typeSlug === "aliado") {
      assert.equal(addition.card.raceSlug, "dragon", "todos los Aliados son de la raza del mazo");
    } else if (!addition.card.isBasicGold) {
      assert.equal(addition.card.editionSlug, "espada-sagrada", "soporte de la edición de la raza");
    }
  }

  const completed = applyAdditions(deck, plan.additions);
  assert.equal(totalCards(completed), 50);

  const validation = validatePrimerBloqueDeck(completed, "racial-edicion");
  assert.equal(validation.isValid, true, JSON.stringify(validation.issues));
  assert.ok(validation.allyCount >= 18);
  assert.equal(countByType(completed, "oro"), 15, "Oros completados hacia 15");

  // respeta maxCopies de cada carta (por nombre, como el validador)
  const copiesByName = new Map<string, number>();
  const maxCopiesByName = new Map<string, number>();
  for (const e of completed) {
    copiesByName.set(e.card.normalizedName, (copiesByName.get(e.card.normalizedName) ?? 0) + e.quantity);
    maxCopiesByName.set(e.card.normalizedName, e.card.maxCopies);
  }
  for (const [name, copies] of copiesByName) {
    assert.ok(copies <= (maxCopiesByName.get(name) ?? 0), `${name}: ${copies} copias`);
  }
  assert.equal(copiesByName.get("dragon unico"), 1, "carta única: como máximo 1 copia");
  assert.equal(copiesByName.get("dragon limitado"), 2, "limitada a 2 copias en TAR");

  assert.ok(plan.projectedImpacts.length > 0);
  assertRealImpacts(plan.projectedImpacts);
  const goldImpact = plan.projectedImpacts.find((impact) => impact.key === "total_golds");
  assert.ok(goldImpact);
  assert.equal(goldImpact.before, 4);
  assert.equal(goldImpact.after, 15);
  assert.equal(goldImpact.delta, 11);
  assert.match(result.summary, /29 cartas propuestas/);
});

test("en racial-libre acepta soporte de otra edición pero mantiene una sola raza; en libre ignora la banlist", () => {
  const { deck, pool } = buildAutocompleteScenario();
  const candidates = [...pool, ...deck.map((e) => e.card)];

  const racialLibre = optimizeDeck({ entries: deck, format: "racial-libre", candidates, maxSwaps: 0 });
  const racialLibrePlan = racialLibre.autocomplete;
  assert.ok(racialLibrePlan);
  assert.equal(racialLibrePlan.missingCards, 29);
  const racialLibreCompleted = applyAdditions(deck, racialLibrePlan.additions);
  assert.equal(totalCards(racialLibreCompleted), 50);
  assert.equal(validatePrimerBloqueDeck(racialLibreCompleted, "racial-libre").isValid, true);
  assert.equal(
    racialLibreCompleted.some((e) => e.card.typeSlug === "aliado" && e.card.raceSlug !== "dragon"),
    false,
    "Racial Libre sigue exigiendo una sola raza",
  );
  assert.equal(racialLibreCompleted.some((e) => e.card.name === "Talisman Prohibido"), false);

  const libre = optimizeDeck({ entries: deck, format: "libre", candidates, maxSwaps: 0 });
  const librePlan = libre.autocomplete;
  assert.ok(librePlan);
  assert.equal(librePlan.missingCards, 29);
  const libreCompleted = applyAdditions(deck, librePlan.additions);
  assert.equal(totalCards(libreCompleted), 50);
  assert.equal(validatePrimerBloqueDeck(libreCompleted, "libre").isValid, true);
  assert.equal(
    libreCompleted.some((e) => e.card.name === "Caballero Intruso"),
    true,
    "en libre sí puede entrar un Aliado de otra raza",
  );
});

test("el autocompletado añade un Oro Inicial si falta y completa Oros hacia 15 y Aliados hacia 18", () => {
  const { deck, pool } = buildAutocompleteScenario();
  const withoutOroInicial = deck.filter((e) => !e.card.isOroInicial);
  assert.equal(totalCards(withoutOroInicial), 20);

  const result = optimizeDeck({
    entries: withoutOroInicial,
    format: "racial-edicion",
    candidates: [...pool, ...deck.map((e) => e.card)],
    maxSwaps: 0,
  });
  const plan = result.autocomplete;
  assert.ok(plan);
  assert.equal(plan.missingCards, 30);

  const oroInicial = plan.additions.find((addition) => addition.card.isOroInicial);
  assert.ok(oroInicial, "propone el Oro Inicial que falta");
  assert.equal(oroInicial.quantity, 1);
  assert.equal(oroInicial.role, "oro");

  const completed = applyAdditions(withoutOroInicial, plan.additions);
  assert.equal(totalCards(completed), 50);
  assert.equal(countByType(completed, "oro"), 15, "15 Oros en total, incluyendo el Oro Inicial");
  assert.equal(completed.filter((e) => e.card.isOroInicial).reduce((sum, e) => sum + e.quantity, 0), 1);
  assert.ok(countByType(completed, "aliado") >= 18);
  assert.equal(validatePrimerBloqueDeck(completed, "racial-edicion").isValid, true);
});

test("autocomplete es null con 50 cartas o más, o con el mazo vacío; sin catálogo no inventa cartas", () => {
  const { deck, pool } = buildAutocompleteScenario();

  const empty = optimizeDeck({ entries: [], format: "racial-edicion", candidates: pool });
  assert.equal(empty.deckCardCount, 0);
  assert.equal(empty.detectedRaceSlug, null);
  assert.equal(empty.detectedEditionSlug, null);
  assert.deepEqual(empty.swaps, []);
  assert.equal(empty.autocomplete, null);
  assert.equal(typeof empty.summary, "string");

  const incomplete = optimizeDeck({ entries: deck, format: "racial-edicion", candidates: pool, maxSwaps: 0 });
  assert.equal(incomplete.deckCardCount, 21);
  assert.deepEqual(incomplete.swaps, []);
  assert.ok(incomplete.autocomplete);

  const full = optimizeDeck({
    entries: buildBalancedDeck(),
    format: "racial-edicion",
    candidates: pool,
    maxSwaps: 0,
  });
  assert.equal(full.deckCardCount, 50);
  assert.equal(full.autocomplete, null);

  const oversized = optimizeDeck({
    entries: [...buildBalancedDeck(), entry(makeDragonAlly("Dragon Extra"), 3)],
    format: "racial-edicion",
    candidates: pool,
    maxSwaps: 0,
  });
  assert.equal(oversized.deckCardCount, 53);
  assert.equal(oversized.autocomplete, null);

  const noCatalog = optimizeDeck({ entries: deck, format: "racial-edicion", candidates: [] });
  const plan = noCatalog.autocomplete;
  assert.ok(plan);
  assert.equal(plan.missingCards, 29);
  assert.deepEqual(plan.additions, []);
  assert.deepEqual(plan.projectedImpacts, []);
  assert.match(noCatalog.summary, /solo 0 de 29 cartas/);
});
