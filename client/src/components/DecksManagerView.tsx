import {
  BarChart3,
  Check,
  Copy,
  FilePlus2,
  FolderOpen,
  Loader2,
  Pencil,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useState } from "react";
import {
  getFormatLabel,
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
  onUpdateDeckMeta: (
    deckId: string,
    patch: { name: string; description: string; format: DeckFormatMode },
  ) => Promise<void>;
  onDuplicateDeck: (deckId: string) => Promise<void>;
  onDeleteDeck: (deckId: string) => Promise<void>;
}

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
  onUpdateDeckMeta,
  onDuplicateDeck,
  onDeleteDeck,
}: DecksManagerViewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [draftFormat, setDraftFormat] = useState<DeckFormatMode>("racial-edicion");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const startInlineEdit = (deck: DeckSummaryDTO) => {
    setConfirmDeleteId(null);
    setEditingId(deck.id);
    setDraftName(deck.name);
    setDraftDescription(deck.description || "");
    setDraftFormat(normalizeFormat(deck.format));
  };

  const cancelInlineEdit = () => {
    setEditingId(null);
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
  };

  return (
    <section className="mx-auto w-full max-w-6xl space-y-5 px-4 py-5 sm:px-6">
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
            Edita tus listas en el buscador, renombra, duplica variantes o abre el Analizador
            Táctico directamente desde aquí.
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

      {/* Estado de error */}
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

      {/* Estado de carga */}
      {loading ? (
        <div className="space-y-3" aria-label="Cargando mazos">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-slate-800 bg-slate-900/70"
            />
          ))}
        </div>
      ) : savedDecks.length === 0 ? (
        /* Estado vacío accionable */
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 px-6 py-16 text-center">
          <FolderOpen className="h-10 w-10 text-slate-600" />
          <h3 className="mt-3 text-base font-semibold text-slate-200">
            Aún no tienes mazos guardados
          </h3>
          <p className="mt-1 max-w-md text-xs text-slate-400">
            Crea un mazo nuevo para empezar a armar tu estrategia en Primer Bloque o importa una
            lista de texto existente.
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
        /* Listado de mazos guardados */
        <div className="space-y-3">
          {savedDecks.map((deck) => {
            const isActive = deck.id === activeDeckId;
            const isEditing = editingId === deck.id;
            const isConfirmingDelete = confirmDeleteId === deck.id;
            const isBusy = busyDeckId === deck.id;
            const fmt = normalizeFormat(deck.format);
            const isComplete = deck.totalCards === 50;

            return (
              <article
                key={deck.id}
                className={`rounded-xl border p-4 transition-colors ${
                  isActive
                    ? "border-amber-500/50 bg-slate-900/95"
                    : "border-slate-800 bg-slate-900/70 hover:border-slate-700"
                }`}
              >
                {isEditing ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_220px]">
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
                              cancelInlineEdit();
                            }
                          }}
                          maxLength={100}
                          autoFocus
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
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
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Descripción / Notas del mazo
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
                            cancelInlineEdit();
                          }
                        }}
                        placeholder="Ej. Dragón aggro con motor Nathair-Teine + Lady Calvaur..."
                        maxLength={300}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={cancelInlineEdit}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                      >
                        <X className="h-3.5 w-3.5" />
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => void commitInlineEdit(deck.id)}
                        disabled={isBusy || !draftName.trim()}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        Guardar cambios
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3
                          title={deck.name}
                          className="truncate text-base font-bold text-slate-100"
                        >
                          {deck.name}
                        </h3>
                        {isActive && (
                          <span className="rounded-md border border-amber-500/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                            En edición
                          </span>
                        )}
                        <span className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                          {getFormatLabel(fmt)}
                        </span>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                            isComplete
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                              : "border-amber-500/35 bg-amber-500/10 text-amber-200"
                          }`}
                        >
                          {deck.totalCards}/50 cartas
                        </span>
                      </div>

                      {deck.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                          {deck.description}
                        </p>
                      )}

                      <p className="mt-1.5 text-[11px] text-slate-500">
                        Actualizado el {formatDateCl(deck.updatedAt)}
                      </p>
                    </div>

                    {/* Acciones por mazo */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onEditDeck(deck.id)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        Editar cartas
                      </button>

                      <button
                        type="button"
                        onClick={() => onAnalyzeDeck(deck.id)}
                        disabled={isBusy || deck.totalCards === 0}
                        title={
                          deck.totalCards === 0
                            ? "Agrega cartas al mazo para analizarlo"
                            : "Abrir Analizador Táctico (combos, recomendaciones, curvas)"
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/45 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <BarChart3 className="h-3.5 w-3.5" />
                        )}
                        Analizar
                      </button>

                      <button
                        type="button"
                        onClick={() => startInlineEdit(deck)}
                        disabled={isBusy}
                        title="Renombrar, editar descripción o cambiar formato"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-600 hover:text-slate-100 disabled:opacity-40"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Datos</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void onDuplicateDeck(deck.id)}
                        disabled={isBusy}
                        title="Duplicar mazo para probar variantes"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-600 hover:text-slate-100 disabled:opacity-40"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Duplicar</span>
                      </button>

                      {isConfirmingDelete ? (
                        <div className="inline-flex items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-950/70 px-2 py-1 text-xs">
                          <span className="text-[11px] font-semibold text-rose-200">¿Eliminar?</span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              await onDeleteDeck(deck.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-rose-500"
                          >
                            Sí
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded px-1.5 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800"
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
                          className="inline-flex items-center justify-center rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-400 transition-colors hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
