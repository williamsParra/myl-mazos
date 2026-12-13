import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildCombatReport } from "../src/domain/analytics/combat.js";
import { compareDecks } from "../src/domain/analytics/compare.js";
import { buildCompositionReport } from "../src/domain/analytics/composition.js";
import { buildDiagnosticsAndBalance } from "../src/domain/analytics/diagnostics.js";
import { buildEconomyReport } from "../src/domain/analytics/economy.js";
import {
  DEFAULT_ANALYTICS_OPTIONS,
  type DeckAnalyticsReport,
} from "../src/domain/analytics/types.js";
import type { DeckCardEntry } from "../src/types/domain.js";

const FIXTURES_DIR = path.resolve(import.meta.dirname, "fixtures");

interface DeckFixture {
  name: string;
  format: "racial-edicion" | "racial-libre" | "libre";
  cards: DeckCardEntry[];
}

function loadFixture(file: string): DeckFixture {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, file), "utf8")) as DeckFixture;
}

function buildPartialReport(fixture: DeckFixture): DeckAnalyticsReport {
  const options = DEFAULT_ANALYTICS_OPTIONS;
  const composition = buildCompositionReport(fixture.cards, options);
  const economy = buildEconomyReport(fixture.cards, options);
  const combat = buildCombatReport(fixture.cards, options, economy);
  const { diagnostics, balance } = buildDiagnosticsAndBalance({
    entries: fixture.cards,
    composition,
    economy,
    combat,
    simulation: null,
  });

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    options,
    deck: {
      name: fixture.name,
      format: fixture.format,
      totalCards: composition.totalCards,
      isComplete: composition.totalCards === 50,
      primaryRace: "Dragón",
      editions: ["Espada Sagrada"],
    },
    composition,
    economy,
    combat,
    simulation: null,
    diagnostics,
    balance,
  };
}

test("combat report: Nuevo draco y Mazo actual tienen métricas coherentes sin NaN", () => {
  const nuevoDraco = loadFixture("deck-nuevo-draco.json");
  const mazoActual = loadFixture("deck-mazo-actual.json");

  const eco1 = buildEconomyReport(nuevoDraco.cards, DEFAULT_ANALYTICS_OPTIONS);
  const com1 = buildCombatReport(nuevoDraco.cards, DEFAULT_ANALYTICS_OPTIONS, eco1);
  assert.equal(com1.allyCopies, 20);
  assert.ok(com1.averageStrength > 2.5 && com1.averageStrength < 5);
  assert.ok(com1.strengthPerGold > 0.8);
  assert.equal(com1.pPlayableAllyByTurn.length, DEFAULT_ANALYTICS_OPTIONS.maxTurns);
  assert.ok(com1.hasteAllies.copies >= 10);

  const eco2 = buildEconomyReport(mazoActual.cards, DEFAULT_ANALYTICS_OPTIONS);
  const com2 = buildCombatReport(mazoActual.cards, DEFAULT_ANALYTICS_OPTIONS, eco2);
  assert.equal(com2.allyCopies, 26);
  assert.ok(com2.averageStrength > com1.averageStrength);
});

test("diagnostics & balance detectan Herrero muerto, Lady Calvaur en alto riesgo y Kilgharrah redundante", () => {
  const mazoActual = loadFixture("deck-mazo-actual.json");
  const report = buildPartialReport(mazoActual);

  const ids = new Set(report.diagnostics.map((d) => d.id));
  assert.ok(ids.has("dead-ability-golds"), "Debe advertir sobre Herrero sin armas");
  assert.ok(ids.has("high-risk-curve-cards"), "Debe advertir sobre Lady Calvaur coste 7");
  assert.ok(ids.has("redundant-only-one-in-play"), "Debe advertir sobre 2x Kilgharrah");
  assert.equal(
    report.balance.passed + report.balance.warned + report.balance.failed,
    report.balance.items.length,
  );
  assert.ok(report.balance.items.length >= 8);
});

test("compareDecks muestra diferencias exactas entre Nuevo draco y Mazo actual", () => {
  const d1 = loadFixture("deck-nuevo-draco.json");
  const d2 = loadFixture("deck-mazo-actual.json");
  const r1 = buildPartialReport(d1);
  const r2 = buildPartialReport(d2);

  const cmp = compareDecks(r1, r2, d1.cards, d2.cards);
  assert.ok(cmp.cardDiff.onlyInA.some((c) => c.name === "Draco Pútrido"));
  assert.ok(cmp.cardDiff.onlyInB.some((c) => c.name === "Kilgharrah"));
  assert.ok(cmp.cardDiff.quantityChanged.some((c) => c.card.name === "Herrero"));

  const allyDelta = cmp.deltas.find((d) => d.key === "ally_copies");
  assert.ok(allyDelta);
  assert.equal(allyDelta.a, 20);
  assert.equal(allyDelta.b, 26);
  assert.equal(allyDelta.delta, 6);
});
