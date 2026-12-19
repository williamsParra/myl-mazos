import { useCallback, useEffect, useRef, useState } from "react";
import type { CardDTO } from "../../types/myl";

export interface CardHoverPreviewState {
  card: CardDTO;
  left: number;
  top: number;
}

const PREVIEW_WIDTH = 460;
const PREVIEW_HEIGHT = 330;
const VIEWPORT_MARGIN = 12;
const ANCHOR_GAP = 10;

export function useCardHoverPreview(delayMs = 200) {
  const [hoverPreview, setHoverPreview] = useState<CardHoverPreviewState | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearHoverPreview = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setHoverPreview(null);
  }, []);

  const scheduleHoverPreview = useCallback(
    (card: CardDTO, targetEl: HTMLElement) => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      const rect = targetEl.getBoundingClientRect();

      let left = rect.left + rect.width / 2 - PREVIEW_WIDTH / 2;
      let top = rect.top - PREVIEW_HEIGHT - ANCHOR_GAP;

      if (top < VIEWPORT_MARGIN) {
        // Si no cabe arriba de la carta, ubicarlo al costado con más espacio libre
        // para no tapar la carta ni los botones +/- en su parte inferior.
        const spaceRight = window.innerWidth - rect.right - ANCHOR_GAP - VIEWPORT_MARGIN;
        const spaceLeft = rect.left - ANCHOR_GAP - VIEWPORT_MARGIN;
        if (spaceLeft >= PREVIEW_WIDTH && spaceLeft >= spaceRight) {
          left = rect.left - PREVIEW_WIDTH - ANCHOR_GAP;
        } else if (spaceRight >= PREVIEW_WIDTH) {
          left = rect.right + ANCHOR_GAP;
        } else if (spaceLeft >= spaceRight) {
          left = Math.max(VIEWPORT_MARGIN, rect.left - PREVIEW_WIDTH - ANCHOR_GAP);
        } else {
          left = Math.min(
            window.innerWidth - PREVIEW_WIDTH - VIEWPORT_MARGIN,
            rect.right + ANCHOR_GAP,
          );
        }
        top = Math.max(
          VIEWPORT_MARGIN,
          Math.min(rect.top, window.innerHeight - PREVIEW_HEIGHT - VIEWPORT_MARGIN),
        );
      }

      left = Math.max(
        VIEWPORT_MARGIN,
        Math.min(left, window.innerWidth - PREVIEW_WIDTH - VIEWPORT_MARGIN),
      );
      top = Math.max(
        VIEWPORT_MARGIN,
        Math.min(top, window.innerHeight - PREVIEW_HEIGHT - VIEWPORT_MARGIN),
      );

      timerRef.current = window.setTimeout(() => {
        setHoverPreview({ card, left, top });
      }, delayMs);
    },
    [delayMs],
  );

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  return {
    hoverPreview,
    scheduleHoverPreview,
    clearHoverPreview,
  };
}

interface CardHoverPreviewProps {
  preview: CardHoverPreviewState | null;
  hidden?: boolean;
}

export function CardHoverPreview({ preview, hidden = false }: CardHoverPreviewProps) {
  if (!preview || hidden) return null;

  return (
    <div
      aria-hidden="true"
      style={{ left: `${preview.left}px`, top: `${preview.top}px` }}
      className="pointer-events-none fixed z-50 hidden w-[460px] gap-4 rounded-lg border border-[#E5A93B]/60 bg-[#121215] p-3.5 shadow-2xl lg:flex"
    >
      <div className="w-52 shrink-0 overflow-hidden rounded-md border border-[#23232A] bg-[#0B0B0D]">
        {preview.card.imageUrl ? (
          <img
            src={preview.card.imageUrl}
            alt={preview.card.name}
            className="aspect-[5/7] w-full object-cover"
          />
        ) : (
          <div className="flex aspect-[5/7] items-center justify-center p-3 text-center text-xs text-[#71717A]">
            {preview.card.name}
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div>
          <p className="text-sm font-bold leading-snug text-[#F4F4F6]">
            {preview.card.name}
          </p>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#E5A93B]">
            {preview.card.typeName}
            {preview.card.raceName && preview.card.raceSlug !== "noraza"
              ? ` · ${preview.card.raceName}`
              : ""}
            {preview.card.cost !== null ? ` · C:${preview.card.cost}` : ""}
            {preview.card.damage !== null ? ` · F:${preview.card.damage}` : ""}
          </p>
        </div>
        <p className="text-xs leading-relaxed text-[#D4D4D8]">
          {preview.card.ability || "Sin habilidad impresa."}
        </p>
        <p className="mt-auto truncate font-mono text-[10px] text-[#71717A]">
          {preview.card.editionTitle}
        </p>
      </div>
    </div>
  );
}
