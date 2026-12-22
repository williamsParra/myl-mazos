import { useCallback, useEffect, useMemo, useState } from "react";
import { mylApi } from "../api/mylApi";
import type {
  CardCondition,
  CardDTO,
  InventoryItemDTO,
  InventorySummaryDTO,
} from "../types/myl";

const EMPTY_INVENTORY_SUMMARY: InventorySummaryDTO = {
  distinctCards: 0,
  totalOwnedCopies: 0,
  distinctForSaleCards: 0,
  totalForSaleCopies: 0,
  totalForSaleValueClp: 0,
};

export interface UpsertInventoryPayload {
  ownedQty: number;
  forSaleQty: number;
  unitPriceClp: number | null;
  condition: CardCondition;
  note: string;
  variantId: number | null;
}

export function useInventory(onNotify: (kind: "ok" | "error", text: string) => void) {
  const [items, setItems] = useState<InventoryItemDTO[]>([]);
  const [summary, setSummary] = useState<InventorySummaryDTO>(EMPTY_INVENTORY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await mylApi.listInventory();
      setItems(res.items);
      setSummary(res.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el inventario.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInventory();
  }, [loadInventory]);

  const inventoryQuantities = useMemo(() => {
    const map = new Map<number, number>();
    for (const item of items) {
      if (item.ownedQty > 0) map.set(item.cardId, item.ownedQty);
    }
    return map;
  }, [items]);

  const upsertItem = useCallback(
    async (cardId: number, payload: UpsertInventoryPayload) => {
      const res = await mylApi.upsertInventoryItem(cardId, payload);
      setSummary(res.summary);
      setItems((prev) => {
        if (!res.item) {
          return prev.filter((it) => it.cardId !== cardId);
        }
        const exists = prev.some((it) => it.cardId === cardId);
        if (exists) {
          return prev.map((it) => (it.cardId === cardId ? res.item! : it));
        }
        return [res.item, ...prev];
      });
    },
    [],
  );

  const deleteItem = useCallback(async (cardId: number) => {
    const res = await mylApi.deleteInventoryItem(cardId);
    setSummary(res.summary);
    setItems((prev) => prev.filter((it) => it.cardId !== cardId));
  }, []);

  const adjustQuick = useCallback(
    async (card: CardDTO, delta: number) => {
      const existing = items.find((it) => it.cardId === card.id);
      const nextOwned = Math.max(0, Math.min(999, (existing?.ownedQty ?? 0) + delta));
      const nextForSale = Math.min(existing?.forSaleQty ?? 0, nextOwned);
      try {
        await upsertItem(card.id, {
          ownedQty: nextOwned,
          forSaleQty: nextForSale,
          unitPriceClp: existing?.unitPriceClp ?? null,
          condition: existing?.condition ?? "NM",
          note: existing?.note ?? "",
          variantId: existing?.variantId ?? null,
        });
      } catch (err) {
        onNotify(
          "error",
          err instanceof Error ? err.message : "No se pudo actualizar el inventario.",
        );
      }
    },
    [items, upsertItem, onNotify],
  );

  return {
    items,
    summary,
    loading,
    error,
    inventoryQuantities,
    reload: loadInventory,
    upsertItem,
    deleteItem,
    adjustQuick,
  };
}
