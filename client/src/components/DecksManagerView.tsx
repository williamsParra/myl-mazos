import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns3,
  Copy,
  Download,
  FilePlus2,
  GripVertical,
  History,
  ImageDown,
  LayoutGrid,
  List,
  Loader2,
  Minus,
  Package,
  PanelBottom,
  PanelRight,
  PanelRightClose,
  Plus,
  Printer,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useDeckDragDrop } from "../hooks/useDeckDragDrop";
import type {
  CardDTO,
  CatalogMetaResponse,
  DeckCardEntry,
  DeckFormatMode,
  DeckStatsResult,
  DeckSummaryDTO,
  DeckValidationResult,
} from "../types/myl";
import { DeckCurveView } from "./editor/DeckCurveView";
import { DeckLiveHud } from "./editor/DeckLiveHud";
import { InlineCardBrowser } from "./editor/InlineCardBrowser";
import { CardHoverPreview, useCardHoverPreview } from "./shared/CardHoverPreview";
import { exportDeckVisualPng, printTournamentDeckSheet } from "../utils/deckExportImage";
import { computeDeckLiveSignals } from "../utils/deckLiveSignals";
import { groupDeckByTacticalRole, type TacticalRoleKey } from "../utils/tacticalRoles";

interface DecksManagerViewProps {
  savedDecks: DeckSummaryDTO[];
  loading: boolean;
  error: string | null;
  activeDeckId: string | null;
  activeDeckName: string;
  activeDeckFormat: DeckFormatMode;
  activeDeckEntries: DeckCardEntry[];
  maybeboardEntries?: DeckCardEntry[];
  deckQuantities: Map<number, number>;
  inventoryQuantities?: Map<number, number>;
  validation: DeckValidationResult | null;
  stats: DeckStatsResult | null;
  meta: CatalogMetaResponse | null;
  savingDeck: boolean;
  busyDeckId: string | null;
  onRetryLoad: () => void;
  onSelectDeck: (deckId: string) => void;
  onCreateNewDeck: () => void;
  onDeckNameChange: (name: string) => void;
  onDeckFormatChange: (format: DeckFormatMode) => void;
  onAddCard: (card: CardDTO) => void;
  onRemoveCard: (cardId: number) => void;
  onAddToMaybeboard?: (card: CardDTO) => void;
  onRemoveFromMaybeboard?: (cardId: number) => void;
  onPromoteFromMaybeboard?: (card: CardDTO) => void;
  onSaveActiveDeck: () => void;
  onAnalyzeActiveDeck: () => void;
  onOpenSnapshots?: () => void;
  onOpenMissingCards?: () => void;
  onOpenImport: () => void;
  onInspectCard: (card: CardDTO) => void;
  onExportDeck: (name: string, cards: DeckCardEntry[]) => void;
  onDuplicateDeck: (deckId: string) => Promise<void>;
  onDeleteDeck: (deckId: string) => Promise<void>;
}

type GroupMode = "type" | "cost" | "role";
type DisplayMode = "curve" | "stacks" | "expanded" | "list";
type CardDensity = "sm" | "md" | "lg";
type BrowserLayout = "side" | "bottom" | "hidden";

const CURVE_COLUMNS: Array<{
  key: string;
  label: string;
  match: (e: DeckCardEntry) => boolean;
}> = [
  { key: "oro", label: "Oros", match: (e) => e.card.typeSlug === "oro" },
  {
    key: "0-1",
    label: "Coste 0–1",
    match: (e) => e.card.typeSlug !== "oro" && (e.card.cost ?? 0) <= 1,
  },
  {
    key: "2",
    label: "Coste 2",
    match: (e) => e.card.typeSlug !== "oro" && (e.card.cost ?? 0) === 2,
  },
  {
    key: "3",
    label: "Coste 3",
    match: (e) => e.card.typeSlug !== "oro" && (e.card.cost ?? 0) === 3,
  },
  {
    key: "4",
    label: "Coste 4",
    match: (e) => e.card.typeSlug !== "oro" && (e.card.cost ?? 0) === 4,
  },
  {
    key: "5+",
    label: "Coste 5+",
    match: (e) => e.card.typeSlug !== "oro" && (e.card.cost ?? 0) >= 5,
  },
];

function getGridClasses(density: CardDensity, browserLayout: BrowserLayout): string {
  const isSide = browserLayout === "side";
  if (density === "sm") {
    return isSide
      ? "grid-cols-4 sm:grid-cols-5 md:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8"
      : "grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10";
  }
  if (density === "md") {
    return isSide
      ? "grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6"
      : "grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8";
  }
  return isSide
    ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-4"
    : "grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6";
}

const TYPE_SECTIONS: Array<{ slug: string; label: string }> = [
  { slug: "aliado", label: "Aliados" },
  { slug: "talisman", label: "Talismanes" },
  { slug: "arma", label: "Armas" },
  { slug: "totem", label: "Tótems" },
  { slug: "oro", label: "Oros" },
];

const COST_SECTIONS: Array<{ key: number; label: string }> = [
  { key: -1, label: "Oros" },
  { key: 0, label: "Coste 0" },
  { key: 1, label: "Coste 1" },
  { key: 2, label: "Coste 2" },
  { key: 3, label: "Coste 3" },
  { key: 4, label: "Coste 4" },
  { key: 5, label: "Coste 5" },
  { key: 6, label: "Coste 6+" },
];

export function DecksManagerView({
  savedDecks,
  loading,
  error,
  activeDeckId,
  activeDeckName,
  activeDeckFormat,
  activeDeckEntries,
  maybeboardEntries = [],
  deckQuantities,
  inventoryQuantities,
  validation,
  stats,
  meta,
  savingDeck,
  busyDeckId,
  onRetryLoad,
  onSelectDeck,
  onCreateNewDeck,
  onDeckNameChange,
  onDeckFormatChange,
  onAddCard,
  onRemoveCard,
  onAddToMaybeboard,
  onRemoveFromMaybeboard,
  onPromoteFromMaybeboard,
  onSaveActiveDeck,
  onAnalyzeActiveDeck,
  onOpenSnapshots,
  onOpenMissingCards,
  onOpenImport,
  onInspectCard,
  onExportDeck,
  onDuplicateDeck,
  onDeleteDeck,
}: DecksManagerViewProps) {
  const [groupMode, setGroupMode] = useState<GroupMode>("type");
  const [displayMode, setDisplayMode] = useState<DisplayMode>("stacks");
  const [cardDensity, setCardDensity] = useState<CardDensity>("sm");
  const [browserLayout, setBrowserLayout] = useState<BrowserLayout>("side");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [maybeboardOpen, setMaybeboardOpen] = useState(true);
  const { hoverPreview, scheduleHoverPreview, clearHoverPreview } = useCardHoverPreview();

  // Al entrar a Mis Mazos, si no hay mazo cargado todavía y existen mazos guardados, cargar el primero automáticamente
  useEffect(() => {
    if (!loading && activeDeckId === null && activeDeckEntries.length === 0 && savedDecks.length > 0) {
      const first = savedDecks[0];
      if (first) onSelectDeck(first.id);
    }
  }, [loading, activeDeckId, activeDeckEntries.length, savedDecks, onSelectDeck]);

  // Resetear confirmación de borrado al cambiar de mazo
  useEffect(() => {
    setConfirmDelete(false);
  }, [activeDeckId]);

  const {
    dragging,
    overZone,
    startDrag,
    endDrag,
    deckDropHandlers,
    removeDropHandlers,
  } = useDeckDragDrop({ onAddCard, onRemoveCard });

  const totalCards = useMemo(
    () => activeDeckEntries.reduce((sum, e) => sum + e.quantity, 0),
    [activeDeckEntries],
  );

  const missingInInventoryCount = useMemo(() => {
    if (!inventoryQuantities) return 0;
    let missing = 0;
    for (const e of activeDeckEntries) {
      const owned = inventoryQuantities.get(e.card.id) ?? 0;
      if (owned < e.quantity) missing += e.quantity - owned;
    }
    return missing;
  }, [activeDeckEntries, inventoryQuantities]);

  // Detectar raza y edición dominantes del mazo activo para el filtro "Compatibles" del buscador
  const { detectedRaceSlug, detectedEditionSlug } = useMemo(() => {
    const races = new Map<string, number>();
    const editions = new Map<string, number>();
    for (const e of activeDeckEntries) {
      if (e.card.typeSlug === "aliado" && e.card.raceSlug && e.card.raceSlug !== "noraza") {
        races.set(e.card.raceSlug, (races.get(e.card.raceSlug) ?? 0) + e.quantity);
      }
      if (e.card.editionSlug) {
        editions.set(e.card.editionSlug, (editions.get(e.card.editionSlug) ?? 0) + e.quantity);
      }
    }
    let topRace: string | null = null;
    let maxR = 0;
    for (const [r, c] of races) {
      if (c > maxR) {
        maxR = c;
        topRace = r;
      }
    }
    let topEd: string | null = null;
    let maxE = 0;
    for (const [ed, c] of editions) {
      if (c > maxE) {
        maxE = c;
        topEd = ed;
      }
    }
    return { detectedRaceSlug: topRace, detectedEditionSlug: topEd };
  }, [activeDeckEntries]);

  // Columnas por curva para la Vista Curva (pilas solapadas estilo Moxfield/Arena)
  const curveColumns = useMemo(() => {
    const sorted = [...activeDeckEntries].sort(
      (a, b) =>
        (a.card.typeSlug === "aliado" ? 0 : 1) - (b.card.typeSlug === "aliado" ? 0 : 1) ||
        (a.card.cost ?? -1) - (b.card.cost ?? -1) ||
        a.card.name.localeCompare(b.card.name),
    );
    const cols = CURVE_COLUMNS.map((col) => {
      const items = sorted.filter(col.match);
      const count = items.reduce((s, e) => s + e.quantity, 0);
      return { key: col.key, label: col.label, items, count };
    }).filter((c) => c.items.length > 0);
    const maxCount = Math.max(1, ...cols.map((c) => c.count));
    return cols.map((c) => ({ ...c, pct: Math.round((c.count / maxCount) * 100) }));
  }, [activeDeckEntries]);

  // Señales tácticas en vivo (calculadas en cliente en <1ms)
  const liveSignals = useMemo(
    () => computeDeckLiveSignals(activeDeckEntries, activeDeckFormat),
    [activeDeckEntries, activeDeckFormat],
  );

  const handleFocusRole = (role: TacticalRoleKey) => {
    if (displayMode === "curve") setDisplayMode("stacks");
    setGroupMode("role");
    requestAnimationFrame(() => {
      document
        .getElementById(`deck-role-section-${role}`)
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  };

  // Secciones agrupadas del mazo
  const groupedSections = useMemo((): Array<{
    key: string;
    label: string;
    description?: string;
    count: number;
    items: DeckCardEntry[];
  }> => {
    if (groupMode === "role") {
      return groupDeckByTacticalRole(activeDeckEntries).map((sec) => ({
        key: sec.key,
        label: sec.label,
        description: sec.description,
        count: sec.count,
        items: sec.items,
      }));
    }

    const sorted = [...activeDeckEntries].sort(
      (a, b) => (a.card.cost ?? -1) - (b.card.cost ?? -1) || a.card.name.localeCompare(b.card.name),
    );

    if (groupMode === "type") {
      return TYPE_SECTIONS.map((sec) => {
        const items = sorted.filter((e) => e.card.typeSlug === sec.slug);
        return {
          key: sec.slug,
          label: sec.label,
          count: items.reduce((s, e) => s + e.quantity, 0),
          items,
        };
      }).filter((sec) => sec.count > 0);
    }

    return COST_SECTIONS.map((sec) => {
      const items = sorted.filter((e) => {
        if (sec.key === -1) return e.card.typeSlug === "oro";
        if (e.card.typeSlug === "oro") return false;
        const c = e.card.cost ?? 0;
        return sec.key === 6 ? c >= 6 : c === sec.key;
      });
      return {
        key: String(sec.key),
        label: sec.label,
        count: items.reduce((s, e) => s + e.quantity, 0),
        items,
      };
    }).filter((sec) => sec.count > 0);
  }, [activeDeckEntries, groupMode]);

  const errorIssues = validation?.issues.filter((i) => i.severity === "error") ?? [];
  const isValid = validation?.isValid ?? totalCards === 50;
  const maxCurveCount = Math.max(1, ...(stats?.costCurve.map((c) => c.count) ?? [1]));

  const isDraggingFromCatalog = dragging?.source === "catalog";
  const isDraggingFromDeck = dragging?.source === "deck";

  return (
    <div className="flex h-[calc(100vh-57px)] flex-col overflow-hidden bg-[#0B0B0D]">
      {/* 1. Topbar compacta del Editor de Mazos */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#23232A] bg-[#121215] px-4 py-2.5">
        {/* Izquierda: selector de mazo + nombre inline + formato */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <select
            value={activeDeckId ?? "__draft__"}
            onChange={(e) => {
              const val = e.target.value;
              if (val === "__new__") onCreateNewDeck();
              else if (val !== "__draft__") onSelectDeck(val);
            }}
            aria-label="Seleccionar mazo guardado"
            className="max-w-[200px] rounded-md border border-[#23232A] bg-[#19191E] px-2.5 py-1.5 text-xs font-semibold text-[#F4F4F6] transition-colors duration-150 focus:border-[#E5A93B] focus:outline-none"
          >
            {activeDeckId === null && (
              <option value="__draft__">Borrador sin guardar</option>
            )}
            {savedDecks.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.totalCards})
              </option>
            ))}
            <option value="__new__">+ Nuevo mazo vacío</option>
          </select>

          <input
            type="text"
            value={activeDeckName}
            onChange={(e) => onDeckNameChange(e.target.value)}
            placeholder="Nombre del mazo…"
            aria-label="Nombre del mazo"
            className="w-44 rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-[#F4F4F6] placeholder-[#71717A] transition-colors duration-150 hover:border-[#23232A] hover:bg-[#19191E] focus:border-[#E5A93B] focus:bg-[#0B0B0D] focus:outline-none sm:w-52"
          />

          <select
            value={activeDeckFormat}
            onChange={(e) => onDeckFormatChange(e.target.value as DeckFormatMode)}
            aria-label="Formato del mazo"
            className="rounded-md border border-[#23232A] bg-[#0B0B0D] px-2 py-1.5 text-xs text-[#A1A1AA] focus:border-[#E5A93B] focus:outline-none"
          >
            <option value="racial-edicion">Racial Edición</option>
            <option value="racial-libre">Racial Libre</option>
            <option value="libre">Libre</option>
          </select>
        </div>

        {/* Derecha: contador 50/50 + mini-curva + acciones */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Salud del mazo + mini curva */}
          <div className="flex items-center gap-3 rounded-md border border-[#23232A] bg-[#0B0B0D] px-2.5 py-1">
            <span
              className={`inline-flex items-center gap-1 font-mono text-xs font-bold ${
                isValid && totalCards === 50
                  ? "text-emerald-400"
                  : totalCards > 50 || errorIssues.length > 0
                    ? "text-rose-400"
                    : "text-[#E5A93B]"
              }`}
              title={
                errorIssues.length > 0
                  ? errorIssues.map((i) => i.message).join(" · ")
                  : "Mazo válido"
              }
            >
              {isValid && totalCards === 50 ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5" />
              )}
              {totalCards}/50
            </span>

            {stats && (
              <div
                className="hidden items-end gap-0.5 sm:flex"
                title="Curva de coste (0 a 6+)"
              >
                {stats.costCurve.map((b) => {
                  const h = Math.max(2, Math.round((b.count / maxCurveCount) * 18));
                  return (
                    <div
                      key={b.cost}
                      className="w-1.5 rounded-t-[1px] bg-[#E5A93B]/75"
                      style={{ height: `${h}px` }}
                    />
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onAnalyzeActiveDeck}
            disabled={totalCards === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#34343E] bg-[#19191E] px-2.5 py-1.5 text-xs font-semibold text-[#F4F4F6] transition-colors duration-150 hover:border-[#E5A93B] hover:text-[#E5A93B] disabled:opacity-40"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Analizar
          </button>

          {onOpenMissingCards && (
            <button
              type="button"
              onClick={onOpenMissingCards}
              disabled={totalCards === 0}
              title="Ver qué cartas de este mazo ya tienes en inventario y cuáles te faltan"
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors duration-150 disabled:opacity-40 ${
                totalCards > 0 && missingInInventoryCount === 0
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                  : "border-[#34343E] bg-[#19191E] text-[#A1A1AA] hover:border-[#E5A93B] hover:text-[#F4F4F6]"
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              <span className="font-mono tabular-nums">
                {missingInInventoryCount === 0 && totalCards > 0
                  ? "Completo"
                  : `Faltan ${missingInInventoryCount}`}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onSaveActiveDeck}
            disabled={savingDeck || totalCards === 0}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#E5A93B] px-3 py-1.5 text-xs font-bold text-[#0B0B0D] transition-colors duration-150 hover:bg-[#EFC062] disabled:opacity-40"
          >
            {savingDeck ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Guardar
          </button>

          {/* Acciones secundarias compactas */}
          <div className="flex items-center gap-1 border-l border-[#23232A] pl-2">
            <button
              type="button"
              onClick={onCreateNewDeck}
              title="Nuevo mazo"
              aria-label="Nuevo mazo"
              className="rounded-md p-1.5 text-[#A1A1AA] transition-colors duration-150 hover:bg-[#19191E] hover:text-[#F4F4F6]"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onOpenImport}
              title="Importar lista desde texto"
              aria-label="Importar mazo"
              className="rounded-md p-1.5 text-[#A1A1AA] transition-colors duration-150 hover:bg-[#19191E] hover:text-[#F4F4F6]"
            >
              <Upload className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={totalCards === 0}
              onClick={() => onExportDeck(activeDeckName || "Mazo", activeDeckEntries)}
              title="Exportar lista a texto"
              aria-label="Exportar mazo"
              className="rounded-md p-1.5 text-[#A1A1AA] transition-colors duration-150 hover:bg-[#19191E] hover:text-[#F4F4F6] disabled:opacity-35"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={totalCards === 0}
              onClick={() =>
                void exportDeckVisualPng({
                  deckName: activeDeckName || "Mazo Primer Bloque",
                  format: activeDeckFormat,
                  entries: activeDeckEntries,
                })
              }
              title="Descargar imagen PNG del mazo (con artes elegidos)"
              aria-label="Exportar PNG del mazo"
              className="rounded-md p-1.5 text-[#A1A1AA] transition-colors duration-150 hover:bg-[#19191E] hover:text-[#E5A93B] disabled:opacity-35"
            >
              <ImageDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={totalCards === 0}
              onClick={() =>
                printTournamentDeckSheet({
                  deckName: activeDeckName || "Mazo Primer Bloque",
                  format: activeDeckFormat,
                  entries: activeDeckEntries,
                })
              }
              title="Imprimir Hoja Oficial de Torneo (PDF)"
              aria-label="Imprimir hoja de torneo"
              className="rounded-md p-1.5 text-[#A1A1AA] transition-colors duration-150 hover:bg-[#19191E] hover:text-[#F4F4F6] disabled:opacity-35"
            >
              <Printer className="h-3.5 w-3.5" />
            </button>
            {activeDeckId && (
              <>
                {onOpenSnapshots && (
                  <button
                    type="button"
                    onClick={onOpenSnapshots}
                    title="Historial de versiones y Snapshots del mazo"
                    aria-label="Historial de snapshots"
                    className="rounded-md p-1.5 text-[#A1A1AA] transition-colors duration-150 hover:bg-[#19191E] hover:text-[#E5A93B]"
                  >
                    <History className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyDeckId === activeDeckId}
                  onClick={() => void onDuplicateDeck(activeDeckId)}
                  title="Duplicar mazo"
                  aria-label="Duplicar mazo"
                  className="rounded-md p-1.5 text-[#A1A1AA] transition-colors duration-150 hover:bg-[#19191E] hover:text-[#F4F4F6] disabled:opacity-35"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                {confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(false);
                      void onDeleteDeck(activeDeckId);
                    }}
                    className="rounded-md border border-rose-500/60 bg-rose-500/20 px-2 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/30"
                  >
                    Confirmar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    title="Eliminar mazo"
                    aria-label="Eliminar mazo"
                    className="rounded-md p-1.5 text-[#A1A1AA] transition-colors duration-150 hover:bg-rose-500/15 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* 2. Sub-barra de controles del Lienzo + posición del Buscador */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#23232A] bg-[#0B0B0D] px-4 py-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {/* Agrupar por (aplica en Pilas / 50 Cartas / Lista) */}
          {displayMode !== "curve" && (
            <div className="inline-flex rounded-md border border-[#23232A] bg-[#121215] p-0.5">
              <button
                type="button"
                onClick={() => setGroupMode("type")}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                  groupMode === "type"
                    ? "bg-[#222228] text-[#F4F4F6]"
                    : "text-[#71717A] hover:text-[#A1A1AA]"
                }`}
              >
                Por Tipo
              </button>
              <button
                type="button"
                onClick={() => setGroupMode("cost")}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                  groupMode === "cost"
                    ? "bg-[#222228] text-[#F4F4F6]"
                    : "text-[#71717A] hover:text-[#A1A1AA]"
                }`}
              >
                Por Curva
              </button>
              <button
                type="button"
                onClick={() => setGroupMode("role")}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                  groupMode === "role"
                    ? "bg-[#222228] text-[#E5A93B]"
                    : "text-[#71717A] hover:text-[#A1A1AA]"
                }`}
                title="Agrupar automáticamente por rol táctico (Oros, Control, Remoción, Robo, Cementerio, Amenazas)"
              >
                Por Rol
              </button>
            </div>
          )}

          {/* Vista */}
          <div className="inline-flex rounded-md border border-[#23232A] bg-[#121215] p-0.5">
            <button
              type="button"
              onClick={() => setDisplayMode("curve")}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                displayMode === "curve"
                  ? "bg-[#222228] text-[#E5A93B]"
                  : "text-[#71717A] hover:text-[#A1A1AA]"
              }`}
              title="Columnas por curva con pilas solapadas"
            >
              <Columns3 className="h-3 w-3" /> Curva
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode("stacks")}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                displayMode === "stacks"
                  ? "bg-[#222228] text-[#F4F4F6]"
                  : "text-[#71717A] hover:text-[#A1A1AA]"
              }`}
            >
              <LayoutGrid className="h-3 w-3" /> Pilas
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode("expanded")}
              className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                displayMode === "expanded"
                  ? "bg-[#222228] text-[#F4F4F6]"
                  : "text-[#71717A] hover:text-[#A1A1AA]"
              }`}
            >
              50 Cartas
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode("list")}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                displayMode === "list"
                  ? "bg-[#222228] text-[#F4F4F6]"
                  : "text-[#71717A] hover:text-[#A1A1AA]"
              }`}
            >
              <List className="h-3 w-3" /> Lista
            </button>
          </div>

          {/* Tamaño / Densidad de cartas S / M / L */}
          {displayMode !== "list" && (
            <div
              className="inline-flex items-center rounded-md border border-[#23232A] bg-[#121215] p-0.5"
              title="Tamaño de cartas en el mazo"
            >
              {(["sm", "md", "lg"] as const).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setCardDensity(size)}
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase transition-colors duration-150 ${
                    cardDensity === size
                      ? "bg-[#222228] text-[#E5A93B]"
                      : "text-[#71717A] hover:text-[#A1A1AA]"
                  }`}
                >
                  {size === "sm" ? "S" : size === "md" ? "M" : "L"}
                </button>
              ))}
            </div>
          )}

          <span className="hidden text-[11px] text-[#71717A] xl:inline">
            Clic derecho: quitar 1 · Hover: vista rápida
          </span>
        </div>

        {/* Layout del buscador integrado */}
        <div className="inline-flex items-center gap-1 rounded-md border border-[#23232A] bg-[#121215] p-0.5">
          <button
            type="button"
            onClick={() => setBrowserLayout("side")}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
              browserLayout === "side"
                ? "bg-[#222228] text-[#E5A93B]"
                : "text-[#71717A] hover:text-[#A1A1AA]"
            }`}
            title="Buscador al lado derecho"
          >
            <PanelRight className="h-3 w-3" /> Al lado
          </button>
          <button
            type="button"
            onClick={() => setBrowserLayout("bottom")}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
              browserLayout === "bottom"
                ? "bg-[#222228] text-[#E5A93B]"
                : "text-[#71717A] hover:text-[#A1A1AA]"
            }`}
            title="Buscador abajo"
          >
            <PanelBottom className="h-3 w-3" /> Abajo
          </button>
          <button
            type="button"
            onClick={() => setBrowserLayout("hidden")}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
              browserLayout === "hidden"
                ? "bg-[#222228] text-[#E5A93B]"
                : "text-[#71717A] hover:text-[#A1A1AA]"
            }`}
            title="Ocultar buscador"
          >
            <PanelRightClose className="h-3 w-3" /> Ocultar
          </button>
        </div>
      </div>

      {/* 2.5. Micro-señales vivas (HUD táctico en tiempo real) */}
      <DeckLiveHud
        signals={liveSignals}
        activeGroupByRole={groupMode === "role" && displayMode !== "curve"}
        onFocusRole={handleFocusRole}
        onOpenAnalyzer={onAnalyzeActiveDeck}
      />

      {/* Error de carga de mazos */}
      {error && (
        <div className="flex shrink-0 items-center justify-between border-b border-rose-500/30 bg-rose-950/25 px-4 py-2 text-xs text-rose-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={onRetryLoad}
            className="rounded border border-rose-500/40 px-2 py-0.5 font-medium hover:bg-rose-500/20"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* 3. Workspace Split-View (Mazo Visual + Buscador Integrado) */}
      <div
        className={`flex min-h-0 flex-1 ${
          browserLayout === "bottom" ? "flex-col" : "flex-col lg:flex-row"
        }`}
      >
        {/* PANEL PRINCIPAL: Lienzo Visual del Mazo */}
        <section
          aria-label="Lienzo visual del mazo"
          {...deckDropHandlers}
          className={`relative min-h-0 flex-1 overflow-y-auto p-4 transition-colors duration-150 ${
            isDraggingFromCatalog
              ? overZone === "deck"
                ? "bg-[#E5A93B]/[0.06] ring-2 ring-inset ring-[#E5A93B]"
                : "ring-1 ring-inset ring-[#E5A93B]/40"
              : ""
          }`}
        >
          {/* Banner de drop cuando se arrastra desde el catálogo */}
          {isDraggingFromCatalog && dragging && (
            <div className="pointer-events-none sticky top-0 z-20 mb-3 flex items-center justify-center rounded-md border border-[#E5A93B] bg-[#121215]/95 px-3 py-2 text-xs font-semibold text-[#E5A93B]">
              Soltar aquí para agregar 1 copia de {dragging.card.name}
            </div>
          )}

          {/* Zona de descarte rápido cuando el buscador está oculto y arrastras desde el mazo */}
          {isDraggingFromDeck && browserLayout === "hidden" && dragging && (
            <div
              {...removeDropHandlers}
              className={`sticky top-0 z-20 mb-3 flex items-center justify-center gap-2 rounded-md border-2 border-dashed px-3 py-3 text-xs font-semibold transition-colors duration-150 ${
                overZone === "remove"
                  ? "border-rose-400 bg-rose-950/80 text-rose-100"
                  : "border-rose-500/50 bg-[#121215]/95 text-rose-200"
              }`}
            >
              <Trash2 className="h-4 w-4" />
              Soltar aquí para quitar 1 copia de {dragging.card.name}
            </div>
          )}

          {/* Alertas de validación compactas */}
          {errorIssues.length > 0 && (
            <div className="mb-4 rounded-md border border-rose-500/35 bg-rose-950/20 px-3 py-2 text-xs text-rose-200">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {errorIssues.slice(0, 3).map((issue, idx) => (
                  <span key={idx} className="inline-flex items-center gap-1">
                    <AlertTriangle className="h-3 w-3 shrink-0 text-rose-400" />
                    {issue.message}
                  </span>
                ))}
                {errorIssues.length > 3 && (
                  <span className="text-rose-300/70">+{errorIssues.length - 3} más</span>
                )}
              </div>
            </div>
          )}

          {/* Contenido del lienzo */}
          {loading && activeDeckEntries.length === 0 ? (
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 md:grid-cols-6">
              {Array.from({ length: 12 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-[5/7] animate-pulse rounded-md border border-[#23232A] bg-[#121215]"
                />
              ))}
            </div>
          ) : activeDeckEntries.length === 0 ? (
            <div className="flex h-full min-h-[280px] flex-col items-center justify-center rounded-lg border border-dashed border-[#23232A] bg-[#121215]/50 p-8 text-center">
              <p className="text-sm font-semibold text-[#F4F4F6]">Tu mazo está vacío</p>
              <p className="mt-1 max-w-sm text-xs text-[#71717A]">
                Arrastra cartas desde el buscador {browserLayout === "side" ? "de la derecha" : "de abajo"} o pulsa el botón + para empezar a armar tus 50 cartas.
              </p>
              {browserLayout === "hidden" && (
                <button
                  type="button"
                  onClick={() => setBrowserLayout("side")}
                  className="mt-3 rounded-md bg-[#E5A93B] px-3 py-1.5 text-xs font-bold text-[#0B0B0D] hover:bg-[#EFC062]"
                >
                  Mostrar Buscador de Cartas
                </button>
              )}
            </div>
          ) : displayMode === "curve" ? (
            <DeckCurveView
              columns={curveColumns}
              cardDensity={cardDensity}
              onStartDrag={(card, e) => startDrag("deck", card, e)}
              onEndDrag={endDrag}
              onScheduleHover={scheduleHoverPreview}
              onClearHover={clearHoverPreview}
              onInspectCard={onInspectCard}
              onAddCard={onAddCard}
              onRemoveCard={onRemoveCard}
            />
          ) : (
            <div className="space-y-5">
              {groupedSections.map((section) => (
                <div
                  key={section.key}
                  id={groupMode === "role" ? `deck-role-section-${section.key}` : undefined}
                >
                  <div className="mb-2 flex items-baseline justify-between gap-3 border-b border-[#23232A] pb-1">
                    <div className="flex min-w-0 flex-wrap items-baseline gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                        {section.label}
                      </h3>
                      {section.description && (
                        <span className="truncate text-[11px] text-[#71717A]">
                          {section.description}
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-[#F4F4F6]">
                      {section.count}
                    </span>
                  </div>

                  {displayMode === "list" ? (
                    <div className="divide-y divide-[#23232A]/70 rounded-md border border-[#23232A] bg-[#121215]">
                      {section.items.map((entry) => (
                        <div
                          key={entry.card.id}
                          draggable
                          onDragStart={(e) => startDrag("deck", entry.card, e)}
                          onDragEnd={endDrag}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            onRemoveCard(entry.card.id);
                          }}
                          className="flex cursor-grab items-center justify-between gap-3 px-2.5 py-1.5 text-xs transition-colors duration-150 hover:bg-[#19191E] active:cursor-grabbing"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <GripVertical className="h-3.5 w-3.5 shrink-0 text-[#52525B]" />
                            <span className="w-6 font-mono font-bold text-[#E5A93B]">
                              {entry.quantity}×
                            </span>
                            <button
                              type="button"
                              onClick={() => onInspectCard(entry.card)}
                              className="truncate text-left font-medium text-[#F4F4F6] hover:text-[#E5A93B]"
                            >
                              {entry.card.name}
                            </button>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="font-mono text-[11px] text-[#71717A]">
                              {entry.card.typeSlug === "oro"
                                ? "Oro"
                                : `C${entry.card.cost ?? 0}${entry.card.damage !== null ? ` · F${entry.card.damage}` : ""}`}
                            </span>
                            <button
                              type="button"
                              onClick={() => onRemoveCard(entry.card.id)}
                              aria-label={`Quitar 1 copia de ${entry.card.name}`}
                              className="flex h-6 w-6 items-center justify-center rounded border border-[#23232A] bg-[#0B0B0D] text-[#A1A1AA] hover:border-rose-500/60 hover:text-rose-300"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onAddCard(entry.card)}
                              aria-label={`Agregar 1 copia de ${entry.card.name}`}
                              className="flex h-6 w-6 items-center justify-center rounded border border-[#23232A] bg-[#0B0B0D] text-[#F4F4F6] hover:border-[#E5A93B] hover:text-[#E5A93B]"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className={`grid gap-2 ${getGridClasses(cardDensity, browserLayout)}`}>
                      {section.items.flatMap((entry) => {
                        const copiesToRender = displayMode === "expanded" ? entry.quantity : 1;
                        return Array.from({ length: copiesToRender }).map((_, copyIdx) => (
                          <div
                            key={`${entry.card.id}-${copyIdx}`}
                            draggable
                            onDragStart={(e) => {
                              clearHoverPreview();
                              startDrag("deck", entry.card, e);
                            }}
                            onDragEnd={endDrag}
                            onMouseEnter={(e) => scheduleHoverPreview(entry.card, e.currentTarget)}
                            onMouseLeave={clearHoverPreview}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              clearHoverPreview();
                              onRemoveCard(entry.card.id);
                            }}
                            className={`group relative cursor-grab overflow-hidden rounded-md border border-[#23232A] bg-[#121215] transition-colors duration-150 hover:border-[#E5A93B]/70 active:cursor-grabbing ${
                              displayMode === "stacks" && entry.quantity > 1
                                ? "shadow-[2px_2px_0_0_#23232A]"
                                : ""
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onInspectCard(entry.card)}
                              className="relative block aspect-[5/7] w-full overflow-hidden bg-[#0B0B0D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B]"
                              title={`${entry.card.name} — Clic: ver detalle · Clic derecho o arrastrar afuera: quitar`}
                            >
                              {entry.card.imageUrl ? (
                                <img
                                  src={entry.card.imageUrl}
                                  alt={entry.card.name}
                                  loading="lazy"
                                  draggable={false}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full items-center justify-center p-2 text-center text-[11px] text-[#71717A]">
                                  {entry.card.name}
                                </div>
                              )}

                              {/* Contador de pila */}
                              {displayMode === "stacks" && entry.quantity > 1 && (
                                <span className="absolute right-1.5 top-1.5 rounded bg-[#0B0B0D]/90 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#E5A93B] ring-1 ring-[#E5A93B]/60">
                                  ×{entry.quantity}
                                </span>
                              )}

                              {/* Controles rápidos al hover */}
                              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 border-t border-[#23232A]/80 bg-[#0B0B0D]/90 px-1.5 py-1.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                                <span className="truncate text-[10px] font-medium text-[#F4F4F6]">
                                  {entry.card.name}
                                </span>
                                <div className="flex shrink-0 items-center gap-1">
                                  <span
                                    role="button"
                                    tabIndex={0}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onRemoveCard(entry.card.id);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        onRemoveCard(entry.card.id);
                                      }
                                    }}
                                    aria-label={`Quitar 1 copia de ${entry.card.name}`}
                                    className="flex h-5 w-5 items-center justify-center rounded bg-rose-600/90 text-white hover:bg-rose-500"
                                  >
                                    <Minus className="h-3 w-3" />
                                  </span>
                                  <span
                                    role="button"
                                    tabIndex={0}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onAddCard(entry.card);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        onAddCard(entry.card);
                                      }
                                    }}
                                    aria-label={`Agregar 1 copia de ${entry.card.name}`}
                                    className="flex h-5 w-5 items-center justify-center rounded bg-[#E5A93B] text-[#0B0B0D] hover:bg-[#EFC062]"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </span>
                                </div>
                              </div>
                            </button>
                          </div>
                        ));
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Panel colapsable: Maybeboard / Pruebas */}
          {(maybeboardEntries.length > 0 || onAddToMaybeboard) && (
            <div className="mt-5 rounded-lg border border-[#23232A] bg-[#121215]">
              <button
                type="button"
                onClick={() => setMaybeboardOpen((v) => !v)}
                className="flex w-full items-center justify-between px-3.5 py-2 text-left transition-colors hover:bg-[#19191E]"
              >
                <div className="flex items-center gap-2">
                  <Bookmark className="h-3.5 w-3.5 text-sky-400" />
                  <span className="text-xs font-semibold text-[#F4F4F6]">
                    Maybeboard / Pruebas
                  </span>
                  <span className="rounded bg-[#19191E] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A1AA] tabular-nums">
                    {maybeboardEntries.reduce((s, e) => s + e.quantity, 0)} cartas
                  </span>
                </div>
                {maybeboardOpen ? (
                  <ChevronUp className="h-3.5 w-3.5 text-[#8E8E98]" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-[#8E8E98]" />
                )}
              </button>

              {maybeboardOpen && (
                <div className="border-t border-[#23232A] p-3">
                  {maybeboardEntries.length === 0 ? (
                    <p className="text-[11px] text-[#71717A]">
                      Usa el icono de marcador en el buscador para guardar cartas candidatas sin alterar tus 50 cartas principales.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
                      {maybeboardEntries.map((entry) => (
                        <div
                          key={entry.card.id}
                          onMouseEnter={(e) => scheduleHoverPreview(entry.card, e.currentTarget)}
                          onMouseLeave={clearHoverPreview}
                          className="flex items-center justify-between gap-2 rounded-md border border-[#23232A] bg-[#16161A] px-2.5 py-1.5 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => onInspectCard(entry.card)}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            <span className="font-mono text-[11px] font-semibold text-sky-300 tabular-nums">
                              {entry.quantity}x
                            </span>
                            <span className="truncate font-medium text-[#F4F4F6] hover:text-[#E5A93B]">
                              {entry.card.name}
                            </span>
                          </button>
                          <div className="flex shrink-0 items-center gap-1">
                            {onPromoteFromMaybeboard && (
                              <button
                                type="button"
                                onClick={() => onPromoteFromMaybeboard(entry.card)}
                                title="Mover 1 copia al mazo principal"
                                className="inline-flex items-center gap-0.5 rounded border border-[#E5A93B]/40 bg-[#E5A93B]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#E5A93B] hover:bg-[#E5A93B]/20"
                              >
                                <ArrowUpRight className="h-3 w-3" />
                                Mazo
                              </button>
                            )}
                            {onAddToMaybeboard && (
                              <button
                                type="button"
                                onClick={() => onAddToMaybeboard(entry.card)}
                                aria-label={`Sumar 1 copia de ${entry.card.name} en Maybeboard`}
                                className="flex h-5 w-5 items-center justify-center rounded border border-[#23232A] bg-[#19191E] text-[#A1A1AA] hover:border-[#34343E] hover:text-[#F4F4F6]"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            )}
                            {onRemoveFromMaybeboard && (
                              <button
                                type="button"
                                onClick={() => onRemoveFromMaybeboard(entry.card.id)}
                                aria-label={`Quitar 1 copia de ${entry.card.name} de Maybeboard`}
                                className="flex h-5 w-5 items-center justify-center rounded border border-[#23232A] bg-[#19191E] text-[#A1A1AA] hover:border-rose-500/60 hover:text-rose-300"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* PANEL INTEGRADO: Buscador de Cartas */}
        {browserLayout !== "hidden" && (
          <div
            className={
              browserLayout === "side"
                ? "h-[45vh] shrink-0 lg:h-full lg:w-[40%] lg:min-w-[360px] lg:max-w-[500px]"
                : "h-[42vh] shrink-0"
            }
          >
            <InlineCardBrowser
              meta={meta}
              format={activeDeckFormat}
              detectedRaceSlug={detectedRaceSlug}
              detectedEditionSlug={detectedEditionSlug}
              deckQuantities={deckQuantities}
              inventoryQuantities={inventoryQuantities}
              layout={browserLayout}
              dragging={dragging}
              isRemoveDropOver={overZone === "remove"}
              removeDropHandlers={removeDropHandlers}
              onStartDrag={(card, e) => startDrag("catalog", card, e)}
              onEndDrag={endDrag}
              onAddCard={onAddCard}
              onRemoveCard={onRemoveCard}
              onAddToMaybeboard={onAddToMaybeboard}
              onInspectCard={onInspectCard}
            />
          </div>
        )}
      </div>

      <CardHoverPreview preview={hoverPreview} hidden={Boolean(dragging)} />
    </div>
  );
}
