import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  FilePlus2,
  Minus,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import {
  getEffectiveMaxCopies,
  getFormatLabel,
  isTarFormat,
  type CardDTO,
  type DeckCardEntry,
  type DeckFormatMode,
  type DeckStatsResult,
  type DeckSummaryDTO,
  type DeckValidationResult,
} from "../types/myl";
import { DeckStatsPanel } from "./DeckStatsPanel";
import { useCardPreview } from "./shared/CardHoverPreview";

interface DeckSidebarProps {
  savedDecks: DeckSummaryDTO[];
  activeDeckId: string | null;
  deckName: string;
  deckDescription: string;
  format: DeckFormatMode;
  entries: DeckCardEntry[];
  validation: DeckValidationResult | null;
  stats: DeckStatsResult | null;
  saving: boolean;
  onDeckNameChange: (value: string) => void;
  onDeckDescriptionChange: (value: string) => void;
  onFormatChange: (value: DeckFormatMode) => void;
  onSelectSavedDeck: (id: string) => void;
  onNewDeck: () => void;
  onSaveDeck: () => void;
  onDeleteDeck: () => void;
  onAdd: (card: CardDTO) => void;
  onRemove: (cardId: number) => void;
  onRemoveAll?: (cardId: number) => void;
  onInspect: (card: CardDTO) => void;
  onOpenExport: () => void;
  onOpenImport: () => void;
  onOpenAnalyzer: () => void;
}

const TYPE_ORDER = ["aliado", "talisman", "arma", "totem", "oro"];

export function DeckSidebar({
  savedDecks,
  activeDeckId,
  deckName,
  deckDescription,
  format,
  entries,
  validation,
  stats,
  saving,
  onDeckNameChange,
  onDeckDescriptionChange,
  onFormatChange,
  onSelectSavedDeck,
  onNewDeck,
  onSaveDeck,
  onDeleteDeck,
  onAdd,
  onRemove,
  onRemoveAll,
  onInspect,
  onOpenExport,
  onOpenImport,
  onOpenAnalyzer,
}: DeckSidebarProps) {
  const [tab, setTab] = useState<"list" | "stats">("list");
  const { scheduleHoverPreview, clearHoverPreview } = useCardPreview();

  const totalCards = entries.reduce((sum, e) => sum + e.quantity, 0);
  const progressPct = Math.min(100, Math.round((totalCards / 50) * 100));

  const grouped = TYPE_ORDER.map((slug) => {
    const items = entries
      .filter((e) => e.card.typeSlug === slug)
      .sort((a, b) => (a.card.cost ?? -1) - (b.card.cost ?? -1) || a.card.name.localeCompare(b.card.name));
    return {
      slug,
      name: items[0]?.card.typeName ?? slug,
      count: items.reduce((s, e) => s + e.quantity, 0),
      items,
    };
  }).filter((g) => g.items.length > 0);

  return (
    <aside className="flex h-full flex-col gap-3 rounded-lg border border-[#23232A] bg-[#121215]/75 p-4">
      {/* Selector de mazos guardados */}
      <div className="flex items-center gap-2">
        <select
          value={activeDeckId ?? ""}
          onChange={(e) => {
            if (e.target.value) onSelectSavedDeck(e.target.value);
          }}
          className="h-9 flex-1 rounded-lg border border-[#34343E] bg-[#0B0B0D] px-2.5 text-xs text-[#F4F4F6] focus:border-amber-500 focus:outline-none"
        >
          <option value="">— Mazo sin guardar ({savedDecks.length} guardados) —</option>
          {savedDecks.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} ({d.totalCards}/50{d.totalCards > 50 ? " · Inválido" : ""})
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onNewDeck}
          title="Nuevo mazo vacío"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#34343E] bg-[#0B0B0D] text-[#D4D4D8] transition hover:border-amber-500/40 hover:text-amber-300"
        >
          <FilePlus2 className="h-4 w-4" />
        </button>
      </div>

      {/* Selector de modalidad de reglas TAR/DAR */}
      <div className="grid grid-cols-3 rounded-lg border border-[#23232A] bg-[#0B0B0D] p-1 text-[11px] font-semibold">
        <button
          type="button"
          onClick={() => onFormatChange("racial-edicion")}
          title="Banlist TAR + Mono-raza (16+) + Soporte de la misma edición"
          className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 transition ${
            format === "racial-edicion"
              ? "bg-amber-500/20 text-amber-300"
              : "text-[#A1A1AA] hover:text-[#F4F4F6]"
          }`}
        >
          <ShieldAlert className="h-3 w-3 shrink-0" />
          R. Edición
        </button>
        <button
          type="button"
          onClick={() => onFormatChange("racial-libre")}
          title="Banlist TAR + Mono-raza (16+) + Soporte de cualquier edición PB"
          className={`rounded-md py-1.5 transition ${
            format === "racial-libre"
              ? "bg-cyan-500/20 text-cyan-300"
              : "text-[#A1A1AA] hover:text-[#F4F4F6]"
          }`}
        >
          R. Libre
        </button>
        <button
          type="button"
          onClick={() => onFormatChange("libre")}
          title="Primer Bloque sin banlist ni restricción racial"
          className={`rounded-md py-1.5 transition ${
            format === "libre"
              ? "bg-[#19191E] text-[#F4F4F6]"
              : "text-[#A1A1AA] hover:text-[#F4F4F6]"
          }`}
        >
          PB Libre
        </button>
      </div>

      {/* Nombre y descripción */}
      <div className="space-y-2">
        <input
          type="text"
          value={deckName}
          onChange={(e) => onDeckNameChange(e.target.value)}
          placeholder="Nombre del mazo (ej. Draco Plaga 2026)"
          className="w-full rounded-lg border border-[#34343E] bg-[#0B0B0D] px-3 py-2 text-sm font-semibold text-[#F4F4F6] placeholder:text-[#71717A] focus:border-amber-500 focus:outline-none"
        />
        <input
          type="text"
          value={deckDescription}
          onChange={(e) => onDeckDescriptionChange(e.target.value)}
          placeholder="Notas o estrategia opcional..."
          className="w-full rounded-lg border border-[#23232A] bg-[#0B0B0D]/70 px-3 py-1.5 text-xs text-[#D4D4D8] placeholder:text-[#71717A] focus:border-amber-500 focus:outline-none"
        />
      </div>

      {/* Barra de progreso 50 cartas + métricas TAR/DAR */}
      <div className="rounded-lg border border-[#23232A] bg-[#0B0B0D]/80 p-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[#D4D4D8]">
            Mazo Castillo ({getFormatLabel(format)})
          </span>
          <div className="flex items-center gap-1.5">
            {totalCards > 50 && (
              <span className="rounded border border-rose-500/50 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-300">
                Inválido (+{totalCards - 50})
              </span>
            )}
            <span
              className={`font-bold tabular-nums ${
                totalCards === 50
                  ? "text-emerald-400"
                  : totalCards > 50
                    ? "text-rose-400"
                    : "text-amber-400"
              }`}
            >
              {totalCards} / 50
            </span>
          </div>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#19191E]">
          <div
            className={`h-full rounded-full transition-all ${
              totalCards === 50
                ? "bg-emerald-500"
                : totalCards > 50
                  ? "bg-rose-500"
                  : "bg-amber-500"
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {validation && validation.format === format && isTarFormat(format) && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#A1A1AA]">
            <span>
              Aliados:{" "}
              <strong
                className={`tabular-nums ${
                  validation.allyCount >= 16 ? "text-emerald-400" : "text-amber-300"
                }`}
              >
                {validation.allyCount} / 16+
              </strong>
            </span>
            <span>
              Raza:{" "}
              <strong
                className={
                  validation.detectedRaces.length > 1 ? "text-rose-400" : "text-[#F4F4F6]"
                }
              >
                {validation.detectedRaces.length === 0
                  ? "Sin definir"
                  : validation.detectedRaces.join(" + ")}
              </strong>
            </span>
          </div>
        )}

        {validation && validation.format === format && (
          <div className="mt-2.5 space-y-1.5">
            {validation.isValid ? (
              <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Mazo legal en {getFormatLabel(format)}.
                </span>
              </div>
            ) : null}
            {validation.issues.map((issue, idx) => (
              <div
                key={`${issue.code}-${idx}`}
                className={`flex items-start gap-1.5 rounded-md px-2 py-1 text-[11px] leading-snug ${
                  issue.severity === "error"
                    ? "bg-rose-500/10 text-rose-300"
                    : "bg-amber-500/10 text-amber-200"
                }`}
              >
                {issue.severity === "error" ? (
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                )}
                <span>{issue.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Acciones guardar / importar / exportar / eliminar */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={onOpenAnalyzer}
          disabled={entries.length === 0}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-[#E5A93B]/60 bg-[#E5A93B]/15 px-3 py-2 text-xs font-semibold text-[#E5A93B] transition-colors duration-150 hover:bg-[#E5A93B] hover:text-[#0B0B0D] disabled:opacity-40"
        >
          <BarChart3 className="h-4 w-4 text-amber-300" />
          Analizador de Mazo · Combos y Métricas
        </button>

        <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={onSaveDeck}
          disabled={saving || !deckName.trim()}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-[#0B0B0D] transition hover:bg-amber-400 disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? "Guardando..." : activeDeckId ? "Actualizar" : "Guardar"}
        </button>
        <button
          type="button"
          onClick={onOpenImport}
          className="inline-flex items-center gap-1 rounded-lg border border-[#34343E] bg-[#0B0B0D] px-2.5 py-2 text-xs text-[#D4D4D8] transition hover:border-amber-500/40 hover:text-amber-300"
          title="Importar lista desde texto"
        >
          <Upload className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onOpenExport}
          disabled={entries.length === 0}
          className="inline-flex items-center gap-1 rounded-lg border border-[#34343E] bg-[#0B0B0D] px-2.5 py-2 text-xs text-[#D4D4D8] transition hover:border-amber-500/40 hover:text-amber-300 disabled:opacity-40"
          title="Exportar lista a texto"
        >
          <Download className="h-3.5 w-3.5" />
        </button>
        {activeDeckId && (
          <button
            type="button"
            onClick={onDeleteDeck}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-xs text-rose-300 transition hover:bg-rose-500/20"
            title="Eliminar mazo"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
        </div>
      </div>

      {/* Tabs Lista / Estadísticas */}
      <div className="grid grid-cols-2 rounded-lg border border-[#23232A] bg-[#0B0B0D] p-1 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setTab("list")}
          className={`rounded-md py-1.5 transition ${
            tab === "list"
              ? "bg-[#19191E] text-amber-300"
              : "text-[#A1A1AA] hover:text-[#F4F4F6]"
          }`}
        >
          Lista ({totalCards})
        </button>
        <button
          type="button"
          onClick={() => setTab("stats")}
          className={`rounded-md py-1.5 transition ${
            tab === "stats"
              ? "bg-[#19191E] text-amber-300"
              : "text-[#A1A1AA] hover:text-[#F4F4F6]"
          }`}
        >
          Estadísticas
        </button>
      </div>

      {/* Contenido scrollable */}
      <div className="flex-1 space-y-3 overflow-y-auto pr-1">
        {tab === "stats" ? (
          <DeckStatsPanel stats={stats} />
        ) : grouped.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#23232A] p-6 text-center text-xs text-[#71717A]">
            Tu mazo está vacío. Haz clic en <strong>+ Agregar</strong> sobre las cartas del catálogo para comenzar.
          </div>
        ) : (
          grouped.map((group) => (
            <div key={group.slug} className="space-y-1">
              <div className="flex items-center justify-between border-b border-[#23232A] pb-1 text-[11px] font-semibold uppercase tracking-wider text-amber-400/90">
                <span>{group.name}</span>
                <span className="tabular-nums text-[#A1A1AA]">{group.count}</span>
              </div>
              <ul className="space-y-1">
                {group.items.map((entry) => {
                  const maxAllowed = getEffectiveMaxCopies(entry.card, format);
                  const isBanned =
                    isTarFormat(format) &&
                    (entry.card.banStatus === "banned" || entry.card.maxCopies === 0);
                  return (
                    <li
                      key={entry.card.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-xs ${
                        isBanned
                          ? "border-rose-500/50 bg-rose-950/30"
                          : "border-[#23232A]/70 bg-[#0B0B0D]/60 hover:border-[#34343E]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          clearHoverPreview();
                          onInspect(entry.card);
                        }}
                        onMouseEnter={(e) => scheduleHoverPreview(entry.card, e.currentTarget)}
                        onMouseLeave={clearHoverPreview}
                        onFocus={(e) => scheduleHoverPreview(entry.card, e.currentTarget)}
                        onBlur={clearHoverPreview}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-amber-500/15 px-1 font-bold tabular-nums text-amber-300">
                          {entry.quantity}
                        </span>
                        <span className="truncate font-medium text-[#F4F4F6] hover:text-amber-200">
                          {entry.card.name}
                        </span>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        {entry.card.cost !== null && (
                          <span className="rounded bg-[#19191E] px-1.5 py-0.5 text-[10px] tabular-nums text-[#A1A1AA]">
                            {entry.card.cost}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemove(entry.card.id)}
                          className="rounded p-1 text-[#A1A1AA] hover:bg-[#19191E] hover:text-[#F4F4F6]"
                          aria-label={`Quitar copia de ${entry.card.name}`}
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onAdd(entry.card)}
                          disabled={isBanned || entry.quantity >= maxAllowed}
                          className="rounded p-1 text-[#A1A1AA] hover:bg-[#19191E] hover:text-amber-300 disabled:opacity-30"
                          aria-label={`Agregar copia de ${entry.card.name}`}
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        {onRemoveAll && (
                          <button
                            type="button"
                            onClick={() => onRemoveAll(entry.card.id)}
                            className="rounded p-1 text-[#71717A] hover:bg-rose-500/15 hover:text-rose-300"
                            title={`Quitar todas las copias de ${entry.card.name}`}
                            aria-label={`Quitar todas las copias de ${entry.card.name}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
