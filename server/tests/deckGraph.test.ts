import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { SEMANTICS_SCHEMA_VERSION } from "../src/domain/cardSemanticsParser.js";
import { buildDeckSynergyGraph } from "../src/domain/deckGraph.js";
import type {
  CardDTO,
  CardSemantics,
  DeckCardEntry,
  DeckFormatMode,
} from "../src/types/domain.js";

interface DeckFixture {
  name: string;
  format: DeckFormatMode;
  cards: DeckCardEntry[];
}

const FIXTURES_DIR = path.resolve(import.meta.dirname, "fixtures");
const EMPTY_BAD_PAIRS = new Set<string>();

function loadFixture(file: string): DeckFixture {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, file), "utf8")) as DeckFixture;
}

function makeSemantics(overrides: Partial<CardSemantics> = {}): CardSemantics {
  return {
    schemaVersion: SEMANTICS_SCHEMA_VERSION,
    source: "deterministic",
    roles: [],
    triggers: [],
    activationCosts: [],
    keywords: [],
    zones: [],
    produces: [],
    consumes: [],
    referencedSubtypes: [],
    restrictions: {
      requiredRaces: [],
      requiredSubtypes: [],
      requiresCardTypes: [],
      requiredNameToken: null,
    },
    rampSpecs: [],
    sacrificeOutlets: [],
    leaveTriggerEvents: [],
    recursionSpecs: [],
    abilities: [],
    grantsUnblockable: false,
    summary: "Semántica sintética",
    ...overrides,
  };
}

function makeCard(overrides: Partial<CardDTO> & { id: number; name: string }): CardDTO {
  return {
    id: overrides.id,
    edid: `G-${overrides.id}`,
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
    cost: 3,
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
    sourceTag: "deck-graph-test",
    printings: [],
    maxCopies: 3,
    imageUrl: "",
    semantics: makeSemantics(),
    ...overrides,
  };
}

function makeSacrificeOutlet(id: number, name: string, targetRaces: string[] = []): CardDTO {
  return makeCard({
    id,
    name,
    typeId: 2,
    typeSlug: "talisman",
    typeName: "Talismán",
    raceId: 0,
    raceSlug: "noraza",
    raceName: "Sin Raza",
    cost: 1,
    damage: null,
    semantics: makeSemantics({
      roles: ["sacrifice_outlet"],
      produces: ["sac_ally_outlet"],
      consumes: ["leave_or_death_value"],
      sacrificeOutlets: [
        {
          action: "destroy",
          targetType: "aliado",
          targetRaces,
          fromGraveyard: false,
        },
      ],
    }),
  });
}

function makeLeaveAlly(id: number, name: string, raceSlug: string = "dragon"): CardDTO {
  return makeCard({
    id,
    name,
    raceSlug,
    semantics: makeSemantics({
      roles: ["leave_trigger"],
      produces: ["leave_or_death_value"],
      leaveTriggerEvents: ["destroy"],
    }),
  });
}

function entry(card: CardDTO, quantity: number = 1): DeckCardEntry {
  return { card, quantity };
}

test("clasifica el centro conectado como core y las cartas aisladas como flex", () => {
  const center = makeSacrificeOutlet(1, "Centro");
  const leaves = [makeLeaveAlly(2, "Hoja A"), makeLeaveAlly(3, "Hoja B"), makeLeaveAlly(4, "Hoja C")];
  const isolated = makeCard({ id: 5, name: "Aislada" });
  const basicGold = makeCard({
    id: 6,
    name: "Oro Básico",
    typeId: 5,
    typeSlug: "oro",
    typeName: "Oro",
    cost: null,
    damage: null,
    isBasicGold: true,
  });

  const result = buildDeckSynergyGraph({
    entries: [entry(center), ...leaves.map((card) => entry(card)), entry(isolated), entry(basicGold)],
    format: "libre",
    badPairKeys: EMPTY_BAD_PAIRS,
  });
  const byId = new Map(result.nodes.map((node) => [node.card.id, node]));

  assert.equal(result.edges.length, 3);
  assert.equal(byId.get(center.id)!.tier, "core");
  assert.equal(byId.get(center.id)!.centralityScore, 100);
  assert.ok(leaves.every((card) => byId.get(card.id)!.tier === "support"));
  assert.equal(byId.get(isolated.id)!.tier, "flex");
  assert.equal(byId.get(isolated.id)!.clusterId, null);
  assert.equal(byId.get(basicGold.id)!.tier, "basic_gold");
  assert.equal(byId.get(basicGold.id)!.degree, 0);
  assert.equal(result.summary.coreCount, 1);
  assert.equal(result.summary.supportCount, 3);
  assert.equal(result.summary.flexCount, 1);
  assert.equal(result.summary.basicGoldCount, 1);
});

test("omite aristas marcadas en badPairKeys con clave canónica min:max", () => {
  const center = makeSacrificeOutlet(20, "Centro filtrado");
  const leafA = makeLeaveAlly(10, "Hoja filtrada");
  const leafB = makeLeaveAlly(30, "Hoja conservada");
  const entries = [entry(center), entry(leafA), entry(leafB)];

  const unfiltered = buildDeckSynergyGraph({ entries, format: "libre", badPairKeys: EMPTY_BAD_PAIRS });
  assert.equal(unfiltered.edges.length, 2);

  const filtered = buildDeckSynergyGraph({
    entries,
    format: "libre",
    badPairKeys: new Set(["10:20"]),
  });

  assert.deepEqual(filtered.edges.map((edge) => edge.id), ["20:30"]);
  assert.equal(filtered.nodes.find((node) => node.card.id === leafA.id)!.tier, "flex");
  assert.equal(filtered.nodes.find((node) => node.card.id === leafA.id)!.degree, 0);
  assert.equal(filtered.nodes.find((node) => node.card.id === center.id)!.degree, 1);
});

test("calcula exactamente sinergias rotas y vecinos huérfanos al retirar un nodo", () => {
  const center = makeSacrificeOutlet(1, "Centro de impacto");
  const leaves = [makeLeaveAlly(2, "Hoja 2"), makeLeaveAlly(3, "Hoja 3"), makeLeaveAlly(4, "Hoja 4")];
  const result = buildDeckSynergyGraph({
    entries: [entry(center), ...leaves.map((card) => entry(card))],
    format: "libre",
    badPairKeys: EMPTY_BAD_PAIRS,
  });

  assert.deepEqual(result.nodes.find((node) => node.card.id === center.id)!.removalImpact, {
    brokenSynergies: 3,
    orphanedCardIds: [2, 3, 4],
    affectedEngines: 0,
  });
  for (const leaf of leaves) {
    assert.deepEqual(result.nodes.find((node) => node.card.id === leaf.id)!.removalImpact, {
      brokenSynergies: 1,
      orphanedCardIds: [],
      affectedEngines: 0,
    });
  }
});

test("agrupa componentes conexos y etiqueta cada cluster con su categoría y nodo central", () => {
  const entries = [
    entry(makeSacrificeOutlet(11, "Centro A", ["dragon"])),
    entry(makeLeaveAlly(12, "Hoja A1")),
    entry(makeLeaveAlly(13, "Hoja A2")),
    entry(makeSacrificeOutlet(21, "Centro B", ["caballero"])),
    entry(makeLeaveAlly(22, "Hoja B1", "caballero")),
    entry(makeLeaveAlly(23, "Hoja B2", "caballero")),
    entry(makeCard({ id: 30, name: "Flex sin cluster" })),
  ];
  const result = buildDeckSynergyGraph({ entries, format: "libre", badPairKeys: EMPTY_BAD_PAIRS });

  assert.equal(result.clusters.length, 2);
  assert.deepEqual(result.clusters.map((cluster) => cluster.nodeIds), [
    [11, 12, 13],
    [21, 22, 23],
  ]);
  assert.deepEqual(result.clusters.map((cluster) => cluster.totalEdges), [2, 2]);
  assert.ok(result.clusters[0]!.label.includes("Sacrificio + Salida"));
  assert.ok(result.clusters[0]!.label.includes("Centro A"));
  assert.ok(result.clusters[1]!.label.includes("Centro B"));
  for (const cluster of result.clusters) {
    for (const cardId of cluster.nodeIds) {
      assert.equal(result.nodes.find((node) => node.card.id === cardId)!.clusterId, cluster.id);
    }
  }
  assert.equal(result.nodes.find((node) => node.card.id === 30)!.clusterId, null);
});

test("fusiona entradas repetidas por card.id y conserva una sola arista por par", () => {
  const center = makeSacrificeOutlet(1, "Centro repetido");
  const leaf = makeLeaveAlly(2, "Hoja única");
  const result = buildDeckSynergyGraph({
    entries: [entry(center, 1), entry(leaf, 2), entry(center, 2)],
    format: "libre",
    badPairKeys: EMPTY_BAD_PAIRS,
  });

  assert.equal(result.nodes.length, 2);
  assert.equal(result.nodes.find((node) => node.card.id === center.id)!.quantity, 3);
  assert.equal(result.edges.length, 1);
  assert.equal(result.summary.totalNodes, 2);
  assert.equal(result.summary.activeNodes, 2);
});

test("los fixtures reales producen un grafo consistente, finito y sin aristas de Oro básico", () => {
  for (const file of ["deck-nuevo-draco.json", "deck-mazo-actual.json"]) {
    const fixture = loadFixture(file);
    const result = buildDeckSynergyGraph({
      entries: fixture.cards,
      format: fixture.format,
      badPairKeys: EMPTY_BAD_PAIRS,
    });
    const uniqueCards = new Map(fixture.cards.map((item) => [item.card.id, item.card]));
    const expectedActive = [...uniqueCards.values()].filter((card) => !card.isBasicGold).length;
    const edgeIds = new Set<string>();

    assert.equal(result.format, fixture.format, file);
    assert.equal(result.summary.totalNodes, uniqueCards.size, file);
    assert.equal(result.summary.activeNodes, expectedActive, file);
    assert.equal(result.summary.totalEdges, result.edges.length, file);
    assert.ok(result.edges.length > 0, `${file}: debe detectar sinergias reales`);
    assert.ok(result.summary.coreCount > 0, `${file}: debe existir al menos un núcleo`);

    for (const edge of result.edges) {
      assert.equal(edge.id, `${Math.min(edge.sourceId, edge.targetId)}:${Math.max(edge.sourceId, edge.targetId)}`);
      assert.equal(edgeIds.has(edge.id), false, `${file}: arista duplicada ${edge.id}`);
      edgeIds.add(edge.id);
      assert.ok(Number.isFinite(edge.score) && edge.score > 0);
      assert.equal(uniqueCards.get(edge.sourceId)!.isBasicGold, false);
      assert.equal(uniqueCards.get(edge.targetId)!.isBasicGold, false);
    }

    for (const node of result.nodes) {
      const incident = result.edges.filter(
        (edge) => edge.sourceId === node.card.id || edge.targetId === node.card.id,
      );
      assert.equal(node.degree, incident.length, `${file}: degree de ${node.card.name}`);
      assert.equal(
        node.weightedDegree,
        incident.reduce((sum, edge) => sum + edge.score, 0),
        `${file}: weightedDegree de ${node.card.name}`,
      );
      assert.ok(Number.isFinite(node.centralityScore));
      assert.ok(node.centralityScore >= 0 && node.centralityScore <= 100);
      assert.equal(node.removalImpact.brokenSynergies, node.degree);
    }

    const expectedDensity = Math.round((result.edges.length / ((expectedActive * (expectedActive - 1)) / 2)) * 1000) / 1000;
    assert.equal(result.summary.density, expectedDensity, file);
    assert.ok(Number.isFinite(result.summary.density));
    assert.ok(result.summary.mostCriticalCardId !== null);
  }
});

test("un mazo vacío devuelve un resumen cero sin NaN", () => {
  const result = buildDeckSynergyGraph({
    entries: [],
    format: "racial-edicion",
    badPairKeys: EMPTY_BAD_PAIRS,
  });

  assert.deepEqual(result.nodes, []);
  assert.deepEqual(result.edges, []);
  assert.deepEqual(result.clusters, []);
  assert.deepEqual(result.summary, {
    totalNodes: 0,
    activeNodes: 0,
    totalEdges: 0,
    coreCount: 0,
    supportCount: 0,
    flexCount: 0,
    basicGoldCount: 0,
    density: 0,
    mostCriticalCardId: null,
  });
});
