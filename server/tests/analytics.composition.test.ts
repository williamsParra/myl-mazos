import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildCompositionReport } from "../src/domain/analytics/composition.js";
import { DEFAULT_ANALYTICS_OPTIONS } from "../src/domain/analytics/types.js";
import type { DeckCardEntry } from "../src/types/domain.js";

const FIXTURES_DIR = path.resolve(import.meta.dirname, "fixtures");

interface DeckFixture {
  name: string;
  format: string;
  cards: DeckCardEntry[];
}

function loadFixture(file: string): DeckFixture {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, file), "utf8")) as DeckFixture;
}

test("Nuevo draco: tipos, oros muertos (Herrero), destrucción y anulación", () => {
  const deck = loadFixture("deck-nuevo-draco.json");
  const report = buildCompositionReport(deck.cards, DEFAULT_ANALYTICS_OPTIONS);

  assert.equal(report.totalCards, 50);
  assert.equal(report.libraryCards, 49);

  const byKey = new Map(report.byType.map((t) => [t.key, t.copies]));
  assert.equal(byKey.get("aliado"), 20);
  assert.equal(byKey.get("oro"), 16);
  assert.equal(byKey.get("talisman"), 14);
  assert.equal(byKey.get("arma"), 0);
  assert.equal(byKey.get("totem"), 0);

  assert.equal(report.gold.total, 16);
  assert.equal(report.gold.oroInicial, 1);
  assert.ok(
    report.gold.deadAbilityGolds.some((c) => c.name === "Herrero"),
    "Herrero debe detectarse como oro con habilidad muerta al no haber armas",
  );

  const destroyNames = new Set(report.interaction.destroy_opponent.cards.map((c) => c.name));
  assert.ok(destroyNames.has("Flecha Acida"));
  assert.ok(destroyNames.has("Justa"));
  assert.ok(destroyNames.has("Bola de Fuego"));
  assert.equal(report.interaction.destroy_opponent.copies, 6);

  assert.equal(report.interaction.negate_talisman.copies, 1);
  assert.equal(report.interaction.negate_talisman.cards[0]?.name, "Fe sin Limite");

  assert.ok(report.totalRemovalCopies >= 10);
  assert.ok(Number.isFinite(report.interactionPer10Cards) && report.interactionPer10Cards > 0);
  assert.ok(report.responseShare > 0 && report.responseShare <= 1);
});

test("Mazo actual: board_wipe incluye Ma Arrat An-Numan y Dragon Nival, sin NaN", () => {
  const deck = loadFixture("deck-mazo-actual.json");
  const report = buildCompositionReport(deck.cards, DEFAULT_ANALYTICS_OPTIONS);

  assert.equal(report.totalCards, 50);
  assert.equal(report.libraryCards, 49);

  const wipeNames = new Set(report.interaction.board_wipe.cards.map((c) => c.name));
  assert.ok(wipeNames.has("Ma Arrat An-Numan"));
  assert.ok(wipeNames.has("Dragon Nival"));
  assert.equal(report.interaction.board_wipe.copies, 2);

  assert.ok(report.gold.deadAbilityGolds.some((c) => c.name === "Herrero"));
  assert.equal(report.unclassified.length, 0);
});

test("mazo vacío devuelve ceros sin NaN", () => {
  const report = buildCompositionReport([], DEFAULT_ANALYTICS_OPTIONS);
  assert.equal(report.totalCards, 0);
  assert.equal(report.libraryCards, 0);
  assert.equal(report.totalRemovalCopies, 0);
  assert.equal(report.interactionPer10Cards, 0);
  assert.equal(report.responseShare, 0);
});
