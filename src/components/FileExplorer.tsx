import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  Folder,
  FolderInput,
  FolderOpen,
  GitBranch,
  GripVertical,
  ImagePlus,
  ListPlus,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Music2,
  Pause,
  Pencil,
  Play,
  Plus,
  SlidersHorizontal,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { useAudioPlayer } from '../context/AudioPlayerContext';
import type {
  FolderItem,
  SortDirection,
  SortField,
  TrackItem,
  ViewMode,
} from '../types/tunebox';
import { isImageFile } from '../utils/coverArt';
import {
  formatBytes,
  formatRelativeDate,
  getAudioFormatBadge,
  getTrackDisplayTitle,
  hasCustomTitle,
  isAudioFile,
  preserveExtensionRename,
  stripAudioExtension,
} from '../utils/format';

interface FileExplorerProps {
  folders: FolderItem[];
  tracks: TrackItem[];
  viewMode: ViewMode;
  sortField: SortField;
  sortDirection: SortDirection;
  selectedTrackId: string | null;
  commentCounts: Record<string, number>;
  coverUrls: Record<string, string>;
  onSortClick: (field: SortField) => void;
  onOpenFolder: (folderId: string) => void;
  onRenameFolder: (folderId: string, newName: string) => Promise<void>;
  onDeleteFolder: (folder: FolderItem) => void;
  onRenameTrack: (trackId: string, newName: string) => Promise<void>;
  onUpdateTrackTitle: (trackId: string, newTitle: string) => Promise<void>;
  onDownloadTrack: (track: TrackItem) => Promise<void> | void;
  onQueueTrackNext?: (track: TrackItem) => void;
  onDeleteTrack: (track: TrackItem) => void;
  onOpenMoveTrack: (track: TrackItem) => void;
  onOpenVersions: (track: TrackItem) => void;
  onOpenComments: (track: TrackItem) => void;
  onUploadNewVersionFile: (track: TrackItem, file: File) => Promise<void>;
  onUploadCoverFile: (track: TrackItem, file: File) => Promise<void>;
  onDropTrackOnFolder: (trackId: string, fromFolderId: string, targetFolderId: string) => void;
  onDropFilesOnFolder: (files: File[], targetFolderId: string) => void;
  onReorderTracks: (reorderedIds: string[]) => Promise<void>;
  onTriggerUpload: () => void;
}

type UnifiedEntry =
  | { kind: 'folder'; item: FolderItem }
  | { kind: 'track'; item: TrackItem };

export const FileExplorer: React.FC<FileExplorerProps> = ({
  folders,
  tracks,
  viewMode,
  sortField,
  sortDirection,
  selectedTrackId,
  commentCounts,
  coverUrls,
  onSortClick,
  onOpenFolder,
  onRenameFolder,
  onDeleteFolder,
  onRenameTrack,
  onUpdateTrackTitle,
  onDownloadTrack,
  onQueueTrackNext,
  onDeleteTrack,
  onOpenMoveTrack,
  onOpenVersions,
  onOpenComments,
  onUploadNewVersionFile,
  onUploadCoverFile,
  onDropTrackOnFolder,
  onDropFilesOnFolder,
  onReorderTracks,
  onTriggerUpload,
}) => {
  const { currentTrack, isPlaying, isLoading, playTrack, togglePlay, addToUpNext } =
    useAudioPlayer();

  const [editingTarget, setEditingTarget] = useState<{
    kind: 'folder' | 'track' | 'title';
    id: string;
  } | null>(null);
  const [draftName, setDraftName] = useState('');
  const [openMenu, setOpenMenu] = useState<{
    kind: 'folder' | 'track';
    id: string;
    anchorRect: DOMRect;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{
    top: number;
    left: number;
    maxHeight: number;
    ready: boolean;
  }>({ top: 0, left: 0, maxHeight: 480, ready: false });

  const [draggedTrackId, setDraggedTrackId] = useState<string | null>(null);
  const [dropOrderTargetId, setDropOrderTargetId] = useState<string | null>(null);
  const [folderDropId, setFolderDropId] = useState<string | null>(null);
  const [fileDropTrackId, setFileDropTrackId] = useState<string | null>(null);

  const versionInputRef = useRef<HTMLInputElement | null>(null);
  const versionUploadTargetRef = useRef<TrackItem | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const coverUploadTargetRef = useRef<TrackItem | null>(null);

  const toggleMenu = (kind: 'folder' | 'track', id: string, triggerEl: HTMLElement) => {
    setOpenMenu((prev) => {
      if (prev && prev.kind === kind && prev.id === id) return null;
      return { kind, id, anchorRect: triggerEl.getBoundingClientRect() };
    });
  };

  useLayoutEffect(() => {
    if (!openMenu) {
      setMenuPos((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }

    const rect = menuRef.current?.getBoundingClientRect();
    const menuWidth = rect?.width || (openMenu.kind === 'track' ? 236 : 180);
    const menuHeight = rect?.height || (openMenu.kind === 'track' ? 440 : 136);
    const viewportMargin = 12;
    const bottomSafeMargin = currentTrack ? 112 : 16;

    const spaceBelow = window.innerHeight - openMenu.anchorRect.bottom - bottomSafeMargin;
    const spaceAbove = openMenu.anchorRect.top - viewportMargin;

    let top =
      spaceBelow >= menuHeight || spaceBelow >= spaceAbove
        ? openMenu.anchorRect.bottom + 6
        : openMenu.anchorRect.top - menuHeight - 6;

    top = Math.max(
      viewportMargin,
      Math.min(top, Math.max(viewportMargin, window.innerHeight - menuHeight - viewportMargin))
    );

    const left = Math.max(
      viewportMargin,
      Math.min(
        openMenu.anchorRect.right - menuWidth,
        window.innerWidth - menuWidth - viewportMargin
      )
    );

    const maxHeight = Math.max(160, window.innerHeight - viewportMargin * 2);
    setMenuPos({ top, left, maxHeight, ready: true });
  }, [openMenu, currentTrack]);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      setOpenMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    const onScroll = (e: Event) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      setOpenMenu(null);
    };
    const onResize = () => setOpenMenu(null);

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [openMenu]);

  const entries = useMemo<UnifiedEntry[]>(() => {
    return [
      ...folders.map((item) => ({ kind: 'folder' as const, item })),
      ...tracks.map((item) => ({ kind: 'track' as const, item })),
    ];
  }, [folders, tracks]);

  const handlePlayTrack = (track: TrackItem) => {
    if (currentTrack?.id === track.id) {
      void togglePlay();
    } else {
      void playTrack(track, tracks, null);
    }
  };

  const startRenameFolder = (folder: FolderItem) => {
    setOpenMenu(null);
    setEditingTarget({ kind: 'folder', id: folder.id });
    setDraftName(folder.name);
  };

  const startRenameTrack = (track: TrackItem) => {
    setOpenMenu(null);
    setEditingTarget({ kind: 'track', id: track.id });
    setDraftName(stripAudioExtension(track.name));
  };

  const startEditTitle = (track: TrackItem) => {
    setOpenMenu(null);
    setEditingTarget({ kind: 'title', id: track.id });
    setDraftName(track.title?.trim() ?? '');
  };

  const commitRenameFolder = async (folder: FolderItem) => {
    const trimmed = draftName.trim();
    setEditingTarget(null);
    if (!trimmed || trimmed === folder.name) return;
    await onRenameFolder(folder.id, trimmed);
  };

  const commitRenameTrack = async (track: TrackItem) => {
    const finalName = preserveExtensionRename(track.name, draftName);
    setEditingTarget(null);
    if (!finalName || finalName === track.name) return;
    await onRenameTrack(track.id, finalName);
  };

  const commitEditTitle = async (track: TrackItem) => {
    const trimmed = draftName.trim();
    setEditingTarget(null);
    if (trimmed === (track.title?.trim() ?? '')) return;
    await onUpdateTrackTitle(track.id, trimmed);
  };

  const triggerQuickVersionUpload = (track: TrackItem) => {
    setOpenMenu(null);
    versionUploadTargetRef.current = track;
    versionInputRef.current?.click();
  };

  const triggerCoverUpload = (track: TrackItem) => {
    setOpenMenu(null);
    coverUploadTargetRef.current = track;
    coverInputRef.current?.click();
  };

  const handleDroppedFileOnTrack = (track: TrackItem, file: File) => {
    if (isImageFile(file)) {
      void onUploadCoverFile(track, file);
    } else if (isAudioFile(file.name, file.type)) {
      void onUploadNewVersionFile(track, file);
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return null;
    return sortDirection === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-blue-400" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-blue-400" />
    );
  };

  const renderArtworkButton = (track: TrackItem, sizeClass: string) => {
    const isActive = currentTrack?.id === track.id;
    const isActivePlaying = isActive && isPlaying;
    const isActiveLoading = isActive && isLoading;
    const coverUrl = coverUrls[track.id];

    return (
      <button
        type="button"
        onClick={() => handlePlayTrack(track)}
        aria-label={isActivePlaying ? `${track.name} pausieren` : `${track.name} abspielen`}
        className={`group/art relative flex ${sizeClass} shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border transition ${
          isActive
            ? 'border-blue-500/60 bg-blue-600/20 text-blue-300'
            : 'border-white/10 bg-white/[0.03] text-[#cbd2df] hover:border-blue-500/45 hover:bg-blue-600/15 hover:text-white'
        }`}
      >
        {coverUrl && (
          <img
            src={coverUrl}
            alt={`Cover für ${track.name}`}
            className="h-full w-full object-cover"
          />
        )}

        <div
          className={`flex items-center justify-center transition ${
            coverUrl
              ? `absolute inset-0 bg-black/55 ${
                  isActive ? 'opacity-100' : 'opacity-0 group-hover/art:opacity-100'
                }`
              : ''
          }`}
        >
          {isActiveLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
          ) : isActivePlaying ? (
            <div className="flex h-3.5 items-end gap-[3px]">
              <span className="animate-eq-1 h-full w-[3px] rounded-full bg-blue-400" />
              <span className="animate-eq-2 h-full w-[3px] rounded-full bg-blue-300" />
              <span className="animate-eq-3 h-full w-[3px] rounded-full bg-blue-400" />
            </div>
          ) : isActive ? (
            <Pause className="h-4 w-4 text-white" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 text-white" />
          )}
        </div>
      </button>
    );
  };

  const renderFolderMenu = (folder: FolderItem) => (
    <div
      ref={menuRef}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        top: menuPos.top,
        left: menuPos.left,
        maxHeight: menuPos.maxHeight,
        visibility: menuPos.ready ? 'visible' : 'hidden',
      }}
      className="studio-surface z-[9999] w-48 overflow-y-auto rounded-xl p-1.5 shadow-2xl"
    >
      <button
        type="button"
        onClick={() => {
          setOpenMenu(null);
          onOpenFolder(folder.id);
        }}
        className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#e5e9f2] hover:bg-white/[0.08]"
      >
        <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
        Öffnen
      </button>
      <button
        type="button"
        onClick={() => startRenameFolder(folder)}
        className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#e5e9f2] hover:bg-white/[0.08]"
      >
        <Pencil className="h-3.5 w-3.5 text-[#98a1b3]" />
        Umbenennen
      </button>
      <div className="my-1 border-t border-white/8" />
      <button
        type="button"
        onClick={() => {
          setOpenMenu(null);
          onDeleteFolder(folder);
        }}
        className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-rose-300 hover:bg-rose-500/15"
      >
        <Trash2 className="h-3.5 w-3.5" />
        Löschen
      </button>
    </div>
  );

  const renderTrackMenu = (track: TrackItem) => {
    const isCurrentPlaying = currentTrack?.id === track.id && isPlaying;
    const count = commentCounts[track.id] ?? 0;

    return (
      <div
        ref={menuRef}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          top: menuPos.top,
          left: menuPos.left,
          maxHeight: menuPos.maxHeight,
          visibility: menuPos.ready ? 'visible' : 'hidden',
        }}
        className="studio-surface z-[9999] w-60 overflow-y-auto rounded-xl p-1.5 shadow-2xl"
      >
        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            handlePlayTrack(track);
          }}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#e5e9f2] hover:bg-white/[0.08]"
        >
          {isCurrentPlaying ? (
            <Pause className="h-3.5 w-3.5 text-blue-400" />
          ) : (
            <Play className="h-3.5 w-3.5 text-blue-400" />
          )}
          {isCurrentPlaying ? 'Pausieren' : 'Abspielen'}
        </button>

        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            addToUpNext(track);
            onQueueTrackNext?.(track);
          }}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#e5e9f2] hover:bg-white/[0.08]"
        >
          <ListPlus className="h-3.5 w-3.5 text-blue-400" />
          Als Nächstes abspielen
        </button>

        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            onOpenComments(track);
          }}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#e5e9f2] hover:bg-white/[0.08]"
        >
          <MessageSquare className="h-3.5 w-3.5 text-blue-400" />
          Kommentare ({count})
        </button>

        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            onOpenVersions(track);
          }}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#e5e9f2] hover:bg-white/[0.08]"
        >
          <GitBranch className="h-3.5 w-3.5 text-blue-400" />
          Versionen verwalten (v{track.versionCount})
        </button>

        <button
          type="button"
          onClick={() => triggerQuickVersionUpload(track)}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#e5e9f2] hover:bg-white/[0.08]"
        >
          <Plus className="h-3.5 w-3.5 text-[#98a1b3]" />
          Neue Version hochladen
        </button>

        <div className="my-1 border-t border-white/8" />

        <button
          type="button"
          onClick={() => triggerCoverUpload(track)}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#e5e9f2] hover:bg-white/[0.08]"
        >
          <ImagePlus className="h-3.5 w-3.5 text-[#98a1b3]" />
          Cover-Bild hochladen
        </button>

        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            onOpenComments(track);
          }}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#e5e9f2] hover:bg-white/[0.08]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#98a1b3]" />
          Key &amp; BPM bearbeiten
        </button>

        <div className="my-1 border-t border-white/8" />

        <button
          type="button"
          onClick={() => startEditTitle(track)}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#e5e9f2] hover:bg-white/[0.08]"
        >
          <Type className="h-3.5 w-3.5 text-[#98a1b3]" />
          Titel bearbeiten
        </button>

        <button
          type="button"
          onClick={() => startRenameTrack(track)}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#e5e9f2] hover:bg-white/[0.08]"
        >
          <Pencil className="h-3.5 w-3.5 text-[#98a1b3]" />
          Dateiname umbenennen
        </button>

        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            void onDownloadTrack(track);
          }}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#e5e9f2] hover:bg-white/[0.08]"
        >
          <Download className="h-3.5 w-3.5 text-[#98a1b3]" />
          Herunterladen
        </button>

        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            onOpenMoveTrack(track);
          }}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#e5e9f2] hover:bg-white/[0.08]"
        >
          <FolderInput className="h-3.5 w-3.5 text-[#98a1b3]" />
          In Ordner verschieben
        </button>
        <div className="my-1 border-t border-white/8" />
        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            onDeleteTrack(track);
          }}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-rose-300 hover:bg-rose-500/15"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Löschen
        </button>
      </div>
    );
  };

  const activeMenuFolder =
    openMenu?.kind === 'folder' ? folders.find((f) => f.id === openMenu.id) ?? null : null;
  const activeMenuTrack =
    openMenu?.kind === 'track' ? tracks.find((t) => t.id === openMenu.id) ?? null : null;

  if (entries.length === 0) {
    return (
      <div className="studio-panel flex flex-col items-center justify-center rounded-2xl border-dashed border-white/15 px-6 py-16 text-center">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-[#98a1b3]">
          <Music2 className="h-6 w-6" />
        </div>
        <h3 className="text-base font-semibold text-[#f5f7fa]">Dieser Ordner ist leer</h3>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#98a1b3]">
          Erstelle einen Unterordner oder ziehe WAV-, MP3-, FLAC- oder M4A-Dateien direkt hier ins
          Fenster.
        </p>
        <button
          type="button"
          onClick={onTriggerUpload}
          className="primary-button mt-5 flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
        >
          <Upload className="h-4 w-4" />
          Musikdateien hochladen
        </button>
      </div>
    );
  }

  const listGridCols =
    'grid-cols-[38px_1fr_44px] md:grid-cols-[24px_38px_minmax(130px,1fr)_96px_100px_44px] lg:grid-cols-[24px_38px_minmax(150px,1fr)_100px_64px_76px_104px_44px] xl:grid-cols-[24px_38px_minmax(160px,1fr)_100px_58px_58px_60px_76px_104px_44px]';

  return (
    <section aria-label="Dateien und Ordner" className="space-y-3">
      <input
        ref={versionInputRef}
        type="file"
        accept="audio/*,.wav,.mp3,.flac,.m4a,.aac,.ogg,.aiff,.aif"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const target = versionUploadTargetRef.current;
          e.target.value = '';
          if (file && target) void onUploadNewVersionFile(target, file);
        }}
      />
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const target = coverUploadTargetRef.current;
          e.target.value = '';
          if (file && target) void onUploadCoverFile(target, file);
        }}
      />

      {viewMode === 'list' ? (
        /* ============================ UNIFIED LIST VIEW ============================ */
        <div className="studio-panel rounded-2xl">
          {/* Clickable Sortable Table Header */}
          <div
            className={`hidden items-center gap-3 rounded-t-2xl border-b border-white/8 bg-white/[0.02] px-4 py-2.5 text-[11px] font-semibold tracking-wider text-[#6e778a] uppercase md:grid ${listGridCols}`}
          >
            <span />
            <span />
            <button
              type="button"
              onClick={() => onSortClick('name')}
              className={`flex cursor-pointer items-center gap-1 text-left transition hover:text-[#f5f7fa] ${
                sortField === 'name' ? 'text-[#f5f7fa]' : ''
              }`}
            >
              <span>Name</span>
              {renderSortIcon('name')}
            </button>
            <button
              type="button"
              onClick={() => onSortClick('versions')}
              className={`flex cursor-pointer items-center gap-1 text-left transition hover:text-[#f5f7fa] ${
                sortField === 'versions' ? 'text-[#f5f7fa]' : ''
              }`}
            >
              <span>Version</span>
              {renderSortIcon('versions')}
            </button>
            <button
              type="button"
              onClick={() => onSortClick('key')}
              className={`hidden cursor-pointer items-center gap-1 text-left transition hover:text-[#f5f7fa] xl:flex ${
                sortField === 'key' ? 'text-[#f5f7fa]' : ''
              }`}
            >
              <span>Key</span>
              {renderSortIcon('key')}
            </button>
            <button
              type="button"
              onClick={() => onSortClick('bpm')}
              className={`hidden cursor-pointer items-center gap-1 text-left transition hover:text-[#f5f7fa] xl:flex ${
                sortField === 'bpm' ? 'text-[#f5f7fa]' : ''
              }`}
            >
              <span>BPM</span>
              {renderSortIcon('bpm')}
            </button>
            <button
              type="button"
              onClick={() => onSortClick('type')}
              className={`hidden cursor-pointer items-center gap-1 text-left transition hover:text-[#f5f7fa] lg:flex ${
                sortField === 'type' ? 'text-[#f5f7fa]' : ''
              }`}
            >
              <span>Typ</span>
              {renderSortIcon('type')}
            </button>
            <button
              type="button"
              onClick={() => onSortClick('size')}
              className={`hidden cursor-pointer items-center gap-1 text-left transition hover:text-[#f5f7fa] lg:flex ${
                sortField === 'size' ? 'text-[#f5f7fa]' : ''
              }`}
            >
              <span>Größe</span>
              {renderSortIcon('size')}
            </button>
            <button
              type="button"
              onClick={() => onSortClick('modified')}
              className={`flex cursor-pointer items-center gap-1 text-left transition hover:text-[#f5f7fa] ${
                sortField === 'modified' ? 'text-[#f5f7fa]' : ''
              }`}
            >
              <span>Geändert</span>
              {renderSortIcon('modified')}
            </button>
            <span className="text-right" />
          </div>

          <div className="divide-y divide-white/[0.05]">
            {entries.map((entry) => {
              if (entry.kind === 'folder') {
                const folder = entry.item;
                const isEditing =
                  editingTarget?.kind === 'folder' && editingTarget.id === folder.id;
                const isDropTarget = folderDropId === folder.id;

                return (
                  <div
                    key={folder.id}
                    onClick={() => !isEditing && onOpenFolder(folder.id)}
                    onDragOver={(e) => {
                      const hasTrack = e.dataTransfer.types.includes('application/x-tunebox-track');
                      const hasFiles = e.dataTransfer.types.includes('Files');
                      if (!hasTrack && !hasFiles) return;
                      e.preventDefault();
                      e.stopPropagation();
                      e.dataTransfer.dropEffect = hasTrack ? 'move' : 'copy';
                      setFolderDropId(folder.id);
                    }}
                    onDragLeave={() => setFolderDropId((p) => (p === folder.id ? null : p))}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setFolderDropId(null);
                      const rawTrack = e.dataTransfer.getData('application/x-tunebox-track');
                      if (rawTrack) {
                        try {
                          const parsed = JSON.parse(rawTrack) as { id: string; parentId: string };
                          if (parsed.id && parsed.parentId !== folder.id) {
                            onDropTrackOnFolder(parsed.id, parsed.parentId, folder.id);
                          }
                        } catch {
                          // ignore
                        }
                        return;
                      }
                      if (e.dataTransfer.files?.length) {
                        onDropFilesOnFolder(Array.from(e.dataTransfer.files), folder.id);
                      }
                    }}
                    className={`group relative grid cursor-pointer items-center gap-3 px-3 py-2.5 transition md:px-4 ${listGridCols} ${
                      isDropTarget
                        ? 'bg-amber-500/15 ring-1 ring-inset ring-amber-400/70'
                        : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="hidden md:block" />

                    <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-500/25 bg-amber-500/10 text-amber-400">
                      <Folder className="h-4 w-4" />
                    </div>

                    <div className="min-w-0">
                      {isEditing ? (
                        <div
                          className="flex items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="text"
                            autoFocus
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void commitRenameFolder(folder);
                              if (e.key === 'Escape') setEditingTarget(null);
                            }}
                            className="w-full max-w-xs rounded-lg border border-blue-500/60 bg-[#0a0b0e] px-2.5 py-1 text-sm font-medium text-[#f5f7fa] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void commitRenameFolder(folder)}
                            className="cursor-pointer rounded-lg bg-blue-600 p-1.5 text-white hover:bg-blue-500"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTarget(null)}
                            className="cursor-pointer rounded-lg bg-white/10 p-1.5 text-[#98a1b3] hover:text-white"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="truncate text-sm font-medium text-[#f5f7fa]">
                            {folder.name}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#6e778a] md:hidden">
                            Ordner · {formatRelativeDate(folder.modifiedTime)}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="hidden text-xs text-[#6e778a] md:block">—</div>
                    <div className="hidden text-xs text-[#6e778a] xl:block">—</div>
                    <div className="hidden text-xs text-[#6e778a] xl:block">—</div>
                    <div className="hidden text-xs text-[#98a1b3] lg:block">Ordner</div>
                    <div className="hidden font-mono text-xs text-[#6e778a] lg:block">—</div>
                    <div className="hidden text-xs text-[#98a1b3] md:block">
                      {formatRelativeDate(folder.modifiedTime)}
                    </div>

                    <div
                      className="relative flex justify-end"
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleMenu('folder', folder.id, e.currentTarget);
                        }}
                        aria-label={`Aktionen für ${folder.name}`}
                        className="cursor-pointer rounded-lg p-1.5 text-[#98a1b3] transition hover:bg-white/10 hover:text-white"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              }

              /* Track Row */
              const track = entry.item;
              const isActive = currentTrack?.id === track.id;
              const isEditingName =
                editingTarget?.kind === 'track' && editingTarget.id === track.id;
              const isEditingTitle =
                editingTarget?.kind === 'title' && editingTarget.id === track.id;
              const isEditing = isEditingName || isEditingTitle;
              const isInspectorTarget = selectedTrackId === track.id;
              const isFileDrop = fileDropTrackId === track.id;
              const isOrderDrop = dropOrderTargetId === track.id && draggedTrackId !== track.id;
              const formatBadge = getAudioFormatBadge(track.name, track.mimeType);
              const commentCount = commentCounts[track.id] ?? 0;

              return (
                <div
                  key={track.id}
                  draggable={!isEditing}
                  onDragStart={(e) => {
                    setDraggedTrackId(track.id);
                    e.dataTransfer.setData(
                      'application/x-tunebox-track',
                      JSON.stringify({ id: track.id, parentId: track.parentId })
                    );
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragEnd={() => {
                    setDraggedTrackId(null);
                    setDropOrderTargetId(null);
                  }}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes('Files')) {
                      e.preventDefault();
                      e.stopPropagation();
                      e.dataTransfer.dropEffect = 'copy';
                      setFileDropTrackId(track.id);
                      return;
                    }
                    if (
                      e.dataTransfer.types.includes('application/x-tunebox-track') &&
                      draggedTrackId &&
                      draggedTrackId !== track.id
                    ) {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      setDropOrderTargetId(track.id);
                    }
                  }}
                  onDragLeave={() => {
                    setFileDropTrackId((p) => (p === track.id ? null : p));
                    setDropOrderTargetId((p) => (p === track.id ? null : p));
                  }}
                  onDrop={(e) => {
                    if (e.dataTransfer.files?.length) {
                      e.preventDefault();
                      e.stopPropagation();
                      setFileDropTrackId(null);
                      const file = e.dataTransfer.files[0];
                      if (file) handleDroppedFileOnTrack(track, file);
                      return;
                    }
                    const raw = e.dataTransfer.getData('application/x-tunebox-track');
                    if (raw && draggedTrackId && draggedTrackId !== track.id) {
                      e.preventDefault();
                      e.stopPropagation();
                      setDropOrderTargetId(null);
                      const ids = tracks.map((t) => t.id);
                      const fromIdx = ids.indexOf(draggedTrackId);
                      const toIdx = ids.indexOf(track.id);
                      if (fromIdx !== -1 && toIdx !== -1) {
                        const next = [...ids];
                        const [moved] = next.splice(fromIdx, 1);
                        next.splice(toIdx, 0, moved);
                        void onReorderTracks(next);
                      }
                    }
                  }}
                  className={`group relative grid items-center gap-3 px-3 py-2.5 transition md:px-4 ${listGridCols} ${
                    isFileDrop
                      ? 'bg-blue-600/20 ring-1 ring-inset ring-blue-400'
                      : isActive || isInspectorTarget
                        ? 'bg-blue-500/[0.09]'
                        : 'hover:bg-white/[0.04]'
                  } ${isOrderDrop ? 'border-t-2 border-t-blue-500' : ''}`}
                >
                  {/* Drag Handle */}
                  <div
                    title="Ziehen zum Verschieben oder Sortieren"
                    className="hidden cursor-grab items-center justify-center text-[#555e70] opacity-0 transition group-hover:opacity-100 hover:text-[#98a1b3] active:cursor-grabbing md:flex"
                  >
                    <GripVertical className="h-4 w-4" />
                  </div>

                  {/* Artwork Square / Play */}
                  {renderArtworkButton(track, 'h-9 w-9')}

                  {/* Title */}
                  <div className="min-w-0">
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          autoFocus
                          value={draftName}
                          placeholder={
                            isEditingTitle
                              ? 'Song-Titel (leer = Dateiname)'
                              : 'Dateiname...'
                          }
                          onChange={(e) => setDraftName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              void (isEditingTitle
                                ? commitEditTitle(track)
                                : commitRenameTrack(track));
                            }
                            if (e.key === 'Escape') setEditingTarget(null);
                          }}
                          className="w-full max-w-xs rounded-lg border border-blue-500/60 bg-[#0a0b0e] px-2.5 py-1 text-sm font-medium text-[#f5f7fa] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void (isEditingTitle
                              ? commitEditTitle(track)
                              : commitRenameTrack(track))
                          }
                          className="cursor-pointer rounded-lg bg-blue-600 p-1.5 text-white hover:bg-blue-500"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTarget(null)}
                          className="cursor-pointer rounded-lg bg-white/10 p-1.5 text-[#98a1b3] hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handlePlayTrack(track)}
                          title={track.name}
                          className={`block w-full cursor-pointer truncate text-left text-sm font-semibold transition ${
                            isActive ? 'text-blue-300' : 'text-[#f5f7fa] hover:text-white'
                          }`}
                        >
                          {getTrackDisplayTitle(track)}
                        </button>
                        {hasCustomTitle(track) && (
                          <div
                            title={track.name}
                            className="truncate text-[11px] font-normal text-[#8b94a8]"
                          >
                            {track.name}
                          </div>
                        )}
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#6e778a] md:hidden">
                          <button
                            type="button"
                            onClick={() => onOpenVersions(track)}
                            className="font-mono text-blue-300"
                          >
                            v{track.versionCount}
                          </button>
                          {commentCount > 0 && (
                            <button
                              type="button"
                              onClick={() => onOpenComments(track)}
                              className="inline-flex items-center gap-0.5 font-mono text-[#98a1b3]"
                            >
                              <MessageSquare className="h-2.5 w-2.5" />
                              {commentCount}
                            </button>
                          )}
                          {(track.musicalKey || track.bpm) && (
                            <span className="font-mono">
                              {[track.musicalKey, track.bpm ? `${track.bpm}` : null]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                          <span>{formatBadge}</span>
                        </div>
                        {isFileDrop && (
                          <div className="mt-0.5 text-[11px] font-medium text-blue-300">
                            Ablegen als neue Version oder Cover-Bild
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Version & Comments */}
                  <div className="hidden items-center gap-1.5 md:flex">
                    <button
                      type="button"
                      onClick={() => onOpenVersions(track)}
                      title="Versionen verwalten"
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium transition ${
                        track.versionCount > 1
                          ? 'border-blue-500/35 bg-blue-500/12 text-blue-300 hover:bg-blue-500/22'
                          : 'border-white/10 bg-white/[0.03] text-[#98a1b3] hover:border-white/25 hover:text-white'
                      }`}
                    >
                      v{track.versionCount}
                    </button>

                    {commentCount > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenComments(track)}
                        title="Kommentare öffnen"
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] text-[#98a1b3] transition hover:border-blue-500/40 hover:text-white"
                      >
                        <MessageSquare className="h-2.5 w-2.5 text-blue-400" />
                        {commentCount}
                      </button>
                    )}
                  </div>

                  {/* Key */}
                  <div className="hidden font-mono text-xs text-[#98a1b3] xl:block">
                    {track.musicalKey || <span className="text-[#555e70]">—</span>}
                  </div>

                  {/* BPM */}
                  <div className="hidden font-mono text-xs text-[#98a1b3] xl:block">
                    {track.bpm ? track.bpm : <span className="text-[#555e70]">—</span>}
                  </div>

                  {/* Type */}
                  <div className="hidden font-mono text-xs text-[#98a1b3] lg:block">
                    {formatBadge}
                  </div>

                  {/* Size */}
                  <div className="hidden font-mono text-xs text-[#98a1b3] lg:block">
                    {formatBytes(track.size)}
                  </div>

                  {/* Modified Date */}
                  <div className="hidden text-xs text-[#98a1b3] md:block">
                    {formatRelativeDate(track.modifiedTime)}
                  </div>

                  {/* Context Menu Trigger */}
                  <div
                    className="relative flex justify-end"
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleMenu('track', track.id, e.currentTarget);
                      }}
                      aria-label={`Aktionen für ${track.name}`}
                      className="cursor-pointer rounded-lg p-1.5 text-[#98a1b3] transition hover:bg-white/10 hover:text-white"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* ============================ UNIFIED GRID VIEW ============================ */
        <>
          <div className="flex flex-wrap items-center gap-1.5 px-1 text-xs">
            <span className="mr-1 text-[11px] font-medium text-[#6e778a]">Sortierung:</span>
            {(
              [
                ['name', 'Name'],
                ['versions', 'Version'],
                ['key', 'Key'],
                ['bpm', 'BPM'],
                ['type', 'Typ'],
                ['size', 'Größe'],
                ['modified', 'Geändert'],
              ] as Array<[SortField, string]>
            ).map(([field, label]) => {
              const active = sortField === field;
              return (
                <button
                  key={field}
                  type="button"
                  onClick={() => onSortClick(field)}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                    active
                      ? 'border-blue-500/40 bg-blue-500/15 text-[#f5f7fa]'
                      : 'border-white/8 bg-white/[0.03] text-[#98a1b3] hover:border-white/16 hover:text-white'
                  }`}
                >
                  <span>{label}</span>
                  {renderSortIcon(field)}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {entries.map((entry) => {
              if (entry.kind === 'folder') {
                const folder = entry.item;
                const isEditing =
                  editingTarget?.kind === 'folder' && editingTarget.id === folder.id;
                const isDropTarget = folderDropId === folder.id;

                return (
                  <div
                    key={folder.id}
                    onClick={() => !isEditing && onOpenFolder(folder.id)}
                    onDragOver={(e) => {
                      const hasTrack = e.dataTransfer.types.includes('application/x-tunebox-track');
                      const hasFiles = e.dataTransfer.types.includes('Files');
                      if (!hasTrack && !hasFiles) return;
                      e.preventDefault();
                      e.stopPropagation();
                      e.dataTransfer.dropEffect = hasTrack ? 'move' : 'copy';
                      setFolderDropId(folder.id);
                    }}
                    onDragLeave={() => setFolderDropId((p) => (p === folder.id ? null : p))}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setFolderDropId(null);
                      const rawTrack = e.dataTransfer.getData('application/x-tunebox-track');
                      if (rawTrack) {
                        try {
                          const parsed = JSON.parse(rawTrack) as { id: string; parentId: string };
                          if (parsed.id && parsed.parentId !== folder.id) {
                            onDropTrackOnFolder(parsed.id, parsed.parentId, folder.id);
                          }
                        } catch {
                          // ignore
                        }
                        return;
                      }
                      if (e.dataTransfer.files?.length) {
                        onDropFilesOnFolder(Array.from(e.dataTransfer.files), folder.id);
                      }
                    }}
                    className={`studio-card group relative flex cursor-pointer items-center justify-between gap-3 rounded-xl p-3.5 ${
                      isDropTarget ? 'border-amber-400 bg-amber-500/15' : ''
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-500/25 bg-amber-500/10 text-amber-400">
                        <Folder className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        {isEditing ? (
                          <div
                            className="flex items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="text"
                              autoFocus
                              value={draftName}
                              onChange={(e) => setDraftName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void commitRenameFolder(folder);
                                if (e.key === 'Escape') setEditingTarget(null);
                              }}
                              className="w-28 rounded-md border border-blue-500/60 bg-[#0a0b0e] px-2 py-0.5 text-xs font-medium text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => void commitRenameFolder(folder)}
                              className="cursor-pointer rounded bg-blue-600 p-1 text-white"
                            >
                              <Check className="h-3 w-3" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="truncate text-sm font-medium text-[#f5f7fa]">
                              {folder.name}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#6e778a]">
                              Ordner · {formatRelativeDate(folder.modifiedTime)}
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    <div
                      className="relative shrink-0"
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleMenu('folder', folder.id, e.currentTarget);
                        }}
                        aria-label={`Aktionen für ${folder.name}`}
                        className="cursor-pointer rounded-lg p-1.5 text-[#98a1b3] hover:bg-white/10 hover:text-white"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              }

              /* Track Card */
              const track = entry.item;
              const isActive = currentTrack?.id === track.id;
              const isEditingName =
                editingTarget?.kind === 'track' && editingTarget.id === track.id;
              const isEditingTitle =
                editingTarget?.kind === 'title' && editingTarget.id === track.id;
              const isEditing = isEditingName || isEditingTitle;
              const isFileDrop = fileDropTrackId === track.id;
              const formatBadge = getAudioFormatBadge(track.name, track.mimeType);
              const commentCount = commentCounts[track.id] ?? 0;

              return (
                <div
                  key={track.id}
                  draggable={!isEditing}
                  onDragStart={(e) => {
                    setDraggedTrackId(track.id);
                    e.dataTransfer.setData(
                      'application/x-tunebox-track',
                      JSON.stringify({ id: track.id, parentId: track.parentId })
                    );
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragEnd={() => setDraggedTrackId(null)}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes('Files')) {
                      e.preventDefault();
                      e.stopPropagation();
                      e.dataTransfer.dropEffect = 'copy';
                      setFileDropTrackId(track.id);
                    }
                  }}
                  onDragLeave={() => setFileDropTrackId((p) => (p === track.id ? null : p))}
                  onDrop={(e) => {
                    if (e.dataTransfer.files?.length) {
                      e.preventDefault();
                      e.stopPropagation();
                      setFileDropTrackId(null);
                      const file = e.dataTransfer.files[0];
                      if (file) handleDroppedFileOnTrack(track, file);
                    }
                  }}
                  className={`studio-card group relative flex items-center justify-between gap-3 rounded-xl p-3.5 ${
                    isFileDrop
                      ? 'border-blue-400 bg-blue-600/20'
                      : isActive
                        ? 'border-blue-500/45 bg-blue-500/[0.08]'
                        : ''
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {renderArtworkButton(track, 'h-10 w-10')}

                    <div className="min-w-0">
                      {isEditing ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={draftName}
                            placeholder={
                              isEditingTitle
                                ? 'Song-Titel...'
                                : 'Dateiname...'
                            }
                            onChange={(e) => setDraftName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                void (isEditingTitle
                                  ? commitEditTitle(track)
                                  : commitRenameTrack(track));
                              }
                              if (e.key === 'Escape') setEditingTarget(null);
                            }}
                            className="w-28 rounded-md border border-blue-500/60 bg-[#0a0b0e] px-2 py-0.5 text-xs font-medium text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              void (isEditingTitle
                                ? commitEditTitle(track)
                                : commitRenameTrack(track))
                            }
                            className="cursor-pointer rounded bg-blue-600 p-1 text-white"
                          >
                            <Check className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handlePlayTrack(track)}
                            title={track.name}
                            className={`block w-full cursor-pointer truncate text-left text-sm font-semibold ${
                              isActive ? 'text-blue-300' : 'text-[#f5f7fa] hover:text-white'
                            }`}
                          >
                            {getTrackDisplayTitle(track)}
                          </button>
                          {hasCustomTitle(track) && (
                            <div
                              title={track.name}
                              className="truncate text-[11px] font-normal text-[#8b94a8]"
                            >
                              {track.name}
                            </div>
                          )}
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#98a1b3]">
                            <button
                              type="button"
                              onClick={() => onOpenVersions(track)}
                              className="cursor-pointer rounded bg-white/[0.06] px-1.5 py-0.2 font-mono text-[10px] text-blue-300 hover:bg-blue-500/20"
                            >
                              v{track.versionCount}
                            </button>
                            {commentCount > 0 && (
                              <button
                                type="button"
                                onClick={() => onOpenComments(track)}
                                className="inline-flex cursor-pointer items-center gap-0.5 rounded bg-white/[0.06] px-1.5 py-0.2 font-mono text-[10px] text-[#cbd2df] hover:bg-blue-500/20"
                              >
                                <MessageSquare className="h-2.5 w-2.5 text-blue-400" />
                                {commentCount}
                              </button>
                            )}
                            {(track.musicalKey || track.bpm) && (
                              <span className="font-mono text-[10px] text-[#98a1b3]">
                                {[track.musicalKey, track.bpm ? `${track.bpm}` : null]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            )}
                            <span className="font-mono text-[10px] text-[#6e778a]">
                              {formatBadge}
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <div
                    className="relative shrink-0"
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleMenu('track', track.id, e.currentTarget);
                      }}
                      aria-label={`Aktionen für ${track.name}`}
                      className="cursor-pointer rounded-lg p-1.5 text-[#98a1b3] hover:bg-white/10 hover:text-white"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {typeof document !== 'undefined' &&
        (activeMenuFolder || activeMenuTrack) &&
        createPortal(
          activeMenuFolder ? renderFolderMenu(activeMenuFolder) : renderTrackMenu(activeMenuTrack!),
          document.body
        )}
    </section>
  );
};
