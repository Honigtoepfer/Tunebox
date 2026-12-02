import React, { useEffect, useState } from 'react';
import {
  Cloud,
  Folder,
  FolderPlus,
  HardDrive,
  Home,
  LogOut,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { BackendMode, FolderItem, TrackItem } from '../types/tunebox';
import { getTrackDisplayTitle } from '../utils/format';

/* -------------------------------- Create Folder Modal -------------------------------- */

interface CreateFolderModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
}

export const CreateFolderModal: React.FC<CreateFolderModalProps> = ({
  open,
  onClose,
  onCreate,
}) => {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      await onCreate(trimmed);
      setName('');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/70 backdrop-blur-xs" onClick={onClose} />
      <form
        onSubmit={(e) => void submit(e)}
        className="studio-surface relative z-10 w-full max-w-md rounded-2xl p-6 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
              <FolderPlus className="h-4 w-4" />
            </div>
            <h3 className="text-base font-bold text-[#f5f7fa]">Neuen Ordner erstellen</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-[#98a1b3] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <input
          type="text"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="z. B. Album 2026, Vocals, Mastering…"
          className="w-full rounded-xl border border-white/14 bg-[#0a0b0e] px-3.5 py-2.5 text-sm text-[#f5f7fa] placeholder-[#6e778a] focus:border-blue-500/60 focus:outline-none"
        />

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-medium text-[#cbd2df] hover:bg-white/[0.08]"
          >
            Abbrechen
          </button>
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="primary-button cursor-pointer rounded-xl px-5 py-2 text-xs font-semibold disabled:opacity-50"
          >
            {busy ? 'Erstelle…' : 'Ordner erstellen'}
          </button>
        </div>
      </form>
    </div>
  );
};

/* -------------------------------- Move Track Modal -------------------------------- */

interface MoveTrackModalProps {
  track: TrackItem | null;
  rootFolderId: string;
  allFolders: FolderItem[];
  onClose: () => void;
  onMove: (track: TrackItem, targetFolderId: string) => Promise<void>;
}

export const MoveTrackModal: React.FC<MoveTrackModalProps> = ({
  track,
  rootFolderId,
  allFolders,
  onClose,
  onMove,
}) => {
  const [selectedFolderId, setSelectedFolderId] = useState<string>(track?.parentId ?? rootFolderId);
  const [busy, setBusy] = useState(false);

  if (!track) return null;

  const handleConfirm = async () => {
    if (selectedFolderId === track.parentId) {
      onClose();
      return;
    }
    setBusy(true);
    try {
      await onMove(track, selectedFolderId);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/70 backdrop-blur-xs" onClick={onClose} />
      <div className="studio-surface relative z-10 w-full max-w-md rounded-2xl p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[#f5f7fa]">Track verschieben</h3>
            <p className="mt-0.5 text-xs text-[#98a1b3]">
              Zielordner für „{getTrackDisplayTitle(track)}“ wählen
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-[#98a1b3] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-[#0a0b0e]/70 p-2">
          <button
            type="button"
            onClick={() => setSelectedFolderId(rootFolderId)}
            className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition ${
              selectedFolderId === rootFolderId
                ? 'bg-blue-600/20 text-white'
                : 'text-[#98a1b3] hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            <Home className="h-4 w-4 text-blue-400" />
            <span>Tunebox (Stammordner)</span>
          </button>

          {allFolders.map((folder) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => setSelectedFolderId(folder.id)}
              className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition ${
                selectedFolderId === folder.id
                  ? 'bg-blue-600/20 text-white'
                  : 'text-[#98a1b3] hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              <Folder className="h-4 w-4 text-amber-400" />
              <span className="truncate">{folder.name}</span>
              {folder.id === track.parentId && (
                <span className="ml-auto text-[10px] text-[#6e778a]">Aktuell</span>
              )}
            </button>
          ))}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-medium text-[#cbd2df] hover:bg-white/[0.08]"
          >
            Abbrechen
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleConfirm()}
            className="primary-button cursor-pointer rounded-xl px-5 py-2 text-xs font-semibold disabled:opacity-50"
          >
            {busy ? 'Verschiebe…' : 'Hierher verschieben'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------- Delete Confirm Modal -------------------------------- */

interface DeleteConfirmModalProps {
  target: { type: 'folder' | 'track'; id: string; name: string } | null;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  target,
  onClose,
  onConfirm,
}) => {
  const [busy, setBusy] = useState(false);
  if (!target) return null;

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/70 backdrop-blur-xs" onClick={onClose} />
      <div className="studio-surface relative z-10 w-full max-w-md rounded-2xl p-6 shadow-2xl">
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/18 text-rose-400">
            <Trash2 className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#f5f7fa]">
              {target.type === 'folder' ? 'Ordner löschen?' : 'Track löschen?'}
            </h3>
            <p className="text-xs text-[#98a1b3]">Wird in den Papierkorb verschoben</p>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-[#cbd2df]">
          Möchtest du <strong className="text-white">„{target.name}“</strong> wirklich in den
          Papierkorb verschieben? Du kannst das direkt danach über „Rückgängig“ wiederherstellen.
        </p>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-medium text-[#cbd2df] hover:bg-white/[0.08]"
          >
            Abbrechen
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleConfirm()}
            className="cursor-pointer rounded-xl bg-rose-600 px-5 py-2 text-xs font-semibold text-white transition hover:bg-rose-500 disabled:opacity-50"
          >
            {busy ? 'Lösche…' : 'In Papierkorb'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------- Settings Modal -------------------------------- */

interface SettingsModalProps {
  open: boolean;
  mode: BackendMode;
  bffAvailable: boolean;
  bffConfigured: boolean;
  clientId: string;
  onClose: () => void;
  onSaveClientId: (id: string) => void;
  onSwitchToGoogleDrive: (overrideId?: string) => void;
  onSwitchToDemo: () => void;
  onResetDemo: () => Promise<void>;
  onDisconnect: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  mode,
  bffAvailable,
  bffConfigured,
  clientId,
  onClose,
  onSaveClientId,
  onSwitchToGoogleDrive,
  onSwitchToDemo,
  onResetDemo,
  onDisconnect,
}) => {
  const [draftId, setDraftId] = useState(clientId);
  const [savedFlash, setSavedFlash] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  useEffect(() => {
    setDraftId(clientId);
  }, [clientId]);

  if (!open) return null;

  const handleSave = () => {
    onSaveClientId(draftId.trim());
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/70 backdrop-blur-xs" onClick={onClose} />
      <div className="studio-surface relative z-10 w-full max-w-lg rounded-2xl p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/[0.07] text-[#e5e9f2]">
              <Settings className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#f5f7fa]">Tunebox Einstellungen</h3>
              <p className="text-[11px] text-[#98a1b3]">
                Aktiver Modus:{' '}
                <span className="font-semibold text-blue-400">
                  {mode === 'google-drive' ? 'Google Drive Konto' : 'Studio-Demo-Modus'}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-[#98a1b3] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4">
          {mode === 'google-drive' && (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div>
                <div className="font-semibold text-emerald-100">
                  {bffAvailable && bffConfigured
                    ? 'Angemeldet mit Google · automatische Sitzungsverlängerung aktiv'
                    : 'Mit Google Drive verbunden'}
                </div>
                <div className="mt-0.5 text-[11px] text-emerald-200/80">
                  Alle Audio-Dateien, Cover und Kommentare bleiben direkt in deinem persönlichen
                  Google Drive gespeichert.
                </div>
              </div>
            </div>
          )}

          {!bffAvailable && (
            <details className="rounded-xl border border-white/10 bg-[#0a0b0e]/70 p-3.5 text-xs text-[#98a1b3]">
              <summary className="cursor-pointer font-semibold text-[#cbd2df] select-none hover:text-white">
                Erweiterter Dev-Fallback (lokaler Client-ID-Modus)
              </summary>
              <div className="mt-3 space-y-2">
                <label className="block text-[11px] font-medium text-[#e5e9f2]">
                  Google OAuth 2.0 Client-ID
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={draftId}
                    onChange={(e) => setDraftId(e.target.value)}
                    placeholder="1234567890-abc...apps.googleusercontent.com"
                    className="flex-1 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 font-mono text-xs text-white placeholder-[#5c6578] focus:border-blue-500/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSave}
                    className="cursor-pointer rounded-lg border border-white/15 bg-white/[0.07] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/[0.12]"
                  >
                    {savedFlash ? 'Gespeichert ✓' : 'Speichern'}
                  </button>
                </div>
                <p className="text-[11px] text-[#6e778a]">
                  Nur für lokale Entwicklung ohne Vercel Auth-Backend nötig. Origin:{' '}
                  <code className="rounded bg-white/10 px-1.5 py-0.5 text-blue-300">
                    {window.location.origin}
                  </code>
                </p>
              </div>
            </details>
          )}

          <div className="flex flex-wrap gap-2.5">
            {mode === 'demo' ? (
              <button
                type="button"
                onClick={() => {
                  const trimmed = draftId.trim();
                  if (!bffAvailable && trimmed) onSaveClientId(trimmed);
                  onClose();
                  onSwitchToGoogleDrive(trimmed || undefined);
                }}
                className="primary-button flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
              >
                <Cloud className="h-4 w-4" />
                Mit Google anmelden
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchToDemo();
                }}
                className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.05] px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/[0.1]"
              >
                <HardDrive className="h-4 w-4 text-amber-400" />
                In Demo-Modus wechseln
              </button>
            )}

            {mode === 'demo' && (
              <button
                type="button"
                disabled={resetBusy}
                onClick={async () => {
                  setResetBusy(true);
                  try {
                    await onResetDemo();
                    onClose();
                  } finally {
                    setResetBusy(false);
                  }
                }}
                className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-4 py-2.5 text-xs font-medium text-[#cbd2df] hover:bg-white/[0.1]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${resetBusy ? 'animate-spin' : ''}`} />
                Demo zurücksetzen
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onClose();
                onDisconnect();
              }}
              className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              Abmelden
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
