import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
} from "@xyflow/react";
import type { Edge, Node, NodeProps } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AlertTriangle,
  ExternalLink,
  Eye,
  EyeOff,
  Maximize2,
  Network,
  RotateCcw,
  X,
} from "lucide-react";
import React, { useEffect, useMemo, useState } from "react";
import { mylApi } from "../../api/mylApi";
import type {
  DeckGraphResult,
  DeckGraphNode,
  DeckNodeTier,
} from "../../types/analytics";
import type { CardDTO, DeckCardEntry, DeckFormatMode } from "../../types/myl";
import {
  CARD_NODE_H,
  CARD_NODE_W,
  computeFlowLayout,
  getCategoryColor,
  pickBestHandles,
  selectKeyEdgeIds,
} from "../../utils/deckGraphLayout";
import type {
  EdgeDetailMode,
  GraphLayoutMode,
  Point,
} from "../../utils/deckGraphLayout";

interface DeckGraphTabProps {
  format: DeckFormatMode;
  entries: DeckCardEntry[];
  onInspectCard: (card: CardDTO) => void;
}

interface GroupBoxNodeData extends Record<string, unknown> {
  label: string;
  color: string;
  count: number;
}

interface CardTileNodeData extends Record<string, unknown> {
  graphNode: DeckGraphNode;
  isSelected: boolean;
  isDimmed: boolean;
}

type GroupBoxFlowNode = Node<GroupBoxNodeData, "groupBox">;
type CardTileFlowNode = Node<CardTileNodeData, "cardTile">;
type DeckFlowNode = GroupBoxFlowNode | CardTileFlowNode;

const TIER_META: Record<
  DeckNodeTier,
  { label: string; color: string; badgeClass: string }
> = {
  core: {
    label: "CORE",
    color: "#E5A93B",
    badgeClass: "border-[#E5A93B]/60 bg-[#E5A93B]/15 text-[#E5A93B]",
  },
  support: {
    label: "SOPORTE",
    color: "#38BDF8",
    badgeClass: "border-sky-500/40 bg-sky-500/10 text-sky-300",
  },
  flex: {
    label: "FLEX",
    color: "#71717A",
    badgeClass: "border-[#34343E] bg-[#19191E] text-[#A1A1AA]",
  },
  basic_gold: {
    label: "ORO",
    color: "#52525B",
    badgeClass: "border-[#23232A] bg-[#121215] text-[#71717A]",
  },
};

const HIDDEN_HANDLE_STYLE = {
  opacity: 0,
  width: 6,
  height: 6,
  pointerEvents: "none",
} as const;

const GroupBoxNode = React.memo(function GroupBoxNode({
  data,
}: NodeProps<GroupBoxFlowNode>) {
  return (
    <div
      className="h-full w-full cursor-grab select-none rounded-2xl border border-dashed active:cursor-grabbing"
      style={{
        borderColor: `${data.color}44`,
        backgroundColor: `${data.color}0D`,
      }}
    >
      <div className="flex h-[34px] items-center justify-between px-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: data.color }}
          />
          <span
            className="truncate text-[10px] font-bold uppercase tracking-wider"
            style={{ color: data.color }}
          >
            {data.label}
          </span>
        </div>
        <span
          className="ml-2 shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[9px] tabular-nums"
          style={{
            borderColor: `${data.color}44`,
            backgroundColor: `${data.color}14`,
            color: data.color,
          }}
        >
          {data.count}
        </span>
      </div>
    </div>
  );
});

const CardTileNode = React.memo(function CardTileNode({
  data,
}: NodeProps<CardTileFlowNode>) {
  const { graphNode, isSelected, isDimmed } = data;
  const tierMeta = TIER_META[graphNode.tier];
  const stateClass = isSelected
    ? "border-[#E5A93B] shadow-lg shadow-[#E5A93B]/20 ring-2 ring-[#E5A93B]"
    : graphNode.tier === "core"
      ? "border-[#E5A93B]/65"
      : graphNode.tier === "support"
        ? "border-sky-500/45"
        : "border-[#34343E]";

  return (
    <div
      className={`relative flex h-[68px] w-[168px] cursor-pointer select-none items-center gap-2 rounded-xl border bg-[#121215]/95 p-1.5 shadow-md transition-[opacity,border-color,box-shadow] ${stateClass} ${
        isDimmed ? "opacity-20" : "opacity-100"
      }`}
    >
      <div className="h-12 w-9 shrink-0 overflow-hidden rounded bg-[#0B0B0D]">
        {graphNode.card.imageUrl ? (
          <img
            src={graphNode.card.imageUrl}
            alt=""
            draggable={false}
            className="h-full w-full object-cover object-top"
          />
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-[11px] font-semibold leading-tight text-[#F4F4F6]">
          {graphNode.card.name}
        </p>
        <div className="mt-1 flex min-w-0 items-center gap-1.5 whitespace-nowrap">
          <span
            className={`rounded border px-1 py-px font-mono text-[8px] font-bold leading-none ${tierMeta.badgeClass}`}
          >
            {tierMeta.label}
          </span>
          <span className="font-mono text-[9px] tabular-nums text-[#D4D4D8]">
            ×{graphNode.quantity}
          </span>
          {graphNode.card.cost !== null ? (
            <span className="font-mono text-[9px] tabular-nums text-[#71717A]">
              C:{graphNode.card.cost}
            </span>
          ) : null}
        </div>
      </div>

      <Handle id="s-top" type="source" position={Position.Top} style={HIDDEN_HANDLE_STYLE} />
      <Handle id="s-right" type="source" position={Position.Right} style={HIDDEN_HANDLE_STYLE} />
      <Handle id="s-bottom" type="source" position={Position.Bottom} style={HIDDEN_HANDLE_STYLE} />
      <Handle id="s-left" type="source" position={Position.Left} style={HIDDEN_HANDLE_STYLE} />
      <Handle id="t-top" type="target" position={Position.Top} style={HIDDEN_HANDLE_STYLE} />
      <Handle id="t-right" type="target" position={Position.Right} style={HIDDEN_HANDLE_STYLE} />
      <Handle id="t-bottom" type="target" position={Position.Bottom} style={HIDDEN_HANDLE_STYLE} />
      <Handle id="t-left" type="target" position={Position.Left} style={HIDDEN_HANDLE_STYLE} />
    </div>
  );
});

const NODE_TYPES = {
  groupBox: GroupBoxNode,
  cardTile: CardTileNode,
};

function DeckGraphTabContent({ format, entries, onInspectCard }: DeckGraphTabProps) {
  const { fitView } = useReactFlow();
  const [graph, setGraph] = useState<DeckGraphResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [layoutResetTick, setLayoutResetTick] = useState(0);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [hideDisconnected, setHideDisconnected] = useState(false);
  const [layoutMode, setLayoutMode] = useState<GraphLayoutMode>("groups");
  const [edgeDetail, setEdgeDetail] = useState<EdgeDetailMode>("key");
  const [nodes, setNodes, onNodesChange] = useNodesState<DeckFlowNode>([]);

  const deckSignature = useMemo(
    () =>
      [...entries]
        .sort((a, b) => a.card.id - b.card.id)
        .map((entry) => `${entry.card.id}:${entry.quantity}`)
        .join("|"),
    [entries],
  );

  useEffect(() => {
    if (entries.length === 0) {
      setGraph(null);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    mylApi
      .getDeckGraph(
        {
          format,
          cards: entries.map((entry) => ({
            cardId: entry.card.id,
            quantity: entry.quantity,
          })),
        },
        controller.signal,
      )
      .then((result) => {
        setGraph(result);
        setSelectedId(null);
        setHoveredId(null);
        setCategoryFilter("all");
        setHideDisconnected(false);
        setLayoutMode("groups");
        setEdgeDetail("key");
      })
      .catch((requestError) => {
        if ((requestError as Error).name !== "AbortError") {
          setError(
            (requestError as Error).message || "No se pudo construir el grafo de sinergias.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
    // La firma evita repetir la petición cuando solo cambia la identidad del array.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckSignature, format, retryTick]);

  // Escape cierra primero el detalle, sin propagar el atajo al modal que contiene el grafo.
  useEffect(() => {
    if (selectedId === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      setSelectedId(null);
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [selectedId]);

  const visibleNodes = useMemo(
    () => (graph ? graph.nodes.filter((node) => node.tier !== "basic_gold") : []),
    [graph],
  );

  const nodeById = useMemo(() => {
    const map = new Map<number, DeckGraphNode>();
    for (const node of visibleNodes) map.set(node.card.id, node);
    return map;
  }, [visibleNodes]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (!graph) return counts;
    for (const edge of graph.edges) {
      counts.set(edge.category, (counts.get(edge.category) ?? 0) + 1);
    }
    return counts;
  }, [graph]);

  const categories = useMemo(
    () => Array.from(categoryCounts.keys()).sort((a, b) => a.localeCompare(b)),
    [categoryCounts],
  );

  const filteredEdges = useMemo(() => {
    if (!graph) return [];
    if (categoryFilter === "all") return graph.edges;
    return graph.edges.filter((edge) => edge.category === categoryFilter);
  }, [graph, categoryFilter]);

  const connectedNodeIds = useMemo(() => {
    const ids = new Set<number>();
    for (const edge of filteredEdges) {
      ids.add(edge.sourceId);
      ids.add(edge.targetId);
    }
    return ids;
  }, [filteredEdges]);

  const connectedNodes = useMemo(
    () => visibleNodes.filter((node) => connectedNodeIds.has(node.card.id)),
    [visibleNodes, connectedNodeIds],
  );

  const disconnectedNodes = useMemo(
    () =>
      visibleNodes
        .filter((node) => !connectedNodeIds.has(node.card.id))
        .sort(
          (a, b) =>
            a.card.typeName.localeCompare(b.card.typeName) ||
            a.card.name.localeCompare(b.card.name) ||
            a.card.id - b.card.id,
        ),
    [visibleNodes, connectedNodeIds],
  );

  const flowLayout = useMemo(
    () => computeFlowLayout(connectedNodes, filteredEdges, layoutMode),
    [connectedNodes, filteredEdges, layoutMode],
  );

  const keyEdgeIds = useMemo(
    () => selectKeyEdgeIds(filteredEdges, flowLayout.nodeGroupMap),
    [filteredEdges, flowLayout.nodeGroupMap],
  );

  const activeFocusId = selectedId ?? hoveredId;

  const { activeNeighbors, activeEdgeIds } = useMemo(() => {
    const neighbors = new Set<number>();
    const edgeIds = new Set<string>();
    if (activeFocusId !== null) {
      neighbors.add(activeFocusId);
      for (const edge of filteredEdges) {
        if (edge.sourceId === activeFocusId || edge.targetId === activeFocusId) {
          edgeIds.add(edge.id);
          neighbors.add(edge.sourceId);
          neighbors.add(edge.targetId);
        }
      }
    }
    return { activeNeighbors: neighbors, activeEdgeIds: edgeIds };
  }, [activeFocusId, filteredEdges]);

  const inspectedNode = useMemo(
    () => (selectedId !== null ? (nodeById.get(selectedId) ?? null) : null),
    [selectedId, nodeById],
  );

  const inspectedEdges = useMemo(() => {
    if (!inspectedNode || !graph) return [];
    return graph.edges
      .filter(
        (edge) =>
          edge.sourceId === inspectedNode.card.id || edge.targetId === inspectedNode.card.id,
      )
      .sort((a, b) => b.score - a.score);
  }, [inspectedNode, graph]);

  const coreNodes = useMemo(
    () =>
      visibleNodes
        .filter((node) => node.tier === "core")
        .sort((a, b) => b.centralityScore - a.centralityScore),
    [visibleNodes],
  );

  const layoutNodes = useMemo<DeckFlowNode[]>(() => {
    const groupNodes: DeckFlowNode[] = flowLayout.groups.map((group) => ({
      id: group.id,
      type: "groupBox",
      position: { x: group.x, y: group.y },
      data: { label: group.label, color: group.color, count: group.nodeIds.length },
      style: { width: group.width, height: group.height },
      zIndex: 0,
    }));

    const cardNodes: DeckFlowNode[] = connectedNodes.flatMap((graphNode) => {
      const placement = flowLayout.placements.get(graphNode.card.id);
      if (!placement) return [];
      return [
        {
          id: String(graphNode.card.id),
          type: "cardTile" as const,
          position: { x: placement.x, y: placement.y },
          parentId: placement.parentGroupId ?? undefined,
          extent: undefined,
          data: { graphNode, isSelected: false, isDimmed: false },
          style: { width: CARD_NODE_W, height: CARD_NODE_H },
          zIndex: 10,
        },
      ];
    });

    return [...groupNodes, ...cardNodes];
  }, [connectedNodes, flowLayout]);

  // Solo el layout o un reset reemplazan posiciones; selección y hover actualizan data aparte.
  useEffect(() => {
    setNodes(layoutNodes);
    const frame = window.requestAnimationFrame(() => {
      void fitView({ padding: 0.14, duration: 250 });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [layoutNodes, layoutResetTick, fitView, setNodes]);

  useEffect(() => {
    setNodes((currentNodes) =>
      currentNodes.map((node) => {
        if (node.type !== "cardTile") return node;
        const cardId = Number(node.id);
        const isSelected = selectedId === cardId;
        const isDimmed = activeFocusId !== null && !activeNeighbors.has(cardId);
        if (node.data.isSelected === isSelected && node.data.isDimmed === isDimmed) {
          return node;
        }
        return { ...node, data: { ...node.data, isSelected, isDimmed } };
      }),
    );
  }, [
    activeFocusId,
    activeNeighbors,
    selectedId,
    layoutNodes,
    layoutResetTick,
    setNodes,
  ]);

  const edges = useMemo<Edge[]>(() => {
    const groupPositions = new Map<string, Point>();
    for (const node of nodes) {
      if (node.type === "groupBox") groupPositions.set(node.id, node.position);
    }

    const cardCenters = new Map<number, Point>();
    for (const node of nodes) {
      if (node.type !== "cardTile") continue;
      const parentPosition = node.parentId ? groupPositions.get(node.parentId) : undefined;
      cardCenters.set(Number(node.id), {
        x: (parentPosition?.x ?? 0) + node.position.x + CARD_NODE_W / 2,
        y: (parentPosition?.y ?? 0) + node.position.y + CARD_NODE_H / 2,
      });
    }

    return filteredEdges.flatMap((graphEdge) => {
      const isActiveEdge = activeFocusId !== null && activeEdgeIds.has(graphEdge.id);
      if (
        activeFocusId === null &&
        edgeDetail === "key" &&
        !keyEdgeIds.has(graphEdge.id)
      ) {
        return [];
      }

      const sourcePosition = cardCenters.get(graphEdge.sourceId);
      const targetPosition = cardCenters.get(graphEdge.targetId);
      if (!sourcePosition || !targetPosition) return [];

      const handles = pickBestHandles(sourcePosition, targetPosition);
      const isInterGroup =
        flowLayout.nodeGroupMap.get(graphEdge.sourceId) !==
        flowLayout.nodeGroupMap.get(graphEdge.targetId);
      const baseStrokeWidth = Math.max(1.5, Math.min(3.8, graphEdge.score / 25));

      return [
        {
          id: graphEdge.id,
          source: String(graphEdge.sourceId),
          target: String(graphEdge.targetId),
          sourceHandle: `s-${handles.sourceHandle}`,
          targetHandle: `t-${handles.targetHandle}`,
          type: "default",
          animated: isActiveEdge,
          zIndex: isActiveEdge ? 20 : 0,
          style: {
            stroke: getCategoryColor(graphEdge.category),
            strokeWidth: isActiveEdge ? baseStrokeWidth + 1 : baseStrokeWidth,
            strokeOpacity: isActiveEdge ? 0.95 : isInterGroup ? 0.42 : 0.72,
            strokeDasharray: isInterGroup && !isActiveEdge ? "5 4" : undefined,
            opacity: activeFocusId !== null && !isActiveEdge ? 0.08 : 1,
          },
        },
      ];
    });
  }, [
    activeEdgeIds,
    activeFocusId,
    edgeDetail,
    filteredEdges,
    flowLayout.nodeGroupMap,
    keyEdgeIds,
    nodes,
  ]);

  const handleResetLayout = () => {
    setLayoutMode("groups");
    setEdgeDetail("key");
    setCategoryFilter("all");
    setHideDisconnected(false);
    setSelectedId(null);
    setHoveredId(null);
    setLayoutResetTick((tick) => tick + 1);
  };

  const selectCard = (cardId: number) => {
    setSelectedId((currentId) => (currentId === cardId ? null : cardId));
  };

  if (entries.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-[#23232A] bg-[#121215] p-10 text-center text-xs text-[#A1A1AA]">
        Agrega cartas a tu mazo para visualizar su Grafo de Sinergias, cartas Core y Flex Slots.
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-500/35 bg-rose-950/20 p-4 text-xs text-rose-200">
        <span>{error}</span>
        <button
          type="button"
          onClick={() => setRetryTick((tick) => tick + 1)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-rose-500/40 px-2.5 py-1 font-medium hover:bg-rose-500/15"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reintentar
        </button>
      </div>
    );
  }

  if (loading && !graph) {
    return (
      <div className="space-y-3">
        <div className="h-20 animate-pulse rounded-lg border border-[#23232A] bg-[#121215]" />
        <div className="h-[680px] animate-pulse rounded-lg border border-[#23232A] bg-[#121215]" />
      </div>
    );
  }

  if (!graph) return null;

  return (
    <div className="space-y-3">
      <div className="space-y-2.5 rounded-lg border border-[#23232A] bg-[#121215] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border-2 border-[#E5A93B] bg-[#E5A93B]/20" />
              <span className="text-[#71717A]">Core:</span>
              <strong className="font-mono tabular-nums text-[#E5A93B]">
                {graph.summary.coreCount}
              </strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border-2 border-sky-400 bg-sky-400/20" />
              <span className="text-[#71717A]">Soporte:</span>
              <strong className="font-mono tabular-nums text-sky-300">
                {graph.summary.supportCount}
              </strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border border-dashed border-[#71717A] bg-[#27272A]" />
              <span className="text-[#71717A]">Sin conexión:</span>
              <strong className="font-mono tabular-nums text-[#A1A1AA]">
                {disconnectedNodes.length}
              </strong>
            </span>
            <span className="hidden h-3.5 w-px bg-[#23232A] sm:inline-block" />
            <span>
              <span className="text-[#71717A]">Conexiones: </span>
              <strong className="font-mono tabular-nums text-[#F4F4F6]">
                {filteredEdges.length}
              </strong>
            </span>
            <span>
              <span className="text-[#71717A]">Densidad: </span>
              <strong className="font-mono tabular-nums text-[#F4F4F6]">
                {(graph.summary.density * 100).toFixed(1)}%
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                Vista:
              </span>
              <div
                className="inline-flex items-center rounded-md border border-[#23232A] bg-[#0B0B0D] p-0.5"
                role="group"
                aria-label="Vista del grafo"
              >
                <button
                  type="button"
                  onClick={() => setLayoutMode("groups")}
                  aria-pressed={layoutMode === "groups"}
                  className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                    layoutMode === "groups"
                      ? "bg-[#E5A93B]/15 text-[#E5A93B]"
                      : "text-[#A1A1AA] hover:bg-[#19191E] hover:text-[#F4F4F6]"
                  }`}
                >
                  Por Grupos
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutMode("rings")}
                  aria-pressed={layoutMode === "rings"}
                  className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                    layoutMode === "rings"
                      ? "bg-[#E5A93B]/15 text-[#E5A93B]"
                      : "text-[#A1A1AA] hover:bg-[#19191E] hover:text-[#F4F4F6]"
                  }`}
                >
                  Anillos Core
                </button>
              </div>
            </div>

            <div className="inline-flex items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                Líneas:
              </span>
              <div
                className="inline-flex items-center rounded-md border border-[#23232A] bg-[#0B0B0D] p-0.5"
                role="group"
                aria-label="Detalle de conexiones"
              >
                <button
                  type="button"
                  onClick={() => setEdgeDetail("key")}
                  aria-pressed={edgeDetail === "key"}
                  className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                    edgeDetail === "key"
                      ? "bg-[#E5A93B]/15 text-[#E5A93B]"
                      : "text-[#A1A1AA] hover:bg-[#19191E] hover:text-[#F4F4F6]"
                  }`}
                >
                  Conexiones clave
                </button>
                <button
                  type="button"
                  onClick={() => setEdgeDetail("all")}
                  aria-pressed={edgeDetail === "all"}
                  className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                    edgeDetail === "all"
                      ? "bg-[#E5A93B]/15 text-[#E5A93B]"
                      : "text-[#A1A1AA] hover:bg-[#19191E] hover:text-[#F4F4F6]"
                  }`}
                >
                  Todas
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setHideDisconnected((hidden) => !hidden)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                hideDisconnected
                  ? "border-[#E5A93B]/50 bg-[#E5A93B]/15 text-[#E5A93B]"
                  : "border-[#23232A] bg-[#0B0B0D] text-[#A1A1AA] hover:border-[#34343E] hover:text-[#F4F4F6]"
              }`}
            >
              {hideDisconnected ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
              {hideDisconnected ? "Mostrar sin conexión" : "Ocultar sin conexión"}
            </button>

            <button
              type="button"
              onClick={() => void fitView({ padding: 0.14, duration: 250 })}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#23232A] bg-[#0B0B0D] px-2.5 py-1 text-[11px] font-medium text-[#A1A1AA] transition-colors hover:border-[#34343E] hover:text-[#F4F4F6]"
            >
              <Maximize2 className="h-3.5 w-3.5" /> Ajustar vista
            </button>

            <button
              type="button"
              onClick={handleResetLayout}
              className="inline-flex items-center gap-1 rounded-md border border-[#23232A] bg-[#19191E] px-2.5 py-1 text-[11px] font-medium text-[#A1A1AA] transition-colors hover:border-[#34343E] hover:text-[#F4F4F6]"
              title="Restaurar posiciones, filtros y zoom"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#23232A]/80 pt-2">
          <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
            Sinergias:
          </span>
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              categoryFilter === "all"
                ? "border-[#E5A93B] bg-[#E5A93B]/15 text-[#E5A93B]"
                : "border-[#23232A] bg-[#0B0B0D] text-[#A1A1AA] hover:text-[#F4F4F6]"
            }`}
          >
            Todas ({graph.edges.length})
          </button>
          {categories.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setCategoryFilter(category)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                categoryFilter === category
                  ? "border-[#34343E] bg-[#222228] text-[#F4F4F6]"
                  : "border-[#23232A] bg-[#0B0B0D] text-[#A1A1AA] hover:text-[#F4F4F6]"
              }`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: getCategoryColor(category) }}
              />
              {category}
              <span className="font-mono text-[10px] text-[#71717A]">
                {categoryCounts.get(category) ?? 0}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="relative h-[600px] overflow-hidden rounded-xl border border-[#23232A] bg-[#0B0B0D] sm:h-[650px] lg:h-[680px]">
        <ReactFlow
          className="dark"
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          onNodesChange={onNodesChange}
          onNodeClick={(_, node) => {
            if (node.type === "cardTile") selectCard(Number(node.id));
          }}
          onNodeMouseEnter={(_, node) => {
            if (node.type === "cardTile") setHoveredId(Number(node.id));
          }}
          onNodeMouseLeave={(_, node) => {
            if (node.type !== "cardTile") return;
            const cardId = Number(node.id);
            setHoveredId((currentId) => (currentId === cardId ? null : currentId));
          }}
          onPaneClick={() => setSelectedId(null)}
          fitView
          fitViewOptions={{ padding: 0.14 }}
          minZoom={0.25}
          maxZoom={1.8}
          nodesConnectable={false}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={24} size={1.2} color="#27272A" />
          <Controls showInteractive={false} />
          <MiniMap
            pannable
            zoomable
            nodeColor={(node) => {
              const group = flowLayout.groups.find((candidate) => candidate.id === node.id);
              if (group) return `${group.color}66`;
              return TIER_META[nodeById.get(Number(node.id))?.tier ?? "flex"].color;
            }}
            maskColor="rgba(11,11,13,0.75)"
            style={{ backgroundColor: "#121215", border: "1px solid #23232A" }}
          />
        </ReactFlow>

        {connectedNodes.length === 0 ? (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-6">
            <div className="max-w-sm rounded-xl border border-[#23232A] bg-[#121215]/95 px-5 py-4 text-center shadow-xl">
              <Network className="mx-auto h-6 w-6 text-[#71717A]" />
              <p className="mt-2 text-sm font-semibold text-[#F4F4F6]">
                No hay sinergias para el filtro actual
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                Selecciona otra categoría o “Todas” para volver a visualizar conexiones.
              </p>
            </div>
          </div>
        ) : null}

        {inspectedNode ? (
          <div
            onPointerDown={(event) => event.stopPropagation()}
            className="absolute right-3 top-3 z-30 flex max-h-[calc(100%-24px)] w-[330px] flex-col overflow-hidden rounded-xl border border-[#34343E] bg-[#121215]/95 shadow-2xl shadow-black/70 backdrop-blur-md sm:w-[360px]"
            role="dialog"
            aria-label={`Detalles de ${inspectedNode.card.name}`}
          >
            <div className="flex items-start gap-3 border-b border-[#23232A] bg-[#16161B] p-3.5">
              <button
                type="button"
                onClick={() => onInspectCard(inspectedNode.card)}
                className="h-16 w-12 shrink-0 overflow-hidden rounded border border-[#23232A] bg-[#0B0B0D] transition-transform hover:scale-105"
                title="Ver ficha completa"
              >
                {inspectedNode.card.imageUrl ? (
                  <img
                    src={inspectedNode.card.imageUrl}
                    alt={inspectedNode.card.name}
                    className={`h-full w-full object-cover ${
                      !connectedNodeIds.has(inspectedNode.card.id) ? "grayscale" : ""
                    }`}
                  />
                ) : null}
              </button>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {connectedNodeIds.has(inspectedNode.card.id) ? (
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${TIER_META[inspectedNode.tier].badgeClass}`}
                    >
                      {TIER_META[inspectedNode.tier].label}
                    </span>
                  ) : (
                    <span className="rounded border border-[#3F3F46] bg-[#27272A] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[#A1A1AA]">
                      SIN CONEXIÓN
                    </span>
                  )}
                  <span className="font-mono text-[10px] tabular-nums text-[#A1A1AA]">
                    Centralidad {inspectedNode.centralityScore}/100
                  </span>
                </div>
                <h3 className="mt-1 truncate text-sm font-bold text-[#F4F4F6]">
                  {inspectedNode.card.name}
                </h3>
                <p className="font-mono text-[10px] tabular-nums text-[#71717A]">
                  ×{inspectedNode.quantity} · {inspectedNode.card.typeName}
                  {inspectedNode.card.cost !== null ? ` · C:${inspectedNode.card.cost}` : ""}
                  {inspectedNode.engineRoles.length > 0
                    ? ` · Motor: ${inspectedNode.engineRoles.join(", ")}`
                    : ""}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Cerrar detalles de carta"
                className="rounded-md border border-[#23232A] bg-[#0B0B0D] p-1 text-[#A1A1AA] transition-colors hover:border-[#34343E] hover:text-[#F4F4F6]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="border-b border-[#23232A] bg-[#0B0B0D]/70 p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#F4F4F6]">
                <AlertTriangle
                  className={`h-3.5 w-3.5 ${
                    inspectedNode.removalImpact.brokenSynergies >= 3 ||
                    inspectedNode.removalImpact.affectedEngines > 0
                      ? "text-amber-400"
                      : "text-[#71717A]"
                  }`}
                />
                ¿Qué pasa si sacas esta carta?
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div className="rounded border border-[#23232A] bg-[#121215] p-1.5">
                  <div className="font-mono text-sm font-bold tabular-nums text-[#F4F4F6]">
                    {inspectedNode.removalImpact.brokenSynergies}
                  </div>
                  <div className="text-[10px] text-[#71717A]">Sinergias rotas</div>
                </div>
                <div className="rounded border border-[#23232A] bg-[#121215] p-1.5">
                  <div className="font-mono text-sm font-bold tabular-nums text-rose-300">
                    {inspectedNode.removalImpact.orphanedCardIds.length}
                  </div>
                  <div className="text-[10px] text-[#71717A]">Quedan aisladas</div>
                </div>
                <div className="rounded border border-[#23232A] bg-[#121215] p-1.5">
                  <div className="font-mono text-sm font-bold tabular-nums text-[#E5A93B]">
                    {inspectedNode.removalImpact.affectedEngines}
                  </div>
                  <div className="text-[10px] text-[#71717A]">Motores 3+</div>
                </div>
              </div>

              {inspectedNode.removalImpact.orphanedCardIds.length > 0 ? (
                <div className="mt-2">
                  <p className="text-[10px] text-[#A1A1AA]">
                    Cartas que perderían su único soporte:
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {inspectedNode.removalImpact.orphanedCardIds.map((orphanId) => {
                      const orphan = nodeById.get(orphanId);
                      if (!orphan) return null;
                      return (
                        <button
                          key={orphanId}
                          type="button"
                          onClick={() => setSelectedId(orphanId)}
                          className="rounded border border-rose-500/35 bg-rose-500/10 px-1.5 py-0.5 text-[10px] text-rose-200 hover:bg-rose-500/20"
                        >
                          {orphan.card.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[#71717A]">
                Conexiones detectadas ({inspectedEdges.length})
              </p>
              {inspectedEdges.length === 0 ? (
                <p className="rounded-md border border-dashed border-[#23232A] bg-[#0B0B0D] p-2.5 text-xs leading-relaxed text-[#A1A1AA]">
                  Esta carta no tiene sinergias directas detectadas con otras cartas del mazo.
                  Funciona de forma independiente (candidata a Flex Slot o Tech).
                </p>
              ) : (
                <div className="space-y-2">
                  {inspectedEdges.map((edge) => {
                    const otherId =
                      edge.sourceId === inspectedNode.card.id ? edge.targetId : edge.sourceId;
                    const other = nodeById.get(otherId);
                    if (!other) return null;
                    return (
                      <div
                        key={edge.id}
                        className="rounded-md border border-[#23232A] bg-[#0B0B0D] p-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedId(otherId)}
                            className="truncate text-left text-xs font-semibold text-[#F4F4F6] hover:text-[#E5A93B]"
                          >
                            ↔ {other.card.name}
                          </button>
                          <span
                            className="shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold"
                            style={{
                              backgroundColor: `${getCategoryColor(edge.category)}22`,
                              color: getCategoryColor(edge.category),
                            }}
                          >
                            {edge.category}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-[#A1A1AA]">
                          {edge.explanation}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="border-t border-[#23232A] bg-[#16161B] p-2.5">
              <button
                type="button"
                onClick={() => onInspectCard(inspectedNode.card)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[#34343E] bg-[#19191E] px-3 py-1.5 text-xs font-semibold text-[#F4F4F6] transition-colors hover:border-[#E5A93B] hover:text-[#E5A93B]"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Ver ficha completa
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {!hideDisconnected && disconnectedNodes.length > 0 ? (
        <section className="rounded-xl border border-[#23232A] bg-[#121215] p-3.5">
          <div>
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
              SIN CONEXIÓN / FLEX SLOTS ({disconnectedNodes.length})
            </h4>
            <p className="mt-0.5 text-[11px] text-[#71717A]">
              Sin sinergias en el filtro actual; candidatas flexibles para ajustar el mazo.
            </p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {disconnectedNodes.map((node) => (
              <button
                key={node.card.id}
                type="button"
                onClick={() => selectCard(node.card.id)}
                className={`flex w-[190px] items-center gap-2 rounded-lg border bg-[#0B0B0D] p-2 text-left transition-colors ${
                  selectedId === node.card.id
                    ? "border-[#E5A93B] bg-[#E5A93B]/5"
                    : "border-[#23232A] hover:border-[#52525B]"
                }`}
              >
                <span className="h-12 w-9 shrink-0 overflow-hidden rounded bg-[#0B0B0D]">
                  {node.card.imageUrl ? (
                    <img
                      src={node.card.imageUrl}
                      alt=""
                      className="h-full w-full object-cover object-top grayscale"
                    />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-[11px] font-semibold leading-tight text-[#D4D4D8]">
                    {node.card.name}
                  </span>
                  <span className="mt-1 block truncate font-mono text-[9px] tabular-nums text-[#71717A]">
                    ×{node.quantity} · {node.card.typeName}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <section className="rounded-xl border border-[#23232A] bg-[#121215] p-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#E5A93B]">
              Núcleo Core ({coreNodes.length})
            </h4>
            <p className="mt-0.5 text-[11px] text-[#71717A]">
              Cartas estructurales ordenadas por centralidad.
            </p>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {coreNodes.length === 0 ? (
            <span className="text-xs text-[#71717A]">Sin núcleo detectado aún.</span>
          ) : (
            coreNodes.map((node) => (
              <button
                key={node.card.id}
                type="button"
                onClick={() => selectCard(node.card.id)}
                className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                  selectedId === node.card.id
                    ? "border-[#E5A93B] bg-[#E5A93B]/20 text-[#E5A93B]"
                    : "border-[#23232A] bg-[#0B0B0D] text-[#F4F4F6] hover:border-[#E5A93B]/50"
                }`}
              >
                {node.card.name}{" "}
                <span className="font-mono text-[10px] tabular-nums text-[#E5A93B]">
                  {node.centralityScore}
                </span>
              </button>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

export function DeckGraphTab(props: DeckGraphTabProps) {
  return (
    <ReactFlowProvider>
      <DeckGraphTabContent {...props} />
    </ReactFlowProvider>
  );
}
