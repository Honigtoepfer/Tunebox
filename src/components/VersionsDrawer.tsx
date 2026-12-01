import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Loader2,
  Pause,
  Pencil,
  Pin,
  PinOff,
  Play,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAudioPlayer } from '../context/AudioPlayerContext';
import type { DriveBackend, TrackItem, TrackVersion } from '../types/tunebox';
import { formatBytes, formatExactDateTime } from '../utils/format';
import { InspectorTrackHeader, type InspectorTab } from './InspectorTrackHeader';

interface VersionsDrawerProps {
  track: TrackItem | null;
  backend: DriveBackend | null;
  allTracksInFolder: TrackItem[];
  commentCount: number;
  coverUrl: string | null;
  onSwitchTab: (tab: InspectorTab) => void;
  onClose: () => void;
  onUpdateTrackMeta: (
    trackId: string,
    updates: { title?: string; musicalKey?: string; bpm?: number | null }
  ) => Promise<void>;
  onUploadCover: (trackId: string, file: File) => Promise<void>;
  onRemoveCover: (track: TrackItem) => Promise<void>;
  onVersionsChanged: (trackId: string, newCount: number) => void;
  onUploadNewVersion: (
    track: TrackItem,
    file: File,
    label?: string,
    note?: string
  ) => Promise<TrackVersion[]>;
}

export const VersionsDrawer: React.FC<VersionsDrawerProps> = ({
  track,
  backend,
  allTracksInFolder,
  commentCount,
  coverUrl,
  onSwitchTab,
  onClose,
  onUpdateTrackMeta,
  onUploadCover,
  onRemoveCover,
  onVersionsChanged,
  onUploadNewVersion,
}) => {
  const { currentTrack, currentVersion, isPlaying, playTrack, togglePlay } = useAudioPlayer();
  const [versions, setVersions] = useState<TrackVersion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState('');
  const [newNote, setNewNote] = useState('');
  const [dropActive, setDropActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [editingRevId, setEditingRevId] = useState<string | null>(null);
  const [draftLabel, setDraftLabel] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [busyRevId, setBusyRevId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!track || !backend) {
      setVersions([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    backend
      .listRevisions(track.id)
      .then((list) => {
        if (!cancelled) {
          setVersions(list);
          onVersionsChanged(track.id, list.length);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Versionen konnten nicht geladen werden.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [backend, onVersionsChanged, track]);

  if (!track) return null;

  const handleUploadFile = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const updated = await onUploadNewVersion(track, file, newLabel, newNote);
      setVersions(updated);
      onVersionsChanged(track.id, updated.length);
      setNewLabel('');
      setNewNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload der neuen Version fehlgeschlagen.');
    } finally {
      setUploading(false);
    }
  };

  const handleAudition = (version: TrackVersion) => {
    const isSameTrack = currentTrack?.id === track.id;
    const isSameVersion =
      (version.isCurrent && currentVersion === null) || currentVersion?.id === version.id;

    if (isSameTrack && isSameVersion) {
      void togglePlay();
    } else {
      void playTrack(track, allTracksInFolder, version.isCurrent ? null : version);
    }
  };

  const handleSaveMeta = async (rev: TrackVersion) => {
    if (!backend) return;
    setBusyRevId(rev.id);
    try {
      await backend.updateRevisionMeta(track.id, rev.id, {
        label: draftLabel.trim() || `Version ${rev.versionNumber}`,
        note: draftNote.trim(),
      });
      setVersions((prev) =>
        prev.map((v) =>
          v.id === rev.id
            ? {
                ...v,
                label: draftLabel.trim() || `Version ${rev.versionNumber}`,
                note: draftNote.trim(),
              }
            : v
        )
      );
      setEditingRevId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Metadaten konnten nicht gespeichert werden.');
    } finally {
      setBusyRevId(null);
    }
  };

  const handleToggleKeepForever = async (rev: TrackVersion) => {
    if (!backend) return;
    setBusyRevId(rev.id);
    try {
      const next = !rev.keepForever;
      await backend.updateRevisionMeta(track.id, rev.id, { keepForever: next });
      setVersions((prev) => prev.map((v) => (v.id === rev.id ? { ...v, keepForever: next } : v)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Änderung fehlgeschlagen.');
    } finally {
      setBusyRevId(null);
    }
  };

  const handleRestore = async (rev: TrackVersion) => {
    if (!backend) return;
    setBusyRevId(rev.id);
    setError(null);
    try {
      const updated = await backend.restoreRevision(track.id, rev.id);
      setVersions(updated);
      onVersionsChanged(track.id, updated.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Wiederherstellen fehlgeschlagen.');
    } finally {
      setBusyRevId(null);
    }
  };

  const handleDeleteRev = async (rev: TrackVersion) => {
    if (!backend) return;
    setBusyRevId(rev.id);
    setError(null);
    try {
      await backend.deleteRevision(track.id, rev.id);
      const next = versions.filter((v) => v.id !== rev.id);
      setVersions(next);
      onVersionsChanged(track.id, next.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Version konnte nicht gelöscht werden.');
    } finally {
      setBusyRevId(null);
    }
  };

  const handleDownload = async (rev: TrackVersion) => {
    if (!backend) return;
    try {
      const url = await backend.getDownloadUrl(track.id, rev.isCurrent ? undefined : rev.id);
      const a = document.createElement('a');
      a.href = url;
      a.download = `v${rev.versionNumber}_${track.name}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download fehlgeschlagen.');
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="fixed inset-0 bg-black/55 backdrop-blur-[2px]" onClick={onClose} />

      <aside className="studio-surface relative z-10 flex h-full w-full max-w-md flex-col border-y-0 border-r-0 shadow-2xl">
        <InspectorTrackHeader
          track={track}
          activeTab="versions"
          commentCount={commentCount}
          coverUrl={coverUrl}
          onSwitchTab={onSwitchTab}
          onClose={onClose}
          onUpdateTrackMeta={onUpdateTrackMeta}
          onUploadCover={onUploadCover}
          onRemoveCover={onRemoveCover}
        />

        {/* Body */}
        <div className={`flex-1 space-y-5 overflow-y-auto p-5 ${currentTrack ? 'pb-28' : ''}`}>
          {/* Upload New Version Card */}
          <div className="rounded-xl border border-white/10 bg-[#0a0b0e]/60 p-4">
            <div className="mb-3 text-xs font-semibold text-[#f5f7fa]">
              Neue Version hochladen
            </div>

            <div className="mb-3 space-y-2">
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Label (z. B. Mix v4, Vocals +1dB)"
                className="w-full rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder-[#6e778a] focus:border-blue-500/60 focus:outline-none"
              />
              <input
                type="text"
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="Optionale Notiz zur Änderung…"
                className="w-full rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder-[#6e778a] focus:border-blue-500/60 focus:outline-none"
              />
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.wav,.mp3,.flac,.m4a,.aac,.ogg,.aiff,.aif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleUploadFile(file);
              }}
            />

            <div
              onClick={() => !uploading && fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDropActive(true);
              }}
              onDragLeave={() => setDropActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDropActive(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void handleUploadFile(file);
              }}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-4 text-center transition ${
                dropActive
                  ? 'border-blue-400 bg-blue-500/15'
                  : 'border-white/18 bg-white/[0.02] hover:border-blue-400/50 hover:bg-white/[0.04]'
              }`}
            >
              {uploading ? (
                <div className="flex items-center gap-2 text-xs font-medium text-blue-300">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Lade neue Version hoch…
                </div>
              ) : (
                <>
                  <Upload className="mb-1.5 h-4 w-4 text-blue-400" />
                  <span className="text-xs font-medium text-[#e5e9f2]">
                    Audio-Datei auswählen oder hier ablegen
                  </span>
                  <span className="mt-0.5 text-[10px] text-[#6e778a]">
                    Wird automatisch dauerhaft aufbewahrt
                  </span>
                </>
              )}
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Version History List */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-[#6e778a] uppercase">
                Verlauf ({versions.length})
              </span>
              <span className="text-[11px] text-[#6e778a]">A/B direkt anhören</span>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-10 text-xs text-[#98a1b3]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-blue-400" />
                Lade Versionen…
              </div>
            ) : (
              <div className="space-y-2">
                {versions.map((rev) => {
                  const isAuditioning =
                    currentTrack?.id === track.id &&
                    ((rev.isCurrent && currentVersion === null) ||
                      currentVersion?.id === rev.id);
                  const isRevPlaying = isAuditioning && isPlaying;
                  const isEditing = editingRevId === rev.id;
                  const isBusy = busyRevId === rev.id;

                  return (
                    <div
                      key={rev.id}
                      className={`rounded-xl border p-3.5 transition ${
                        isAuditioning
                          ? 'border-blue-500/55 bg-blue-500/12'
                          : 'border-white/8 bg-white/[0.025] hover:border-white/15'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="rounded-md bg-white/[0.08] px-2 py-0.5 font-mono text-xs font-semibold text-blue-300">
                            v{rev.versionNumber}
                          </span>
                          {rev.isCurrent && (
                            <span className="rounded-md bg-emerald-500/18 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                              Aktiv
                            </span>
                          )}
                          <span className="truncate text-xs font-semibold text-[#f5f7fa]">
                            {rev.label}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleAudition(rev)}
                          title={isRevPlaying ? 'Pause' : 'Diese Version anhören'}
                          className={`flex shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                            isAuditioning
                              ? 'bg-blue-600 text-white'
                              : 'bg-white/[0.08] text-[#e5e9f2] hover:bg-blue-600/30 hover:text-white'
                          }`}
                        >
                          {isRevPlaying ? (
                            <>
                              <Pause className="h-3 w-3" /> Pause
                            </>
                          ) : (
                            <>
                              <Play className="h-3 w-3" /> Hören
                            </>
                          )}
                        </button>
                      </div>

                      {isEditing ? (
                        <div className="mt-2.5 space-y-2">
                          <input
                            type="text"
                            value={draftLabel}
                            onChange={(e) => setDraftLabel(e.target.value)}
                            placeholder="Versions-Label"
                            className="w-full rounded-lg border border-blue-500/50 bg-[#0a0b0e] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                          />
                          <input
                            type="text"
                            value={draftNote}
                            onChange={(e) => setDraftNote(e.target.value)}
                            placeholder="Notiz"
                            className="w-full rounded-lg border border-white/15 bg-[#0a0b0e] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                          />
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingRevId(null)}
                              className="cursor-pointer rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-[#cbd2df]"
                            >
                              Abbrechen
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSaveMeta(rev)}
                              disabled={isBusy}
                              className="flex cursor-pointer items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white"
                            >
                              <Check className="h-3 w-3" /> Speichern
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          {rev.note && (
                            <p className="mt-1.5 text-xs leading-relaxed text-[#98a1b3]">
                              {rev.note}
                            </p>
                          )}

                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6e778a]">
                            <div className="flex items-center gap-2 font-mono">
                              <span>{formatExactDateTime(rev.modifiedTime)}</span>
                              <span>· {formatBytes(rev.size)}</span>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRevId(rev.id);
                                  setDraftLabel(rev.label);
                                  setDraftNote(rev.note);
                                }}
                                title="Label & Notiz bearbeiten"
                                className="cursor-pointer rounded-md p-1 text-[#98a1b3] hover:bg-white/10 hover:text-white"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleToggleKeepForever(rev)}
                                disabled={isBusy}
                                title={
                                  rev.keepForever
                                    ? 'Dauerhaft gespeichert'
                                    : 'Dauerhaft speichern aktivieren'
                                }
                                className={`cursor-pointer rounded-md p-1 hover:bg-white/10 ${
                                  rev.keepForever
                                    ? 'text-blue-400'
                                    : 'text-[#6e778a] hover:text-white'
                                }`}
                              >
                                {rev.keepForever ? (
                                  <Pin className="h-3.5 w-3.5" />
                                ) : (
                                  <PinOff className="h-3.5 w-3.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleDownload(rev)}
                                title="Version herunterladen"
                                className="cursor-pointer rounded-md p-1 text-[#98a1b3] hover:bg-white/10 hover:text-white"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </button>

                              {!rev.isCurrent && (
                                <button
                                  type="button"
                                  onClick={() => void handleRestore(rev)}
                                  disabled={isBusy}
                                  title="Als aktuelle Version wiederherstellen"
                                  className="cursor-pointer rounded-md p-1 text-emerald-400 hover:bg-emerald-500/15"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                </button>
                              )}

                              {!rev.isCurrent && versions.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteRev(rev)}
                                  disabled={isBusy}
                                  title="Ältere Version löschen"
                                  className="cursor-pointer rounded-md p-1 text-[#98a1b3] hover:bg-rose-500/20 hover:text-rose-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
};
