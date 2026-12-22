import {
  BarChart3,
  BookOpen,
  FilePlus2,
  FolderKanban,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { getFormatLabel, type DeckFormatMode } from "../types/myl";

export type AppNavTab = "decks" | "catalog" | "inventory";

interface AppNavSidebarProps {
  activeTab: AppNavTab;
  collapsed: boolean;
  savedDecksCount: number;
  totalCatalogCards: number;
  inventoryCopiesCount?: number;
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
  inventoryCopiesCount = 0,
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
    count: number;
    icon: typeof FolderKanban;
  }> = [
    {
      id: "decks",
      label: "Editor de Mazos",
      count: savedDecksCount,
      icon: FolderKanban,
    },
    {
      id: "catalog",
      label: "Catálogo Completo",
      count: totalCatalogCards,
      icon: BookOpen,
    },
    {
      id: "inventory",
      label: "Inventario",
      count: inventoryCopiesCount,
      icon: Package,
    },
  ];

  return (
    <>
      {/* Navegación móvil */}
      <nav
        aria-label="Navegación principal móvil"
        className="flex items-center gap-2 border-b border-[#23232A] bg-[#121215] px-3 py-2 lg:hidden"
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
              className={`inline-flex flex-1 items-center justify-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B] ${
                isActive
                  ? "border-[#E5A93B]/60 bg-[#19191E] text-[#F4F4F6]"
                  : "border-[#23232A] bg-[#0B0B0D] text-[#A1A1AA] hover:text-[#F4F4F6]"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{item.label}</span>
              <span className="font-mono text-[10px] text-[#71717A]">{item.count}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onOpenAnalyzer}
          disabled={activeDeckCardCount === 0}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#34343E] bg-[#19191E] px-2.5 py-1.5 text-xs font-medium text-[#E5A93B] transition-colors duration-150 hover:border-[#E5A93B] disabled:opacity-40"
          title="Abrir Analizador Táctico"
        >
          <BarChart3 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Analizar</span>
        </button>
      </nav>

      {/* Sidebar minimalista en desktop */}
      <aside
        aria-label="Navegación principal"
        className={`hidden shrink-0 border-r border-[#23232A] bg-[#121215] lg:flex lg:flex-col ${
          collapsed ? "w-14" : "w-52"
        } transition-[width] duration-150 ease-out`}
      >
        <div className="sticky top-14 flex h-[calc(100vh-57px)] flex-col justify-between p-2.5">
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              {!collapsed && (
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                  Workspace
                </span>
              )}
              <button
                type="button"
                onClick={onToggleCollapse}
                title={collapsed ? "Expandir menú" : "Contraer menú"}
                aria-label={collapsed ? "Expandir menú" : "Contraer menú"}
                className="ml-auto rounded-md p-1.5 text-[#71717A] transition-colors duration-150 hover:bg-[#19191E] hover:text-[#F4F4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B]"
              >
                {collapsed ? (
                  <PanelLeftOpen className="h-4 w-4" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" />
                )}
              </button>
            </div>

            <nav className="space-y-1">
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
                    className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B] ${
                      isActive
                        ? "bg-[#19191E] text-[#F4F4F6] ring-1 ring-inset ring-[#34343E]"
                        : "text-[#A1A1AA] hover:bg-[#19191E]/60 hover:text-[#F4F4F6]"
                    } ${collapsed ? "justify-center px-1.5" : ""}`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? "text-[#E5A93B]" : "text-[#71717A]"
                      }`}
                    />
                    {!collapsed && (
                      <>
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        <span className="font-mono text-[10px] text-[#71717A]">
                          {item.count}
                        </span>
                      </>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="border-t border-[#23232A] pt-3">
              <button
                type="button"
                onClick={onNewDeck}
                title={collapsed ? "Nuevo Mazo" : undefined}
                className={`flex w-full items-center justify-center gap-2 rounded-md border border-[#34343E] bg-[#19191E] px-2.5 py-1.5 text-xs font-medium text-[#F4F4F6] transition-colors duration-150 hover:border-[#E5A93B] hover:text-[#E5A93B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B] ${
                  collapsed ? "px-1.5" : ""
                }`}
              >
                <FilePlus2 className="h-3.5 w-3.5 shrink-0" />
                {!collapsed && <span>Nuevo Mazo</span>}
              </button>
            </div>
          </div>

          {/* Resumen discreto del mazo en edición */}
          <div className="border-t border-[#23232A] pt-3">
            {collapsed ? (
              <button
                type="button"
                onClick={onOpenAnalyzer}
                disabled={activeDeckCardCount === 0}
                title={`Analizar "${activeDeckName}" (${activeDeckCardCount}/50)`}
                className="flex w-full flex-col items-center gap-1 rounded-md py-1.5 text-[#E5A93B] transition-colors duration-150 hover:bg-[#19191E] disabled:opacity-40"
              >
                <BarChart3 className="h-4 w-4" />
                <span className="font-mono text-[10px] font-bold">{activeDeckCardCount}</span>
              </button>
            ) : (
              <div className="space-y-2 rounded-md border border-[#23232A] bg-[#0B0B0D] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                    Activo
                  </span>
                  <span
                    className={`font-mono text-[11px] font-bold ${
                      activeDeckCardCount === 50
                        ? "text-emerald-400"
                        : activeDeckCardCount > 50
                          ? "text-rose-400"
                          : "text-[#E5A93B]"
                    }`}
                  >
                    {activeDeckCardCount}/50
                  </span>
                </div>
                <p
                  title={activeDeckName}
                  className="truncate text-xs font-semibold text-[#F4F4F6]"
                >
                  {activeDeckName || "Sin nombre"}
                </p>
                <p className="truncate text-[11px] text-[#71717A]">
                  {getFormatLabel(activeDeckFormat)}
                  {!activeDeckSaved && activeDeckCardCount > 0 ? " · Borrador" : ""}
                </p>
                <button
                  type="button"
                  onClick={onOpenAnalyzer}
                  disabled={activeDeckCardCount === 0}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#E5A93B] px-2.5 py-1.5 text-xs font-bold text-[#0B0B0D] transition-colors duration-150 hover:bg-[#EFC062] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B]"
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
