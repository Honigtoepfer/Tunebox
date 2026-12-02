import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Cloud,
  Folder,
  FolderOpen,
  HardDrive,
  Home,
  PanelLeftClose,
  Settings,
  X,
} from 'lucide-react';
import type { BackendMode, DriveUser, FolderItem, StorageQuota } from '../types/tunebox';
import { formatBytes } from '../utils/format';
import { TuneboxLogo } from './TuneboxLogo';

interface SidebarProps {
  mode: BackendMode;
  rootFolderId: string;
  currentFolderId: string;
  allFolders: FolderItem[];
  user: DriveUser | null;
  quota: StorageQuota | null;
  docked: boolean;
  mobileOpen: boolean;
  onToggleDocked: () => void;
  onCloseMobile: () => void;
  onSelectFolder: (folderId: string) => void;
  onOpenSettings: () => void;
  onDropTrackOnFolder: (trackId: string, fromFolderId: string, targetFolderId: string) => void;
  onDropFilesOnFolder: (files: File[], targetFolderId: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  mode,
  rootFolderId,
  currentFolderId,
  allFolders,
  user,
  quota,
  docked,
  mobileOpen,
  onToggleDocked,
  onCloseMobile,
  onSelectFolder,
  onOpenSettings,
  onDropTrackOnFolder,
  onDropFilesOnFolder,
}) => {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set([rootFolderId]));
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  useEffect(() => {
    const toExpand: string[] = [];
    if (rootFolderId) toExpand.push(rootFolderId);

    if (currentFolderId && currentFolderId !== rootFolderId) {
      const byId = new Map(allFolders.map((f) => [f.id, f]));
      const visited = new Set<string>();
      let cursor: string | null = currentFolderId;
      while (cursor && cursor !== rootFolderId && !visited.has(cursor)) {
        visited.add(cursor);
        toExpand.push(cursor);
        cursor = byId.get(cursor)?.parentId ?? null;
      }
    }

    if (toExpand.length === 0) return;
    setExpanded((prev) => {
      if (toExpand.every((id) => prev.has(id))) return prev;
      const next = new Set(prev);
      for (const id of toExpand) next.add(id);
      return next;
    });
  }, [currentFolderId, allFolders, rootFolderId]);

  const childrenMap = useMemo(() => {
    const map = new Map<string, FolderItem[]>();
    for (const folder of allFolders) {
      const pid = folder.parentId ?? rootFolderId;
      const list = map.get(pid) ?? [];
      list.push(folder);
      map.set(pid, list);
    }
    return map;
  }, [allFolders, rootFolderId]);

  const toggleExpand = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDragOver = (e: React.DragEvent, folderId: string) => {
    const hasTrack = e.dataTransfer.types.includes('application/x-tunebox-track');
    const hasFiles = e.dataTransfer.types.includes('Files');
    if (!hasTrack && !hasFiles) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = hasTrack ? 'move' : 'copy';
    setDragOverId(folderId);
  };

  const handleDrop = (e: React.DragEvent, targetFolderId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverId(null);

    const trackPayload = e.dataTransfer.getData('application/x-tunebox-track');
    if (trackPayload) {
      try {
        const parsed = JSON.parse(trackPayload) as { id: string; parentId: string };
        if (parsed.id && parsed.parentId !== targetFolderId) {
          onDropTrackOnFolder(parsed.id, parsed.parentId, targetFolderId);
        }
      } catch {
        // ignore
      }
      return;
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFilesOnFolder(Array.from(e.dataTransfer.files), targetFolderId);
    }
  };

  const renderTree = (parentId: string, depth: number) => {
    const kids = childrenMap.get(parentId) ?? [];
    return kids.map((folder) => {
      const subKids = childrenMap.get(folder.id) ?? [];
      const isExpanded = expanded.has(folder.id);
      const isActive = currentFolderId === folder.id;
      const isDragTarget = dragOverId === folder.id;

      return (
        <div key={folder.id}>
          <div
            onClick={() => {
              onSelectFolder(folder.id);
              onCloseMobile();
            }}
            onDragOver={(e) => handleDragOver(e, folder.id)}
            onDragLeave={() => setDragOverId((prev) => (prev === folder.id ? null : prev))}
            onDrop={(e) => handleDrop(e, folder.id)}
            style={{ paddingLeft: `${8 + depth * 14}px` }}
            className={`group flex cursor-pointer items-center gap-2 rounded-lg py-1.5 pr-2.5 text-[13px] font-medium transition ${
              isDragTarget
                ? 'bg-amber-500/20 text-white ring-1 ring-amber-400/70'
                : isActive
                  ? 'bg-blue-600/18 text-[#f5f7fa]'
                  : 'text-[#98a1b3] hover:bg-white/[0.045] hover:text-[#f5f7fa]'
            }`}
          >
            {subKids.length > 0 ? (
              <button
                type="button"
                onClick={(e) => toggleExpand(folder.id, e)}
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-[#6e778a] hover:text-white"
              >
                {isExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
            ) : (
              <span className="w-4 shrink-0" />
            )}

            {isActive ? (
              <FolderOpen className="h-4 w-4 shrink-0 text-amber-400" />
            ) : (
              <Folder className="h-4 w-4 shrink-0 text-amber-400/80 group-hover:text-amber-400" />
            )}
            <span className="truncate">{folder.name}</span>
          </div>

          {subKids.length > 0 && isExpanded && (
            <div className="mt-0.5 space-y-0.5">{renderTree(folder.id, depth + 1)}</div>
          )}
        </div>
      );
    });
  };

  const quotaPct =
    quota && quota.limit > 0 ? Math.min(100, Math.max(2, (quota.usage / quota.limit) * 100)) : 4;

  const content = (
    <aside className="studio-sidebar flex h-full w-56 flex-col justify-between rounded-none border-y-0 border-l-0 p-4 sm:rounded-2xl sm:border lg:w-64">
      <div className="flex min-h-0 flex-1 flex-col">
        {/* Brand */}
        <div className="mb-5 flex items-center justify-between px-1">
          <div className="flex items-center gap-2.5">
            <TuneboxLogo size={32} />
            <div>
              <div className="text-base font-bold leading-none tracking-tight text-[#f5f7fa]">
                Tunebox
              </div>
              <div className="mt-1 text-[10px] font-medium tracking-wider text-[#6e778a] uppercase">
                Music Drive
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleDocked}
            title="Seitenleiste einklappen"
            aria-label="Seitenleiste einklappen"
            className="hidden cursor-pointer rounded-lg p-1.5 text-[#98a1b3] transition hover:bg-white/10 hover:text-white sm:inline-flex"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-[#98a1b3] hover:bg-white/10 hover:text-white sm:hidden"
            aria-label="Seitenleiste schließen"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Folder Tree */}
        <div className="mb-2 px-2 text-[11px] font-semibold tracking-wider text-[#6e778a] uppercase">
          Ablage
        </div>

        <div className="flex-1 space-y-0.5 overflow-y-auto pr-1">
          <div
            onClick={() => {
              onSelectFolder(rootFolderId);
              onCloseMobile();
            }}
            onDragOver={(e) => handleDragOver(e, rootFolderId)}
            onDragLeave={() => setDragOverId((prev) => (prev === rootFolderId ? null : prev))}
            onDrop={(e) => handleDrop(e, rootFolderId)}
            className={`flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-semibold transition ${
              dragOverId === rootFolderId
                ? 'bg-amber-500/20 text-white ring-1 ring-amber-400/70'
                : currentFolderId === rootFolderId
                  ? 'bg-blue-600/18 text-[#f5f7fa]'
                  : 'text-[#cbd2df] hover:bg-white/[0.045] hover:text-white'
            }`}
          >
            <Home className="h-4 w-4 shrink-0 text-blue-400" />
            <span className="truncate">Tunebox</span>
          </div>

          <div className="mt-0.5 space-y-0.5">{renderTree(rootFolderId, 1)}</div>
        </div>
      </div>

      {/* Compact Account / Storage Card */}
      <div className="mt-4 border-t border-white/8 pt-3.5">
        <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-[#cbd2df]">
                {mode === 'google-drive' ? (
                  <Cloud className="h-4 w-4 text-blue-400" />
                ) : (
                  <HardDrive className="h-4 w-4 text-amber-400" />
                )}
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-[#f5f7fa]">
                  {user?.displayName ?? (mode === 'google-drive' ? 'Google Drive' : 'Studio-Demo')}
                </div>
                <div className="truncate text-[10px] text-[#6e778a]">
                  {user?.emailAddress ?? 'Lokal gespeichert'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              title="Einstellungen & Verbindung"
              className="cursor-pointer rounded-lg p-1.5 text-[#98a1b3] transition hover:bg-white/10 hover:text-white"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>

          {quota && (
            <div className="mt-3">
              <div className="mb-1 flex justify-between text-[10px] text-[#6e778a]">
                <span>Speicher</span>
                <span className="font-mono text-[#98a1b3]">
                  {formatBytes(quota.usage)} / {formatBytes(quota.limit)}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-blue-500"
                  style={{ width: `${quotaPct}%` }}
                />
              </div>
            </div>
          )}

          {mode === 'demo' && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="mt-2.5 w-full cursor-pointer rounded-lg border border-white/12 bg-white/[0.04] py-1.5 text-[11px] font-medium text-[#e5e9f2] transition hover:bg-white/[0.09]"
            >
              Google Drive verbinden
            </button>
          )}
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {docked && <div className="hidden h-full shrink-0 sm:block">{content}</div>}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex sm:hidden">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-xs" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
};
