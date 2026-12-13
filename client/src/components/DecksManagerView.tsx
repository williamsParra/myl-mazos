import {
  AlertTriangle,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  Save,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { mylApi } from "../api/mylApi";
import {
  getFormatLabel,
  type CardDTO,
  type DeckCardEntry,
  type DeckDetailDTO,
  type DeckFormatMode,
  type DeckSummaryDTO,
} from "../types/myl";

interface DecksManagerViewProps {
  savedDecks: DeckSummaryDTO[];
  loading: boolean;
  error: string | null;
  activeDeckId: string | null;
  activeDeckName: string;
  activeDeckFormat: DeckFormatMode;
  activeDeckCardCount: number;
  busyDeckId: string | null;
  onRetryLoad: () => void;
  onCreateNewDeck: () => void;
  onOpenImport: () => void;
  onEditDeck: (deckId: string) => void;
  onAnalyzeDeck: (deckId: string) => void;
  onAnalyzeActiveDeck: () => void;
  onContinueActiveDeck: () => void;
  onSaveActiveDeck: () => void;
  onInspectCard: (card: CardDTO) => void;
  onExportDeck: (name: string, cards: DeckCardEntry[]) => void;
  onUpdateDeckMeta: (
    deckId: string,
    patch: { name: string; description: string; format: DeckFormatMode },
  ) => Promise<void>;
  onDuplicateDeck: (deckId: string) => Promise<void>;
  onDeleteDeck: (deckId: string) => Promise<void>;
}

const TYPE_SECTIONS: Array<{ slug: string; label: string }> = [
  { slug: "aliado", label: "Aliados" },
  { slug: "talisman", label: "Talismanes" },
  { slug: "arma", label: "Armas" },
  { slug: "totem", label: "Tótems" },
  { slug: "oro", label: "Oros" },
];

function normalizeFormat(raw: string): DeckFormatMode {
  if (raw === "racial-libre" || raw === "libre") return raw;
  return "racial-edicion";
}

function formatDateCl(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("es-CL", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function DecksManagerView({
  savedDecks,
  loading,
  error,
  activeDeckId,
  activeDeckName,
  activeDeckFormat,
  activeDeckCardCount,
  busyDeckId,
  onRetryLoad,
  onCreateNewDeck,
  onOpenImport,
  onEditDeck,
  onAnalyzeDeck,
  onAnalyzeActiveDeck,
  onContinueActiveDeck,
  onSaveActiveDeck,
  onInspectCard,
  onExportDeck,
  onUpdateDeckMeta,
  onDuplicateDeck,
  onDeleteDeck,
}: DecksManagerViewProps) {
  const [selectedDeckId, setSelectedDeckId] = useState<string | null>(activeDeckId);
  const [selectedDetail, setSelectedDetail] = useState<DeckDetailDTO | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailRefreshTick, setDetailRefreshTick] = useState(0);

  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [expandCopies, setExpandCopies] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [draftFormat, setDraftFormat] = useState<DeckFormatMode>("racial-edicion");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Seleccionar automáticamente el mazo activo o el primero guardado
  useEffect(() => {
    if (savedDecks.length === 0) {
      setSelectedDeckId(null);
      setSelectedDetail(null);
      return;
    }
    if (selectedDeckId && savedDecks.some((d) => d.id === selectedDeckId)) {
      return;
    }
    if (activeDeckId && savedDecks.some((d) => d.id === activeDeckId)) {
      setSelectedDeckId(activeDeckId);
      return;
    }
    setSelectedDeckId(savedDecks[0]!.id);
  }, [savedDecks, selectedDeckId, activeDeckId]);

  // Cargar las 50 cartas del mazo seleccionado
  useEffect(() => {
    if (!selectedDeckId) {
      setSelectedDetail(null);
      setDetailError(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    setDetailError(null);

    mylApi
      .getDeck(selectedDeckId)
      .then((detail) => {
        if (!cancelled) setSelectedDetail(detail);
      })
      .catch((err) => {
        if (!cancelled) {
          setDetailError(
            err instanceof Error ? err.message : "No se pudo cargar el contenido del mazo",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedDeckId, detailRefreshTick, savedDecks]);

  const groupedSections = useMemo(() => {
    if (!selectedDetail) return [];
    return TYPE_SECTIONS.map((sec) => {
      const items = selectedDetail.cards
        .filter((e) => e.card.typeSlug === sec.slug)
        .sort(
          (a, b) =>
            (a.card.cost ?? -1) - (b.card.cost ?? -1) ||
            a.card.name.localeCompare(b.card.name),
        );
      const count = items.reduce((s, e) => s + e.quantity, 0);
      return { ...sec, items, count };
    }).filter((sec) => sec.count > 0);
  }, [selectedDetail]);

  const startInlineEdit = (deck: DeckSummaryDTO) => {
    setConfirmDeleteId(null);
    setEditingId(deck.id);
    setDraftName(deck.name);
    setDraftDescription(deck.description || "");
    setDraftFormat(normalizeFormat(deck.format));
  };

  const commitInlineEdit = async (deckId: string) => {
    const cleanName = draftName.trim();
    if (!cleanName) return;
    await onUpdateDeckMeta(deckId, {
      name: cleanName,
      description: draftDescription.trim(),
      format: draftFormat,
    });
    setEditingId(null);
    if (deckId === selectedDeckId) setDetailRefreshTick((t) => t + 1);
  };

  const totalSelectedCards = selectedDetail
    ? selectedDetail.cards.reduce((s, e) => s + e.quantity, 0)
    : 0;
  const selectedFmt = selectedDetail ? normalizeFormat(selectedDetail.format) : "racial-edicion";

  return (
    <section className="mx-auto w-full max-w-[1520px] space-y-5 px-4 py-5 sm:px-6">
      {/* Cabecera operativa */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
            Gestión de Mazos
          </p>
          <h2 className="font-display mt-0.5 text-2xl font-bold text-slate-50">
            Mis Mazos Guardados
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Selecciona cualquier mazo para ver sus 50 cartas al instante, abrir el Analizador
            Táctico, duplicar variantes o editar en el Buscador.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <Upload className="h-3.5 w-3.5" />
            Importar Lista
          </button>
          <button
            type="button"
            onClick={onCreateNewDeck}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <FilePlus2 className="h-4 w-4" />
            Crear Nuevo Mazo
          </button>
        </div>
      </div>

      {/* Banner de borrador activo sin guardar */}
      {!activeDeckId && activeDeckCardCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-amber-200">
              Borrador en curso: <span className="text-slate-50">{activeDeckName}</span>
            </div>
            <p className="text-[11px] text-amber-200/80">
              {activeDeckCardCount}/50 cartas · {getFormatLabel(activeDeckFormat)} · Aún no guardado
              en PostgreSQL
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onContinueActiveDeck}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800"
            >
              Seguir editando
            </button>
            <button
              type="button"
              onClick={onAnalyzeActiveDeck}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-slate-800"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Analizar
            </button>
            <button
              type="button"
              onClick={onSaveActiveDeck}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400"
            >
              <Save className="h-3.5 w-3.5" />
              Guardar Mazo
            </button>
          </div>
        </div>
      )}

      {/* Error al cargar lista */}
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={onRetryLoad}
            className="rounded-md border border-rose-400/50 bg-rose-950/60 px-2.5 py-1 font-semibold hover:bg-rose-900/60"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Cuerpo principal: Lista de mazos + Visor de 50 cartas */}
      {loading ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[360px_1fr]">
          <div className="space-y-2.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-xl border border-slate-800 bg-slate-900/70"
              />
            ))}
          </div>
          <div className="h-96 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60" />
        </div>
      ) : savedDecks.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 px-6 py-16 text-center">
          <FolderOpen className="h-10 w-10 text-slate-600" />
          <h3 className="mt-3 text-base font-semibold text-slate-200">
            Aún no tienes mazos guardados
          </h3>
          <p className="mt-1 max-w-md text-xs text-slate-400">
            Crea un mazo nuevo para armar tu estrategia en Primer Bloque o importa una lista de
            texto existente.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onCreateNewDeck}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400"
            >
              <FilePlus2 className="h-4 w-4" />
              Crear mi primer mazo
            </button>
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800"
            >
              <Upload className="h-3.5 w-3.5" />
              Importar desde texto
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[360px_1fr]">
          {/* Columna izquierda: Lista seleccionable de mazos */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Mazos ({savedDecks.length})
              </span>
              <span className="text-[11px] text-slate-500">Clic para ver sus cartas</span>
            </div>

            {savedDecks.map((deck) => {
              const isSelected = deck.id === selectedDeckId;
              const isActive = deck.id === activeDeckId;
              const isEditing = editingId === deck.id;
              const isConfirmingDelete = confirmDeleteId === deck.id;
              const isBusy = busyDeckId === deck.id;
              const fmt = normalizeFormat(deck.format);
              const isComplete = deck.totalCards === 50;

              return (
                <article
                  key={deck.id}
                  onClick={() => {
                    if (!isEditing) setSelectedDeckId(deck.id);
                  }}
                  className={`cursor-pointer rounded-xl border p-3.5 transition-colors ${
                    isSelected
                      ? "border-amber-500/70 bg-slate-900"
                      : "border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-900/90"
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-2.5" onClick={(e) => e.stopPropagation()}>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-400">
                          Nombre del mazo
                        </label>
                        <input
                          type="text"
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void commitInlineEdit(deck.id);
                            } else if (e.key === "Escape") {
                              setEditingId(null);
                            }
                          }}
                          maxLength={100}
                          autoFocus
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-400">
                          Formato
                        </label>
                        <select
                          value={draftFormat}
                          onChange={(e) => setDraftFormat(e.target.value as DeckFormatMode)}
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                        >
                          <option value="racial-edicion">Racial Edición (TAR)</option>
                          <option value="racial-libre">Racial Libre (TAR)</option>
                          <option value="libre">Primer Bloque Libre</option>
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-400">
                          Descripción
                        </label>
                        <input
                          type="text"
                          value={draftDescription}
                          onChange={(e) => setDraftDescription(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void commitInlineEdit(deck.id);
                            } else if (e.key === "Escape") {
                              setEditingId(null);
                            }
                          }}
                          placeholder="Notas de estrategia..."
                          maxLength={300}
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                        />
                      </div>

                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          disabled={isBusy}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                        >
                          <X className="h-3 w-3" />
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => void commitInlineEdit(deck.id)}
                          disabled={isBusy || !draftName.trim()}
                          className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Check className="h-3 w-3" />
                          )}
                          Guardar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h3
                              title={deck.name}
                              className="truncate text-sm font-bold text-slate-100"
                            >
                              {deck.name}
                            </h3>
                            {isActive && (
                              <span className="shrink-0 rounded border border-amber-500/45 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-amber-300">
                                Activo
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                            <span>{getFormatLabel(fmt)}</span>
                            <span>·</span>
                            <span>{formatDateCl(deck.updatedAt)}</span>
                          </div>
                        </div>

                        <span
                          className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                            isComplete
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                              : deck.totalCards > 50
                                ? "border-rose-500/50 bg-rose-500/15 text-rose-300"
                                : "border-amber-500/35 bg-amber-500/10 text-amber-200"
                          }`}
                        >
                          {deck.totalCards}/50
                          {deck.totalCards > 50 ? ` · Inválido (+${deck.totalCards - 50})` : ""}
                        </span>
                      </div>

                      {deck.description && (
                        <p className="line-clamp-2 text-[11px] text-slate-400">
                          {deck.description}
                        </p>
                      )}

                      <div
                        className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-800/80 pt-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onEditDeck(deck.id)}
                            disabled={isBusy}
                            className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2 py-1 text-[11px] font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-40"
                          >
                            <FolderOpen className="h-3 w-3" />
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => onAnalyzeDeck(deck.id)}
                            disabled={isBusy || deck.totalCards === 0}
                            className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-200 transition-colors hover:bg-amber-500/25 disabled:opacity-40"
                          >
                            <BarChart3 className="h-3 w-3" />
                            Analizar
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startInlineEdit(deck)}
                            disabled={isBusy}
                            title="Editar nombre, descripción y formato"
                            className="rounded-md border border-slate-800 bg-slate-950 p-1.5 text-slate-400 transition-colors hover:border-slate-700 hover:text-slate-100"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDuplicateDeck(deck.id)}
                            disabled={isBusy}
                            title="Duplicar mazo"
                            className="rounded-md border border-slate-800 bg-slate-950 p-1.5 text-slate-400 transition-colors hover:border-slate-700 hover:text-slate-100"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          {isConfirmingDelete ? (
                            <div className="inline-flex items-center gap-1 rounded-md border border-rose-500/50 bg-rose-950/80 px-1.5 py-0.5 text-[10px]">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  await onDeleteDeck(deck.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="rounded bg-rose-600 px-1.5 py-0.5 font-bold text-white hover:bg-rose-500"
                              >
                                Sí
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1 text-slate-300 hover:text-white"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setConfirmDeleteId(deck.id);
                              }}
                              disabled={isBusy}
                              title="Eliminar mazo"
                              aria-label={`Eliminar mazo ${deck.name}`}
                              className="rounded-md border border-slate-800 bg-slate-950 p-1.5 text-slate-400 transition-colors hover:border-rose-500/50 hover:text-rose-300"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {/* Panel derecho: Visor visual completo de las 50 cartas */}
          <div className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900/75 p-4 sm:p-5">
            {loadingDetail ? (
              <div className="space-y-4">
                <div className="h-14 animate-pulse rounded-xl bg-slate-800/70" />
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                  {Array.from({ length: 12 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="aspect-[63/88] animate-pulse rounded-lg border border-slate-800 bg-slate-950/80"
                    />
                  ))}
                </div>
              </div>
            ) : detailError ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
                <span>{detailError}</span>
                <button
                  type="button"
                  onClick={() => setDetailRefreshTick((t) => t + 1)}
                  className="rounded-md border border-rose-400/50 px-2.5 py-1 font-semibold hover:bg-rose-900/40"
                >
                  Reintentar
                </button>
              </div>
            ) : !selectedDetail ? (
              <div className="py-16 text-center text-xs text-slate-400">
                Selecciona un mazo de la izquierda para inspeccionar su contenido completo.
              </div>
            ) : (
              <div className="space-y-5">
                {/* Header del visor de 50 cartas */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display truncate text-xl font-bold text-slate-50">
                        {selectedDetail.name}
                      </h3>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-xs font-bold tabular-nums ${
                          totalSelectedCards === 50
                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                            : totalSelectedCards > 50
                              ? "border-rose-500/50 bg-rose-500/15 text-rose-300"
                              : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                        }`}
                      >
                        {totalSelectedCards}/50 cartas
                        {totalSelectedCards > 50 ? ` · Inválido (+${totalSelectedCards - 50})` : ""}
                      </span>
                      {selectedDetail.validation.isValid ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Válido · {getFormatLabel(selectedFmt)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {selectedDetail.validation.issues.filter((i) => i.severity === "error").length}{" "}
                          error(es) TAR
                        </span>
                      )}
                    </div>

                    {selectedDetail.description && (
                      <p className="mt-1 text-xs text-slate-400">{selectedDetail.description}</p>
                    )}

                    {/* Desglose rápido por tipo y promedios */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                      {groupedSections.map((sec) => (
                        <span
                          key={sec.slug}
                          className="rounded-md border border-slate-800 bg-slate-950 px-2 py-0.5 tabular-nums"
                        >
                          <span className="text-slate-400">{sec.label}:</span>{" "}
                          <strong className="text-slate-100">{sec.count}</strong>
                        </span>
                      ))}
                      <span className="rounded-md border border-slate-800 bg-slate-950 px-2 py-0.5 tabular-nums text-amber-300">
                        Coste prom. {selectedDetail.stats.averageCost.toFixed(2)}
                      </span>
                      <span className="rounded-md border border-slate-800 bg-slate-950 px-2 py-0.5 tabular-nums text-rose-300">
                        Fuerza prom. {selectedDetail.stats.averageAllyDamage.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {/* Controles de vista y acciones */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5">
                      <button
                        type="button"
                        onClick={() => setViewMode("grid")}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          viewMode === "grid"
                            ? "bg-amber-500/20 text-amber-200"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        <LayoutGrid className="h-3.5 w-3.5" />
                        Visual
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode("list")}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          viewMode === "list"
                            ? "bg-amber-500/20 text-amber-200"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        <List className="h-3.5 w-3.5" />
                        Lista
                      </button>
                    </div>

                    {viewMode === "grid" && (
                      <button
                        type="button"
                        onClick={() => setExpandCopies((v) => !v)}
                        title="Alternar entre agrupar copias (3x) o desplegar todas las copias individualmente"
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                          expandCopies
                            ? "border-amber-500/50 bg-amber-500/15 text-amber-200"
                            : "border-slate-700 bg-slate-950 text-slate-300 hover:text-slate-100"
                        }`}
                      >
                        {expandCopies ? `Desplegadas (${totalSelectedCards})` : "Agrupadas (3x)"}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onExportDeck(selectedDetail.name, selectedDetail.cards)}
                      disabled={selectedDetail.cards.length === 0}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Exportar
                    </button>

                    <button
                      type="button"
                      onClick={() => onAnalyzeDeck(selectedDetail.id)}
                      disabled={selectedDetail.cards.length === 0}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/45 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25 disabled:opacity-40"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      Analizar Mazo
                    </button>

                    <button
                      type="button"
                      onClick={() => onEditDeck(selectedDetail.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Editar en Buscador
                    </button>
                  </div>
                </div>

                {/* Contenido de cartas */}
                {selectedDetail.cards.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-800 py-14 text-center">
                    <p className="text-xs text-slate-400">Este mazo todavía no tiene cartas.</p>
                    <button
                      type="button"
                      onClick={() => onEditDeck(selectedDetail.id)}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Agregar cartas en el Buscador
                    </button>
                  </div>
                ) : viewMode === "grid" ? (
                  <div className="space-y-5">
                    {groupedSections.map((sec) => {
                      const renderCards = expandCopies
                        ? sec.items.flatMap((entry) =>
                            Array.from({ length: entry.quantity }, (_, copyIdx) => ({
                              key: `${entry.card.id}-${copyIdx}`,
                              card: entry.card,
                              quantity: 1,
                              showBadge: false,
                            })),
                          )
                        : sec.items.map((entry) => ({
                            key: `${entry.card.id}`,
                            card: entry.card,
                            quantity: entry.quantity,
                            showBadge: true,
                          }));

                      return (
                        <div key={sec.slug} className="space-y-2.5">
                          <div className="flex items-center justify-between border-b border-slate-800/80 pb-1.5">
                            <h4 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                              {sec.label} ({sec.count})
                            </h4>
                            <span className="text-[11px] text-slate-500">
                              {sec.items.length} carta(s) distinta(s)
                            </span>
                          </div>

                          <div
                            className={
                              expandCopies
                                ? "grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8"
                                : "grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6"
                            }
                          >
                            {renderCards.map(({ key, card, quantity, showBadge }) => (
                              <button
                                key={key}
                                type="button"
                                onClick={() => onInspectCard(card)}
                                title={`${card.name} — clic para ver habilidad, dejar nota o explorar combos`}
                                className="group relative flex flex-col overflow-hidden rounded-lg border border-slate-800 bg-slate-950 text-left transition-colors hover:border-amber-400/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                              >
                                <div className="relative aspect-[63/88] w-full overflow-hidden bg-slate-950">
                                  <img
                                    src={card.imageUrl}
                                    alt={card.name}
                                    loading="lazy"
                                    className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-[1.03]"
                                    onError={(e) => {
                                      (e.currentTarget as HTMLImageElement).style.opacity = "0";
                                    }}
                                  />
                                  {showBadge && (
                                    <span className="absolute right-1.5 top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full border border-amber-300/70 bg-amber-500 px-1.5 text-[11px] font-bold tabular-nums text-slate-950 shadow">
                                      {quantity}x
                                    </span>
                                  )}
                                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                                    <ZoomIn className="h-5 w-5 text-amber-300" />
                                  </span>
                                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950 via-slate-950/75 to-transparent px-1.5 pb-1 pt-5">
                                    <div className="flex items-center justify-between gap-1 text-[10px] font-semibold tabular-nums">
                                      <span className="truncate text-slate-100">{card.name}</span>
                                      <span className="shrink-0 text-amber-300">
                                        {card.cost !== null ? `C${card.cost}` : "Oro"}
                                        {card.damage !== null ? `/F${card.damage}` : ""}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* Vista Lista Compacta */
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {groupedSections.map((sec) => (
                      <div
                        key={sec.slug}
                        className="rounded-xl border border-slate-800 bg-slate-950/80 p-3"
                      >
                        <h4 className="mb-2 border-b border-slate-800 pb-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
                          {sec.label} ({sec.count})
                        </h4>
                        <ul className="divide-y divide-slate-800/70">
                          {sec.items.map(({ card, quantity }) => (
                            <li key={card.id}>
                              <button
                                type="button"
                                onClick={() => onInspectCard(card)}
                                className="flex w-full items-center justify-between gap-2 py-1.5 text-left text-xs transition-colors hover:text-amber-300"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className="w-6 shrink-0 font-bold tabular-nums text-amber-300">
                                    {quantity}x
                                  </span>
                                  <span className="truncate font-medium text-slate-100">
                                    {card.name}
                                  </span>
                                </div>
                                <span className="shrink-0 text-[11px] tabular-nums text-slate-400">
                                  {card.cost !== null ? `C${card.cost}` : "Oro"}
                                  {card.damage !== null ? ` · F${card.damage}` : ""}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
