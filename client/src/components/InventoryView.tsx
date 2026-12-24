import {
  AlertCircle,
  ArrowUpDown,
  Copy,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { mylApi } from "../api/mylApi";
import type {
  CardCondition,
  CardDTO,
  CatalogMetaResponse,
  InventoryItemDTO,
  InventorySummaryDTO,
} from "../types/myl";
import { CardHoverPreview, useCardHoverPreview } from "./shared/CardHoverPreview";
import { matchesCardLocally } from "../utils/cardSearch";
import { formatClp } from "../utils/format";

interface InventoryUpsertPayload {
  ownedQty: number;
  forSaleQty: number;
  unitPriceClp: number | null;
  condition: CardCondition;
  note: string;
  variantId: number | null;
}

interface InventoryViewProps {
  items: InventoryItemDTO[];
  summary: InventorySummaryDTO;
  loading: boolean;
  error: string | null;
  meta: CatalogMetaResponse | null;
  deckQuantities?: Map<number, number>;
  onRetry: () => void;
  onUpsertItem: (cardId: number, payload: InventoryUpsertPayload) => Promise<void>;
  onDeleteItem: (cardId: number) => Promise<void>;
  onInspectCard: (card: CardDTO) => void;
  onAddToDeck: (card: CardDTO) => void;
  onNotify: (kind: "ok" | "error", text: string) => void;
}

interface QuantityControlProps {
  label: string;
  value: number;
  max: number;
  disabled: boolean;
  onChange: (value: number) => void;
}

interface InventoryRowProps {
  item: InventoryItemDTO;
  inActiveDeckQty: number;
  busy: boolean;
  onSave: (patch: Partial<InventoryUpsertPayload>) => Promise<void>;
  onDelete: () => Promise<void>;
  onInspectCard: (card: CardDTO) => void;
  onAddToDeck: (card: CardDTO) => void;
  onInvalidPrice: () => void;
  scheduleHoverPreview: (card: CardDTO, targetEl: HTMLElement) => void;
  clearHoverPreview: () => void;
}

type InventorySortKey = "name_asc" | "owned_desc" | "sale_desc" | "price_desc" | "edition_asc";

const CONDITIONS: CardCondition[] = ["NM", "LP", "MP", "HP"];
const MAX_QUANTITY = 999;
const MAX_PRICE_CLP = 10_000_000;
const NUMBER_FORMATTER = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 });
const FOCUS_CLASSES =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B]/70";
const INPUT_CLASSES = `rounded-md border border-[#23232A] bg-[#0B0B0D] text-xs text-[#F4F4F6] placeholder-[#71717A] transition-colors duration-150 hover:border-[#34343E] disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_CLASSES}`;
const SECONDARY_BUTTON_CLASSES = `inline-flex items-center justify-center gap-1.5 rounded-md border border-[#23232A] bg-[#19191E] text-xs font-medium text-[#A1A1AA] transition-colors duration-150 hover:border-[#34343E] hover:text-[#F4F4F6] disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_CLASSES}`;
const PRIMARY_BUTTON_CLASSES = `inline-flex items-center justify-center gap-1.5 rounded-md bg-[#E5A93B] px-3 text-xs font-bold text-[#0B0B0D] transition-colors duration-150 hover:bg-[#EFC062] disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_CLASSES}`;

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function QuantityControl({
  label,
  value,
  max,
  disabled,
  onChange,
}: QuantityControlProps) {
  return (
    <div className="inline-flex items-center gap-0.5 font-mono tabular-nums">
      <button
        type="button"
        disabled={disabled || value <= 0}
        onClick={() => onChange(value - 1)}
        aria-label={`Reducir ${label}`}
        className={`flex h-10 w-10 items-center justify-center rounded-md border border-[#23232A] bg-[#19191E] text-[#A1A1AA] transition-colors duration-150 hover:border-[#34343E] hover:text-[#F4F4F6] disabled:cursor-not-allowed disabled:opacity-35 sm:h-8 sm:w-8 ${FOCUS_CLASSES}`}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span className="w-8 text-center text-xs font-semibold text-[#F4F4F6]">{value}</span>
      <button
        type="button"
        disabled={disabled || value >= max}
        onClick={() => onChange(value + 1)}
        aria-label={`Aumentar ${label}`}
        className={`flex h-10 w-10 items-center justify-center rounded-md border border-[#23232A] bg-[#19191E] text-[#A1A1AA] transition-colors duration-150 hover:border-[#E5A93B] hover:text-[#E5A93B] disabled:cursor-not-allowed disabled:opacity-35 sm:h-8 sm:w-8 ${FOCUS_CLASSES}`}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function InventoryRow({
  item,
  inActiveDeckQty,
  busy,
  onSave,
  onDelete,
  onInspectCard,
  onAddToDeck,
  onInvalidPrice,
  scheduleHoverPreview,
  clearHoverPreview,
}: InventoryRowProps) {
  const [priceDraft, setPriceDraft] = useState(String(item.unitPriceClp ?? ""));
  const [noteDraft, setNoteDraft] = useState(item.note);
  const { card } = item;

  useEffect(() => {
    setPriceDraft(String(item.unitPriceClp ?? ""));
  }, [item.unitPriceClp]);

  useEffect(() => {
    setNoteDraft(item.note);
  }, [item.note]);

  async function commitPrice() {
    const raw = priceDraft.trim();
    const nextPrice = raw === "" ? null : Number(raw);
    if (
      nextPrice !== null &&
      (!Number.isInteger(nextPrice) || nextPrice < 0 || nextPrice > MAX_PRICE_CLP)
    ) {
      setPriceDraft(String(item.unitPriceClp ?? ""));
      onInvalidPrice();
      return;
    }
    setPriceDraft(nextPrice === null ? "" : String(nextPrice));
    if (nextPrice !== item.unitPriceClp) {
      await onSave({ unitPriceClp: nextPrice });
    }
  }

  async function commitNote() {
    const nextNote = noteDraft.trim();
    setNoteDraft(nextNote);
    if (nextNote !== item.note) {
      await onSave({ note: nextNote });
    }
  }

  return (
    <tr aria-busy={busy} className={`align-middle ${busy ? "opacity-55" : ""}`}>
      <td className="min-w-64 px-3 py-2">
        <button
          type="button"
          onClick={() => {
            clearHoverPreview();
            onInspectCard(card);
          }}
          onMouseEnter={(event) => scheduleHoverPreview(card, event.currentTarget)}
          onMouseLeave={clearHoverPreview}
          onFocus={(event) => scheduleHoverPreview(card, event.currentTarget)}
          onBlur={clearHoverPreview}
          title={`${card.name} — Clic para inspeccionar`}
          className={`flex w-full min-w-0 items-center gap-2.5 rounded-md text-left ${FOCUS_CLASSES}`}
        >
          <span className="h-12 w-9 shrink-0 overflow-hidden rounded-md border border-[#23232A] bg-[#0B0B0D]">
            {card.imageUrl ? (
              <img
                src={card.imageUrl}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="flex h-full items-center justify-center p-1 text-center text-[8px] text-[#71717A]">
                Sin imagen
              </span>
            )}
          </span>
          <span className="min-w-0">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-xs font-semibold text-[#F4F4F6]">
                {card.name}
              </span>
              {inActiveDeckQty > 0 && (
                <span
                  title={`Usando ${inActiveDeckQty} ${inActiveDeckQty === 1 ? "copia" : "copias"} en tu mazo activo`}
                  className="shrink-0 rounded border border-[#E5A93B]/40 bg-[#E5A93B]/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold tabular-nums text-[#E5A93B]"
                >
                  En mazo: {inActiveDeckQty}
                </span>
              )}
            </span>
            <span className="mt-0.5 block truncate text-[10px] text-[#71717A]">
              {card.typeName} · {card.editionTitle}
            </span>
          </span>
        </button>
      </td>
      <td className="px-2 py-2">
        <QuantityControl
          label={`stock de ${card.name}`}
          value={item.ownedQty}
          max={MAX_QUANTITY}
          disabled={busy}
          onChange={(ownedQty) =>
            void onSave({
              ownedQty,
              forSaleQty: Math.min(item.forSaleQty, ownedQty),
            })
          }
        />
      </td>
      <td className="px-2 py-2">
        <QuantityControl
          label={`cantidad en venta de ${card.name}`}
          value={item.forSaleQty}
          max={item.ownedQty}
          disabled={busy}
          onChange={(forSaleQty) => void onSave({ forSaleQty })}
        />
      </td>
      <td className="px-2 py-2">
        <select
          value={item.condition}
          disabled={busy}
          onChange={(event) =>
            void onSave({ condition: event.target.value as CardCondition })
          }
          aria-label={`Condición de ${card.name}`}
          className={`${INPUT_CLASSES} h-10 w-20 px-2 font-mono tabular-nums sm:h-8`}
        >
          {CONDITIONS.map((condition) => (
            <option key={condition} value={condition}>
              {condition}
            </option>
          ))}
        </select>
      </td>
      <td className="px-2 py-2">
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={MAX_PRICE_CLP}
          step={1}
          value={priceDraft}
          disabled={busy}
          onChange={(event) => setPriceDraft(event.target.value)}
          onBlur={() => void commitPrice()}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          placeholder="Sin precio"
          aria-label={`Precio CLP de ${card.name}`}
          className={`${INPUT_CLASSES} h-10 w-28 px-2 font-mono tabular-nums sm:h-8`}
        />
      </td>
      <td className="px-2 py-2">
        <input
          type="text"
          value={noteDraft}
          disabled={busy}
          maxLength={240}
          onChange={(event) => setNoteDraft(event.target.value)}
          onBlur={() => void commitNote()}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          placeholder="Nota corta…"
          aria-label={`Nota de ${card.name}`}
          className={`${INPUT_CLASSES} h-10 w-44 px-2 sm:h-8`}
        />
      </td>
      <td className="px-3 py-2">
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => onAddToDeck(card)}
            className={`${SECONDARY_BUTTON_CLASSES} h-10 px-2.5 text-[#F4F4F6] sm:h-8`}
          >
            + Mazo
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onDelete()}
            title={`Eliminar ${card.name} del inventario`}
            aria-label={`Eliminar ${card.name} del inventario`}
            className={`flex h-10 w-10 items-center justify-center rounded-md border border-[#23232A] bg-[#19191E] text-[#71717A] transition-colors duration-150 hover:border-[#EF4444]/60 hover:text-[#EF4444] disabled:cursor-not-allowed disabled:opacity-40 sm:h-8 sm:w-8 ${FOCUS_CLASSES}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </td>
    </tr>
  );
}

function InventoryTableSkeleton() {
  return (
    <div className="overflow-hidden rounded-lg border border-[#23232A] bg-[#121215]">
      <div className="h-9 border-b border-[#23232A] bg-[#0B0B0D]" />
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className="flex h-16 animate-pulse items-center gap-4 border-b border-[#23232A] px-3 last:border-b-0"
        >
          <div className="h-12 w-9 shrink-0 rounded-md bg-[#19191E]" />
          <div className="w-52 space-y-2">
            <div className="h-3 w-36 rounded-md bg-[#19191E]" />
            <div className="h-2.5 w-24 rounded-md bg-[#19191E]" />
          </div>
          <div className="h-8 w-24 rounded-md bg-[#19191E]" />
          <div className="h-8 w-24 rounded-md bg-[#19191E]" />
          <div className="h-8 w-20 rounded-md bg-[#19191E]" />
          <div className="h-8 w-28 rounded-md bg-[#19191E]" />
          <div className="h-8 w-44 rounded-md bg-[#19191E]" />
        </div>
      ))}
    </div>
  );
}

export function InventoryView({
  items,
  summary,
  loading,
  error,
  meta,
  deckQuantities,
  onRetry,
  onUpsertItem,
  onDeleteItem,
  onInspectCard,
  onAddToDeck,
  onNotify,
}: InventoryViewProps) {
  const addInputRef = useRef<HTMLInputElement>(null);
  const busyCardsRef = useRef(new Set<number>());
  const [busyCardIds, setBusyCardIds] = useState<Set<number>>(() => new Set());
  const [exporting, setExporting] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkImporting, setBulkImporting] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogResults, setCatalogResults] = useState<CardDTO[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [inventoryQuery, setInventoryQuery] = useState("");
  const [saleFilter, setSaleFilter] = useState<"all" | "sale">("all");
  const [editionFilter, setEditionFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [conditionFilter, setConditionFilter] = useState<"" | CardCondition>("");
  const [sortBy, setSortBy] = useState<InventorySortKey>("name_asc");
  const { hoverPreview, scheduleHoverPreview, clearHoverPreview } = useCardHoverPreview();

  const itemsById = useMemo(
    () => new Map(items.map((item) => [item.cardId, item])),
    [items],
  );

  const filteredItems = useMemo(() => {
    const query = inventoryQuery.trim();
    const list = items.filter((item) => {
      if (query && !matchesCardLocally(item.card, query, item.note)) {
        return false;
      }
      if (saleFilter === "sale" && item.forSaleQty <= 0) return false;
      if (editionFilter && item.card.editionSlug !== editionFilter) return false;
      if (typeFilter && item.card.typeSlug !== typeFilter) return false;
      if (conditionFilter && item.condition !== conditionFilter) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case "owned_desc":
          return b.ownedQty - a.ownedQty || a.card.name.localeCompare(b.card.name);
        case "sale_desc":
          return b.forSaleQty - a.forSaleQty || (b.unitPriceClp ?? -1) - (a.unitPriceClp ?? -1);
        case "price_desc":
          return (b.unitPriceClp ?? -1) - (a.unitPriceClp ?? -1) || a.card.name.localeCompare(b.card.name);
        case "edition_asc":
          return a.card.editionTitle.localeCompare(b.card.editionTitle) || a.card.name.localeCompare(b.card.name);
        case "name_asc":
        default:
          return a.card.name.localeCompare(b.card.name);
      }
    });
  }, [conditionFilter, editionFilter, inventoryQuery, items, saleFilter, sortBy, typeFilter]);

  useEffect(() => {
    const query = catalogQuery.trim();
    if (!query) {
      setCatalogResults([]);
      setCatalogError(null);
      setCatalogLoading(false);
      return;
    }

    const controller = new AbortController();
    setCatalogLoading(true);
    setCatalogError(null);
    setCatalogResults([]);

    const timer = window.setTimeout(() => {
      mylApi
        .getCards({ q: query, pageSize: 8 }, controller.signal)
        .then((response) => {
          if (!controller.signal.aborted) setCatalogResults(response.items);
        })
        .catch((requestError: unknown) => {
          if (controller.signal.aborted) return;
          setCatalogError(errorMessage(requestError, "No se pudieron buscar cartas."));
        })
        .finally(() => {
          if (!controller.signal.aborted) setCatalogLoading(false);
        });
    }, 200);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [catalogQuery]);

  function setCardBusy(cardId: number, busy: boolean) {
    if (busy) busyCardsRef.current.add(cardId);
    else busyCardsRef.current.delete(cardId);
    setBusyCardIds(new Set(busyCardsRef.current));
  }

  async function runUpsert(
    cardId: number,
    payload: InventoryUpsertPayload,
    successText?: string,
  ) {
    if (busyCardsRef.current.has(cardId)) return;
    setCardBusy(cardId, true);
    try {
      await onUpsertItem(cardId, payload);
      if (successText) onNotify("ok", successText);
    } catch (mutationError) {
      onNotify(
        "error",
        errorMessage(mutationError, "No se pudo actualizar el inventario."),
      );
    } finally {
      setCardBusy(cardId, false);
    }
  }

  async function saveItem(item: InventoryItemDTO, patch: Partial<InventoryUpsertPayload>) {
    const payload: InventoryUpsertPayload = {
      ownedQty: item.ownedQty,
      forSaleQty: item.forSaleQty,
      unitPriceClp: item.unitPriceClp,
      condition: item.condition,
      note: item.note,
      variantId: item.variantId,
      ...patch,
    };
    payload.forSaleQty = Math.min(payload.forSaleQty, payload.ownedQty);
    await runUpsert(item.cardId, payload);
  }

  async function quickAdd(card: CardDTO, amount: number) {
    const existing = itemsById.get(card.id);
    const previousQty = existing?.ownedQty ?? 0;
    const ownedQty = Math.min(MAX_QUANTITY, previousQty + amount);
    const addedQty = ownedQty - previousQty;
    if (addedQty <= 0 || busyCardsRef.current.has(card.id)) return;

    await runUpsert(
      card.id,
      {
        ownedQty,
        forSaleQty: existing?.forSaleQty ?? 0,
        unitPriceClp: existing?.unitPriceClp ?? null,
        condition: existing?.condition ?? "NM",
        note: existing?.note ?? "",
        variantId: existing?.variantId ?? null,
      },
      `Se ${addedQty === 1 ? "agregó 1 copia" : `agregaron ${addedQty} copias`} de ${card.name}.`,
    );
  }

  async function deleteItem(item: InventoryItemDTO) {
    if (busyCardsRef.current.has(item.cardId)) return;
    setCardBusy(item.cardId, true);
    try {
      await onDeleteItem(item.cardId);
      onNotify("ok", `${item.card.name} se eliminó del inventario.`);
    } catch (mutationError) {
      onNotify("error", errorMessage(mutationError, "No se pudo eliminar la carta."));
    } finally {
      setCardBusy(item.cardId, false);
    }
  }

  async function copySaleList() {
    if (exporting) return;
    setExporting(true);
    try {
      const result = await mylApi.exportInventoryForSale();
      await navigator.clipboard.writeText(result.text);
      onNotify(
        "ok",
        `Lista de venta copiada (${NUMBER_FORMATTER.format(result.totalForSaleCopies)} copias).`,
      );
    } catch (copyError) {
      onNotify("error", errorMessage(copyError, "No se pudo copiar la lista de venta."));
    } finally {
      setExporting(false);
    }
  }

  function clearInventoryFilters() {
    setInventoryQuery("");
    setSaleFilter("all");
    setEditionFilter("");
    setTypeFilter("");
    setConditionFilter("");
    setSortBy("name_asc");
  }

  async function handleBulkImport() {
    const raw = bulkText.trim();
    if (!raw || bulkImporting) return;
    setBulkImporting(true);
    try {
      const parsed = await mylApi.importDeckText(raw);
      if (parsed.matched.length === 0) {
        onNotify("error", "No se reconoció ninguna carta válida en el texto.");
        return;
      }

      let addedCopies = 0;
      for (const entry of parsed.matched) {
        const existing = itemsById.get(entry.card.id);
        const nextOwned = Math.min(MAX_QUANTITY, (existing?.ownedQty ?? 0) + entry.quantity);
        addedCopies += entry.quantity;
        await onUpsertItem(entry.card.id, {
          ownedQty: nextOwned,
          forSaleQty: existing?.forSaleQty ?? 0,
          unitPriceClp: existing?.unitPriceClp ?? null,
          condition: existing?.condition ?? "NM",
          note: existing?.note ?? "",
          variantId: existing?.variantId ?? null,
        });
      }

      const missingCount = parsed.unmatched.length;
      setBulkText("");
      setBulkOpen(false);
      onNotify(
        "ok",
        `Se sumaron ${addedCopies} copias (${parsed.matched.length} cartas)${
          missingCount > 0 ? ` · ${missingCount} líneas no reconocidas.` : "."
        }`,
      );
    } catch (importErr) {
      onNotify("error", errorMessage(importErr, "No se pudo importar la lista al inventario."));
    } finally {
      setBulkImporting(false);
    }
  }

  const kpis = [
    { label: "Cartas distintas", value: NUMBER_FORMATTER.format(summary.distinctCards) },
    { label: "Copias totales", value: NUMBER_FORMATTER.format(summary.totalOwnedCopies) },
    { label: "En venta", value: NUMBER_FORMATTER.format(summary.totalForSaleCopies) },
    { label: "Valor en venta CLP", value: formatClp(summary.totalForSaleValueClp) },
  ];

  return (
    <div className="min-h-full bg-[#0B0B0D] p-3 text-[#F4F4F6] tabular-nums sm:p-4">
      <div className="mx-auto max-w-[1600px] space-y-4">
        <header className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-lg font-bold text-[#F4F4F6]">Inventario</h1>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBulkOpen((prev) => !prev)}
                className={`${SECONDARY_BUTTON_CLASSES} h-10 px-3 text-[#F4F4F6] sm:h-9`}
              >
                <Upload className="h-3.5 w-3.5" />
                {bulkOpen ? "Cerrar carga masiva" : "Importar lista"}
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void copySaleList()}
                className={`${PRIMARY_BUTTON_CLASSES} h-10 sm:h-9`}
              >
                {exporting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {exporting ? "Copiando…" : "Copiar lista de venta"}
              </button>
            </div>
          </div>

          {bulkOpen && (
            <div className="rounded-lg border border-[#34343E] bg-[#121215] p-3">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="bulk-inventory-text" className="text-xs font-semibold text-[#F4F4F6]">
                  Carga rápida por texto (suma al stock actual)
                </label>
                <span className="font-mono text-[10px] text-[#71717A]">
                  Formato: 3x Espada Larga / 2 Dragón Dorado
                </span>
              </div>
              <textarea
                id="bulk-inventory-text"
                rows={4}
                value={bulkText}
                onChange={(event) => setBulkText(event.target.value)}
                placeholder={"3x Espada Larga\n2 Dragón Dorado\n1 Sir Lancelot"}
                className={`${INPUT_CLASSES} mt-2 w-full p-2.5 font-mono text-xs`}
              />
              <div className="mt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBulkOpen(false);
                    setBulkText("");
                  }}
                  className={`${SECONDARY_BUTTON_CLASSES} h-8 px-3`}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={bulkImporting || !bulkText.trim()}
                  onClick={() => void handleBulkImport()}
                  className={`${PRIMARY_BUTTON_CLASSES} h-8`}
                >
                  {bulkImporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  {bulkImporting ? "Importando…" : "Sumar al inventario"}
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-[#23232A] bg-[#121215] sm:grid-cols-4">
            {kpis.map((kpi, index) => (
              <div
                key={kpi.label}
                className={`border-[#23232A] px-3 py-2.5 ${
                  index === 0
                    ? "border-b border-r sm:border-b-0"
                    : index === 1
                      ? "border-b sm:border-b-0 sm:border-r"
                      : index === 2
                        ? "border-r"
                        : ""
                }`}
              >
                <p className="truncate text-[10px] font-medium uppercase tracking-wider text-[#71717A]">
                  {kpi.label}
                </p>
                <p className="mt-1 truncate font-mono text-lg font-semibold tabular-nums text-[#F4F4F6]">
                  {kpi.value}
                </p>
              </div>
            ))}
          </div>
        </header>

        <section
          aria-labelledby="add-inventory-title"
          className="overflow-hidden rounded-lg border border-[#23232A] bg-[#121215]"
        >
          <div className="p-3">
            <label
              htmlFor="add-inventory-search"
              id="add-inventory-title"
              className="mb-2 block text-xs font-semibold text-[#F4F4F6]"
            >
              Agregar carta al inventario
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71717A]" />
              <input
                ref={addInputRef}
                id="add-inventory-search"
                type="search"
                value={catalogQuery}
                onChange={(event) => setCatalogQuery(event.target.value)}
                placeholder="Buscar en el catálogo…"
                aria-label="Buscar cartas para agregar al inventario"
                className={`${INPUT_CLASSES} h-10 w-full pl-9 pr-11`}
              />
              {catalogQuery && (
                <button
                  type="button"
                  onClick={() => setCatalogQuery("")}
                  aria-label="Limpiar búsqueda del catálogo"
                  className={`absolute right-0 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-[#71717A] transition-colors duration-150 hover:bg-[#19191E] hover:text-[#F4F4F6] ${FOCUS_CLASSES}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {catalogQuery.trim() && (
            <div aria-live="polite" aria-busy={catalogLoading} className="border-t border-[#23232A]">
              {catalogLoading ? (
                <div className="space-y-1 p-2">
                  {Array.from({ length: 3 }).map((_, index) => (
                    <div key={index} className="flex h-12 animate-pulse items-center gap-2 px-1">
                      <div className="h-10 w-8 rounded-md bg-[#19191E]" />
                      <div className="h-3 w-44 rounded-md bg-[#19191E]" />
                    </div>
                  ))}
                </div>
              ) : catalogError ? (
                <p role="alert" className="flex items-center gap-2 px-3 py-3 text-xs text-[#EF4444]">
                  <AlertCircle className="h-4 w-4 shrink-0" /> {catalogError}
                </p>
              ) : catalogResults.length === 0 ? (
                <p className="px-3 py-3 text-xs text-[#71717A]">
                  No se encontraron cartas para “{catalogQuery.trim()}”.
                </p>
              ) : (
                <ul className="max-h-96 divide-y divide-[#23232A] overflow-y-auto">
                  {catalogResults.map((card) => {
                    const currentStock = itemsById.get(card.id)?.ownedQty ?? 0;
                    const busy = busyCardIds.has(card.id);
                    return (
                      <li key={card.id} className="flex items-center gap-2.5 px-3 py-1.5 hover:bg-[#19191E]">
                        <span className="h-10 w-8 shrink-0 overflow-hidden rounded-md border border-[#23232A] bg-[#0B0B0D]">
                          {card.imageUrl ? (
                            <img src={card.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                          ) : (
                            <span className="flex h-full items-center justify-center p-1 text-center text-[8px] text-[#71717A]">
                              Sin imagen
                            </span>
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-[#F4F4F6]">{card.name}</p>
                          <p className="truncate text-[10px] text-[#71717A]">
                            {card.editionTitle} · Stock: <span className="font-mono tabular-nums">{currentStock}</span>
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {[1, 3].map((amount) => (
                            <button
                              key={amount}
                              type="button"
                              disabled={busy || currentStock >= MAX_QUANTITY}
                              onClick={() => void quickAdd(card, amount)}
                              aria-label={`Agregar ${amount} ${amount === 1 ? "copia" : "copias"} de ${card.name}`}
                              className={`${SECONDARY_BUTTON_CLASSES} h-10 min-w-10 px-2 font-mono tabular-nums text-[#F4F4F6] sm:h-8 sm:min-w-8`}
                            >
                              +{amount}
                            </button>
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </section>

        <section
          aria-label="Filtros del inventario"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-[#23232A] bg-[#121215] p-3"
        >
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717A]" />
            <input
              type="search"
              value={inventoryQuery}
              onChange={(event) => setInventoryQuery(event.target.value)}
              placeholder="Buscar en mi inventario por nombre o habilidad…"
              aria-label="Buscar en mi inventario por nombre o habilidad"
              className={`${INPUT_CLASSES} h-10 w-full pl-8 sm:h-8`}
            />
          </div>
          <div className="inline-flex rounded-md border border-[#23232A] bg-[#0B0B0D] p-0.5">
            <button
              type="button"
              aria-pressed={saleFilter === "all"}
              onClick={() => setSaleFilter("all")}
              className={`h-10 rounded-md px-3 text-xs font-medium transition-colors duration-150 sm:h-7 ${
                saleFilter === "all" ? "bg-[#222228] text-[#E5A93B]" : "text-[#A1A1AA] hover:text-[#F4F4F6]"
              } ${FOCUS_CLASSES}`}
            >
              Todas
            </button>
            <button
              type="button"
              aria-pressed={saleFilter === "sale"}
              onClick={() => setSaleFilter("sale")}
              className={`h-10 rounded-md px-3 text-xs font-medium transition-colors duration-150 sm:h-7 ${
                saleFilter === "sale" ? "bg-[#222228] text-[#E5A93B]" : "text-[#A1A1AA] hover:text-[#F4F4F6]"
              } ${FOCUS_CLASSES}`}
            >
              En venta
            </button>
          </div>
          <select
            value={editionFilter}
            onChange={(event) => setEditionFilter(event.target.value)}
            aria-label="Filtrar inventario por edición"
            className={`${INPUT_CLASSES} h-10 min-w-40 px-2 sm:h-8`}
          >
            <option value="">Todas las ediciones</option>
            {meta?.editions.map((edition) => (
              <option key={edition.slug} value={edition.slug}>
                {edition.title}
              </option>
            ))}
          </select>
          <select
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            aria-label="Filtrar inventario por tipo"
            className={`${INPUT_CLASSES} h-10 min-w-36 px-2 sm:h-8`}
          >
            <option value="">Todos los tipos</option>
            {meta?.types.map((type) => (
              <option key={type.slug} value={type.slug}>
                {type.name}
              </option>
            ))}
          </select>
          <select
            value={conditionFilter}
            onChange={(event) => setConditionFilter(event.target.value as "" | CardCondition)}
            aria-label="Filtrar inventario por condición"
            className={`${INPUT_CLASSES} h-10 min-w-36 px-2 font-mono sm:h-8`}
          >
            <option value="">Todas las condiciones</option>
            {CONDITIONS.map((condition) => (
              <option key={condition} value={condition}>
                {condition}
              </option>
            ))}
          </select>
          <div className="inline-flex items-center gap-1.5">
            <ArrowUpDown className="h-3.5 w-3.5 text-[#71717A]" />
            <select
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value as InventorySortKey)}
              aria-label="Ordenar inventario"
              className={`${INPUT_CLASSES} h-10 min-w-36 px-2 sm:h-8`}
            >
              <option value="name_asc">Nombre (A–Z)</option>
              <option value="owned_desc">Mayor stock</option>
              <option value="sale_desc">Más en venta</option>
              <option value="price_desc">Mayor precio CLP</option>
              <option value="edition_asc">Edición (A–Z)</option>
            </select>
          </div>
          {!loading && !error && items.length > 0 && (
            <span className="ml-auto whitespace-nowrap font-mono text-[10px] tabular-nums text-[#71717A]">
              {filteredItems.length} de {items.length}
            </span>
          )}
        </section>

        {error ? (
          <div role="alert" className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-5 text-center">
            <AlertCircle className="mx-auto h-5 w-5 text-[#EF4444]" />
            <p className="mt-2 text-sm text-[#F4F4F6]">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className={`${SECONDARY_BUTTON_CLASSES} mx-auto mt-3 h-10 px-3 text-[#F4F4F6] sm:h-9`}
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reintentar
            </button>
          </div>
        ) : loading ? (
          <InventoryTableSkeleton />
        ) : items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#34343E] bg-[#121215] px-5 py-12 text-center">
            <p className="text-sm font-medium text-[#F4F4F6]">Tu inventario está vacío.</p>
            <p className="mt-1 text-xs text-[#A1A1AA]">Busca una carta en el catálogo para registrar tu primera copia.</p>
            <button
              type="button"
              onClick={() => addInputRef.current?.focus()}
              className={`${PRIMARY_BUTTON_CLASSES} mx-auto mt-4 h-10 sm:h-9`}
            >
              <Plus className="h-4 w-4" /> Agregar primera carta
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#34343E] bg-[#121215] px-5 py-10 text-center">
            <p className="text-sm font-medium text-[#F4F4F6]">Ninguna carta coincide con los filtros.</p>
            <button
              type="button"
              onClick={clearInventoryFilters}
              className={`${SECONDARY_BUTTON_CLASSES} mx-auto mt-3 h-10 px-3 text-[#F4F4F6] sm:h-9`}
            >
              Limpiar filtros
            </button>
          </div>
        ) : (
          <section className="overflow-hidden rounded-lg border border-[#23232A] bg-[#121215]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1120px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#23232A] bg-[#0B0B0D] text-[10px] font-medium uppercase tracking-wider text-[#71717A]">
                    <th scope="col" className="px-3 py-2.5">Carta</th>
                    <th scope="col" className="px-2 py-2.5">Stock</th>
                    <th scope="col" className="px-2 py-2.5">En venta</th>
                    <th scope="col" className="px-2 py-2.5">Condición</th>
                    <th scope="col" className="px-2 py-2.5">Precio CLP</th>
                    <th scope="col" className="px-2 py-2.5">Nota</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#23232A]">
                  {filteredItems.map((item) => (
                    <InventoryRow
                      key={item.cardId}
                      item={item}
                      inActiveDeckQty={deckQuantities?.get(item.cardId) ?? 0}
                      busy={busyCardIds.has(item.cardId)}
                      onSave={(patch) => saveItem(item, patch)}
                      onDelete={() => deleteItem(item)}
                      onInspectCard={onInspectCard}
                      onAddToDeck={onAddToDeck}
                      onInvalidPrice={() =>
                        onNotify("error", "Ingresa un precio CLP entero entre $0 y $10.000.000.")
                      }
                      scheduleHoverPreview={scheduleHoverPreview}
                      clearHoverPreview={clearHoverPreview}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
      <CardHoverPreview preview={hoverPreview} />
    </div>
  );
}
