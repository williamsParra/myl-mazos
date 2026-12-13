import {
  BarChart3,
  BookOpen,
  FilePlus2,
  FolderKanban,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { getFormatLabel, type DeckFormatMode } from "../types/myl";

export type AppNavTab = "decks" | "catalog";

interface AppNavSidebarProps {
  activeTab: AppNavTab;
  collapsed: boolean;
  savedDecksCount: number;
  totalCatalogCards: number;
  activeDeckName: string;
  activeDeckCardCount: number;
  activeDeckFormat: DeckFormatMode;
  activeDeckSaved: boolean;
  onSelectTab: (tab: AppNavTab) => void;
  onToggleCollapse: () => void;
  onNewDeck: () => void;
  onOpenAnalyzer: () => void;
}

export function AppNavSidebar({
  activeTab,
  collapsed,
  savedDecksCount,
  totalCatalogCards,
  activeDeckName,
  activeDeckCardCount,
  activeDeckFormat,
  activeDeckSaved,
  onSelectTab,
  onToggleCollapse,
  onNewDeck,
  onOpenAnalyzer,
}: AppNavSidebarProps) {
  const navItems: Array<{
    id: AppNavTab;
    label: string;
    description: string;
    count: number;
    icon: typeof FolderKanban;
  }> = [
    {
      id: "decks",
      label: "Mis Mazos",
      description: "Crear, editar y analizar",
      count: savedDecksCount,
      icon: FolderKanban,
    },
    {
      id: "catalog",
      label: "Buscador de Cartas",
      description: "Catálogo y constructor",
      count: totalCatalogCards,
      icon: BookOpen,
    },
  ];

  return (
    <>
      {/* Navegación móvil (horizontal) */}
      <nav
        aria-label="Navegación principal móvil"
        className="flex items-center gap-2 border-b border-slate-800 bg-slate-950/95 px-4 py-2.5 lg:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                isActive
                  ? "border-amber-500/60 bg-amber-500/15 text-amber-300"
                  : "border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700 hover:text-slate-100"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
              <span className="rounded bg-slate-950/80 px-1.5 py-0.5 text-[10px] tabular-nums text-slate-400">
                {item.count}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onOpenAnalyzer}
          disabled={activeDeckCardCount === 0}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/25 disabled:opacity-40"
          title="Abrir Analizador Táctico del mazo activo"
        >
          <BarChart3 className="h-4 w-4" />
          <span className="hidden sm:inline">Analizar</span>
        </button>
      </nav>

      {/* Menú lateral fijo en desktop */}
      <aside
        aria-label="Navegación principal"
        className={`hidden shrink-0 border-r border-slate-800/90 bg-slate-950/95 lg:flex lg:flex-col ${
          collapsed ? "w-[72px]" : "w-60"
        } transition-[width] duration-150 ease-out`}
      >
        <div className="sticky top-[65px] flex h-[calc(100vh-65px)] flex-col justify-between p-3">
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              {!collapsed && (
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Menú
                </span>
              )}
              <button
                type="button"
                onClick={onToggleCollapse}
                title={collapsed ? "Expandir menú lateral" : "Contraer menú lateral"}
                aria-label={collapsed ? "Expandir menú lateral" : "Contraer menú lateral"}
                className="ml-auto rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 transition-colors hover:border-slate-700 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                {collapsed ? (
                  <PanelLeftOpen className="h-4 w-4" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" />
                )}
              </button>
            </div>

            <nav className="space-y-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    aria-current={isActive ? "page" : undefined}
                    title={collapsed ? `${item.label} (${item.count})` : undefined}
                    className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                      isActive
                        ? "border-amber-500/60 bg-amber-500/15 text-amber-200"
                        : "border-transparent bg-transparent text-slate-300 hover:border-slate-800 hover:bg-slate-900 hover:text-slate-100"
                    } ${collapsed ? "justify-center px-2" : ""}`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? "text-amber-400" : "text-slate-400"
                      }`}
                    />
                    {!collapsed && (
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold">{item.label}</span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                              isActive
                                ? "bg-amber-500/20 text-amber-200"
                                : "bg-slate-900 text-slate-400"
                            }`}
                          >
                            {item.count}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-slate-500">{item.description}</p>
                      </div>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Acción rápida: Nuevo Mazo */}
            <div className="border-t border-slate-800/80 pt-3">
              <button
                type="button"
                onClick={onNewDeck}
                title={collapsed ? "Nuevo Mazo" : undefined}
                className={`flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
                  collapsed ? "px-2" : ""
                }`}
              >
                <FilePlus2 className="h-4 w-4 shrink-0" />
                {!collapsed && <span>Nuevo Mazo</span>}
              </button>
            </div>
          </div>

          {/* Tarjeta de estado del mazo activo + acceso directo al Analizador */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
            {collapsed ? (
              <button
                type="button"
                onClick={onOpenAnalyzer}
                disabled={activeDeckCardCount === 0}
                title={`Analizar "${activeDeckName}" (${activeDeckCardCount}/50)`}
                className="flex w-full flex-col items-center gap-1 rounded-lg p-1 text-amber-300 transition-colors hover:bg-slate-800 disabled:opacity-40"
              >
                <BarChart3 className="h-4 w-4" />
                <span className="text-[10px] font-bold tabular-nums">{activeDeckCardCount}</span>
              </button>
            ) : (
              <div className="space-y-2.5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Mazo en edición
                    </span>
                    <span
                      className={`text-[10px] font-semibold tabular-nums ${
                        activeDeckCardCount === 50
                          ? "text-emerald-400"
                          : activeDeckCardCount > 50
                            ? "text-rose-400"
                            : "text-amber-300"
                      }`}
                    >
                      {activeDeckCardCount}/50
                      {activeDeckCardCount > 50 ? " · Inválido" : ""}
                    </span>
                  </div>
                  <p
                    title={activeDeckName}
                    className="mt-1 truncate text-xs font-semibold text-slate-100"
                  >
                    {activeDeckName || "Sin nombre"}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-400">
                    {getFormatLabel(activeDeckFormat)}
                    {!activeDeckSaved && activeDeckCardCount > 0 ? " · Borrador" : ""}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onOpenAnalyzer}
                  disabled={activeDeckCardCount === 0}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-2 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  Analizar Mazo
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
