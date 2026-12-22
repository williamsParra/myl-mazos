import type { DeckGraphEdge, DeckGraphNode } from "../types/analytics";

export type GraphLayoutMode = "groups" | "rings";
export type EdgeDetailMode = "key" | "all";

export interface Point {
  x: number;
  y: number;
}

export interface GraphGroupBubble {
  id: string;
  label: string;
  color: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  nodeIds: number[];
}

export interface GraphLayoutResult {
  positions: Map<number, Point>;
  groups: GraphGroupBubble[];
  nodeGroupMap: Map<number, string>;
  disconnectedTrayY: number | null;
  svgWidth: number;
  svgHeight: number;
}

export interface FlowGroupBox {
  id: string;
  label: string;
  color: string;
  x: number;
  y: number;
  width: number;
  height: number;
  nodeIds: number[];
}

export interface FlowCardPlacement {
  cardId: number;
  x: number;
  y: number;
  parentGroupId: string | null;
}

export interface FlowLayoutResult {
  groups: FlowGroupBox[];
  placements: Map<number, FlowCardPlacement>;
  nodeGroupMap: Map<number, string>;
}

export const GRAPH_SVG_W = 1240;
export const GRAPH_SVG_H = 740;
export const CARD_NODE_W = 168;
export const CARD_NODE_H = 68;

const MAIN_LEFT = 48;
const MAIN_RIGHT = GRAPH_SVG_W - 48;
const TRAY_LEFT = 70;
const TRAY_RIGHT = GRAPH_SVG_W - 70;
const PAD_X = 24;
const HEADER_H = 44;
const PAD_BOTTOM = 24;
const GAP_X = 32;
const GAP_Y = 26;
const GROUP_GAP_X = 64;
const GROUP_GAP_Y = 56;
const FLOW_ROW_MAX_W = 1150;
const FLOW_MAX_GROUPS_PER_ROW = 3;
const TAU = Math.PI * 2;

interface LayoutArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface LogicalGroup {
  id: string;
  label: string;
  color: string;
  nodes: DeckGraphNode[];
}

export function getCategoryColor(category: string): string {
  const normalized = category.toLowerCase();
  if (normalized.includes("ciclo")) return "#E5A93B";
  if (normalized.includes("sacrificio") || normalized.includes("salida")) return "#F43F5E";
  if (normalized.includes("tutor") || normalized.includes("reanim")) return "#A855F7";
  if (normalized.includes("combate") || normalized.includes("evas")) return "#38BDF8";
  if (
    normalized.includes("aceler") ||
    normalized.includes("ramp") ||
    normalized.includes("oro")
  ) {
    return "#22C55E";
  }
  if (normalized.includes("tribal") || normalized.includes("subtipo")) return "#F59E0B";
  return "#94A3B8";
}

function compareNodes(a: DeckGraphNode, b: DeckGraphNode): number {
  return (
    b.centralityScore - a.centralityScore ||
    a.card.name.localeCompare(b.card.name) ||
    a.card.id - b.card.id
  );
}

function compareEdges(a: DeckGraphEdge, b: DeckGraphEdge): number {
  return (
    b.score - a.score ||
    a.id.localeCompare(b.id) ||
    a.sourceId - b.sourceId ||
    a.targetId - b.targetId
  );
}

function roundedPoint(x: number, y: number): Point {
  return { x: Math.round(x), y: Math.round(y) };
}

function buildLogicalGroups(
  connected: DeckGraphNode[],
  edges: DeckGraphEdge[],
): LogicalGroup[] {
  const scoresByNode = new Map<number, Map<string, number>>();
  for (const node of connected) scoresByNode.set(node.card.id, new Map());

  for (const edge of edges) {
    for (const nodeId of [edge.sourceId, edge.targetId]) {
      const scores = scoresByNode.get(nodeId);
      if (scores) {
        scores.set(edge.category, (scores.get(edge.category) ?? 0) + edge.score);
      }
    }
  }

  const nodesByCategory = new Map<string, DeckGraphNode[]>();
  for (const node of connected) {
    const scores = scoresByNode.get(node.card.id);
    let dominant = "Sinergia";
    let highestScore = Number.NEGATIVE_INFINITY;
    for (const [category, score] of scores ?? []) {
      if (
        score > highestScore ||
        (score === highestScore && category.localeCompare(dominant) < 0)
      ) {
        dominant = category;
        highestScore = score;
      }
    }
    const categoryNodes = nodesByCategory.get(dominant) ?? [];
    categoryNodes.push(node);
    nodesByCategory.set(dominant, categoryNodes);
  }

  const groups: LogicalGroup[] = [];
  const entries = Array.from(nodesByCategory.entries());
  if (entries.length === 1 && connected.length > 10) {
    const [category, categoryNodes] = entries[0]!;
    const sorted = [...categoryNodes].sort(compareNodes);
    const core = sorted.filter((node) => node.tier === "core");
    const support = sorted.filter((node) => node.tier !== "core");
    const split = core.length > 0 && support.length > 0;
    const first = split ? core : sorted.slice(0, Math.ceil(sorted.length / 2));
    const second = split ? support : sorted.slice(Math.ceil(sorted.length / 2));

    groups.push(
      {
        id: `${category}:core`,
        label: split ? `${category} · Core` : `${category} · A`,
        color: getCategoryColor(category),
        nodes: first,
      },
      {
        id: `${category}:support`,
        label: split ? `${category} · Soporte` : `${category} · B`,
        color: getCategoryColor(category),
        nodes: second,
      },
    );
  } else {
    for (const [category, categoryNodes] of entries) {
      groups.push({
        id: category,
        label: category,
        color: getCategoryColor(category),
        nodes: [...categoryNodes].sort(compareNodes),
      });
    }
  }

  return groups.sort(
    (a, b) => b.nodes.length - a.nodes.length || a.label.localeCompare(b.label),
  );
}

function placeRing(
  nodes: DeckGraphNode[],
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  positions: Map<number, Point>,
): void {
  nodes.forEach((node, index) => {
    const angle = -Math.PI / 2 + (index / nodes.length) * TAU;
    positions.set(node.card.id, roundedPoint(cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry));
  });
}

function placeGroupNodes(
  group: LogicalGroup,
  bubble: GraphGroupBubble,
  positions: Map<number, Point>,
): void {
  const core = group.nodes.filter((node) => node.tier === "core");
  const support = group.nodes.filter((node) => node.tier !== "core");
  const usableRx = Math.max(0, bubble.rx - 38);
  const usableRy = Math.max(0, bubble.ry - 38);

  if (core.length === 1) {
    positions.set(core[0]!.card.id, roundedPoint(bubble.cx, bubble.cy));
  } else if (core.length > 1) {
    placeRing(
      core,
      bubble.cx,
      bubble.cy,
      Math.min(usableRx * 0.32, 34 + core.length * 12),
      Math.min(usableRy * 0.32, 28 + core.length * 9),
      positions,
    );
  }

  if (support.length === 1 && core.length === 0) {
    positions.set(support[0]!.card.id, roundedPoint(bubble.cx, bubble.cy));
  } else if (support.length > 0) {
    const hasCore = core.length > 0;
    placeRing(
      support,
      bubble.cx,
      bubble.cy,
      hasCore
        ? usableRx * 0.82
        : Math.min(usableRx * 0.72, 44 + support.length * 13),
      hasCore
        ? usableRy * 0.82
        : Math.min(usableRy * 0.72, 34 + support.length * 10),
      positions,
    );
  }
}

function layoutGroups(
  logicalGroups: LogicalGroup[],
  area: LayoutArea,
  positions: Map<number, Point>,
): GraphGroupBubble[] {
  const count = logicalGroups.length;
  if (count === 0) return [];

  const columns = count === 1 ? 1 : count <= 4 ? 2 : 3;
  const rows = Math.ceil(count / columns);
  const cellWidth = (area.right - area.left) / columns;
  const cellHeight = (area.bottom - area.top) / rows;
  const bubbles: GraphGroupBubble[] = [];

  logicalGroups.forEach((group, index) => {
    const row = Math.floor(index / columns);
    const column = index % columns;
    const itemsInRow = Math.min(columns, count - row * columns);
    const rowWidth = itemsInRow * cellWidth;
    const rowLeft = area.left + (area.right - area.left - rowWidth) / 2;
    const cx = rowLeft + (column + 0.5) * cellWidth;
    const cy = area.top + (row + 0.5) * cellHeight;
    const bubble: GraphGroupBubble = {
      id: group.id,
      label: group.label,
      color: group.color,
      cx,
      cy,
      rx: Math.max(1, cellWidth / 2 - 20),
      ry: Math.max(1, cellHeight / 2 - 20),
      nodeIds: group.nodes.map((node) => node.card.id),
    };
    bubbles.push(bubble);
    placeGroupNodes(group, bubble, positions);
  });

  return bubbles;
}

function layoutRings(
  connected: DeckGraphNode[],
  edges: DeckGraphEdge[],
  area: LayoutArea,
  positions: Map<number, Point>,
): void {
  const cx = (area.left + area.right) / 2;
  const cy = (area.top + area.bottom) / 2;
  const outerRx = (area.right - area.left) / 2 - 52;
  const outerRy = (area.bottom - area.top) / 2 - 42;
  const core = connected.filter((node) => node.tier === "core").sort(compareNodes);
  const support = connected.filter((node) => node.tier !== "core");
  const coreAngles = new Map<number, number>();

  if (core.length === 1) {
    const id = core[0]!.card.id;
    positions.set(id, roundedPoint(cx, cy));
    coreAngles.set(id, -Math.PI / 2);
  } else if (core.length > 1) {
    const coreRx = Math.min(165, outerRx * 0.34);
    const coreRy = Math.min(112, outerRy * 0.48);
    core.forEach((node, index) => {
      const angle = -Math.PI / 2 + (index / core.length) * TAU;
      coreAngles.set(node.card.id, angle);
      positions.set(
        node.card.id,
        roundedPoint(cx + Math.cos(angle) * coreRx, cy + Math.sin(angle) * coreRy),
      );
    });
  }

  const adjacency = new Map<number, Set<number>>();
  for (const edge of edges) {
    if (!adjacency.has(edge.sourceId)) adjacency.set(edge.sourceId, new Set());
    if (!adjacency.has(edge.targetId)) adjacency.set(edge.targetId, new Set());
    adjacency.get(edge.sourceId)!.add(edge.targetId);
    adjacency.get(edge.targetId)!.add(edge.sourceId);
  }

  const supportWithAngles = support.map((node) => {
    let sinSum = 0;
    let cosSum = 0;
    let neighbors = 0;
    for (const neighborId of adjacency.get(node.card.id) ?? []) {
      const angle = coreAngles.get(neighborId);
      if (angle !== undefined) {
        sinSum += Math.sin(angle);
        cosSum += Math.cos(angle);
        neighbors += 1;
      }
    }
    return {
      node,
      angle: neighbors > 0 ? Math.atan2(sinSum / neighbors, cosSum / neighbors) : null,
    };
  });

  supportWithAngles.sort((a, b) => {
    const normalize = (angle: number | null): number =>
      angle === null ? Number.POSITIVE_INFINITY : ((angle + Math.PI / 2) % TAU + TAU) % TAU;
    return normalize(a.angle) - normalize(b.angle) || compareNodes(a.node, b.node);
  });

  placeRing(
    supportWithAngles.map(({ node }) => node),
    cx,
    cy,
    outerRx,
    outerRy,
    positions,
  );
}

function layoutDisconnected(
  disconnected: DeckGraphNode[],
  positions: Map<number, Point>,
): void {
  const sorted = [...disconnected].sort(
    (a, b) =>
      a.card.typeName.localeCompare(b.card.typeName) ||
      a.card.name.localeCompare(b.card.name) ||
      a.card.id - b.card.id,
  );
  const rowCount = sorted.length <= 12 ? 1 : 2;
  const firstRowSize = rowCount === 1 ? sorted.length : Math.ceil(sorted.length / 2);
  const rows = [sorted.slice(0, firstRowSize), sorted.slice(firstRowSize)].filter(
    (row) => row.length > 0,
  );
  const centerX = (TRAY_LEFT + TRAY_RIGHT) / 2;

  rows.forEach((row, rowIndex) => {
    const y = rows.length === 1 ? 663 : rowIndex === 0 ? 622 : 704;
    const spacing = row.length > 1 ? Math.min(100, (TRAY_RIGHT - TRAY_LEFT) / (row.length - 1)) : 0;
    const startX = centerX - ((row.length - 1) * spacing) / 2;
    row.forEach((node, index) => {
      positions.set(node.card.id, roundedPoint(startX + index * spacing, y));
    });
  });
}

function flowGroupRowWidth(row: FlowGroupBox[]): number {
  if (row.length === 0) return 0;
  return (
    row.reduce((width, group) => width + group.width, 0) +
    (row.length - 1) * GROUP_GAP_X
  );
}

function layoutFlowGroups(
  logicalGroups: LogicalGroup[],
  placements: Map<number, FlowCardPlacement>,
): FlowGroupBox[] {
  const groups = logicalGroups.map((group): FlowGroupBox => {
    const nodes = [
      ...group.nodes.filter((node) => node.tier === "core").sort(compareNodes),
      ...group.nodes.filter((node) => node.tier !== "core").sort(compareNodes),
    ];
    const count = nodes.length;
    const columns = count <= 2 ? count : count <= 6 ? 2 : count <= 12 ? 3 : 4;
    const rows = Math.ceil(count / columns);
    const box: FlowGroupBox = {
      id: `group-${group.id}`,
      label: group.label,
      color: group.color,
      x: 0,
      y: 0,
      width: PAD_X * 2 + columns * CARD_NODE_W + (columns - 1) * GAP_X,
      height: HEADER_H + PAD_BOTTOM + rows * CARD_NODE_H + (rows - 1) * GAP_Y,
      nodeIds: nodes.map((node) => node.card.id),
    };
    const contentWidth = box.width - PAD_X * 2;

    nodes.forEach((node, index) => {
      const row = Math.floor(index / columns);
      const column = index % columns;
      const itemsInRow = Math.min(columns, count - row * columns);
      const rowWidth = itemsInRow * CARD_NODE_W + (itemsInRow - 1) * GAP_X;
      const rowOffset = (contentWidth - rowWidth) / 2;
      placements.set(node.card.id, {
        cardId: node.card.id,
        x: PAD_X + rowOffset + column * (CARD_NODE_W + GAP_X),
        y: HEADER_H + row * (CARD_NODE_H + GAP_Y),
        parentGroupId: box.id,
      });
    });

    return box;
  });

  const rows: FlowGroupBox[][] = [];
  for (const group of groups) {
    let row = rows[rows.length - 1];
    if (
      row !== undefined &&
      (row.length >= FLOW_MAX_GROUPS_PER_ROW ||
        flowGroupRowWidth(row) + GROUP_GAP_X + group.width > FLOW_ROW_MAX_W)
    ) {
      row = undefined;
    }
    if (row === undefined) {
      row = [];
      rows.push(row);
    }
    row.push(group);
  }

  // Reparte los grupos sobrantes cuando el ancho lo permite para evitar filas 3 + 1.
  for (let rowIndex = rows.length - 1; rowIndex > 0; rowIndex -= 1) {
    const previous = rows[rowIndex - 1]!;
    const current = rows[rowIndex]!;
    while (
      previous.length - current.length >= 2 &&
      previous.length > 1 &&
      current.length < FLOW_MAX_GROUPS_PER_ROW
    ) {
      const candidate = previous[previous.length - 1]!;
      const candidateWidth =
        flowGroupRowWidth(current) + GROUP_GAP_X + candidate.width;
      if (candidateWidth > FLOW_ROW_MAX_W) break;
      previous.pop();
      current.unshift(candidate);
    }
  }

  const maxRowWidth = rows.reduce(
    (width, row) => Math.max(width, flowGroupRowWidth(row)),
    0,
  );
  let y = 0;
  for (const row of rows) {
    const rowWidth = flowGroupRowWidth(row);
    const rowHeight = row.reduce((height, group) => Math.max(height, group.height), 0);
    let x = (maxRowWidth - rowWidth) / 2;
    for (const group of row) {
      group.x = x;
      group.y = y;
      x += group.width + GROUP_GAP_X;
    }
    y += rowHeight + GROUP_GAP_Y;
  }

  return groups;
}

function placeFlowRing(
  nodes: DeckGraphNode[],
  rx: number,
  ry: number,
  placements: Map<number, FlowCardPlacement>,
  angles?: Map<number, number>,
): void {
  nodes.forEach((node, index) => {
    const angle = -Math.PI / 2 + (index / nodes.length) * TAU;
    angles?.set(node.card.id, angle);
    placements.set(node.card.id, {
      cardId: node.card.id,
      x: Math.cos(angle) * rx,
      y: Math.sin(angle) * ry,
      parentGroupId: null,
    });
  });
}

function hasFlowPlacementOverlap(placements: Map<number, FlowCardPlacement>): boolean {
  const values = Array.from(placements.values());
  for (let first = 0; first < values.length; first += 1) {
    const a = values[first]!;
    for (let second = first + 1; second < values.length; second += 1) {
      const b = values[second]!;
      if (
        Math.abs(a.x - b.x) < CARD_NODE_W &&
        Math.abs(a.y - b.y) < CARD_NODE_H
      ) {
        return true;
      }
    }
  }
  return false;
}

function layoutFlowRings(
  connected: DeckGraphNode[],
  edges: DeckGraphEdge[],
  placements: Map<number, FlowCardPlacement>,
): void {
  const core = connected.filter((node) => node.tier === "core").sort(compareNodes);
  const support = connected.filter((node) => node.tier !== "core");
  const coreAngles = new Map<number, number>();
  let coreRx = core.length > 1 ? Math.max(170, core.length * 46) : 0;
  let coreRy = core.length > 1 ? Math.max(110, core.length * 32) : 0;

  if (core.length === 1) {
    const node = core[0]!;
    placements.set(node.card.id, {
      cardId: node.card.id,
      x: 0,
      y: 0,
      parentGroupId: null,
    });
    coreAngles.set(node.card.id, -Math.PI / 2);
  } else if (core.length > 1) {
    placeFlowRing(core, coreRx, coreRy, placements, coreAngles);
    while (hasFlowPlacementOverlap(placements)) {
      coreRx += CARD_NODE_W;
      coreRy += CARD_NODE_H;
      placeFlowRing(core, coreRx, coreRy, placements, coreAngles);
    }
  }

  const adjacency = new Map<number, Set<number>>();
  for (const edge of edges) {
    if (!adjacency.has(edge.sourceId)) adjacency.set(edge.sourceId, new Set());
    if (!adjacency.has(edge.targetId)) adjacency.set(edge.targetId, new Set());
    adjacency.get(edge.sourceId)!.add(edge.targetId);
    adjacency.get(edge.targetId)!.add(edge.sourceId);
  }

  const supportWithAngles = support.map((node) => {
    let sinSum = 0;
    let cosSum = 0;
    let neighbors = 0;
    for (const neighborId of adjacency.get(node.card.id) ?? []) {
      const angle = coreAngles.get(neighborId);
      if (angle !== undefined) {
        sinSum += Math.sin(angle);
        cosSum += Math.cos(angle);
        neighbors += 1;
      }
    }
    return {
      node,
      angle: neighbors > 0 ? Math.atan2(sinSum / neighbors, cosSum / neighbors) : null,
    };
  });

  supportWithAngles.sort((a, b) => {
    const normalize = (angle: number | null): number =>
      angle === null ? Number.POSITIVE_INFINITY : ((angle + Math.PI / 2) % TAU + TAU) % TAU;
    return normalize(a.angle) - normalize(b.angle) || compareNodes(a.node, b.node);
  });

  const orderedSupport = supportWithAngles.map(({ node }) => node);
  let supportRx = Math.max(360, orderedSupport.length * 44, coreRx + CARD_NODE_W);
  let supportRy = Math.max(240, orderedSupport.length * 30, coreRy + CARD_NODE_H);
  placeFlowRing(orderedSupport, supportRx, supportRy, placements);
  while (hasFlowPlacementOverlap(placements)) {
    supportRx += CARD_NODE_W;
    supportRy += CARD_NODE_H;
    placeFlowRing(orderedSupport, supportRx, supportRy, placements);
  }
}

export function computeFlowLayout(
  connectedNodes: DeckGraphNode[],
  edges: DeckGraphEdge[],
  mode: GraphLayoutMode,
): FlowLayoutResult {
  const placements = new Map<number, FlowCardPlacement>();
  const nodeGroupMap = new Map<number, string>();
  const logicalGroups = buildLogicalGroups(connectedNodes, edges);

  for (const group of logicalGroups) {
    const groupId = `group-${group.id}`;
    for (const node of group.nodes) nodeGroupMap.set(node.card.id, groupId);
  }

  if (mode === "groups") {
    return {
      groups: layoutFlowGroups(logicalGroups, placements),
      placements,
      nodeGroupMap,
    };
  }

  layoutFlowRings(connectedNodes, edges, placements);
  return { groups: [], placements, nodeGroupMap };
}

export function pickBestHandles(
  sourcePos: Point,
  targetPos: Point,
): {
  sourceHandle: "top" | "right" | "bottom" | "left";
  targetHandle: "top" | "right" | "bottom" | "left";
} {
  const dx = targetPos.x - sourcePos.x;
  const dy = targetPos.y - sourcePos.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { sourceHandle: "right", targetHandle: "left" }
      : { sourceHandle: "left", targetHandle: "right" };
  }
  return dy > 0
    ? { sourceHandle: "bottom", targetHandle: "top" }
    : { sourceHandle: "top", targetHandle: "bottom" };
}

export function computeGraphLayout(
  nodes: DeckGraphNode[],
  edges: DeckGraphEdge[],
  mode: GraphLayoutMode,
  hideDisconnected: boolean,
): GraphLayoutResult {
  const connectedIds = new Set<number>();
  for (const edge of edges) {
    connectedIds.add(edge.sourceId);
    connectedIds.add(edge.targetId);
  }

  const connected = nodes.filter((node) => connectedIds.has(node.card.id));
  const disconnected = nodes.filter((node) => !connectedIds.has(node.card.id));
  const showDisconnected = !hideDisconnected && disconnected.length > 0;
  const area: LayoutArea = {
    left: MAIN_LEFT,
    top: 48,
    right: MAIN_RIGHT,
    bottom: showDisconnected ? 540 : 692,
  };
  const positions = new Map<number, Point>();
  const logicalGroups = buildLogicalGroups(connected, edges);
  const nodeGroupMap = new Map<number, string>();

  for (const group of logicalGroups) {
    for (const node of group.nodes) nodeGroupMap.set(node.card.id, group.id);
  }

  const groups =
    mode === "groups" ? layoutGroups(logicalGroups, area, positions) : [];
  if (mode === "rings") layoutRings(connected, edges, area, positions);
  if (showDisconnected) layoutDisconnected(disconnected, positions);

  return {
    positions,
    groups,
    nodeGroupMap,
    disconnectedTrayY: showDisconnected ? 576 : null,
    svgWidth: GRAPH_SVG_W,
    svgHeight: GRAPH_SVG_H,
  };
}

export function selectKeyEdgeIds(
  edges: DeckGraphEdge[],
  nodeGroupMap: Map<number, string>,
): Set<string> {
  const selected = new Set<string>();
  const sortedEdges = [...edges].sort(compareEdges);
  const parent = new Map<number, number>();

  const find = (id: number): number => {
    const current = parent.get(id);
    if (current === undefined) {
      parent.set(id, id);
      return id;
    }
    if (current === id) return id;
    const root = find(current);
    parent.set(id, root);
    return root;
  };

  for (const edge of sortedEdges) {
    const sourceRoot = find(edge.sourceId);
    const targetRoot = find(edge.targetId);
    if (sourceRoot !== targetRoot) {
      selected.add(edge.id);
      parent.set(sourceRoot, targetRoot);
    }
  }

  const intraGroupCounts = new Map<number, number>();
  for (const edge of sortedEdges) {
    const sourceGroup = nodeGroupMap.get(edge.sourceId);
    const targetGroup = nodeGroupMap.get(edge.targetId);
    if (sourceGroup === undefined || sourceGroup !== targetGroup) continue;

    const endpoints = edge.sourceId === edge.targetId
      ? [edge.sourceId]
      : [edge.sourceId, edge.targetId];
    for (const nodeId of endpoints) {
      const count = intraGroupCounts.get(nodeId) ?? 0;
      if (count < 2) {
        selected.add(edge.id);
        intraGroupCounts.set(nodeId, count + 1);
      }
    }
  }

  const bridgeCounts = new Map<string, number>();
  for (const edge of sortedEdges) {
    const sourceGroup = nodeGroupMap.get(edge.sourceId);
    const targetGroup = nodeGroupMap.get(edge.targetId);
    if (sourceGroup === undefined || targetGroup === undefined || sourceGroup === targetGroup) {
      continue;
    }
    const pair = JSON.stringify([sourceGroup, targetGroup].sort());
    const count = bridgeCounts.get(pair) ?? 0;
    if (count < 2) {
      selected.add(edge.id);
      bridgeCounts.set(pair, count + 1);
    }
  }

  return selected;
}

export function buildEdgePath(
  p1: Point,
  p2: Point,
  isInterGroup: boolean,
  curveSign: number,
): string {
  const factor = isInterGroup ? 0.2 : 0.12;
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const cx = Math.round(((p1.x + p2.x) / 2 - dy * factor * curveSign) * 100) / 100;
  const cy = Math.round(((p1.y + p2.y) / 2 + dx * factor * curveSign) * 100) / 100;
  return `M ${p1.x} ${p1.y} Q ${cx} ${cy} ${p2.x} ${p2.y}`;
}
