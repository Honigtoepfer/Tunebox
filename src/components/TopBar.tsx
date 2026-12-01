import React from 'react';
import {
  ChevronRight,
  FolderPlus,
  Home,
  LayoutGrid,
  List,
  Menu,
  PanelLeft,
  PanelLeftClose,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type { FolderItem, ViewMode } from '../types/tunebox';

interface TopBarProps {
  breadcrumbs: FolderItem[];
  rootFolderId: string;
  searchQuery: string;
  viewMode: ViewMode;
  sidebarDocked: boolean;
  onSearchChange: (q: string) => void;
  onViewModeChange: (mode: ViewMode) => void;
  onNavigateFolder: (folderId: string) => void;
  onOpenNewFolder: () => void;
  onTriggerUpload: () => void;
  onToggleSidebarDocked: () => void;
  onOpenMobileMenu: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  breadcrumbs,
  rootFolderId,
  searchQuery,
  viewMode,
  sidebarDocked,
  onSearchChange,
  onViewModeChange,
  onNavigateFolder,
  onOpenNewFolder,
  onTriggerUpload,
  onToggleSidebarDocked,
  onOpenMobileMenu,
}) => {
  return (
    <header className="studio-panel flex flex-col gap-3 rounded-2xl px-4 py-2.5 xl:flex-row xl:items-center xl:justify-between">
      {/* Left: Sidebar Toggle + Breadcrumbs */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onToggleSidebarDocked}
          title={sidebarDocked ? 'Ordnerstruktur einklappen' : 'Ordnerstruktur links andocken'}
          aria-label={sidebarDocked ? 'Ordnerstruktur einklappen' : 'Ordnerstruktur links andocken'}
          className="hidden h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[#cbd2df] transition hover:border-white/20 hover:bg-white/[0.08] hover:text-white sm:flex"
        >
          {sidebarDocked ? (
            <PanelLeftClose className="h-4 w-4 text-blue-400" />
          ) : (
            <PanelLeft className="h-4 w-4" />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[#cbd2df] hover:text-white sm:hidden"
          aria-label="Ordnerstruktur öffnen"
        >
          <Menu className="h-4 w-4" />
        </button>

        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 items-center gap-1 overflow-x-auto text-sm"
        >
          <button
            type="button"
            onClick={() => onNavigateFolder(rootFolderId)}
            className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 font-semibold transition ${
              breadcrumbs.length === 0
                ? 'bg-white/[0.07] text-[#f5f7fa]'
                : 'text-[#98a1b3] hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            <Home className="h-3.5 w-3.5 text-blue-400" />
            <span>Tunebox</span>
          </button>

          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={crumb.id}>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#555e70]" />
                <button
                  type="button"
                  onClick={() => onNavigateFolder(crumb.id)}
                  className={`max-w-[180px] shrink-0 cursor-pointer truncate rounded-lg px-2 py-1 font-medium transition ${
                    isLast
                      ? 'bg-white/[0.07] text-[#f5f7fa]'
                      : 'text-[#98a1b3] hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  {crumb.name}
                </button>
              </React.Fragment>
            );
          })}
        </nav>
      </div>

      {/* Right: Search, View Switcher, Primary Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1 sm:w-56 sm:flex-none">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#6e778a]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Suchen…"
            className="w-full rounded-lg border border-white/10 bg-[#0a0b0e]/70 py-1.5 pr-8 pl-8 text-xs text-[#f5f7fa] placeholder-[#6e778a] transition focus:border-blue-500/60 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-[#98a1b3] hover:text-white"
              aria-label="Suche leeren"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Liste / Kacheln Segmented Toggle */}
        <div
          role="group"
          aria-label="Ansicht wechseln"
          className="flex items-center rounded-lg border border-white/10 bg-[#0a0b0e]/60 p-0.5"
        >
          <button
            type="button"
            onClick={() => onViewModeChange('list')}
            title="Listenansicht"
            aria-label="Listenansicht"
            className={`flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
              viewMode === 'list'
                ? 'bg-white/[0.12] text-[#f5f7fa]'
                : 'text-[#6e778a] hover:text-[#cbd2df]'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Liste</span>
          </button>
          <button
            type="button"
            onClick={() => onViewModeChange('grid')}
            title="Kachelansicht"
            aria-label="Kachelansicht"
            className={`flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
              viewMode === 'grid'
                ? 'bg-white/[0.12] text-[#f5f7fa]'
                : 'text-[#6e778a] hover:text-[#cbd2df]'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Kacheln</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenNewFolder}
          className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-[#e5e9f2] transition hover:border-white/20 hover:bg-white/[0.08]"
        >
          <FolderPlus className="h-3.5 w-3.5 text-amber-400" />
          <span className="hidden sm:inline">+ Ordner</span>
        </button>

        <button
          type="button"
          onClick={onTriggerUpload}
          className="primary-button flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Hochladen</span>
        </button>
      </div>
    </header>
  );
};
