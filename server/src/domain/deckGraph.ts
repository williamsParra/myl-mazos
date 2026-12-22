import { makeCanonicalPairKey } from "./cardClassifier.js";
import { detectMultiCardEnginesForDeck } from "./multiCardEngine.js";
import { ensureCardSemantics, evaluateCardPair } from "./synergyEngine.js";
import type {
  CardDTO,
  DeckCardEntry,
  DeckFormatMode,
  EnginePieceRole,
  SynergyCategory,
} from "../types/domain.js";

export type DeckNodeTier = "core" | "support" | "flex" | "basic_gold";

export interface DeckGraphRemovalImpact {
  brokenSynergies: number;
  orphanedCardIds: number[];
  affectedEngines: number;
}

export interface DeckGraphNode {
  card: CardDTO;
  quantity: number;
  tier: DeckNodeTier;
  degree: number;
  weightedDegree: number;
  centralityScore: number;
  engineRoles: string[];
  clusterId: number | null;
  removalImpact: DeckGraphRemovalImpact;
}

export interface DeckGraphEdge {
  id: string;
  sourceId: number;
  targetId: number;
  category: SynergyCategory;
  score: number;
  explanation: string;
}

export interface DeckGraphCluster {
  id: number;
  label: string;
  nodeIds: number[];
  totalEdges: number;
}

export interface DeckGraphSummary {
  totalNodes: number;
  activeNodes: number;
  totalEdges: number;
  coreCount: number;
  supportCount: number;
  flexCount: number;
  basicGoldCount: number;
  density: number;
  mostCriticalCardId: number | null;
}

export interface DeckGraphResult {
  format: DeckFormatMode;
  nodes: DeckGraphNode[];
  edges: DeckGraphEdge[];
  clusters: DeckGraphCluster[];
  summary: DeckGraphSummary;
}

type EngineRole = "anchor" | "enabler" | "payoff" | "protector";

interface NodeMetrics {
  entry: DeckCardEntry;
  degree: number;
  weightedDegree: number;
  centralityScore: number;
  engineRoles: EngineRole[];
}

const ENGINE_ROLE_ORDER: EngineRole[] = ["anchor", "enabler", "payoff", "protector"];

function mergeEntries(entries: DeckCardEntry[]): DeckCardEntry[] {
  const merged = new Map<number, DeckCardEntry>();
  for (const entry of entries) {
    const existing = merged.get(entry.card.id);
    if (existing) {
      existing.quantity += entry.quantity;
    } else {
      merged.set(entry.card.id, { ...entry });
    }
  }
  return [...merged.values()].filter((entry) => entry.quantity > 0);
}

function roleForPiece(engineAnchorId: number, cardId: number, role: EnginePieceRole): EngineRole {
  if (cardId === engineAnchorId) return "anchor";
  if (role === "Payoff / Remate") return "payoff";
  if (role === "Protección / Evasión") return "protector";
  return "enabler";
}

function compareCentrality(a: NodeMetrics, b: NodeMetrics): number {
  if (b.centralityScore !== a.centralityScore) {
    return b.centralityScore - a.centralityScore;
  }
  return a.entry.card.id - b.entry.card.id;
}

export function buildDeckSynergyGraph({
  entries,
  format,
  badPairKeys,
}: {
  entries: DeckCardEntry[];
  format: DeckFormatMode;
  badPairKeys: ReadonlySet<string>;
}): DeckGraphResult {
  const mergedEntries = mergeEntries(entries);
  const activeEntries = mergedEntries.filter((entry) => !entry.card.isBasicGold);
  const semanticsById = new Map(
    activeEntries.map((entry) => [entry.card.id, ensureCardSemantics(entry.card)]),
  );

  const adjacency = new Map<number, number[]>(
    activeEntries.map((entry) => [entry.card.id, []]),
  );
  const weightedDegreeById = new Map<number, number>(
    activeEntries.map((entry) => [entry.card.id, 0]),
  );
  const edges: DeckGraphEdge[] = [];

  for (let i = 0; i < activeEntries.length; i++) {
    const source = activeEntries[i]!;
    for (let j = i + 1; j < activeEntries.length; j++) {
      const target = activeEntries[j]!;
      const pairKey = makeCanonicalPairKey(source.card.id, target.card.id);
      if (badPairKeys.has(pairKey)) continue;

      const evaluation = evaluateCardPair(
        source.card,
        semanticsById.get(source.card.id)!,
        target.card,
        semanticsById.get(target.card.id)!,
      );
      if (!evaluation) continue;

      const sourceId = Math.min(source.card.id, target.card.id);
      const targetId = Math.max(source.card.id, target.card.id);
      edges.push({
        id: pairKey,
        sourceId,
        targetId,
        category: evaluation.category,
        score: evaluation.score,
        explanation: evaluation.explanation,
      });

      adjacency.get(source.card.id)!.push(target.card.id);
      adjacency.get(target.card.id)!.push(source.card.id);
      weightedDegreeById.set(
        source.card.id,
        weightedDegreeById.get(source.card.id)! + evaluation.score,
      );
      weightedDegreeById.set(
        target.card.id,
        weightedDegreeById.get(target.card.id)! + evaluation.score,
      );
    }
  }

  const engines = detectMultiCardEnginesForDeck(mergedEntries, [], format, null, null, 6);
  const rolesByCardId = new Map<number, Set<EngineRole>>();
  const affectedEnginesByCardId = new Map<number, number>();
  for (const engine of engines) {
    const engineCardIds = new Set(engine.pieces.map((piece) => piece.card.id));
    for (const cardId of engineCardIds) {
      affectedEnginesByCardId.set(cardId, (affectedEnginesByCardId.get(cardId) ?? 0) + 1);
    }
    for (const piece of engine.pieces) {
      const roles = rolesByCardId.get(piece.card.id) ?? new Set<EngineRole>();
      roles.add(roleForPiece(engine.anchorCardId, piece.card.id, piece.role));
      rolesByCardId.set(piece.card.id, roles);
    }
  }

  const rawCentralityById = new Map<number, number>();
  let maxRawCentrality = 0;
  for (const entry of activeEntries) {
    const roles = rolesByCardId.get(entry.card.id) ?? new Set<EngineRole>();
    const anchorCount = roles.has("anchor") ? 1 : 0;
    const otherRoleCount = ENGINE_ROLE_ORDER.filter((role) => role !== "anchor" && roles.has(role)).length;
    const rawCentrality =
      (weightedDegreeById.get(entry.card.id) ?? 0) +
      anchorCount * 30 +
      otherRoleCount * 15 +
      4 * (entry.quantity - 1);
    rawCentralityById.set(entry.card.id, rawCentrality);
    maxRawCentrality = Math.max(maxRawCentrality, rawCentrality);
  }

  const metricsById = new Map<number, NodeMetrics>();
  for (const entry of mergedEntries) {
    const cardId = entry.card.id;
    const isActive = !entry.card.isBasicGold;
    const rawCentrality = rawCentralityById.get(cardId) ?? 0;
    const roles = rolesByCardId.get(cardId) ?? new Set<EngineRole>();
    metricsById.set(cardId, {
      entry,
      degree: adjacency.get(cardId)?.length ?? 0,
      weightedDegree: weightedDegreeById.get(cardId) ?? 0,
      centralityScore:
        isActive && maxRawCentrality > 0
          ? Math.round((rawCentrality / maxRawCentrality) * 100)
          : 0,
      engineRoles: ENGINE_ROLE_ORDER.filter((role) => roles.has(role)),
    });
  }

  const forcedCoreIds = new Set<number>();
  if (edges.length > 0) {
    const topConnected = [...metricsById.values()]
      .filter(
        (metrics) => !metrics.entry.card.isBasicGold && metrics.degree >= 2,
      )
      .sort(compareCentrality)
      .slice(0, 3);
    for (const metrics of topConnected) {
      forcedCoreIds.add(metrics.entry.card.id);
    }
  }

  const nodes: DeckGraphNode[] = mergedEntries.map((entry) => {
    const cardId = entry.card.id;
    const metrics = metricsById.get(cardId)!;
    const isAnchor = metrics.engineRoles.includes("anchor");
    const tier: DeckNodeTier = entry.card.isBasicGold
      ? "basic_gold"
      : metrics.degree === 0
        ? "flex"
        : metrics.centralityScore >= 60 ||
            (isAnchor && metrics.degree >= 2) ||
            forcedCoreIds.has(cardId)
          ? "core"
          : "support";
    const orphanedCardIds = (adjacency.get(cardId) ?? [])
      .filter((neighborId) => (adjacency.get(neighborId)?.length ?? 0) === 1)
      .sort((a, b) => a - b);

    return {
      card: entry.card,
      quantity: entry.quantity,
      tier,
      degree: metrics.degree,
      weightedDegree: metrics.weightedDegree,
      centralityScore: metrics.centralityScore,
      engineRoles: metrics.engineRoles,
      clusterId: null,
      removalImpact: {
        brokenSynergies: metrics.degree,
        orphanedCardIds,
        affectedEngines: affectedEnginesByCardId.get(cardId) ?? 0,
      },
    };
  });

  const nodesById = new Map(nodes.map((node) => [node.card.id, node]));
  const unvisited = new Set(
    nodes.filter((node) => node.degree > 0).map((node) => node.card.id),
  );
  const clusters: DeckGraphCluster[] = [];

  while (unvisited.size > 0) {
    const startId = unvisited.values().next().value as number;
    const queue = [startId];
    const componentIds: number[] = [];
    unvisited.delete(startId);

    for (let index = 0; index < queue.length; index++) {
      const cardId = queue[index]!;
      componentIds.push(cardId);
      for (const neighborId of adjacency.get(cardId) ?? []) {
        if (!unvisited.has(neighborId)) continue;
        unvisited.delete(neighborId);
        queue.push(neighborId);
      }
    }

    componentIds.sort((a, b) => a - b);
    const componentIdSet = new Set(componentIds);
    const componentEdges = edges.filter(
      (edge) => componentIdSet.has(edge.sourceId) && componentIdSet.has(edge.targetId),
    );
    const categoryCounts = new Map<SynergyCategory, number>();
    for (const edge of componentEdges) {
      categoryCounts.set(edge.category, (categoryCounts.get(edge.category) ?? 0) + 1);
    }
    const topCategory = [...categoryCounts.entries()].sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    })[0]?.[0];
    const mostCentral = componentIds
      .map((cardId) => metricsById.get(cardId)!)
      .sort(compareCentrality)[0]!;
    const clusterId = clusters.length;

    for (const cardId of componentIds) {
      nodesById.get(cardId)!.clusterId = clusterId;
    }
    clusters.push({
      id: clusterId,
      label: `${topCategory ?? "Sinergia"}: ${mostCentral.entry.card.name}`,
      nodeIds: componentIds,
      totalEdges: componentEdges.length,
    });
  }

  const activeMetrics = [...metricsById.values()].filter(
    (metrics) => !metrics.entry.card.isBasicGold,
  );
  const mostCriticalCardId = activeMetrics.sort(compareCentrality)[0]?.entry.card.id ?? null;
  const maxPossibleEdges = (activeMetrics.length * (activeMetrics.length - 1)) / 2;
  const density =
    activeMetrics.length < 2 ? 0 : Math.round((edges.length / maxPossibleEdges) * 1000) / 1000;

  return {
    format,
    nodes,
    edges,
    clusters,
    summary: {
      totalNodes: nodes.length,
      activeNodes: activeMetrics.length,
      totalEdges: edges.length,
      coreCount: nodes.filter((node) => node.tier === "core").length,
      supportCount: nodes.filter((node) => node.tier === "support").length,
      flexCount: nodes.filter((node) => node.tier === "flex").length,
      basicGoldCount: nodes.filter((node) => node.tier === "basic_gold").length,
      density,
      mostCriticalCardId,
    },
  };
}
