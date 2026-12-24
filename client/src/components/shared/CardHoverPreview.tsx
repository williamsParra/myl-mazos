import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { CardDTO } from "../../types/myl";
import { getPowerTierInfo } from "../../utils/powerTier";

export interface CardHoverPreviewState {
  card: CardDTO;
  left: number;
  top: number;
}

interface CardPreviewContextValue {
  hoverPreview: CardHoverPreviewState | null;
  scheduleHoverPreview: (card: CardDTO, targetEl: HTMLElement) => void;
  clearHoverPreview: () => void;
  isGlobalProvider: boolean;
}

const CardPreviewContext = createContext<CardPreviewContextValue | null>(null);

const PREVIEW_WIDTH = 472;
const PREVIEW_HEIGHT = 340;
const VIEWPORT_MARGIN = 12;
const ANCHOR_GAP = 10;

function useLocalCardHoverPreview(delayMs = 180) {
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

interface CardPreviewProviderProps {
  children: ReactNode;
  deckQuantities?: Map<number, number>;
  inventoryQuantities?: Map<number, number>;
}

/**
 * Proveedor global único para el popover de cartas en toda la aplicación
 * (Catálogo, Editor, Inventario, Sidebar y Modales).
 * Se auto-oculta ante scroll, dragstart, Escape o pérdida de foco de ventana.
 */
export function CardPreviewProvider({
  children,
  deckQuantities,
  inventoryQuantities,
}: CardPreviewProviderProps) {
  const { hoverPreview, scheduleHoverPreview, clearHoverPreview } = useLocalCardHoverPreview(180);

  useEffect(() => {
    const handleDismiss = () => clearHoverPreview();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") clearHoverPreview();
    };
    window.addEventListener("scroll", handleDismiss, true);
    window.addEventListener("dragstart", handleDismiss, true);
    window.addEventListener("blur", handleDismiss);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("scroll", handleDismiss, true);
      window.removeEventListener("dragstart", handleDismiss, true);
      window.removeEventListener("blur", handleDismiss);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [clearHoverPreview]);

  const value = useMemo<CardPreviewContextValue>(
    () => ({
      hoverPreview,
      scheduleHoverPreview,
      clearHoverPreview,
      isGlobalProvider: true,
    }),
    [hoverPreview, scheduleHoverPreview, clearHoverPreview],
  );

  return (
    <CardPreviewContext.Provider value={value}>
      {children}
      <CardHoverPreviewSurface
        preview={hoverPreview}
        deckQuantities={deckQuantities}
        inventoryQuantities={inventoryQuantities}
      />
    </CardPreviewContext.Provider>
  );
}

/**
 * Hook estándar para disparar el popover global de carta desde cualquier vista o modal.
 */
export function useCardPreview() {
  const ctx = useContext(CardPreviewContext);
  const local = useLocalCardHoverPreview(180);
  if (ctx) {
    return {
      hoverPreview: ctx.hoverPreview,
      scheduleHoverPreview: ctx.scheduleHoverPreview,
      clearHoverPreview: ctx.clearHoverPreview,
    };
  }
  return local;
}

/** Alias retrocompatible para consumidores existentes. */
export const useCardHoverPreview = useCardPreview;

interface CardHoverPreviewSurfaceProps {
  preview: CardHoverPreviewState | null;
  hidden?: boolean;
  deckQuantities?: Map<number, number>;
  inventoryQuantities?: Map<number, number>;
}

function CardHoverPreviewSurface({
  preview,
  hidden = false,
  deckQuantities,
  inventoryQuantities,
}: CardHoverPreviewSurfaceProps) {
  if (!preview || hidden) return null;

  const { card } = preview;
  const inDeckQty = deckQuantities?.get(card.id) ?? 0;
  const inInvQty = inventoryQuantities?.get(card.id) ?? 0;
  const powerInfo =
    typeof card.powerScore === "number" ? getPowerTierInfo(card.powerScore) : null;

  return (
    <div
      aria-hidden="true"
      style={{ left: `${preview.left}px`, top: `${preview.top}px` }}
      className="pointer-events-none fixed z-[70] hidden w-[472px] gap-4 rounded-lg border border-[#E5A93B]/60 bg-[#121215] p-3.5 shadow-2xl lg:flex"
    >
      <div className="w-52 shrink-0 overflow-hidden rounded-md border border-[#23232A] bg-[#0B0B0D]">
        {card.imageUrl ? (
          <img
            src={card.imageUrl}
            alt={card.name}
            className="aspect-[63/88] w-full object-cover"
          />
        ) : (
          <div className="flex aspect-[63/88] items-center justify-center p-3 text-center text-xs text-[#71717A]">
            {card.name}
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div>
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-bold leading-snug text-[#F4F4F6]">{card.name}</p>
            {powerInfo && !card.isBasicGold && (
              <span
                className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${powerInfo.badgeClass}`}
              >
                {powerInfo.tier} · {card.powerScore}
              </span>
            )}
          </div>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#E5A93B]">
            {card.typeName}
            {card.raceName && card.raceSlug !== "noraza" ? ` · ${card.raceName}` : ""}
            {card.cost !== null ? ` · C:${card.cost}` : ""}
            {card.damage !== null ? ` · F:${card.damage}` : ""}
          </p>
        </div>

        <p className="line-clamp-8 text-xs leading-relaxed text-[#D4D4D8]">
          {card.ability || "Sin habilidad impresa."}
        </p>

        <div className="mt-auto space-y-1.5 border-t border-[#23232A] pt-2">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] tabular-nums">
            {inDeckQty > 0 && (
              <span className="rounded border border-[#E5A93B]/40 bg-[#E5A93B]/10 px-1.5 py-0.5 font-semibold text-[#E5A93B]">
                Mazo: {inDeckQty}x
              </span>
            )}
            {inInvQty > 0 && (
              <span className="rounded border border-[#22C55E]/40 bg-[#22C55E]/10 px-1.5 py-0.5 font-semibold text-[#22C55E]">
                Inventario: {inInvQty}x
              </span>
            )}
            {card.banStatus === "banned" && (
              <span className="rounded border border-[#EF4444]/50 bg-[#EF4444]/15 px-1.5 py-0.5 font-semibold text-[#EF4444]">
                PROHIBIDA
              </span>
            )}
            {card.banStatus === "limited-1" && (
              <span className="rounded border border-[#F59E0B]/50 bg-[#F59E0B]/15 px-1.5 py-0.5 font-semibold text-[#F59E0B]">
                TAR · MÁX 1
              </span>
            )}
            {card.banStatus === "limited-2" && (
              <span className="rounded border border-[#E5A93B]/50 bg-[#E5A93B]/15 px-1.5 py-0.5 font-semibold text-[#E5A93B]">
                TAR · MÁX 2
              </span>
            )}
          </div>
          <p className="truncate font-mono text-[10px] text-[#71717A]">
            {card.editionTitle}
            {card.subtypes ? ` · ${card.subtypes}` : ""}
          </p>
        </div>
      </div>
    </div>
  );
}

interface CardHoverPreviewProps {
  preview: CardHoverPreviewState | null;
  hidden?: boolean;
}

/**
 * Cuando la app está envuelta en <CardPreviewProvider>, este componente no duplica
 * el overlay; solo actúa como fallback si un componente se monta aislado.
 */
export function CardHoverPreview({ preview, hidden = false }: CardHoverPreviewProps) {
  const ctx = useContext(CardPreviewContext);
  if (ctx?.isGlobalProvider) return null;
  return <CardHoverPreviewSurface preview={preview} hidden={hidden} />;
}
