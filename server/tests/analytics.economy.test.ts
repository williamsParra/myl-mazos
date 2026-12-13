import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildEconomyReport } from "../src/domain/analytics/economy.js";
import { round } from "../src/domain/analytics/cardPredicates.js";
import { hypergeomAtLeast } from "../src/domain/analytics/probability.js";
import { DEFAULT_ANALYTICS_OPTIONS } from "../src/domain/analytics/types.js";
import type { CardDTO, DeckCardEntry } from "../src/types/domain.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadFixture(name: string): DeckCardEntry[] {
  const raw = fs.readFileSync(path.join(__dirname, "fixtures", name), "utf8");
  return (JSON.parse(raw) as { cards: DeckCardEntry[] }).cards;
}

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
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    rarityId: 4,
    raritySlug: "real",
    rarityName: "Real",
    cost: 3,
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
    imageUrl: "https://example.com/card.png",
    ...overrides,
  };
  return base;
}

/** Mazo sintético: 1 Oro Inicial + 15 Oros + 34 Aliados (N=49, G=15, I=1). */
function buildN49G15(): DeckCardEntry[] {
  const oroInicial = makeCard({
    id: 1,
    name: "Oro Inicial Azul",
    typeId: 5,
    typeSlug: "oro",
    typeName: "Oro",
    cost: null,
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
    cost: null,
    isBasicGold: true,
  });
  const aliado = makeCard({ id: 3, name: "Aliado", cost: 3 });
  return [
    { card: oroInicial, quantity: 1 },
    { card: oro, quantity: 15 },
    { card: aliado, quantity: 34 },
  ];
}

test("la distribución de oros en la mano inicial suma 1", () => {
  const report = buildEconomyReport(buildN49G15(), DEFAULT_ANALYTICS_OPTIONS);
  const total = report.openingHand.distribution.reduce((acc, d) => acc + d.probability, 0);
  assert.ok(Math.abs(total - 1) < 0.001, `suma = ${total}`);
});

test("con N=49 G=15 handSize=8, P(>=2 oros) ≈ 0.7810", () => {
  const report = buildEconomyReport(buildN49G15(), DEFAULT_ANALYTICS_OPTIONS);
  const pAtLeast2 = report.openingHand.distribution
    .filter((d) => d.gold >= 2)
    .reduce((acc, d) => acc + d.probability, 0);
  assert.ok(Math.abs(pAtLeast2 - 0.781) < 0.001, `P(>=2) = ${pAtLeast2}`);
});

test("goldByTurn turno 1 con I=1: P(>=1)=1 y P(>=2)=P(mano tiene >=1 oro)", () => {
  const report = buildEconomyReport(buildN49G15(), DEFAULT_ANALYTICS_OPTIONS);
  const row1 = report.goldByTurn.find((r) => r.turn === 1)!;
  const p1 = row1.pAtLeastGold.find((g) => g.gold === 1)!.probability;
  const p2 = row1.pAtLeastGold.find((g) => g.gold === 2)!.probability;
  assert.equal(p1, 1);
  const expectedP2 = round(hypergeomAtLeast(49, 15, 8, 1), 4);
  assert.ok(Math.abs(p2 - expectedP2) < 1e-9, `p2=${p2}, esperado=${expectedP2}`);
});

test("expectedGoldInPlay es monótono creciente", () => {
  const report = buildEconomyReport(buildN49G15(), DEFAULT_ANALYTICS_OPTIONS);
  for (let i = 1; i < report.goldByTurn.length; i++) {
    assert.ok(
      report.goldByTurn[i]!.expectedGoldInPlay >= report.goldByTurn[i - 1]!.expectedGoldInPlay,
    );
  }
});

test("expectedGoldInPlay nunca supera maxGoldIfPerfect", () => {
  const report = buildEconomyReport(buildN49G15(), DEFAULT_ANALYTICS_OPTIONS);
  for (const row of report.goldByTurn) {
    assert.ok(row.expectedGoldInPlay <= row.maxGoldIfPerfect + 1e-9);
  }
});

test("ambos fixtures generan reporte sin NaN", () => {
  for (const name of ["deck-nuevo-draco.json", "deck-mazo-actual.json"]) {
    const report = buildEconomyReport(loadFixture(name), DEFAULT_ANALYTICS_OPTIONS);
    const numbers: number[] = [
      report.goldCopiesInLibrary,
      report.goldRatio,
      report.averageCostNonGold,
      report.medianCostNonGold,
      report.totalCostNonGold,
      report.openingHand.pScrew,
      report.openingHand.pIdeal,
      report.openingHand.pFlood,
      ...report.openingHand.distribution.map((d) => d.probability),
      ...report.goldByTurn.flatMap((r) => [
        r.expectedGoldInPlay,
        ...r.pAtLeastGold.map((g) => g.probability),
      ]),
      ...report.onCurve.flatMap((r) => [r.pOnCurve, r.pOnCurvePlus2, r.pCastOnCurveWithCard]),
    ];
    for (const n of numbers) {
      assert.ok(Number.isFinite(n), `${name}: valor no finito detectado`);
    }
  }
});

test("onCurve de Lady Calvaur (coste 7) tiene pOnCurve < 0.2 en ambos mazos", () => {
  for (const name of ["deck-nuevo-draco.json", "deck-mazo-actual.json"]) {
    const report = buildEconomyReport(loadFixture(name), DEFAULT_ANALYTICS_OPTIONS);
    const row = report.onCurve.find((r) => r.card.name === "Lady Calvaur");
    assert.ok(row !== undefined, `${name}: Lady Calvaur no está en onCurve`);
    assert.ok(row!.pOnCurve < 0.2, `${name}: pOnCurve = ${row!.pOnCurve}`);
  }
});

test("el DP coincide con Monte Carlo (20000 partidas) para P(oro>=4 en turno 4)", () => {
  const entries = loadFixture("deck-nuevo-draco.json");
  const report = buildEconomyReport(entries, DEFAULT_ANALYTICS_OPTIONS);
  const row4 = report.goldByTurn.find((r) => r.turn === 4)!;
  const dpP = row4.pAtLeastGold.find((g) => g.gold === 4)!.probability;

  // Construcción del mazo barajado (oro vs no-oro).
  const library = entries.filter((e) => !e.card.isOroInicial);
  const deck: Array<"gold" | "other"> = [];
  for (const e of library) {
    const kind: "gold" | "other" = e.card.typeSlug === "oro" ? "gold" : "other";
    for (let i = 0; i < e.quantity; i++) deck.push(kind);
  }
  const I = entries.reduce((acc, e) => acc + (e.card.isOroInicial ? e.quantity : 0), 0);

  const GAMES = 20000;
  const handSize = DEFAULT_ANALYTICS_OPTIONS.handSize;
  const onThePlay = DEFAULT_ANALYTICS_OPTIONS.onThePlay;

  let seed = 1337;
  const rng = () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  let hits = 0;
  for (let game = 0; game < GAMES; game++) {
    const arr = deck.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i]!;
      arr[i] = arr[j]!;
      arr[j] = tmp;
    }

    let idx = 0;
    let handGold = 0;
    for (let i = 0; i < handSize && idx < arr.length; i++) {
      if (arr[idx++] === "gold") handGold++;
    }

    let played = 0;
    for (let t = 1; t <= 4; t++) {
      if (handGold > played) played++;
      if (t === 4) break;
      if (!(t === 1 && onThePlay)) {
        if (idx < arr.length && arr[idx++] === "gold") handGold++;
      }
    }
    if (I + played >= 4) hits++;
  }

  const mcP = hits / GAMES;
  assert.ok(Math.abs(dpP - mcP) < 0.02, `DP = ${dpP}, MonteCarlo = ${mcP}`);
});

test("highRiskCards contiene cartas con pOnCurvePlus2 < 0.5 y es consistente con onCurve", () => {
  const report = buildEconomyReport(loadFixture("deck-nuevo-draco.json"), DEFAULT_ANALYTICS_OPTIONS);
  const riskyNames = new Set(report.highRiskCards.map((c) => c.name));
  for (const row of report.onCurve) {
    const isRisky = row.pOnCurvePlus2 < 0.5;
    assert.equal(riskyNames.has(row.card.name), isRisky);
  }
});
