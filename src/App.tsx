import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { FileExplorer } from './components/FileExplorer';
import type { InspectorTab } from './components/InspectorTrackHeader';
import {
  CreateFolderModal,
  DeleteConfirmModal,
  MoveTrackModal,
  SettingsModal,
} from './components/Modals';
import { PlayerDock } from './components/PlayerDock';
import { Sidebar } from './components/Sidebar';
import { SparkleWaveBackground } from './components/SparkleWaveBackground';
import { TopBar } from './components/TopBar';
import { TrackCommentsDrawer } from './components/TrackCommentsDrawer';
import { UploadToastStack } from './components/UploadToastStack';
import { VersionsDrawer } from './components/VersionsDrawer';
import { AudioPlayerProvider, useAudioPlayer } from './context/AudioPlayerContext';
import {
  clearSavedSession,
  fetchServerSession,
  getSavedGoogleClientId,
  GoogleDriveBackend,
  loadSavedSession,
  logoutServerSession,
  refreshServerSession,
  requestGoogleAccessToken,
  revokeGoogleToken,
  saveDemoSession,
  saveGoogleClientId,
  saveGoogleSession,
  startServerGoogleLogin,
} from './services/googleDrive';
import { LocalDemoBackend } from './services/localDemoDrive';
import type {
  BackendMode,
  CreateCommentInput,
  DriveBackend,
  DriveUser,
  FolderItem,
  SortDirection,
  SortField,
  StorageQuota,
  TrackComment,
  TrackItem,
  TrackVersion,
  UploadTask,
  ViewMode,
} from './types/tunebox';
import { getAudioFormatBadge, getTrackDisplayTitle, isAudioFile } from './utils/format';

const VIEW_MODE_STORAGE_KEY = 'tunebox_view_mode';
const SIDEBAR_DOCKED_STORAGE_KEY = 'tunebox_sidebar_docked';
const LAST_FOLDER_STORAGE_KEY = 'tunebox_last_folder_v1';

function getSavedLastFolder(mode: BackendMode): string | null {
  try {
    const raw = localStorage.getItem(LAST_FOLDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { mode?: string; folderId?: string };
    if (parsed.mode === mode && typeof parsed.folderId === 'string' && parsed.folderId) {
      return parsed.folderId;
    }
    return null;
  } catch {
    return null;
  }
}

function saveLastFolder(mode: BackendMode, folderId: string): void {
  try {
    localStorage.setItem(LAST_FOLDER_STORAGE_KEY, JSON.stringify({ mode, folderId }));
  } catch {
    // ignore storage errors
  }
}

function clearLastFolder(): void {
  try {
    localStorage.removeItem(LAST_FOLDER_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function getSavedViewMode(): ViewMode {
  try {
    const saved = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    return saved === 'grid' ? 'grid' : 'list';
  } catch {
    return 'list';
  }
}

function getSavedSidebarDocked(): boolean {
  try {
    const saved = localStorage.getItem(SIDEBAR_DOCKED_STORAGE_KEY);
    return saved !== 'false';
  } catch {
    return true;
  }
}

const TuneboxWorkspace: React.FC<{
  backend: DriveBackend | null;
  bffAvailable: boolean;
  bffConfigured: boolean;
  clientId: string;
  isConnecting: boolean;
  isRestoringSession: boolean;
  authError: string | null;
  onClearAuthError: () => void;
  onSaveClientId: (id: string) => void;
  onConnectGoogleDrive: (overrideId?: string) => void;
  onStartDemoMode: () => void;
  onDisconnect: () => void;
}> = ({
  backend,
  bffAvailable,
  bffConfigured,
  clientId,
  isConnecting,
  isRestoringSession,
  authError,
  onClearAuthError,
  onSaveClientId,
  onConnectGoogleDrive,
  onStartDemoMode,
  onDisconnect,
}) => {
  const { getAudioEnergy, currentTrack, updateCurrentTrackMeta, stopAndClear } = useAudioPlayer();

  const [rootFolderId, setRootFolderId] = useState<string>('');
  const [currentFolderId, setCurrentFolderId] = useState<string>('');
  const [allFolders, setAllFolders] = useState<FolderItem[]>([]);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [tracks, setTracks] = useState<TrackItem[]>([]);
  const [user, setUser] = useState<DriveUser | null>(null);
  const [quota, setQuota] = useState<StorageQuota | null>(null);
  const [loadingFolder, setLoadingFolder] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewModeState] = useState<ViewMode>(() => getSavedViewMode());
  const [sidebarDocked, setSidebarDocked] = useState<boolean>(() => getSavedSidebarDocked());
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Modals & Drawers
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [moveTargetTrack, setMoveTargetTrack] = useState<TrackItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'folder' | 'track';
    id: string;
    name: string;
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [inspectorTrack, setInspectorTrack] = useState<TrackItem | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('comments');
  const [commentsByTrackId, setCommentsByTrackId] = useState<Record<string, TrackComment[]>>({});
  const [loadingComments, setLoadingComments] = useState(false);
  const [coverUrlsByTrackId, setCoverUrlsByTrackId] = useState<Record<string, string>>({});
  const coverUrlsRef = useRef<Record<string, string>>({});
  coverUrlsRef.current = coverUrlsByTrackId;

  // Toasts & Drag Upload Overlay
  const [uploads, setUploads] = useState<UploadTask[]>([]);
  const [undoDelete, setUndoDelete] = useState<{ id: string; name: string } | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [infoToast, setInfoToast] = useState<string | null>(null);
  const [viewportFileDrag, setViewportFileDrag] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const viewportDragActiveRef = useRef(false);
  const undoTimerRef = useRef<number | null>(null);
  const infoTimerRef = useRef<number | null>(null);
  const uploadClearTimerRef = useRef<number | null>(null);
  const currentFolderIdRef = useRef<string>(currentFolderId);
  currentFolderIdRef.current = currentFolderId;
  const allFoldersRef = useRef<FolderItem[]>(allFolders);
  allFoldersRef.current = allFolders;

  const showInfoToast = useCallback((message: string) => {
    setInfoToast(message);
    if (infoTimerRef.current) window.clearTimeout(infoTimerRef.current);
    infoTimerRef.current = window.setTimeout(() => {
      setInfoToast(null);
      infoTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (infoTimerRef.current) window.clearTimeout(infoTimerRef.current);
    };
  }, []);

  const handleViewModeChange = useCallback((mode: ViewMode) => {
    setViewModeState(mode);
    try {
      localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleToggleSidebarDocked = useCallback(() => {
    setSidebarDocked((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_DOCKED_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const handleSortClick = useCallback(
    (field: SortField) => {
      if (sortField === field) {
        setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortField(field);
        // Standard file-manager convention: Name/Type start A->Z (asc), Date/Size/Versions start newest/largest first (desc)
        const defaultDir: SortDirection =
          field === 'modified' || field === 'size' || field === 'versions' ? 'desc' : 'asc';
        setSortDirection(defaultDir);
      }
    },
    [sortField]
  );

  const refreshAccountAndTree = useCallback(async (activeBackend: DriveBackend) => {
    const [rootId, tree, account] = await Promise.all([
      activeBackend.getRootFolderId(),
      activeBackend.listAllFolders(),
      activeBackend.getAccountInfo(),
    ]);
    setRootFolderId(rootId);
    setAllFolders(tree);
    setUser(account.user);
    setQuota(account.quota);
    return { rootId, tree };
  }, []);

  const revokeAllCovers = useCallback(() => {
    for (const url of Object.values(coverUrlsRef.current)) {
      URL.revokeObjectURL(url);
    }
    setCoverUrlsByTrackId({});
  }, []);

  const loadFolder = useCallback(
    async (activeBackend: DriveBackend, folderId: string) => {
      setLoadingFolder(true);
      try {
        const contents = await activeBackend.listFolderContents(folderId);
        setFolders(contents.folders);
        setTracks(contents.tracks);

        // Background-load cover art & comment counts for tracks in this folder
        void Promise.all(
          contents.tracks.map(async (t) => {
            if (t.coverFileId) {
              try {
                const blob = await activeBackend.fetchCoverBlob(t.id, t.coverFileId);
                if (blob) {
                  const nextUrl = URL.createObjectURL(blob);
                  setCoverUrlsByTrackId((prev) => {
                    if (prev[t.id]) URL.revokeObjectURL(prev[t.id]);
                    return { ...prev, [t.id]: nextUrl };
                  });
                }
              } catch {
                // ignore cover fetch failure
              }
            }
            try {
              const cmts = await activeBackend.listComments(t.id);
              setCommentsByTrackId((prev) => ({ ...prev, [t.id]: cmts }));
            } catch {
              // ignore comment count fetch failure
            }
          })
        );
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : 'Ordnerinhalt konnte nicht geladen werden.'
        );
      } finally {
        setLoadingFolder(false);
      }
    },
    []
  );

  // Initialize whenever backend changes
  useEffect(() => {
    if (!backend) {
      setRootFolderId('');
      setCurrentFolderId('');
      setAllFolders([]);
      setFolders([]);
      setTracks([]);
      setUser(null);
      setQuota(null);
      setInspectorTrack(null);
      setCommentsByTrackId({});
      revokeAllCovers();
      stopAndClear();
      return;
    }

    let cancelled = false;
    setErrorBanner(null);
    setLoadingFolder(true);
    refreshAccountAndTree(backend)
      .then(({ rootId, tree }) => {
        if (cancelled) return;
        const savedId = getSavedLastFolder(backend.mode);
        const initialFolderId =
          savedId && (savedId === rootId || tree.some((f) => f.id === savedId))
            ? savedId
            : rootId;
        setCurrentFolderId(initialFolderId);
        saveLastFolder(backend.mode, initialFolderId);
        return loadFolder(backend, initialFolderId);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorBanner(
            err instanceof Error ? err.message : 'Verbindung konnte nicht initialisiert werden.'
          );
          setLoadingFolder(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [backend, loadFolder, refreshAccountAndTree, revokeAllCovers, stopAndClear]);

  useEffect(() => {
    return () => revokeAllCovers();
  }, [revokeAllCovers]);

  // Ensure cover artwork loads for cross-folder queued tracks
  useEffect(() => {
    if (!backend || !currentTrack?.coverFileId) return;
    const trackId = currentTrack.id;
    const coverId = currentTrack.coverFileId;
    if (coverUrlsRef.current[trackId]) return;

    let cancelled = false;
    void backend
      .fetchCoverBlob(trackId, coverId)
      .then((blob) => {
        if (cancelled || !blob) return;
        const url = URL.createObjectURL(blob);
        setCoverUrlsByTrackId((prev) => {
          if (prev[trackId]) {
            URL.revokeObjectURL(url);
            return prev;
          }
          return { ...prev, [trackId]: url };
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [backend, currentTrack]);

  const loadCommentsForTrack = useCallback(
    async (trackId: string) => {
      if (!backend) return;
      setLoadingComments(true);
      try {
        const list = await backend.listComments(trackId);
        setCommentsByTrackId((prev) => ({ ...prev, [trackId]: list }));
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : 'Kommentare konnten nicht geladen werden.'
        );
      } finally {
        setLoadingComments(false);
      }
    },
    [backend]
  );

  const openInspector = useCallback(
    (track: TrackItem, tab: InspectorTab) => {
      setInspectorTrack(track);
      setInspectorTab(tab);
      void loadCommentsForTrack(track.id);
    },
    [loadCommentsForTrack]
  );

  useEffect(() => {
    if (backend && currentTrack && !commentsByTrackId[currentTrack.id]) {
      void loadCommentsForTrack(currentTrack.id);
    }
  }, [backend, commentsByTrackId, currentTrack, loadCommentsForTrack]);

  const navigateToFolder = useCallback(
    (folderId: string) => {
      if (!backend || !folderId) return;
      setCurrentFolderId(folderId);
      saveLastFolder(backend.mode, folderId);
      setSearchQuery('');
      void loadFolder(backend, folderId);
    },
    [backend, loadFolder]
  );

  const breadcrumbs = useMemo(() => {
    if (!currentFolderId || currentFolderId === rootFolderId) return [];
    const byId = new Map(allFolders.map((f) => [f.id, f]));
    const trail: FolderItem[] = [];
    let cursor: string | null = currentFolderId;
    const guard = new Set<string>();
    while (cursor && cursor !== rootFolderId && !guard.has(cursor)) {
      guard.add(cursor);
      const item = byId.get(cursor);
      if (!item) break;
      trail.unshift(item);
      cursor = item.parentId;
    }
    return trail;
  }, [allFolders, currentFolderId, rootFolderId]);

  const currentFolderName =
    breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1].name : 'Tunebox';

  // Sorted & filtered folders (A-Z by default, reverses when sorting Name Z-A or Modified)
  const visibleFolders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q ? folders.filter((f) => f.name.toLowerCase().includes(q)) : [...folders];
    const dir = sortDirection === 'asc' ? 1 : -1;

    list.sort((a, b) => {
      if (sortField === 'modified') {
        return (
          (new Date(a.modifiedTime).getTime() - new Date(b.modifiedTime).getTime()) * dir
        );
      }
      if (sortField === 'name') {
        return (
          a.name.localeCompare(b.name, 'de', { sensitivity: 'base', numeric: true }) * dir
        );
      }
      return a.name.localeCompare(b.name, 'de', { sensitivity: 'base', numeric: true });
    });
    return list;
  }, [folders, searchQuery, sortDirection, sortField]);

  // Sorted & filtered tracks
  const visibleTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? tracks.filter(
          (t) =>
            t.name.toLowerCase().includes(q) ||
            (t.title?.toLowerCase().includes(q) ?? false)
        )
      : [...tracks];
    const dir = sortDirection === 'asc' ? 1 : -1;

    list.sort((a, b) => {
      switch (sortField) {
        case 'name':
          return (
            a.name.localeCompare(b.name, 'de', {
              sensitivity: 'base',
              numeric: true,
            }) * dir
          );
        case 'modified':
          return (
            (new Date(a.modifiedTime).getTime() - new Date(b.modifiedTime).getTime()) * dir
          );
        case 'size':
          return (a.size - b.size) * dir;
        case 'versions':
          return (a.versionCount - b.versionCount) * dir;
        case 'key':
          return (a.musicalKey || 'zzz').localeCompare(b.musicalKey || 'zzz', 'de') * dir;
        case 'bpm':
          return ((a.bpm ?? 0) - (b.bpm ?? 0)) * dir;
        case 'type':
          return (
            getAudioFormatBadge(a.name, a.mimeType).localeCompare(
              getAudioFormatBadge(b.name, b.mimeType)
            ) * dir
          );
        case 'manual':
        default:
          return (
            a.sortOrder - b.sortOrder ||
            a.name.localeCompare(b.name, 'de', { sensitivity: 'base', numeric: true })
          );
      }
    });
    return list;
  }, [searchQuery, sortDirection, sortField, tracks]);

  /* ------------------------------ CRUD Handlers ------------------------------ */

  const handleCreateFolder = async (name: string) => {
    if (!backend || !currentFolderId) return;
    const created = await backend.createFolder(name, currentFolderId);
    setFolders((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'de')));
    setAllFolders((prev) =>
      [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'de'))
    );
  };

  const handleRenameFolder = async (folderId: string, newName: string) => {
    if (!backend) return;
    await backend.renameItem(folderId, newName);
    setFolders((prev) =>
      prev.map((f) => (f.id === folderId ? { ...f, name: newName } : f))
    );
    setAllFolders((prev) =>
      prev.map((f) => (f.id === folderId ? { ...f, name: newName } : f))
    );
  };

  const handleRenameTrack = async (trackId: string, newName: string) => {
    if (!backend) return;
    await backend.renameItem(trackId, newName);
    setTracks((prev) => prev.map((t) => (t.id === trackId ? { ...t, name: newName } : t)));
    updateCurrentTrackMeta({ id: trackId, name: newName });
    if (inspectorTrack?.id === trackId) {
      setInspectorTrack((prev) => (prev ? { ...prev, name: newName } : null));
    }
  };

  const handleDownloadTrack = useCallback(
    async (track: TrackItem) => {
      if (!backend) return;
      showInfoToast(`Lade „${track.name}“ herunter…`);
      try {
        const blob = await backend.fetchAudioBlob(track.id);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = track.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : 'Download fehlgeschlagen.'
        );
      }
    },
    [backend, showInfoToast]
  );

  const handleUpdateTrackMeta = async (
    trackId: string,
    updates: { title?: string; musicalKey?: string; bpm?: number | null }
  ) => {
    if (!backend) return;
    await backend.updateTrackMeta(trackId, updates);
    setTracks((prev) => prev.map((t) => (t.id === trackId ? { ...t, ...updates } : t)));
    updateCurrentTrackMeta({ id: trackId, ...updates });
    if (inspectorTrack?.id === trackId) {
      setInspectorTrack((prev) => (prev ? { ...prev, ...updates } : null));
    }
  };

  const handleUploadCover = async (trackId: string, file: File) => {
    if (!backend) return;
    const coverFileId = await backend.uploadCoverImage(trackId, file);
    const blob = await backend.fetchCoverBlob(trackId, coverFileId);
    if (blob) {
      const nextUrl = URL.createObjectURL(blob);
      setCoverUrlsByTrackId((prev) => {
        if (prev[trackId]) URL.revokeObjectURL(prev[trackId]);
        return { ...prev, [trackId]: nextUrl };
      });
    }
    setTracks((prev) => prev.map((t) => (t.id === trackId ? { ...t, coverFileId } : t)));
    updateCurrentTrackMeta({ id: trackId, coverFileId });
    if (inspectorTrack?.id === trackId) {
      setInspectorTrack((prev) => (prev ? { ...prev, coverFileId } : null));
    }
  };

  const handleRemoveCover = async (track: TrackItem) => {
    if (!backend) return;
    await backend.removeCoverImage(track.id, track.coverFileId);
    setCoverUrlsByTrackId((prev) => {
      if (prev[track.id]) URL.revokeObjectURL(prev[track.id]);
      const next = { ...prev };
      delete next[track.id];
      return next;
    });
    setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, coverFileId: null } : t)));
    updateCurrentTrackMeta({ id: track.id, coverFileId: null });
    if (inspectorTrack?.id === track.id) {
      setInspectorTrack((prev) => (prev ? { ...prev, coverFileId: null } : null));
    }
  };

  const handleAddComment = async (trackId: string, input: CreateCommentInput) => {
    if (!backend) return;
    const created = await backend.addComment(trackId, input);
    setCommentsByTrackId((prev) => ({
      ...prev,
      [trackId]: [created, ...(prev[trackId] ?? [])],
    }));
  };

  const handleUpdateComment = async (
    trackId: string,
    commentId: string,
    input: CreateCommentInput
  ) => {
    if (!backend) return;
    const updated = await backend.updateComment(trackId, commentId, input);
    setCommentsByTrackId((prev) => ({
      ...prev,
      [trackId]: (prev[trackId] ?? []).map((c) => (c.id === commentId ? updated : c)),
    }));
  };

  const handleToggleCommentResolved = async (
    trackId: string,
    commentId: string,
    resolved: boolean
  ) => {
    if (!backend) return;
    await backend.setCommentResolved(trackId, commentId, resolved);
    setCommentsByTrackId((prev) => ({
      ...prev,
      [trackId]: (prev[trackId] ?? []).map((c) =>
        c.id === commentId ? { ...c, resolved } : c
      ),
    }));
  };

  const handleDeleteComment = async (trackId: string, commentId: string) => {
    if (!backend) return;
    await backend.deleteComment(trackId, commentId);
    setCommentsByTrackId((prev) => ({
      ...prev,
      [trackId]: (prev[trackId] ?? []).filter((c) => c.id !== commentId),
    }));
  };

  const handleMoveTrack = async (
    trackId: string,
    oldParentId: string,
    targetFolderId: string
  ) => {
    if (!backend || oldParentId === targetFolderId) return;
    await backend.moveItem(trackId, oldParentId, targetFolderId);
    if (currentFolderId === oldParentId) {
      setTracks((prev) => prev.filter((t) => t.id !== trackId));
    } else if (currentFolderId === targetFolderId) {
      await loadFolder(backend, currentFolderId);
    }
  };

  const handleConfirmDelete = async () => {
    if (!backend || !deleteTarget) return;
    const target = deleteTarget;
    await backend.trashItem(target.id);

    if (target.type === 'folder') {
      setFolders((prev) => prev.filter((f) => f.id !== target.id));
      setAllFolders((prev) => prev.filter((f) => f.id !== target.id));
    } else {
      setTracks((prev) => prev.filter((t) => t.id !== target.id));
      if (inspectorTrack?.id === target.id) setInspectorTrack(null);
    }

    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndoDelete({ id: target.id, name: target.name });
    undoTimerRef.current = window.setTimeout(() => setUndoDelete(null), 6000);
  };

  const handleUndoDelete = async () => {
    if (!backend || !undoDelete) return;
    const item = undoDelete;
    setUndoDelete(null);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    await backend.restoreItem(item.id);
    await refreshAccountAndTree(backend);
    if (currentFolderId) await loadFolder(backend, currentFolderId);
  };

  const handleReorderTracks = async (reorderedIds: string[]) => {
    if (!backend) return;
    setSortField('manual');
    const byId = new Map(tracks.map((t) => [t.id, t]));
    const updates: Array<{ id: string; sortOrder: number }> = [];
    const nextTracks: TrackItem[] = [];

    reorderedIds.forEach((id, idx) => {
      const t = byId.get(id);
      if (t) {
        nextTracks.push({ ...t, sortOrder: idx });
        updates.push({ id, sortOrder: idx });
      }
    });

    setTracks(nextTracks);
    await backend.updateTrackOrder(updates);
  };

  /* ------------------------------ Upload Handlers ------------------------------ */

  const getFolderNameById = useCallback(
    (folderId: string): string => {
      if (!folderId || folderId === rootFolderId) return 'Tunebox';
      return allFoldersRef.current.find((f) => f.id === folderId)?.name ?? 'Ordner';
    },
    [rootFolderId]
  );

  const updateUploadTask = useCallback((id: string, patch: Partial<UploadTask>) => {
    setUploads((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, []);

  useEffect(() => {
    if (uploadClearTimerRef.current) {
      window.clearTimeout(uploadClearTimerRef.current);
      uploadClearTimerRef.current = null;
    }
    if (uploads.length === 0) return;

    const hasActive = uploads.some((u) => u.status === 'queued' || u.status === 'uploading');
    const hasError = uploads.some((u) => u.status === 'error');
    if (!hasActive && !hasError) {
      uploadClearTimerRef.current = window.setTimeout(() => {
        setUploads([]);
      }, 6000);
    }

    return () => {
      if (uploadClearTimerRef.current) {
        window.clearTimeout(uploadClearTimerRef.current);
        uploadClearTimerRef.current = null;
      }
    };
  }, [uploads]);

  const uploadAudioFiles = useCallback(
    async (files: File[], targetFolderId: string) => {
      if (!backend || files.length === 0) return;

      const audioFiles = files.filter((f) => isAudioFile(f.name, f.type));
      if (audioFiles.length === 0) {
        setErrorBanner(
          'Keine unterstützte Audio-Datei erkannt (unterstützt: WAV, MP3, FLAC, M4A, AAC, OGG, AIFF).'
        );
        return;
      }

      const lockedFolderId = targetFolderId || currentFolderIdRef.current;
      const lockedFolderName = getFolderNameById(lockedFolderId);
      const batchId = `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const queuedEntries = audioFiles.map((file, idx) => ({
        file,
        task: {
          id: `up-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          batchId,
          fileName: file.name,
          progress: 0,
          status: 'queued' as const,
          targetType: 'new-track' as const,
          targetFolderId: lockedFolderId,
          targetFolderName: lockedFolderName,
        },
      }));

      setUploads((prev) => [...prev, ...queuedEntries.map((entry) => entry.task)]);

      for (const { file, task } of queuedEntries) {
        updateUploadTask(task.id, { status: 'uploading', progress: 5 });

        try {
          const uploaded = await backend.uploadTrack(file, lockedFolderId, (pct) => {
            updateUploadTask(task.id, { progress: pct });
          });
          updateUploadTask(task.id, { progress: 100, status: 'done' });

          if (lockedFolderId === currentFolderIdRef.current) {
            setTracks((prev) =>
              prev.some((t) => t.id === uploaded.id) ? prev : [...prev, uploaded]
            );
          }
          void backend.getAccountInfo().then((info) => setQuota(info.quota));
        } catch (err) {
          updateUploadTask(task.id, {
            status: 'error',
            error: err instanceof Error ? err.message : 'Upload fehlgeschlagen.',
          });
        }
      }
    },
    [backend, getFolderNameById, updateUploadTask]
  );

  const handleUploadNewVersion = useCallback(
    async (
      track: TrackItem,
      file: File,
      label?: string,
      note?: string
    ): Promise<TrackVersion[]> => {
      if (!backend) return [];
      const lockedFolderId = track.parentId || currentFolderIdRef.current;
      const lockedFolderName = getFolderNameById(lockedFolderId);
      const batchId = `ver-batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const taskId = `ver-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      setUploads((prev) => [
        ...prev,
        {
          id: taskId,
          batchId,
          fileName: `${track.name} (neue Version)`,
          progress: 5,
          status: 'uploading',
          targetType: 'new-version',
          targetFolderId: lockedFolderId,
          targetFolderName: lockedFolderName,
        },
      ]);

      try {
        const versions = await backend.uploadNewVersion(
          track.id,
          file,
          label,
          note,
          (pct) => updateUploadTask(taskId, { progress: pct })
        );
        updateUploadTask(taskId, { progress: 100, status: 'done' });

        const newest = versions[0];
        if (lockedFolderId === currentFolderIdRef.current) {
          setTracks((prev) =>
            prev.map((t) =>
              t.id === track.id
                ? {
                    ...t,
                    versionCount: versions.length,
                    size: newest?.size ?? t.size,
                    modifiedTime: newest?.modifiedTime ?? new Date().toISOString(),
                  }
                : t
            )
          );
        }
        updateCurrentTrackMeta({ id: track.id, versionCount: versions.length });
        return versions;
      } catch (err) {
        updateUploadTask(taskId, {
          status: 'error',
          error: err instanceof Error ? err.message : 'Upload fehlgeschlagen.',
        });
        throw err;
      }
    },
    [backend, getFolderNameById, updateCurrentTrackMeta, updateUploadTask]
  );

  const handleVersionsCountChange = useCallback(
    (trackId: string, newCount: number) => {
      setTracks((prev) =>
        prev.map((t) => (t.id === trackId ? { ...t, versionCount: newCount } : t))
      );
      updateCurrentTrackMeta({ id: trackId, versionCount: newCount });
    },
    [updateCurrentTrackMeta]
  );

  /* -------------------------- Viewport File Drop Zone -------------------------- */

  useEffect(() => {
    if (!backend) {
      dragDepthRef.current = 0;
      viewportDragActiveRef.current = false;
      setViewportFileDrag(false);
      return;
    }

    const resetDrag = () => {
      dragDepthRef.current = 0;
      if (viewportDragActiveRef.current) {
        viewportDragActiveRef.current = false;
        setViewportFileDrag(false);
      }
    };

    const onDragEnter = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        dragDepthRef.current++;
        if (!viewportDragActiveRef.current) {
          viewportDragActiveRef.current = true;
          setViewportFileDrag(true);
        }
      }
    };

    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
        if (!viewportDragActiveRef.current) {
          viewportDragActiveRef.current = true;
          setViewportFileDrag(true);
        }
      }
    };

    const onDragLeave = (e: DragEvent) => {
      const leftViewport =
        !e.relatedTarget ||
        e.clientX <= 0 ||
        e.clientY <= 0 ||
        e.clientX >= window.innerWidth ||
        e.clientY >= window.innerHeight;

      if (leftViewport) {
        resetDrag();
        return;
      }

      if (e.dataTransfer?.types.includes('Files')) {
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) {
          resetDrag();
        }
      }
    };

    const onDropCapture = () => {
      if (viewportDragActiveRef.current || dragDepthRef.current > 0) {
        resetDrag();
      }
    };

    const onDrop = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
        resetDrag();
        const files = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
        if (files.length > 0 && currentFolderId) {
          void uploadAudioFiles(files, currentFolderId);
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') resetDrag();
    };

    const onPointerActivity = () => {
      if (viewportDragActiveRef.current) {
        resetDrag();
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) resetDrag();
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDropCapture, true);
    window.addEventListener('drop', onDrop);
    window.addEventListener('dragend', resetDrag);
    window.addEventListener('blur', resetDrag);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointermove', onPointerActivity);
    window.addEventListener('pointerdown', onPointerActivity);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDropCapture, true);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('dragend', resetDrag);
      window.removeEventListener('blur', resetDrag);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointermove', onPointerActivity);
      window.removeEventListener('pointerdown', onPointerActivity);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [backend, currentFolderId, uploadAudioFiles]);

  const commentCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const [id, list] of Object.entries(commentsByTrackId)) {
      counts[id] = list.length;
    }
    return counts;
  }, [commentsByTrackId]);

  return (
    <div className="relative min-h-screen w-full text-[#f5f7fa]">
      <SparkleWaveBackground getAudioEnergy={getAudioEnergy} />

      {!backend ? (
        isRestoringSession ? (
          <div className="relative z-10 flex min-h-screen items-center justify-center p-4">
            <div className="studio-surface flex items-center gap-3 rounded-2xl px-6 py-4 text-sm text-[#cbd2df] shadow-2xl">
              <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
              <span>Stelle Google Drive Sitzung wieder her…</span>
            </div>
          </div>
        ) : (
          <AuthGate
            isConnecting={isConnecting}
            error={authError}
            bffConfigured={bffConfigured}
            hasLegacyClientId={Boolean(clientId)}
            onConnectGoogleDrive={() => onConnectGoogleDrive()}
            onStartDemoMode={onStartDemoMode}
          />
        )
      ) : (
        <div
          className={`relative z-10 mx-auto flex h-screen max-w-[1600px] gap-4 p-3 sm:p-4 ${
            currentTrack ? 'pb-32 md:pb-28' : ''
          }`}
        >
          {/* Hidden multi-file upload input */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="audio/*,.wav,.mp3,.flac,.m4a,.aac,.ogg,.aiff,.aif"
            className="hidden"
            onChange={(e) => {
              const list = e.target.files ? Array.from(e.target.files) : [];
              e.target.value = '';
              if (list.length > 0 && currentFolderId) {
                void uploadAudioFiles(list, currentFolderId);
              }
            }}
          />

          <Sidebar
            mode={backend.mode}
            rootFolderId={rootFolderId}
            currentFolderId={currentFolderId}
            allFolders={allFolders}
            user={user}
            quota={quota}
            docked={sidebarDocked}
            mobileOpen={mobileMenuOpen}
            onToggleDocked={handleToggleSidebarDocked}
            onCloseMobile={() => setMobileMenuOpen(false)}
            onSelectFolder={navigateToFolder}
            onOpenSettings={() => setSettingsOpen(true)}
            onDropTrackOnFolder={(trackId, fromId, toId) => {
              void handleMoveTrack(trackId, fromId, toId);
            }}
            onDropFilesOnFolder={(files, toId) => {
              void uploadAudioFiles(files, toId);
            }}
          />

          {/* Main Workspace */}
          <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-hidden">
            <TopBar
              breadcrumbs={breadcrumbs}
              rootFolderId={rootFolderId}
              searchQuery={searchQuery}
              viewMode={viewMode}
              sidebarDocked={sidebarDocked}
              onSearchChange={setSearchQuery}
              onViewModeChange={handleViewModeChange}
              onNavigateFolder={navigateToFolder}
              onOpenNewFolder={() => setNewFolderOpen(true)}
              onTriggerUpload={() => fileInputRef.current?.click()}
              onToggleSidebarDocked={handleToggleSidebarDocked}
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
            />

            <main className="flex-1 overflow-y-auto pr-0.5 pb-12">
              {loadingFolder ? (
                <div className="studio-panel flex items-center justify-center rounded-2xl py-20 text-sm text-[#98a1b3]">
                  <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-blue-400" />
                  Lade „{currentFolderName}“…
                </div>
              ) : (
                <FileExplorer
                  folders={visibleFolders}
                  tracks={visibleTracks}
                  viewMode={viewMode}
                  sortField={sortField}
                  sortDirection={sortDirection}
                  selectedTrackId={inspectorTrack?.id ?? null}
                  commentCounts={commentCounts}
                  coverUrls={coverUrlsByTrackId}
                  onSortClick={handleSortClick}
                  onOpenFolder={navigateToFolder}
                  onRenameFolder={handleRenameFolder}
                  onDeleteFolder={(folder) =>
                    setDeleteTarget({ type: 'folder', id: folder.id, name: folder.name })
                  }
                  onRenameTrack={handleRenameTrack}
                  onUpdateTrackTitle={(trackId, title) =>
                    handleUpdateTrackMeta(trackId, { title })
                  }
                  onDownloadTrack={handleDownloadTrack}
                  onQueueTrackNext={(track) =>
                    showInfoToast(`„${getTrackDisplayTitle(track)}“ als Nächstes hinzugefügt`)
                  }
                  onDeleteTrack={(track) =>
                    setDeleteTarget({ type: 'track', id: track.id, name: track.name })
                  }
                  onOpenMoveTrack={(track) => setMoveTargetTrack(track)}
                  onOpenVersions={(track) => openInspector(track, 'versions')}
                  onOpenComments={(track) => openInspector(track, 'comments')}
                  onUploadNewVersionFile={(track, file) =>
                    handleUploadNewVersion(track, file).then(() => {})
                  }
                  onUploadCoverFile={(track, file) => handleUploadCover(track.id, file)}
                  onDropTrackOnFolder={(trackId, fromId, toId) => {
                    void handleMoveTrack(trackId, fromId, toId);
                  }}
                  onDropFilesOnFolder={(files, toId) => {
                    void uploadAudioFiles(files, toId);
                  }}
                  onReorderTracks={handleReorderTracks}
                  onTriggerUpload={() => fileInputRef.current?.click()}
                />
              )}
            </main>
          </div>

          {/* Floating Bottom Player Dock */}
          <PlayerDock
            comments={currentTrack ? (commentsByTrackId[currentTrack.id] ?? []) : []}
            coverUrl={currentTrack ? (coverUrlsByTrackId[currentTrack.id] ?? null) : null}
            currentFolderTracks={visibleTracks}
            onOpenVersionsForTrack={(track) => openInspector(track, 'versions')}
            onOpenCommentsForTrack={(track) => openInspector(track, 'comments')}
          />

          {/* Track Inspector Drawer (Comments or Versions) */}
          {inspectorTrack && inspectorTab === 'comments' && (
            <TrackCommentsDrawer
              track={inspectorTrack}
              comments={commentsByTrackId[inspectorTrack.id] ?? []}
              loading={loadingComments}
              allTracksInFolder={visibleTracks}
              coverUrl={coverUrlsByTrackId[inspectorTrack.id] ?? null}
              onSwitchTab={setInspectorTab}
              onClose={() => setInspectorTrack(null)}
              onUpdateTrackMeta={handleUpdateTrackMeta}
              onUploadCover={handleUploadCover}
              onRemoveCover={handleRemoveCover}
              onAddComment={handleAddComment}
              onUpdateComment={handleUpdateComment}
              onToggleResolved={handleToggleCommentResolved}
              onDeleteComment={handleDeleteComment}
            />
          )}

          {inspectorTrack && inspectorTab === 'versions' && (
            <VersionsDrawer
              track={inspectorTrack}
              backend={backend}
              allTracksInFolder={visibleTracks}
              commentCount={(commentsByTrackId[inspectorTrack.id] ?? []).length}
              coverUrl={coverUrlsByTrackId[inspectorTrack.id] ?? null}
              onSwitchTab={setInspectorTab}
              onClose={() => setInspectorTrack(null)}
              onUpdateTrackMeta={handleUpdateTrackMeta}
              onUploadCover={handleUploadCover}
              onRemoveCover={handleRemoveCover}
              onVersionsChanged={handleVersionsCountChange}
              onUploadNewVersion={handleUploadNewVersion}
            />
          )}

          {/* Modals */}
          <CreateFolderModal
            open={newFolderOpen}
            onClose={() => setNewFolderOpen(false)}
            onCreate={handleCreateFolder}
          />

          <MoveTrackModal
            track={moveTargetTrack}
            rootFolderId={rootFolderId}
            allFolders={allFolders}
            onClose={() => setMoveTargetTrack(null)}
            onMove={(track, targetId) => handleMoveTrack(track.id, track.parentId, targetId)}
          />

          <DeleteConfirmModal
            target={deleteTarget}
            onClose={() => setDeleteTarget(null)}
            onConfirm={handleConfirmDelete}
          />

          <SettingsModal
            open={settingsOpen}
            mode={backend.mode}
            bffAvailable={bffAvailable}
            bffConfigured={bffConfigured}
            clientId={clientId}
            onClose={() => setSettingsOpen(false)}
            onSaveClientId={onSaveClientId}
            onSwitchToGoogleDrive={onConnectGoogleDrive}
            onSwitchToDemo={onStartDemoMode}
            onResetDemo={async () => {
              if (backend instanceof LocalDemoBackend) {
                await backend.resetDemoData();
                const { rootId } = await refreshAccountAndTree(backend);
                setCurrentFolderId(rootId);
                saveLastFolder(backend.mode, rootId);
                await loadFolder(backend, rootId);
              }
            }}
            onDisconnect={onDisconnect}
          />

          {/* Toasts */}
          <UploadToastStack
            uploads={uploads}
            undoDelete={undoDelete}
            errorBanner={errorBanner || authError}
            infoToast={infoToast}
            onDismissUploads={() => setUploads([])}
            onNavigateFolder={navigateToFolder}
            onDismissError={() => {
              setErrorBanner(null);
              onClearAuthError();
            }}
            onDismissInfo={() => setInfoToast(null)}
            onUndoDelete={() => void handleUndoDelete()}
            onDismissUndo={() => setUndoDelete(null)}
          />

          {/* Viewport Drag & Drop File Overlay */}
          {viewportFileDrag && (
            <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#0a0b0e]/75 p-6 backdrop-blur-xs">
              <div className="studio-surface flex max-w-md flex-col items-center rounded-2xl border-2 border-dashed border-blue-500 px-10 py-10 text-center shadow-2xl">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-500/18 text-blue-400">
                  <Upload className="h-6 w-6" />
                </div>
                <div className="text-base font-bold text-[#f5f7fa]">
                  Musikdateien hier ablegen
                </div>
                <div className="mt-1 text-xs text-[#98a1b3]">
                  Werden direkt in „{currentFolderName}“ hochgeladen
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  not_configured:
    'Das Google-Login ist auf dem Server noch nicht eingerichtet (Vercel Env Vars fehlen).',
  cancelled: 'Die Google-Anmeldung wurde abgebrochen.',
  invalid_state:
    'Die Anmelde-Anfrage war abgelaufen oder ungültig. Bitte melde dich erneut an.',
  token_exchange_failed: 'Anmeldung bei Google fehlgeschlagen. Bitte versuche es erneut.',
  no_refresh_token:
    'Google hat keine dauerhafte Sitzung zurückgegeben. Bitte melde dich erneut an und bestätige den Zugriff.',
};

export function App() {
  const [backend, setBackend] = useState<DriveBackend | null>(null);
  const [bffAvailable, setBffAvailable] = useState(false);
  const [bffConfigured, setBffConfigured] = useState(false);
  const [authMode, setAuthMode] = useState<'bff' | 'gis' | null>(null);
  const [clientId, setClientId] = useState<string>(() => getSavedGoogleClientId());
  const [isConnecting, setIsConnecting] = useState(false);
  const [isRestoringSession, setIsRestoringSession] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const activeTokenRef = useRef<string | null>(null);

  const createGoogleBackend = useCallback(
    (
      accessToken: string,
      expiresAt: number,
      targetClientId: string,
      opts: {
        emailHint?: string;
        refreshTokenFn?: () => Promise<{ accessToken: string; expiresAt: number }>;
        persistInLocalStorage?: boolean;
      } = {}
    ) => {
      activeTokenRef.current = accessToken;
      return new GoogleDriveBackend(accessToken, expiresAt, targetClientId, {
        emailHint: opts.emailHint,
        refreshTokenFn: opts.refreshTokenFn,
        onTokenRefreshed: (nextToken, nextExpiry) => {
          activeTokenRef.current = nextToken;
          if (opts.persistInLocalStorage) {
            saveGoogleSession(nextToken, nextExpiry);
          }
        },
        onSessionExpired: () => {
          clearSavedSession();
          activeTokenRef.current = null;
          setAuthMode(null);
          setBackend(null);
          setAuthError(
            'Deine Google-Sitzung ist abgelaufen. Bitte melde dich erneut über „Mit Google anmelden“ an.'
          );
        },
      });
    },
    []
  );

  // Restore saved session (BFF HttpOnly refresh cookie first, then local demo/GIS fallback)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errorCode = params.get('auth_error');
    if (errorCode) {
      setAuthError(
        AUTH_ERROR_MESSAGES[errorCode] ?? 'Google-Anmeldung fehlgeschlagen. Bitte erneut versuchen.'
      );
      params.delete('auth_error');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState(null, '', nextUrl);
    }

    const saved = loadSavedSession();
    if (saved?.mode === 'demo') {
      setBackend(new LocalDemoBackend());
      void fetchServerSession()
        .then((res) => {
          setBffAvailable(res.available);
          setBffConfigured(res.configured);
        })
        .catch(() => {});
      return;
    }

    let cancelled = false;
    setIsRestoringSession(true);

    fetchServerSession()
      .then((serverSession) => {
        if (cancelled) return;
        setBffAvailable(serverSession.available);
        setBffConfigured(serverSession.configured);

        if (serverSession.available) {
          if (
            serverSession.authenticated &&
            serverSession.accessToken &&
            serverSession.expiresAt
          ) {
            setAuthMode('bff');
            setBackend(
              createGoogleBackend(serverSession.accessToken, serverSession.expiresAt, '', {
                emailHint: serverSession.user?.email,
                refreshTokenFn: refreshServerSession,
                persistInLocalStorage: false,
              })
            );
          } else if (serverSession.expired) {
            setAuthError(
              'Deine Google-Sitzung wurde beendet. Bitte melde dich erneut mit Google an.'
            );
          }
          setIsRestoringSession(false);
          return;
        }

        // Fallback when running purely static without Vercel /api/auth/*
        if (saved?.mode === 'google-drive') {
          const activeClientId = getSavedGoogleClientId();
          if (!activeClientId) {
            clearSavedSession();
            setIsRestoringSession(false);
            return;
          }

          if (Date.now() < saved.expiresAt) {
            setAuthMode('gis');
            setBackend(
              createGoogleBackend(saved.accessToken, saved.expiresAt, activeClientId, {
                emailHint: saved.emailHint,
                persistInLocalStorage: true,
              })
            );
            setIsRestoringSession(false);
            return;
          }

          requestGoogleAccessToken(activeClientId, '', saved.emailHint)
            .then(({ accessToken, expiresAt }) => {
              if (cancelled) return;
              saveGoogleSession(accessToken, expiresAt, saved.emailHint);
              setAuthMode('gis');
              setBackend(
                createGoogleBackend(accessToken, expiresAt, activeClientId, {
                  emailHint: saved.emailHint,
                  persistInLocalStorage: true,
                })
              );
            })
            .catch(() => {
              if (cancelled) return;
              clearSavedSession();
              setAuthError(
                'Deine Google-Sitzung ist abgelaufen. Klicke auf „Mit Google anmelden“, um fortzufahren.'
              );
            })
            .finally(() => {
              if (!cancelled) setIsRestoringSession(false);
            });
          return;
        }

        setIsRestoringSession(false);
      })
      .catch(() => {
        if (!cancelled) setIsRestoringSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, [createGoogleBackend]);

  const handleSaveClientId = useCallback((id: string) => {
    saveGoogleClientId(id);
    setClientId(id);
  }, []);

  const handleConnectGoogleDrive = useCallback(
    async (overrideId?: string) => {
      setAuthError(null);

      if (bffAvailable && bffConfigured) {
        clearSavedSession();
        setIsConnecting(true);
        startServerGoogleLogin();
        return;
      }

      const targetId = (overrideId ?? clientId).trim();
      if (targetId) {
        setIsConnecting(true);
        try {
          const { accessToken, expiresAt } = await requestGoogleAccessToken(targetId, 'consent');
          saveGoogleSession(accessToken, expiresAt);
          setAuthMode('gis');
          setBackend(
            createGoogleBackend(accessToken, expiresAt, targetId, {
              persistInLocalStorage: true,
            })
          );
        } catch (err) {
          setAuthError(
            err instanceof Error
              ? err.message
              : 'Verbindung zu Google Drive fehlgeschlagen.'
          );
        } finally {
          setIsConnecting(false);
        }
        return;
      }

      if (bffAvailable && !bffConfigured) {
        setAuthError(
          'Das Server-Login ist noch nicht eingerichtet (Vercel Umgebungsvariablen GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET und SESSION_SECRET fehlen).'
        );
      } else {
        setAuthError(
          'Google-Login ist auf rein statischem Hosting ohne Auth-Backend nicht aktiv. Nutze das Vercel-Deployment oder starte den Studio-Demo-Modus.'
        );
      }
    },
    [bffAvailable, bffConfigured, clientId, createGoogleBackend]
  );

  const handleStartDemoMode = useCallback(() => {
    setAuthError(null);
    saveDemoSession();
    setAuthMode(null);
    setBackend(new LocalDemoBackend());
  }, []);

  const handleDisconnect = useCallback(() => {
    if (authMode === 'bff') {
      void logoutServerSession();
    } else if (activeTokenRef.current) {
      revokeGoogleToken(activeTokenRef.current);
    }
    activeTokenRef.current = null;
    clearSavedSession();
    clearLastFolder();
    setAuthMode(null);
    setBackend(null);
  }, [authMode]);

  return (
    <AudioPlayerProvider backend={backend}>
      <TuneboxWorkspace
        backend={backend}
        bffAvailable={bffAvailable}
        bffConfigured={bffConfigured}
        clientId={clientId}
        isConnecting={isConnecting}
        isRestoringSession={isRestoringSession}
        authError={authError}
        onClearAuthError={() => setAuthError(null)}
        onSaveClientId={handleSaveClientId}
        onConnectGoogleDrive={(id) => void handleConnectGoogleDrive(id)}
        onStartDemoMode={handleStartDemoMode}
        onDisconnect={handleDisconnect}
      />
    </AudioPlayerProvider>
  );
}

export default App;
