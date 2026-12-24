import { Eye, Link2, Loader2, Plus, Sparkles, X, ZoomIn } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { mylApi } from "../api/mylApi";
import {
  getEffectiveMaxCopies,
  getFormatLabel,
  type CardComboExplorerResponse,
  type CardDTO,
  type ComboFeedbackItem,
  type ComboFeedbackVerdict,
  type DeckFormatMode,
  type MultiCardEngine,
  type SynergyCategory,
} from "../types/myl";
import { ComboFeedbackControls } from "./ComboFeedbackControls";
import { MultiCardEnginesSection } from "./MultiCardEnginesSection";

interface CardComboExplorerModalProps {
  card: CardDTO | null;
  suppressEscape?: boolean;
  format: DeckFormatMode;
  deckQuantities: Map<number, number>;
  onClose: () => void;
  onSelectCard: (card: CardDTO) => void;
  onInspectCard: (card: CardDTO) => void;
  onAddCard: (card: CardDTO) => void;
}

const BADGE_STYLE: Record<SynergyCategory, string> = {
  "Desventaja → Ventaja": "border-emerald-400/50 bg-emerald-500/20 text-emerald-200",
  "Ciclo Auto-Alimentado": "border-cyan-400/50 bg-cyan-500/20 text-cyan-200",
  "Proteger Motor de Ataque": "border-amber-400/50 bg-amber-500/20 text-amber-200",
  "Sacrificio + Salida": "border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-200",
  "Motor de Cementerio": "border-purple-500/40 bg-purple-500/15 text-purple-200",
  "Escalera de Curva": "border-orange-500/40 bg-orange-500/15 text-orange-200",
  "Ramp + Finisher": "border-amber-500/40 bg-amber-500/15 text-amber-200",
  "Tutor / Reanimación": "border-sky-500/40 bg-sky-500/15 text-sky-200",
  "Repetir Entrada (ETB)": "border-cyan-500/40 bg-cyan-500/15 text-cyan-200",
  "Sinergia Tribal / Subtipo": "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
  "Combate y Evasión": "border-rose-500/40 bg-rose-500/15 text-rose-200",
  "Soporte Especializado": "border-indigo-500/40 bg-indigo-500/15 text-indigo-200",
};

export function CardComboExplorerModal({
  card,
  suppressEscape = false,
  format,
  deckQuantities,
  onClose,
  onSelectCard,
  onInspectCard,
  onAddCard,
}: CardComboExplorerModalProps) {
  const [data, setData] = useState<CardComboExplorerResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<SynergyCategory | "all">("all");
  const [feedbackMap, setFeedbackMap] = useState<Record<string, ComboFeedbackItem>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);

  useEffect(() => {
    if (!card) return;
    const controller = new AbortController();
    mylApi
      .listComboFeedback(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const map: Record<string, ComboFeedbackItem> = {};
        for (const item of res.items) map[item.feedbackKey] = item;
        setFeedbackMap(map);
      })
      .catch(() => {
        // silencioso
      });
    return () => controller.abort();
  }, [card]);

  const handleSaveFeedback = async (
    fbKey: string,
    partner: CardDTO,
    category: SynergyCategory,
    explanation: string,
    verdict: ComboFeedbackVerdict,
    note?: string,
  ) => {
    if (!card) return;
    setSavingKey(fbKey);
    try {
      const saved = await mylApi.saveComboFeedback({
        feedbackKey: fbKey,
        kind: "explorer_combo",
        cardAId: card.id,
        cardBId: partner.id,
        cardAName: card.name,
        cardBName: partner.name,
        category,
        explanation,
        verdict,
        note,
        format,
      });
      setFeedbackMap((prev) => ({ ...prev, [saved.feedbackKey]: saved }));
    } finally {
      setSavingKey((prev) => (prev === fbKey ? null : prev));
    }
  };

  const handleSaveEngineFeedback = async (
    engine: MultiCardEngine,
    verdict: ComboFeedbackVerdict,
    note?: string,
  ) => {
    setSavingKey(engine.id);
    try {
      const saved = await mylApi.saveComboFeedback({
        feedbackKey: engine.id,
        kind: "engine",
        cardAId: engine.anchorCardId,
        cardBId: null,
        cardAName: engine.title,
        cardBName: engine.pieces.map((p) => p.card.name).join(" + ").slice(0, 118),
        category: engine.archetype,
        explanation: engine.summary,
        verdict,
        note,
        format,
      });
      setFeedbackMap((prev) => ({ ...prev, [saved.feedbackKey]: saved }));
    } finally {
      setSavingKey((prev) => (prev === engine.id ? null : prev));
    }
  };

  const handleClearFeedback = async (fbKey: string) => {
    setSavingKey(fbKey);
    try {
      await mylApi.deleteComboFeedback(fbKey);
      setFeedbackMap((prev) => {
        const next = { ...prev };
        delete next[fbKey];
        return next;
      });
    } finally {
      setSavingKey((prev) => (prev === fbKey ? null : prev));
    }
  };

  useEffect(() => {
    if (!card || suppressEscape) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [card, suppressEscape, onClose]);

  useEffect(() => {
    if (!card) {
      setData(null);
      setError(null);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setCategoryFilter("all");

    mylApi
      .getCardCombos(card.id, format, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setData(res);
      })
      .catch((err) => {
        if (controller.signal.aborted || (err as Error)?.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "No se pudieron cargar los combos");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [card, format]);

  const categories = useMemo(() => {
    if (!data) return [];
    const counts = new Map<SynergyCategory, number>();
    for (const c of data.combos) {
      counts.set(c.category, (counts.get(c.category) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [data]);

  const visibleCombos = useMemo(() => {
    if (!data) return [];
    if (categoryFilter === "all") return data.combos;
    return data.combos.filter((c) => c.category === categoryFilter);
  }, [data, categoryFilter]);

  if (!card) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Explorador de combos para ${card.name}`}
    >
      <div
        className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-amber-500/35 bg-[#121215] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header con la carta fuente */}
        <div className="flex items-start justify-between gap-4 border-b border-[#23232A] bg-[#0B0B0D]/90 p-5">
          <div className="flex min-w-0 items-start gap-4">
            <button
              type="button"
              onClick={() => onInspectCard(card)}
              title={`Ver ${card.name} de cerca`}
              className="group relative h-24 w-[68px] shrink-0 overflow-hidden rounded-lg border border-amber-500/40 bg-[#121215] transition hover:border-amber-400"
            >
              <img
                src={card.imageUrl}
                alt={card.name}
                className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = "none";
                }}
              />
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition group-hover:opacity-100">
                <ZoomIn className="h-4 w-4 text-amber-300" />
              </span>
            </button>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                Explorador de Combos · {getFormatLabel(format)}
              </div>
              <button
                type="button"
                onClick={() => onInspectCard(card)}
                className="font-display mt-0.5 block text-left text-xl font-bold text-[#F4F4F6] transition hover:text-amber-300"
                title={`Ver ${card.name} de cerca`}
              >
                {card.name}
              </button>
              <div className="mt-0.5 text-xs text-[#A1A1AA]">
                {card.typeName}
                {card.raceSlug !== "noraza" ? ` · ${card.raceName}` : ""}
                {card.cost !== null ? ` · Coste ${card.cost}` : ""}
                {card.damage !== null ? ` · Fuerza ${card.damage}` : ""}
                {" · "}
                {card.editionTitle}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#D4D4D8]">
                {card.ability || "Sin habilidad."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#A1A1AA] transition hover:bg-[#19191E] hover:text-[#F4F4F6]"
            aria-label="Cerrar explorador de combos"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Filtros de categoría */}
        {categories.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[#23232A] bg-[#0B0B0D]/50 px-5 py-2.5">
            <button
              type="button"
              onClick={() => setCategoryFilter("all")}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                categoryFilter === "all"
                  ? "border-amber-400 bg-amber-500/20 text-amber-200"
                  : "border-[#34343E] bg-[#121215] text-[#A1A1AA] hover:text-[#F4F4F6]"
              }`}
            >
              Todos ({data?.totalFound ?? 0})
            </button>
            {categories.map(([cat, count]) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                  categoryFilter === cat
                    ? BADGE_STYLE[cat]
                    : "border-[#34343E] bg-[#121215] text-[#A1A1AA] hover:text-[#F4F4F6]"
                }`}
              >
                {cat} ({count})
              </button>
            ))}
          </div>
        )}

        {/* Resultados */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="flex h-full items-center justify-center gap-2 text-sm text-[#A1A1AA]">
              <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
              Buscando combinaciones legales en el catálogo...
            </div>
          ) : error ? (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
              {error}
            </div>
          ) : visibleCombos.length === 0 && (data?.engines?.length ?? 0) === 0 ? (
            <div className="rounded-lg border border-dashed border-[#23232A] p-8 text-center text-xs text-[#A1A1AA]">
              No se detectaron combos mecánicos fuertes para <strong>{card.name}</strong> en{" "}
              {getFormatLabel(format)}.
            </div>
          ) : (
            <div className="space-y-6">
              {categoryFilter === "all" && (data?.engines?.length ?? 0) > 0 && (
                <MultiCardEnginesSection
                  engines={data?.engines ?? []}
                  format={format}
                  deckQuantities={deckQuantities}
                  feedbackMap={feedbackMap}
                  savingKey={savingKey}
                  onInspectCard={onInspectCard}
                  onAddCard={onAddCard}
                  onSaveFeedback={(engine, verdict, note) =>
                    void handleSaveEngineFeedback(engine, verdict, note)
                  }
                  onClearFeedback={(engineId) => void handleClearFeedback(engineId)}
                />
              )}

              {visibleCombos.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#D4D4D8]">
                      Combinaciones Directas 1 a 1 ({visibleCombos.length})
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {visibleCombos.map((m) => {
                const qty = deckQuantities.get(m.partner.id) ?? 0;
                const maxAllowed = getEffectiveMaxCopies(m.partner, format);
                return (
                  <div
                    key={`${m.partner.id}-${m.category}`}
                    className="flex gap-3 rounded-lg border border-[#23232A] bg-[#0B0B0D]/80 p-3.5 transition hover:border-amber-500/35"
                  >
                    <button
                      type="button"
                      onClick={() => onInspectCard(m.partner)}
                      title={`Ver ${m.partner.name} de cerca y leer su habilidad`}
                      className="group relative h-24 w-[68px] shrink-0 overflow-hidden rounded-lg border border-[#34343E] bg-[#121215] transition hover:border-amber-400"
                    >
                      <img
                        src={m.partner.imageUrl}
                        alt={m.partner.name}
                        className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = "none";
                        }}
                      />
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition group-hover:opacity-100">
                        <ZoomIn className="h-4 w-4 text-amber-300" />
                      </span>
                    </button>

                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${BADGE_STYLE[m.category]}`}
                          >
                            {m.category}
                          </span>
                          <span className="text-xs font-bold tabular-nums text-amber-300">
                            {m.score}/100
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onInspectCard(m.partner)}
                          title={`Ver ${m.partner.name} de cerca`}
                          className="mt-1.5 block max-w-full truncate text-left text-sm font-bold text-[#F4F4F6] transition hover:text-amber-300 hover:underline underline-offset-2"
                        >
                          {m.partner.name}
                        </button>
                        <div className="text-[11px] text-[#A1A1AA]">
                          {m.partner.typeName}
                          {m.partner.raceSlug !== "noraza" ? ` · ${m.partner.raceName}` : ""}
                          {m.partner.cost !== null ? ` · Coste ${m.partner.cost}` : ""}
                          {m.partner.damage !== null ? ` · Fuerza ${m.partner.damage}` : ""}
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-[#F4F4F6]">
                          {m.explanation}
                        </p>
                        <button
                          type="button"
                          onClick={() => onInspectCard(m.partner)}
                          className="mt-2 block w-full rounded-lg border border-[#23232A] bg-[#121215]/80 px-2.5 py-1.5 text-left text-[11px] leading-relaxed text-[#A1A1AA] transition hover:border-amber-500/40 hover:text-[#F4F4F6]"
                          title="Clic para ampliar la carta y leer la habilidad completa"
                        >
                          <span className="font-semibold text-[#D4D4D8]">Habilidad: </span>
                          <span className="line-clamp-3">
                            {m.partner.ability || "Sin habilidad."}
                          </span>
                        </button>
                      </div>

                      <div className="space-y-2 border-t border-[#23232A]/80 pt-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              onClick={() => onInspectCard(m.partner)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:text-amber-200"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Ver carta
                            </button>
                            <button
                              type="button"
                              onClick={() => onSelectCard(m.partner)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200"
                            >
                              <Link2 className="h-3.5 w-3.5" />
                              Explorar combos
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => onAddCard(m.partner)}
                            disabled={maxAllowed === 0 || qty >= maxAllowed}
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-bold text-[#0B0B0D] transition hover:bg-amber-400 disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            {qty > 0 ? `Agregar (${qty}/${maxAllowed})` : "Agregar"}
                          </button>
                        </div>
                        <ComboFeedbackControls
                          existing={feedbackMap[`explorer:${Math.min(card.id, m.partner.id)}:${Math.max(card.id, m.partner.id)}`]}
                          busy={savingKey === `explorer:${Math.min(card.id, m.partner.id)}:${Math.max(card.id, m.partner.id)}`}
                          onVote={(verdict, note) =>
                            void handleSaveFeedback(
                              `explorer:${Math.min(card.id, m.partner.id)}:${Math.max(card.id, m.partner.id)}`,
                              m.partner,
                              m.category,
                              m.explanation,
                              verdict,
                              note,
                            )
                          }
                          onClear={() =>
                            void handleClearFeedback(
                              `explorer:${Math.min(card.id, m.partner.id)}:${Math.max(card.id, m.partner.id)}`,
                            )
                          }
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
