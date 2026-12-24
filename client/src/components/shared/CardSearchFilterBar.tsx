import { Search, X } from "lucide-react";
import { useMemo } from "react";
import type { CatalogMetaResponse, FunctionalRole, KeywordTag } from "../../types/myl";
import type { CardSearchScope } from "../../utils/cardSearch";

export type CardSortOption = "default" | "power_desc" | "power_asc" | "cost_asc" | "name_asc";

export interface CardSearchFiltersState {
  q: string;
  searchIn?: CardSearchScope;
  edition: string;
  type: string;
  race: string;
  cost: string;
  damage: string;
  subtype: string;
  role: FunctionalRole | "";
  keyword: KeywordTag | "";
  sort?: CardSortOption;
  onlyReworks: boolean;
  hideBanned: boolean;
}

export const EMPTY_CARD_FILTERS: CardSearchFiltersState = {
  q: "",
  searchIn: "all",
  edition: "",
  type: "",
  race: "",
  cost: "",
  damage: "",
  subtype: "",
  role: "",
  keyword: "",
  sort: "default",
  onlyReworks: false,
  hideBanned: true,
};

const ROLE_OPTIONS: Array<{ value: FunctionalRole; label: string }> = [
  { value: "destroy", label: "Destrucción" },
  { value: "exile", label: "Destierro" },
  { value: "bounce_shuffle", label: "Barajar / Subir" },
  { value: "negate_cancel", label: "Anulación" },
  { value: "draw", label: "Robo de cartas" },
  { value: "tutor", label: "Buscador / Tutor" },
  { value: "gold_ramp", label: "Ramp / Generación de Oro" },
  { value: "graveyard_recursion", label: "Recursión Cementerio" },
  { value: "recycle_deck", label: "Reciclaje al Mazo" },
  { value: "buff", label: "Bonificador (Buff)" },
  { value: "debuff", label: "Reductor (Debuff)" },
  { value: "protection", label: "Protección" },
  { value: "mill_opponent", label: "Daño directo / Mill" },
  { value: "sacrifice_outlet", label: "Sacrificio" },
  { value: "leave_trigger", label: "Trigger al salir" },
  { value: "haste_aggro", label: "Aggro / Furia" },
  { value: "evasion_unblockable", label: "Evasión / Imbloqueable" },
];

const KEYWORD_OPTIONS: Array<{ value: KeywordTag; label: string }> = [
  { value: "imbloqueable", label: "Imbloqueable" },
  { value: "furia", label: "Furia" },
  { value: "indestructible", label: "Indestructible" },
  { value: "indesterrable", label: "Indesterrable" },
  { value: "inafectable", label: "Inafectable" },
  { value: "unico", label: "Único" },
  { value: "oro_inicial", label: "Oro Inicial" },
  { value: "exhumar_cementerio", label: "Juega desde Cementerio" },
];

interface CardSearchFilterBarProps {
  meta: CatalogMetaResponse | null;
  filters: CardSearchFiltersState;
  onChange: (patch: Partial<CardSearchFiltersState>) => void;
  onClear: () => void;
  totalFound: number;
  shownCount: number;
  compact?: boolean;
  /** Acción opcional de "Solo compatibles" para el buscador integrado del Editor. */
  compatibleToggle?: {
    available: boolean;
    active: boolean;
    onToggle: () => void;
  };
  helperText?: string;
}

const VALUE_OPTIONS = ["0", "1", "2", "3", "4", "5", "6+"];

const RACES_BY_EDITION: Record<string, Set<string>> = {
  "espada-sagrada": new Set(["caballero", "dragon", "faerie"]),
  helenica: new Set(["heroe", "olimpico", "titan"]),
  "hijos-de-daana": new Set(["defensor", "desafiante", "sombra"]),
  "dominios-de-ra": new Set(["eterno", "faraon", "sacerdote"]),
};

export function CardSearchFilterBar({
  meta,
  filters,
  onChange,
  onClear,
  totalFound,
  shownCount,
  compact = false,
  compatibleToggle,
  helperText,
}: CardSearchFilterBarProps) {
  // Razas filtradas por la edición seleccionada (4 ediciones de Primer Bloque)
  const visibleRaces = useMemo(() => {
    if (!meta) return [];
    const allowed = filters.edition ? RACES_BY_EDITION[filters.edition] : undefined;
    if (!allowed) return meta.races;
    return meta.races.filter((r) => allowed.has(r.slug));
  }, [meta, filters.edition]);

  const subtypes =
    meta?.subtypes?.length
      ? meta.subtypes
      : ["Draco", "Sir", "Goblin", "Amazona", "Musa", "Minotauro"];

  const searchIn: CardSearchScope = filters.searchIn ?? "all";

  const hasActiveFilters =
    filters.q.trim() !== "" ||
    searchIn !== "all" ||
    filters.edition !== "" ||
    filters.type !== "" ||
    filters.race !== "" ||
    filters.cost !== "" ||
    filters.damage !== "" ||
    filters.subtype !== "" ||
    filters.role !== "" ||
    filters.keyword !== "" ||
    (filters.sort ?? "default") !== "default" ||
    filters.onlyReworks ||
    Boolean(compatibleToggle?.active);

  return (
    <div
      className={`space-y-2.5 ${
        compact
          ? "border-b border-[#23232A] p-3"
          : "rounded-lg border border-[#23232A] bg-[#121215] p-3.5"
      }`}
    >
      {/* Fila 1: Búsqueda + selector de ámbito + botón Compatibles opcional */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717A]" />
          <input
            type="text"
            value={filters.q}
            onChange={(e) => onChange({ q: e.target.value })}
            placeholder={
              searchIn === "name"
                ? "Buscar solo por nombre…"
                : searchIn === "ability"
                  ? "Buscar por habilidad (ej. roba, destierra, anula)…"
                  : "Buscar carta por nombre o habilidad (ej. roba, destierra)…"
            }
            aria-label="Buscar carta por nombre o habilidad"
            className="w-full rounded-md border border-[#23232A] bg-[#0B0B0D] py-1.5 pl-8 pr-7 text-xs text-[#F4F4F6] placeholder-[#71717A] transition-colors duration-150 focus:border-[#E5A93B] focus:outline-none"
          />
          {filters.q && (
            <button
              type="button"
              onClick={() => onChange({ q: "" })}
              aria-label="Limpiar texto de búsqueda"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#F4F4F6]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Ámbito de búsqueda"
          className="inline-flex shrink-0 rounded-md border border-[#23232A] bg-[#0B0B0D] p-0.5"
        >
          {(
            [
              { value: "all", label: "Todo" },
              { value: "name", label: "Nombre" },
              { value: "ability", label: "Habilidad" },
            ] as const
          ).map((opt) => {
            const active = searchIn === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ searchIn: opt.value })}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors duration-150 ${
                  active
                    ? "bg-[#222228] text-[#E5A93B]"
                    : "text-[#A1A1AA] hover:text-[#F4F4F6]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {compatibleToggle?.available && (
          <button
            type="button"
            onClick={compatibleToggle.onToggle}
            title="Filtrar automáticamente cartas compatibles con la raza y edición del mazo actual"
            className={`shrink-0 rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-colors duration-150 ${
              compatibleToggle.active
                ? "border-[#E5A93B] bg-[#E5A93B]/15 text-[#E5A93B]"
                : "border-[#23232A] bg-[#19191E] text-[#A1A1AA] hover:border-[#34343E] hover:text-[#F4F4F6]"
            }`}
          >
            Compatibles
          </button>
        )}
      </div>

      {/* Fila 2: Selects homologados (Edición, Tipo, Raza, Coste, Fuerza, Rol, Keyword) */}
      <div
        className={`grid gap-1.5 ${
          compact
            ? "grid-cols-2 sm:grid-cols-3"
            : "grid-cols-2 sm:grid-cols-4 lg:grid-cols-7"
        }`}
      >
        <select
          value={filters.edition}
          disabled={Boolean(compatibleToggle?.active)}
          onChange={(e) => onChange({ edition: e.target.value, race: "" })}
          aria-label="Filtrar por edición"
          className="h-8 rounded-md border border-[#23232A] bg-[#0B0B0D] px-2 text-xs text-[#F4F4F6] transition-colors duration-150 focus:border-[#E5A93B] focus:outline-none disabled:opacity-45"
        >
          <option value="">Todas las ediciones</option>
          {meta?.editions.map((ed) => (
            <option key={ed.slug} value={ed.slug}>
              {ed.title}
            </option>
          ))}
        </select>

        <select
          value={filters.type}
          onChange={(e) => onChange({ type: e.target.value })}
          aria-label="Filtrar por tipo"
          className="h-8 rounded-md border border-[#23232A] bg-[#0B0B0D] px-2 text-xs text-[#F4F4F6] transition-colors duration-150 focus:border-[#E5A93B] focus:outline-none"
        >
          <option value="">Todos los tipos</option>
          {meta?.types.map((t) => (
            <option key={t.slug} value={t.slug}>
              {t.name}
            </option>
          ))}
        </select>

        <select
          value={filters.race}
          disabled={Boolean(compatibleToggle?.active)}
          onChange={(e) => onChange({ race: e.target.value })}
          aria-label="Filtrar por raza"
          className="h-8 rounded-md border border-[#23232A] bg-[#0B0B0D] px-2 text-xs text-[#F4F4F6] transition-colors duration-150 focus:border-[#E5A93B] focus:outline-none disabled:opacity-45"
        >
          <option value="">Todas las razas</option>
          {visibleRaces.map((r) => (
            <option key={r.slug} value={r.slug}>
              {r.name}
            </option>
          ))}
        </select>

        <select
          value={filters.cost}
          onChange={(e) => onChange({ cost: e.target.value })}
          aria-label="Filtrar por coste"
          className="h-8 rounded-md border border-[#23232A] bg-[#0B0B0D] px-2 font-mono text-xs text-[#F4F4F6] transition-colors duration-150 focus:border-[#E5A93B] focus:outline-none"
        >
          <option value="">Coste: todos</option>
          {VALUE_OPTIONS.map((v) => (
            <option key={v} value={v}>
              Coste {v}
            </option>
          ))}
        </select>

        <select
          value={filters.damage}
          onChange={(e) => onChange({ damage: e.target.value })}
          aria-label="Filtrar por fuerza"
          className="h-8 rounded-md border border-[#23232A] bg-[#0B0B0D] px-2 font-mono text-xs text-[#F4F4F6] transition-colors duration-150 focus:border-[#E5A93B] focus:outline-none"
        >
          <option value="">Fuerza: todas</option>
          {VALUE_OPTIONS.map((v) => (
            <option key={v} value={v}>
              Fuerza {v}
            </option>
          ))}
        </select>

        <select
          value={filters.role}
          onChange={(e) => onChange({ role: e.target.value as FunctionalRole | "" })}
          aria-label="Filtrar por rol funcional"
          className="h-8 rounded-md border border-[#23232A] bg-[#0B0B0D] px-2 text-xs text-[#F4F4F6] transition-colors duration-150 focus:border-[#E5A93B] focus:outline-none"
        >
          <option value="">Rol: todos</option>
          {ROLE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          value={filters.keyword}
          onChange={(e) => onChange({ keyword: e.target.value as KeywordTag | "" })}
          aria-label="Filtrar por keyword"
          className="h-8 rounded-md border border-[#23232A] bg-[#0B0B0D] px-2 text-xs text-[#F4F4F6] transition-colors duration-150 focus:border-[#E5A93B] focus:outline-none"
        >
          <option value="">Keyword: todas</option>
          {KEYWORD_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          value={filters.sort ?? "default"}
          onChange={(e) => onChange({ sort: e.target.value as CardSortOption })}
          aria-label="Ordenar cartas"
          className={`h-8 rounded-md border bg-[#0B0B0D] px-2 text-xs font-medium transition-colors duration-150 focus:border-[#E5A93B] focus:outline-none ${
            (filters.sort ?? "default") !== "default"
              ? "border-[#E5A93B]/70 text-[#E5A93B]"
              : "border-[#23232A] text-[#F4F4F6]"
          }`}
        >
          <option value="default">Orden: por defecto</option>
          <option value="power_desc">Orden: Mayor poder ↓</option>
          <option value="power_asc">Orden: Menor poder ↑</option>
          <option value="cost_asc">Orden: Menor coste ↑</option>
          <option value="name_asc">Orden: Nombre A–Z</option>
        </select>
      </div>

      {/* Fila 3: Subtipos + Reworks + Ocultar prohibidas */}
      <div className="flex flex-wrap items-center gap-1.5">
        {subtypes.map((st) => {
          const active = filters.subtype === st;
          return (
            <button
              key={st}
              type="button"
              onClick={() => onChange({ subtype: active ? "" : st })}
              className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                active
                  ? "border-[#E5A93B] bg-[#E5A93B]/15 text-[#E5A93B]"
                  : "border-[#23232A] bg-[#19191E] text-[#A1A1AA] hover:border-[#34343E] hover:text-[#F4F4F6]"
              }`}
            >
              {st}
            </button>
          );
        })}

        <span className="mx-0.5 h-3.5 w-px bg-[#23232A]" aria-hidden="true" />

        <button
          type="button"
          onClick={() => onChange({ onlyReworks: !filters.onlyReworks })}
          className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
            filters.onlyReworks
              ? "border-sky-400/70 bg-sky-500/15 text-sky-200"
              : "border-[#23232A] bg-[#19191E] text-[#A1A1AA] hover:border-[#34343E] hover:text-[#F4F4F6]"
          }`}
        >
          Reworks
        </button>

        <button
          type="button"
          onClick={() => onChange({ hideBanned: !filters.hideBanned })}
          className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
            filters.hideBanned
              ? "border-rose-500/60 bg-rose-500/15 text-rose-200"
              : "border-[#23232A] bg-[#19191E] text-[#A1A1AA] hover:border-[#34343E] hover:text-[#F4F4F6]"
          }`}
        >
          Ocultar prohibidas
        </button>
      </div>

      {/* Fila 4: Conteo + limpiar */}
      <div className="flex items-center justify-between gap-2 text-[11px] text-[#71717A]">
        <span className="truncate font-mono">
          {shownCount} de {totalFound} cartas{helperText ? ` · ${helperText}` : ""}
        </span>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onClear}
            className="shrink-0 font-medium text-[#E5A93B] hover:underline"
          >
            Limpiar
          </button>
        )}
      </div>
    </div>
  );
}
