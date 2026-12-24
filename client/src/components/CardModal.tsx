import { useEffect, useMemo, useState } from "react";
import {
  Ban,
  Check,
  Flame,
  GitCompare,
  Images,
  Info,
  MessageSquare,
  Minus,
  Plus,
  Shield,
  Sparkles,
  Swords,
  X,
} from "lucide-react";
import { mylApi } from "../api/mylApi";
import {
  getEffectiveMaxCopies,
  getFormatLabel,
  isTarFormat,
  type CardDTO,
  type CardVariantDTO,
  type ComboFeedbackItem,
  type ComboFeedbackVerdict,
  type DeckFormatMode,
} from "../types/myl";
import { normalizeTextForSearch } from "../utils/format";
import { getPowerTierInfo } from "../utils/powerTier";
import { CardPowerBreakdownModal } from "./CardPowerBreakdownModal";
import { ComboFeedbackControls } from "./ComboFeedbackControls";

interface CardModalProps {
  card: CardDTO | null;
  format: DeckFormatMode;
  quantityInDeck: number;
  inventoryQty?: number;
  activeVariantId?: number | null;
  feedback?: ComboFeedbackItem;
  feedbackBusy?: boolean;
  onClose: () => void;
  onAdd: (card: CardDTO) => void;
  onRemove: (cardId: number) => void;
  onAdjustInventory?: (card: CardDTO, delta: number) => void;
  onSelectVariant?: (cardId: number, variant: CardVariantDTO) => void;
  onExploreCombos?: (card: CardDTO) => void;
  onSaveFeedback?: (card: CardDTO, verdict: ComboFeedbackVerdict, note?: string) => void;
  onClearFeedback?: (card: CardDTO) => void;
}

function formatPrintingLabel(raw: string): string {
  if (!raw) return "Edición";
  if (!raw.includes("_")) return raw;
  return raw
    .split("_")
    .filter(Boolean)
    .map((word) => {
      if (word.toLowerCase() === "pb") return "PB";
      if (word.toLowerCase() === "lpb") return "LPB";
      if (word.toLowerCase() === "es") return "ES";
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

export function CardModal({
  card,
  format,
  quantityInDeck,
  inventoryQty = 0,
  activeVariantId = null,
  feedback,
  feedbackBusy = false,
  onClose,
  onAdd,
  onRemove,
  onAdjustInventory,
  onSelectVariant,
  onExploreCombos,
  onSaveFeedback,
  onClearFeedback,
}: CardModalProps) {
  const [variants, setVariants] = useState<CardVariantDTO[]>([]);
  const [powerModalOpen, setPowerModalOpen] = useState(false);
  const [loadingVariants, setLoadingVariants] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null);

  useEffect(() => {
    if (!card) {
      setVariants([]);
      setSelectedVariantId(null);
      return;
    }
    const controller = new AbortController();
    setLoadingVariants(true);
    setSelectedVariantId(activeVariantId ?? null);

    mylApi
      .getCardVariants(card.id, controller.signal)
      .then((res) => {
        setVariants(res.variants);
        if (activeVariantId && res.variants.some((v) => v.id === activeVariantId)) {
          setSelectedVariantId(activeVariantId);
        } else {
          const def = res.variants.find((v) => v.isDefault) ?? res.variants[0] ?? null;
          setSelectedVariantId(def?.id ?? null);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setVariants([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingVariants(false);
        }
      });

    return () => controller.abort();
  }, [card?.id, activeVariantId]);

  const selectedVariant = useMemo(
    () => variants.find((v) => v.id === selectedVariantId) ?? null,
    [variants, selectedVariantId],
  );

  useEffect(() => {
    if (!card) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [card, onClose]);

  if (!card) return null;

  const maxAllowed = getEffectiveMaxCopies(card, format);
  const isBanned =
    isTarFormat(format) && (card.banStatus === "banned" || card.maxCopies === 0);

  const displayedImageUrl = selectedVariant?.imageUrl || card.imageUrl;
  const variantHasTextDiff = Boolean(
    selectedVariant &&
      ((selectedVariant.ability.trim().length > 0 &&
        normalizeTextForSearch(selectedVariant.ability) !== normalizeTextForSearch(card.ability)) ||
        (selectedVariant.cost !== null && selectedVariant.cost !== card.cost) ||
        (selectedVariant.damage !== null && selectedVariant.damage !== card.damage)),
  );
  const isSelectedActiveInDeck = Boolean(
    selectedVariant &&
      ((activeVariantId !== null && selectedVariant.id === activeVariantId) ||
        (activeVariantId === null && selectedVariant.isDefault)),
  );

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Detalle de ${card.name}`}
    >
      <div
        className="relative grid max-h-[90vh] w-full max-w-3xl grid-cols-1 gap-6 overflow-y-auto rounded-lg border border-amber-500/25 bg-[#121215] p-6 shadow-2xl md:grid-cols-[260px_1fr]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-[#A1A1AA] transition hover:bg-[#19191E] hover:text-[#F4F4F6]"
          aria-label="Cerrar"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex flex-col items-center gap-3">
          <div className="aspect-[63/88] w-full max-w-[260px] overflow-hidden rounded-lg border border-[#34343E] bg-[#0B0B0D] shadow-lg">
            <img
              key={displayedImageUrl}
              src={displayedImageUrl}
              alt={card.name}
              className="h-full w-full object-cover"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = "none";
              }}
            />
          </div>
          {selectedVariant && (
            <div className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#23232A] bg-[#0B0B0D]/80 px-2.5 py-1.5 text-[11px]">
              <span className="truncate text-[#D4D4D8]" title={formatPrintingLabel(selectedVariant.printingLabel)}>
                {formatPrintingLabel(selectedVariant.printingLabel)}
              </span>
              {selectedVariant.isRework && (
                <span className="shrink-0 rounded border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-cyan-200">
                  Rework
                </span>
              )}
            </div>
          )}
          {quantityInDeck > 0 && selectedVariant && onSelectVariant && (
            <button
              type="button"
              onClick={() => onSelectVariant(card.id, selectedVariant)}
              disabled={isSelectedActiveInDeck}
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                isSelectedActiveInDeck
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
              }`}
            >
              {isSelectedActiveInDeck ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Arte activo en el mazo
                </>
              ) : (
                <>
                  <Images className="h-3.5 w-3.5" />
                  Usar este arte en el mazo
                </>
              )}
            </button>
          )}
          <div className="flex w-full items-center justify-between rounded-lg border border-[#23232A] bg-[#0B0B0D] px-3 py-2">
            <span className="text-xs text-[#A1A1AA]">En mazo</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onRemove(card.id)}
                disabled={quantityInDeck === 0}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#34343E] bg-[#121215] text-[#F4F4F6] transition hover:border-amber-500/50 hover:text-amber-300 disabled:opacity-40"
                aria-label="Quitar copia"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="min-w-[2ch] text-center font-semibold tabular-nums text-amber-300">
                {quantityInDeck}
              </span>
              <button
                type="button"
                onClick={() => onAdd(card)}
                disabled={isBanned || quantityInDeck >= maxAllowed}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/15 text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-35"
                aria-label="Agregar copia"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
          {onAdjustInventory && (
            <div className="flex w-full items-center justify-between rounded-lg border border-[#23232A] bg-[#0B0B0D] px-3 py-2">
              <span className="text-xs text-[#A1A1AA]">En inventario</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onAdjustInventory(card, -1)}
                  disabled={inventoryQty === 0}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#34343E] bg-[#121215] text-[#F4F4F6] transition hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-40"
                  aria-label="Quitar 1 del inventario"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[2ch] text-center font-mono text-xs font-semibold tabular-nums text-emerald-300">
                  {inventoryQty}
                </span>
                <button
                  type="button"
                  onClick={() => onAdjustInventory(card, 1)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 transition hover:bg-emerald-500/25"
                  aria-label="Agregar 1 al inventario"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
          {onExploreCombos && !card.isBasicGold && (
            <button
              type="button"
              onClick={() => onExploreCombos(card)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/25"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Explorar Combos de esta Carta
            </button>
          )}
        </div>

        <div className="flex flex-col justify-between gap-4 pr-4">
          <div className="space-y-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wider text-amber-400/90">
                <span>{card.editionTitle}</span>
                <span className="text-[#71717A]">•</span>
                <span>{card.edid}</span>
              </div>
              <h2 className="font-display mt-1 text-2xl font-bold text-[#F4F4F6]">
                {card.name}
              </h2>
            </div>

            <div className="flex flex-wrap gap-2">
              <span className="rounded-md border border-[#34343E] bg-[#19191E]/90 px-2.5 py-1 text-xs font-medium text-[#F4F4F6]">
                {card.typeName}
              </span>
              {typeof card.powerScore === "number" && (() => {
                const tierInfo = getPowerTierInfo(card.powerScore);
                return (
                  <button
                    type="button"
                    onClick={() => setPowerModalOpen(true)}
                    title={`Tier ${tierInfo.tier} (${tierInfo.label}) — Ver desglose detallado de por qué tiene este puntaje en su edición`}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-xs font-semibold tabular-nums transition-opacity hover:opacity-90 ${tierInfo.badgeClass}`}
                  >
                    <span className="font-extrabold">Tier {tierInfo.tier}</span>
                    <span>· {card.powerScore}/100</span>
                    <Info className="h-3.5 w-3.5 opacity-80" />
                  </button>
                );
              })()}
              {card.raceSlug !== "noraza" && (
                <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-xs font-medium text-indigo-200">
                  {card.raceName}
                </span>
              )}
              {card.subtypes && (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-200">
                  <Flame className="h-3.5 w-3.5" />
                  {card.subtypes}
                </span>
              )}
              {card.cost !== null && (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  Coste {card.cost}
                </span>
              )}
              {card.damage !== null && (
                <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-rose-300">
                  <Swords className="h-3.5 w-3.5" />
                  Fuerza {card.damage}
                </span>
              )}
              {card.isRework && (
                <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-xs font-semibold text-cyan-200">
                  <Sparkles className="h-3.5 w-3.5" />
                  Rework / Errata Actualizada
                </span>
              )}
              {isTarFormat(format) && (card.banStatus === "banned" || card.maxCopies === 0) && (
                <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/50 bg-rose-500/15 px-2.5 py-1 text-xs font-bold text-rose-200">
                  <Ban className="h-3.5 w-3.5" />
                  PROHIBIDA TAR/DAR (0 copias)
                </span>
              )}
              {isTarFormat(format) && card.banStatus === "limited-1" && (
                <span className="rounded-md border border-orange-500/50 bg-orange-500/15 px-2.5 py-1 text-xs font-bold text-orange-200">
                  TAR/DAR · Limitada a 1 copia
                </span>
              )}
              {isTarFormat(format) && card.banStatus === "limited-2" && (
                <span className="rounded-md border border-amber-500/50 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-200">
                  TAR/DAR · Limitada a 2 copias
                </span>
              )}
              {card.banStatus === "special-6" && (
                <span className="rounded-md border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-200">
                  Regla especial · Máx. 6 copias
                </span>
              )}
              {card.isUnique && (format === "libre" || card.banStatus === "legal") && (
                <span className="inline-flex items-center gap-1 rounded-md border border-purple-500/40 bg-purple-500/15 px-2.5 py-1 text-xs font-semibold text-purple-200">
                  <Shield className="h-3.5 w-3.5" />
                  Carta Única (máx. 1)
                </span>
              )}
              {card.isBasicGold && (
                <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-200">
                  Oro Básico (sin límite)
                </span>
              )}
            </div>

            <div className="rounded-lg border border-[#23232A] bg-[#0B0B0D]/70 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Habilidad Vigente
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#F4F4F6]">
                {card.ability || "Sin habilidad."}
              </p>
              {card.semantics &&
                (card.semantics.roles.length > 0 || card.semantics.keywords.length > 0) &&
                !card.isBasicGold && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#23232A]/80 pt-2.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                    Funciones:
                  </span>
                  {card.semantics.summary.split(" · ").map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-200"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {variantHasTextDiff && selectedVariant && (
              <div className="rounded-lg border border-cyan-500/35 bg-cyan-950/20 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                    <GitCompare className="h-3.5 w-3.5" />
                    Comparativa: {selectedVariant.isRework ? "Rework" : "Versión Clásica / Alterna"} (
                    {formatPrintingLabel(selectedVariant.printingLabel)})
                  </span>
                  <span className="font-mono text-[10px] tabular-nums text-cyan-200/80">
                    {selectedVariant.cost !== null ? `Coste ${selectedVariant.cost}` : ""}
                    {selectedVariant.damage !== null ? ` · Fuerza ${selectedVariant.damage}` : ""}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#F4F4F6]">
                  {selectedVariant.ability || "Sin habilidad impresa en esta versión."}
                </p>
              </div>
            )}

            {(variants.length > 1 || loadingVariants) && (
              <div className="rounded-lg border border-[#23232A] bg-[#0B0B0D]/70 p-3.5">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    <Images className="h-3.5 w-3.5 text-amber-400" />
                    Artes y Versiones ({variants.length})
                  </span>
                  {loadingVariants && (
                    <span className="text-[10px] text-[#71717A]">Cargando galería…</span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {variants.map((variant) => {
                    const isSelected = variant.id === selectedVariant?.id;
                    const isDeckArt = activeVariantId === variant.id;
                    const label = formatPrintingLabel(variant.printingLabel);
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => setSelectedVariantId(variant.id)}
                        title={label}
                        className={`group flex min-w-0 flex-col gap-1 rounded-lg border p-1 text-left transition ${
                          isSelected
                            ? "border-amber-400 bg-amber-500/10"
                            : "border-[#23232A] bg-[#121215] hover:border-[#34343E]"
                        }`}
                      >
                        <div className="relative aspect-[5/7] w-full overflow-hidden rounded bg-[#0B0B0D]">
                          <img
                            src={variant.imageUrl}
                            alt={label}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                          {variant.isRework && (
                            <span className="absolute left-0.5 top-0.5 rounded bg-cyan-950/90 px-1 py-0.5 text-[8px] font-bold uppercase text-cyan-200">
                              RW
                            </span>
                          )}
                          {isDeckArt && (
                            <span className="absolute bottom-0.5 right-0.5 rounded bg-emerald-600/95 p-0.5 text-white">
                              <Check className="h-2.5 w-2.5" />
                            </span>
                          )}
                        </div>
                        <span className="truncate text-[9px] text-[#D4D4D8]">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {card.flavour && (
              <blockquote className="border-l-2 border-amber-500/40 pl-3 text-xs italic leading-relaxed text-[#A1A1AA]">
                “{card.flavour}”
              </blockquote>
            )}

            {card.printings.length > 0 && (
              <div className="text-xs text-[#A1A1AA]">
                <span className="font-semibold text-[#D4D4D8]">Apariciones: </span>
                {card.printings.join(" · ")}
              </div>
            )}

            {onSaveFeedback && onClearFeedback && (
              <div className="rounded-lg border border-[#23232A] bg-[#0B0B0D]/80 p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300/90">
                    <MessageSquare className="h-3.5 w-3.5" />
                    Feedback y Notas de esta Carta
                  </h3>
                  <span className="text-[10px] text-[#71717A]">Se guarda en BD</span>
                </div>
                <ComboFeedbackControls
                  key={card.id}
                  existing={feedback}
                  busy={feedbackBusy}
                  goodLabel="Correcta"
                  badLabel="Reportar error"
                  defaultNoteOpen={true}
                  notePlaceholder="Deja una nota (ej. errata, rework, idea de combo, etiqueta...)"
                  badPlaceholder="¿Qué error tiene? (ej. habilidad antigua, mal coste, banlist...)"
                  onVote={(verdict, note) => onSaveFeedback(card, verdict, note)}
                  onClear={() => onClearFeedback(card)}
                />
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-[#23232A] pt-3 text-xs text-[#A1A1AA]">
            <span>
              Límite en {getFormatLabel(format)}:{" "}
              <strong className="text-[#F4F4F6]">
                {maxAllowed === 0
                  ? "Prohibida (0)"
                  : maxAllowed >= 50
                    ? "Ilimitado"
                    : `${maxAllowed} copia(s)`}
              </strong>
            </span>
            <span className="font-mono text-[11px] text-[#71717A]">{card.sourceTag}</span>
          </div>
        </div>
      </div>

      {powerModalOpen && (
        <CardPowerBreakdownModal
          card={card}
          onClose={() => setPowerModalOpen(false)}
        />
      )}
    </div>
  );
}
