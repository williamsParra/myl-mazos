import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import test from "node:test";

import {
  createRng,
  deriveSimTraits,
  simulateGoldfish,
} from "../src/domain/analytics/simulator.js";
import { DEFAULT_ANALYTICS_OPTIONS } from "../src/domain/analytics/types.js";
import type { AnalyticsOptions, SimulationReport } from "../src/domain/analytics/types.js";
import type { CardDTO, DeckCardEntry } from "../src/types/domain.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeCard(overrides: Partial<CardDTO> & { id: number; name: string }): CardDTO {
  return {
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
    cost: 0,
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
    sourceTag: "test",
    printings: ["Espada Sagrada"],
    maxCopies: 3,
    imageUrl: "",
    ...overrides,
  };
}

function makeOptions(overrides: Partial<AnalyticsOptions> = {}): AnalyticsOptions {
  return { ...DEFAULT_ANALYTICS_OPTIONS, ...overrides };
}

interface DeckFixture {
  name: string;
  format: string;
  cards: DeckCardEntry[];
}

function loadDeck(fileName: string): DeckFixture {
  const raw = readFileSync(new URL(`./fixtures/${fileName}`, import.meta.url), "utf8");
  return JSON.parse(raw) as DeckFixture;
}

function findCard(deck: DeckFixture, name: string): CardDTO {
  const found = deck.cards.find((e) => e.card.name === name);
  assert.ok(found, `No se encontró la carta "${name}" en ${deck.name}`);
  return found!.card;
}

function assertNoNaN(value: unknown, path = "$"): void {
  if (typeof value === "number") {
    assert.ok(Number.isFinite(value), `Valor no finito en ${path}: ${value}`);
    return;
  }
  if (value === null || value === undefined) return;
  if (Array.isArray(value)) {
    value.forEach((item, i) => assertNoNaN(item, `${path}[${i}]`));
    return;
  }
  if (typeof value === "object") {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      assertNoNaN(child, `${path}.${key}`);
    }
  }
}

// ---------------------------------------------------------------------------
// RNG determinista
// ---------------------------------------------------------------------------

test("createRng es determinista para una misma semilla", () => {
  const a = createRng(1337);
  const b = createRng(1337);
  const seqA = Array.from({ length: 100 }, () => a());
  const seqB = Array.from({ length: 100 }, () => b());
  assert.deepEqual(seqA, seqB);
});

// ---------------------------------------------------------------------------
// deriveSimTraits
// ---------------------------------------------------------------------------

test("deriveSimTraits infiere haste, imbloqueable, robo y autodestierro", () => {
  const nuevoDraco = loadDeck("deck-nuevo-draco.json");
  const mazoActual = loadDeck("deck-mazo-actual.json");

  // haste
  const dracoSangre = findCard(mazoActual, "Draco Sangre");
  assert.equal(deriveSimTraits(dracoSangre).haste, true);

  // imbloqueable (aliado que lo tiene de verdad)
  const ladyCalvaur = findCard(nuevoDraco, "Lady Calvaur");
  assert.equal(deriveSimTraits(ladyCalvaur).unblockable, true);

  // "para que un aliado sea imbloqueable" no cuenta como imbloqueable propio
  const tesoroDeMowa = findCard(nuevoDraco, "Tesoro de Mowa");
  assert.equal(deriveSimTraits(tesoroDeMowa).unblockable, false);

  // "elegir entre robar 2 cartas" → drawOnEnter 2
  const dragonNube = findCard(mazoActual, "Dragon Nube");
  assert.equal(deriveSimTraits(dragonNube).drawOnEnter, 2);

  // "Al final de este turno, destiérralo." → diesEndOfTurn
  const mulvan = findCard(nuevoDraco, "Mulvan, el Dragon");
  assert.equal(deriveSimTraits(mulvan).diesEndOfTurn, true);
});

// ---------------------------------------------------------------------------
// simulateGoldfish
// ---------------------------------------------------------------------------

test("simulateGoldfish es determinista: misma semilla → mismo reporte", () => {
  const deck = loadDeck("deck-nuevo-draco.json");
  const options = makeOptions({ simulations: 2000, seed: 42 });
  const a = simulateGoldfish(deck.cards, options);
  const b = simulateGoldfish(deck.cards, options);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test("semillas distintas producen resultados distintos pero cercanos", () => {
  const deck = loadDeck("deck-nuevo-draco.json");
  const a = simulateGoldfish(deck.cards, makeOptions({ simulations: 2000, seed: 1 }));
  const b = simulateGoldfish(deck.cards, makeOptions({ simulations: 2000, seed: 2 }));
  assert.notEqual(JSON.stringify(a), JSON.stringify(b));

  const lastA = a.cumulativeDamageByTurn.at(-1)!.stats.mean;
  const lastB = b.cumulativeDamageByTurn.at(-1)!.stats.mean;
  const relDiff = Math.abs(lastA - lastB) / Math.max(lastA, lastB, 1);
  assert.ok(relDiff < 0.15, `Diferencia relativa inesperada: ${relDiff}`);
});

test("mazo de 49 oros + oro inicial: daño 0 y goldFloodRate alto", () => {
  const oroInicial = makeCard({
    id: 1,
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
  const oro = makeCard({
    id: 2,
    name: "Oro",
    typeId: 5,
    typeSlug: "oro",
    typeName: "Oro",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: null,
    damage: null,
    isBasicGold: true,
    maxCopies: 50,
  });

  const report = simulateGoldfish(
    [
      { card: oroInicial, quantity: 1 },
      { card: oro, quantity: 49 },
    ],
    makeOptions({ simulations: 2000 }),
  );

  for (const row of report.cumulativeDamageByTurn) {
    assert.equal(row.stats.mean, 0, `Daño esperado 0 en el turno ${row.turn}`);
  }
  assert.equal(report.turnsToWin, null);
  assert.ok(report.goldFloodRate > 0.5, `goldFloodRate esperado alto, fue ${report.goldFloodRate}`);
});

test("mazo de solo aliados coste 0 fuerza 1 con haste: el daño crece cada turno", () => {
  const ally = makeCard({
    id: 3,
    name: "Draco Veloz",
    cost: 0,
    damage: 1,
    ability: "Puede atacar cuando entra en juego.",
  });

  const report = simulateGoldfish(
    [{ card: ally, quantity: 50 }],
    makeOptions({ simulations: 2000 }),
  );

  let prev = -1;
  for (const row of report.cumulativeDamageByTurn) {
    assert.ok(
      row.stats.mean > prev,
      `Daño acumulado debería crecer: turno ${row.turn} (${row.stats.mean}) ≤ ${prev}`,
    );
    prev = row.stats.mean;
  }
});

test("ambos fixtures simulan 5000 partidas sin NaN y en menos de 1500 ms", () => {
  const options = makeOptions({ simulations: 5000 });
  for (const fileName of ["deck-nuevo-draco.json", "deck-mazo-actual.json"]) {
    const deck = loadDeck(fileName);
    const start = performance.now();
    const report: SimulationReport = simulateGoldfish(deck.cards, options);
    const elapsed = performance.now() - start;

    assertNoNaN(report);
    assert.equal(report.games, 5000);
    assert.ok(
      elapsed < 1500,
      `${fileName}: 5000 partidas tardaron ${elapsed.toFixed(1)} ms (límite 1500 ms)`,
    );
  }
});
