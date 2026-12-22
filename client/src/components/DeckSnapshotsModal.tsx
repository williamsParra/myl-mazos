import { useEffect, useMemo, useState } from "react";
import {
  Camera,
  GitCompareArrows,
  History,
  Loader2,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { mylApi } from "../api/mylApi";
import type {
  DeckCardEntry,
  DeckFormatMode,
  DeckSnapshotCardEntry,
  DeckSnapshotDTO,
} from "../types/myl";

interface DiffItem {
  cardId: number;
  cardName: string;
  typeSlug: string;
  beforeQty: number;
  afterQty: number;
  delta: number;
}

function computeLocalDiff(
  snapshotCards: DeckSnapshotCardEntry[],
  currentEntries: DeckCardEntry[],
): {
  added: DiffItem[];
  removed: DiffItem[];
  changed: DiffItem[];
  unchangedCount: number;
  totalDelta: number;
} {
  const snapMap = new Map<number, DeckSnapshotCardEntry>();
  for (const item of snapshotCards) {
    const prev = snapMap.get(item.cardId);
    snapMap.set(item.cardId, { ...item, quantity: (prev?.quantity ?? 0) + item.quantity });
  }

  const curMap = new Map<number, DeckCardEntry>();
  for (const entry of currentEntries) {
    const prev = curMap.get(entry.card.id);
    curMap.set(entry.card.id, {
      ...entry,
      quantity: (prev?.quantity ?? 0) + entry.quantity,
    });
  }

  const added: DiffItem[] = [];
  const removed: DiffItem[] = [];
  const changed: DiffItem[] = [];
  let unchangedCount = 0;

  const ids = new Set<number>([...snapMap.keys(), ...curMap.keys()]);
  for (const cardId of ids) {
    const snap = snapMap.get(cardId);
    const cur = curMap.get(cardId);
    const beforeQty = snap?.quantity ?? 0;
    const afterQty = cur?.quantity ?? 0;
    const cardName = cur?.card.name ?? snap?.cardName ?? `Carta #${cardId}`;
    const typeSlug = cur?.card.typeSlug ?? snap?.typeSlug ?? "aliado";

    if (beforeQty === 0 && afterQty > 0) {
      added.push({ cardId, cardName, typeSlug, beforeQty: 0, afterQty, delta: afterQty });
    } else if (beforeQty > 0 && afterQty === 0) {
      removed.push({ cardId, cardName, typeSlug, beforeQty, afterQty: 0, delta: -beforeQty });
    } else if (beforeQty !== afterQty) {
      changed.push({
        cardId,
        cardName,
        typeSlug,
        beforeQty,
        afterQty,
        delta: afterQty - beforeQty,
      });
    } else {
      unchangedCount += 1;
    }
  }

  const byName = (a: DiffItem, b: DiffItem) => a.cardName.localeCompare(b.cardName, "es");
  added.sort(byName);
  removed.sort(byName);
  changed.sort(byName);

  const beforeTotal = [...snapMap.values()].reduce((s, c) => s + c.quantity, 0);
  const afterTotal = [...curMap.values()].reduce((s, c) => s + c.quantity, 0);

  return {
    added,
    removed,
    changed,
    unchangedCount,
    totalDelta: afterTotal - beforeTotal,
  };
}

interface DeckSnapshotsModalProps {
  isOpen: boolean;
  deckId: string | null;
  deckName: string;
  deckFormat: DeckFormatMode;
  currentEntries: DeckCardEntry[];
  onClose: () => void;
  onRestoreCards: (cards: DeckCardEntry[], format: DeckFormatMode, label: string) => void;
}

export function DeckSnapshotsModal({
  isOpen,
  deckId,
  deckName,
  deckFormat,
  currentEntries,
  onClose,
  onRestoreCards,
}: DeckSnapshotsModalProps) {
  const [snapshots, setSnapshots] = useState<DeckSnapshotDTO[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!isOpen || !deckId) return;
    let active = true;
    setLoading(true);
    setError(null);
    mylApi
      .listDeckSnapshots(deckId)
      .then((rows) => {
        if (!active) return;
        setSnapshots(rows);
        setSelectedId((prev) =>
          prev && rows.some((r) => r.id === prev) ? prev : rows[0]?.id ?? null,
        );
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Error cargando snapshots");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, deckId]);

  const selectedSnapshot = useMemo(
    () => snapshots.find((s) => s.id === selectedId) ?? null,
    [snapshots, selectedId],
  );

  const diff = useMemo(
    () => (selectedSnapshot ? computeLocalDiff(selectedSnapshot.cards, currentEntries) : null),
    [selectedSnapshot, currentEntries],
  );

  if (!isOpen) return null;

  const handleCreate = async () => {
    if (!deckId) return;
    const trimmed = label.trim();
    if (!trimmed) {
      setError("Escribe una etiqueta para identificar esta versión (ej: v1 Liga).");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await mylApi.createDeckSnapshot(deckId, {
        label: trimmed,
        notes: notes.trim(),
        format: deckFormat,
        cards: currentEntries.map((entry) => ({
          cardId: entry.card.id,
          quantity: entry.quantity,
          variantId: entry.variantId ?? null,
        })),
      });
      setSnapshots((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setLabel("");
      setNotes("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el snapshot");
    } finally {
      setSaving(false);
    }
  };

  const handleRestore = async (snap: DeckSnapshotDTO) => {
    if (!deckId) return;
    setRestoringId(snap.id);
    setError(null);
    try {
      const restored = await mylApi.restoreDeckSnapshot(deckId, snap.id);
      onRestoreCards(restored.cards, restored.snapshot.format, restored.snapshot.label);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo restaurar el snapshot");
    } finally {
      setRestoringId(null);
    }
  };

  const handleDelete = async (snap: DeckSnapshotDTO) => {
    if (!deckId) return;
    setError(null);
    try {
      await mylApi.deleteDeckSnapshot(deckId, snap.id);
      setSnapshots((prev) => {
        const next = prev.filter((s) => s.id !== snap.id);
        if (selectedId === snap.id) {
          setSelectedId(next[0]?.id ?? null);
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar el snapshot");
    }
  };

  const totalCurrent = currentEntries.reduce((s, e) => s + e.quantity, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#23232A] bg-[#121215] text-[#F4F4F6] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#23232A] px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <History className="h-4.5 w-4.5 text-[#E5A93B] shrink-0" />
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-[#F4F4F6]">
                Historial de versiones · {deckName || "Mazo actual"}
              </h2>
              <p className="text-[11px] text-[#8E8E98]">
                Guarda snapshots del mazo, compara cambios contra el borrador actual ({totalCurrent} cartas) y restaura versiones anteriores.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#8E8E98] hover:bg-[#19191E] hover:text-[#F4F4F6]"
            aria-label="Cerrar historial"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mx-5 mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[320px_1fr] divide-y md:divide-y-0 md:divide-x divide-[#23232A] overflow-hidden">
          {/* Columna izquierda: crear + lista */}
          <div className="flex min-h-0 flex-col overflow-hidden">
            <div className="border-b border-[#23232A] bg-[#16161A] p-4 space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E98]">
                Nuevo snapshot del borrador actual
              </div>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleCreate();
                }}
                placeholder="Ej: v2 Liga — +2 Fe sin Límite"
                maxLength={80}
                className="w-full rounded-lg border border-[#2A2A33] bg-[#0B0B0D] px-3 py-1.5 text-xs text-[#F4F4F6] placeholder-[#686873] focus:border-[#E5A93B] focus:outline-none"
              />
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notas opcionales (matchups, ajustes...)"
                maxLength={300}
                className="w-full rounded-lg border border-[#2A2A33] bg-[#0B0B0D] px-3 py-1.5 text-xs text-[#F4F4F6] placeholder-[#686873] focus:border-[#E5A93B] focus:outline-none"
              />
              <button
                type="button"
                disabled={saving || !deckId}
                onClick={handleCreate}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#E5A93B] px-3 py-1.5 text-xs font-semibold text-[#0B0B0D] transition hover:bg-[#f0b94f] disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Camera className="h-3.5 w-3.5" />
                )}
                Guardar snapshot ({totalCurrent} cartas)
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {loading ? (
                <div className="flex items-center justify-center py-10 text-xs text-[#8E8E98]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando versiones…
                </div>
              ) : snapshots.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#2A2A33] p-5 text-center text-xs text-[#8E8E98]">
                  Aún no hay snapshots guardados para este mazo. Crea el primero arriba antes de hacer cambios grandes.
                </div>
              ) : (
                snapshots.map((snap) => {
                  const isSelected = snap.id === selectedId;
                  return (
                    <div
                      key={snap.id}
                      onClick={() => setSelectedId(snap.id)}
                      className={`group cursor-pointer rounded-lg border p-2.5 transition ${
                        isSelected
                          ? "border-[#E5A93B]/60 bg-[#19191E]"
                          : "border-[#23232A] bg-[#121215] hover:border-[#34343E]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-[#F4F4F6]">
                            {snap.label}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-[10px] text-[#8E8E98] tabular-nums">
                            <span>{snap.totalCards} cartas</span>
                            <span>·</span>
                            <span>
                              {new Date(snap.createdAt).toLocaleString("es-CL", {
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(snap);
                          }}
                          className="rounded p-1 text-[#686873] opacity-0 transition hover:bg-red-500/10 hover:text-red-400 group-hover:opacity-100"
                          title="Eliminar snapshot"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {snap.notes && (
                        <p className="mt-1 line-clamp-2 text-[11px] text-[#A0A0AA]">
                          {snap.notes}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Columna derecha: Diff contra borrador actual */}
          <div className="flex min-h-0 flex-col overflow-hidden bg-[#0E0E11]">
            {!selectedSnapshot || !diff ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-xs text-[#8E8E98]">
                <GitCompareArrows className="mb-2 h-6 w-6 text-[#52525E]" />
                Selecciona un snapshot de la izquierda para comparar sus diferencias contra el borrador actual.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232A] bg-[#121215] px-5 py-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F4F6]">
                      <GitCompareArrows className="h-3.5 w-3.5 text-[#E5A93B]" />
                      <span>
                        Comparando <span className="text-[#E5A93B]">{selectedSnapshot.label}</span> → Borrador actual
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-[#8E8E98] tabular-nums">
                      <span className="text-emerald-400">+{diff.added.length} nuevas</span>
                      <span className="text-rose-400">−{diff.removed.length} quitadas</span>
                      <span className="text-amber-300">{diff.changed.length} ajustadas</span>
                      <span>{diff.unchangedCount} sin cambios</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={restoringId === selectedSnapshot.id}
                    onClick={() => handleRestore(selectedSnapshot)}
                    className="flex items-center gap-1.5 rounded-lg border border-[#E5A93B]/40 bg-[#E5A93B]/10 px-3 py-1.5 text-xs font-medium text-[#E5A93B] transition hover:bg-[#E5A93B]/20 disabled:opacity-50"
                  >
                    {restoringId === selectedSnapshot.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="h-3.5 w-3.5" />
                    )}
                    Restaurar al editor
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                  {diff.added.length === 0 &&
                  diff.removed.length === 0 &&
                  diff.changed.length === 0 ? (
                    <div className="rounded-lg border border-[#23232A] bg-[#121215] p-6 text-center text-xs text-[#8E8E98]">
                      El borrador actual es idéntico a este snapshot.
                    </div>
                  ) : (
                    <>
                      {diff.added.length > 0 && (
                        <div>
                          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                            Agregadas en el borrador actual ({diff.added.length})
                          </div>
                          <div className="divide-y divide-[#1F1F26] rounded-lg border border-emerald-500/20 bg-[#121215]">
                            {diff.added.map((item) => (
                              <div
                                key={item.cardId}
                                className="flex items-center justify-between px-3 py-1.5 text-xs"
                              >
                                <span className="text-[#F4F4F6]">{item.cardName}</span>
                                <span className="font-mono text-emerald-400 tabular-nums">
                                  +{item.afterQty}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {diff.removed.length > 0 && (
                        <div>
                          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-rose-400">
                            Quitadas desde este snapshot ({diff.removed.length})
                          </div>
                          <div className="divide-y divide-[#1F1F26] rounded-lg border border-rose-500/20 bg-[#121215]">
                            {diff.removed.map((item) => (
                              <div
                                key={item.cardId}
                                className="flex items-center justify-between px-3 py-1.5 text-xs"
                              >
                                <span className="text-[#A0A0AA] line-through">{item.cardName}</span>
                                <span className="font-mono text-rose-400 tabular-nums">
                                  −{item.beforeQty}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {diff.changed.length > 0 && (
                        <div>
                          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                            Copias modificadas ({diff.changed.length})
                          </div>
                          <div className="divide-y divide-[#1F1F26] rounded-lg border border-amber-500/20 bg-[#121215]">
                            {diff.changed.map((item) => (
                              <div
                                key={item.cardId}
                                className="flex items-center justify-between px-3 py-1.5 text-xs"
                              >
                                <span className="text-[#F4F4F6]">{item.cardName}</span>
                                <span className="font-mono text-amber-300 tabular-nums">
                                  {item.beforeQty} → {item.afterQty} ({item.delta > 0 ? `+${item.delta}` : item.delta})
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
