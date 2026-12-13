import { useCallback, useRef, useState } from "react";
import type { CardDTO } from "../types/myl";

export type DragSource = "catalog" | "deck";

export interface ActiveCardDrag {
  source: DragSource;
  card: CardDTO;
}

interface UseDeckDragDropParams {
  onAddCard: (card: CardDTO) => void;
  onRemoveCard: (cardId: number) => void;
}

/**
 * Encapsula Drag & Drop nativo HTML5 entre el Buscador Integrado y el Lienzo del Mazo.
 * Usa un ref espejo para mantener acceso síncrono en dragOver/drop en todos los navegadores.
 */
export function useDeckDragDrop({ onAddCard, onRemoveCard }: UseDeckDragDropParams) {
  const [dragging, setDragging] = useState<ActiveCardDrag | null>(null);
  const [overZone, setOverZone] = useState<"deck" | "remove" | null>(null);
  const dragRef = useRef<ActiveCardDrag | null>(null);

  const startDrag = useCallback(
    (source: DragSource, card: CardDTO, e: React.DragEvent) => {
      const payload: ActiveCardDrag = { source, card };
      dragRef.current = payload;
      setDragging(payload);
      e.dataTransfer.effectAllowed = source === "catalog" ? "copy" : "move";
      try {
        e.dataTransfer.setData("text/plain", `${source}:${card.id}`);
      } catch {
        // Algunos navegadores restringen setData en casos puntuales
      }
    },
    [],
  );

  const endDrag = useCallback(() => {
    dragRef.current = null;
    setDragging(null);
    setOverZone(null);
  }, []);

  const deckDropHandlers = {
    onDragOver: (e: React.DragEvent) => {
      if (dragRef.current?.source !== "catalog") return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      if (overZone !== "deck") setOverZone("deck");
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
        setOverZone((prev) => (prev === "deck" ? null : prev));
      }
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      const active = dragRef.current;
      if (active?.source === "catalog") {
        onAddCard(active.card);
      }
      endDrag();
    },
  };

  const removeDropHandlers = {
    onDragOver: (e: React.DragEvent) => {
      if (dragRef.current?.source !== "deck") return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (overZone !== "remove") setOverZone("remove");
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
        setOverZone((prev) => (prev === "remove" ? null : prev));
      }
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      const active = dragRef.current;
      if (active?.source === "deck") {
        onRemoveCard(active.card.id);
      }
      endDrag();
    },
  };

  return {
    dragging,
    overZone,
    startDrag,
    endDrag,
    deckDropHandlers,
    removeDropHandlers,
  };
}
