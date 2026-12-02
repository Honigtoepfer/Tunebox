import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Folder,
  Loader2,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import type { UploadTask } from '../types/tunebox';

interface UploadToastStackProps {
  uploads: UploadTask[];
  undoDelete: { id: string; name: string } | null;
  errorBanner: string | null;
  infoToast?: string | null;
  onDismissError: () => void;
  onDismissInfo?: () => void;
  onUndoDelete: () => void;
  onDismissUndo: () => void;
  onDismissUploads: () => void;
  onNavigateFolder: (folderId: string) => void;
}

export const UploadToastStack: React.FC<UploadToastStackProps> = ({
  uploads,
  undoDelete,
  errorBanner,
  infoToast,
  onDismissError,
  onDismissInfo,
  onUndoDelete,
  onDismissUndo,
  onDismissUploads,
  onNavigateFolder,
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(true);

  const summary = useMemo(() => {
    const total = uploads.length;
    const doneCount = uploads.filter((u) => u.status === 'done').length;
    const errorCount = uploads.filter((u) => u.status === 'error').length;
    const activeCount = uploads.filter(
      (u) => u.status === 'uploading' || u.status === 'queued'
    ).length;
    const avgProgress =
      total > 0
        ? Math.round(
            uploads.reduce((acc, u) => acc + (u.status === 'done' ? 100 : u.progress), 0) /
              total
          )
        : 0;

    // Group tasks by targetFolderId preserving insertion order
    const groupsMap = new Map<
      string,
      { folderId: string; folderName: string; items: UploadTask[] }
    >();
    for (const task of uploads) {
      const existing = groupsMap.get(task.targetFolderId);
      if (existing) {
        existing.items.push(task);
      } else {
        groupsMap.set(task.targetFolderId, {
          folderId: task.targetFolderId,
          folderName: task.targetFolderName,
          items: [task],
        });
      }
    }

    return {
      total,
      doneCount,
      errorCount,
      activeCount,
      avgProgress,
      groups: Array.from(groupsMap.values()),
    };
  }, [uploads]);

  if (uploads.length === 0 && !undoDelete && !errorBanner && !infoToast) return null;

  return (
    <div className="fixed right-4 bottom-24 z-50 flex w-full max-w-sm flex-col gap-2 sm:right-6">
      {errorBanner && (
        <div className="studio-surface flex items-start justify-between gap-2.5 rounded-xl border border-rose-500/40 px-3.5 py-3 text-xs text-rose-200 shadow-xl">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={onDismissError}
            className="cursor-pointer text-rose-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {infoToast && (
        <div className="studio-surface flex items-center justify-between gap-2.5 rounded-xl border border-blue-500/35 px-3.5 py-2.5 text-xs text-[#e5e9f2] shadow-xl">
          <div className="flex min-w-0 items-center gap-2">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-blue-400" />
            <span className="truncate">{infoToast}</span>
          </div>
          {onDismissInfo && (
            <button
              type="button"
              onClick={onDismissInfo}
              className="cursor-pointer text-[#98a1b3] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {undoDelete && (
        <div className="studio-surface flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs shadow-xl">
          <span className="truncate text-[#e5e9f2]">„{undoDelete.name}“ gelöscht</span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onUndoDelete}
              className="flex cursor-pointer items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 font-semibold text-white hover:bg-blue-500"
            >
              <RotateCcw className="h-3 w-3" />
              Rückgängig
            </button>
            <button
              type="button"
              onClick={onDismissUndo}
              className="cursor-pointer p-1 text-[#98a1b3] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {summary.total > 0 && (
        <div className="studio-surface overflow-hidden rounded-xl shadow-2xl">
          {/* Summary Header Bar (Dropdown Toggle) */}
          <div
            onClick={() => setDropdownOpen((o) => !o)}
            className="flex cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 transition hover:bg-white/[0.03]"
          >
            <div className="flex min-w-0 items-center gap-2 text-xs">
              {summary.activeCount > 0 ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-400" />
              ) : summary.errorCount > 0 ? (
                <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              )}

              <div className="min-w-0">
                <div className="truncate font-semibold text-[#f5f7fa]">
                  {summary.activeCount > 0
                    ? `Lade hoch: ${summary.doneCount} von ${summary.total} ${
                        summary.total === 1 ? 'Datei' : 'Dateien'
                      }`
                    : summary.errorCount > 0
                      ? `${summary.doneCount} von ${summary.total} hochgeladen (${summary.errorCount} Fehler)`
                      : `${summary.doneCount} von ${summary.total} ${
                          summary.total === 1 ? 'Datei' : 'Dateien'
                        } hochgeladen`}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-[#cbd2df]">
                {summary.avgProgress}%
              </span>

              <button
                type="button"
                aria-label={dropdownOpen ? 'Upload-Details zuklappen' : 'Upload-Details aufklappen'}
                className="cursor-pointer rounded p-0.5 text-[#98a1b3] hover:text-white"
              >
                {dropdownOpen ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronUp className="h-4 w-4" />
                )}
              </button>

              {summary.activeCount === 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDismissUploads();
                  }}
                  aria-label="Upload-Liste schließen"
                  className="cursor-pointer rounded p-0.5 text-[#98a1b3] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Aggregate Progress Bar */}
          {summary.activeCount > 0 && (
            <div className="h-1 w-full bg-white/10">
              <div
                className="h-full bg-blue-500 transition-all duration-150"
                style={{ width: `${summary.avgProgress}%` }}
              />
            </div>
          )}

          {/* Expandable Dropdown Grouped by Target Folder */}
          {dropdownOpen && (
            <div className="max-h-72 divide-y divide-white/[0.06] overflow-y-auto border-t border-white/10 bg-[#0a0b0e]/55">
              {summary.groups.map((group) => {
                const groupDone = group.items.filter((i) => i.status === 'done').length;
                return (
                  <div key={group.folderId} className="px-3.5 py-2.5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigateFolder(group.folderId)}
                        title={`Ordner „${group.folderName}“ öffnen`}
                        className="flex min-w-0 cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-[#e5e9f2] transition hover:text-blue-300"
                      >
                        <Folder className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        <span className="truncate">{group.folderName}</span>
                      </button>
                      <span className="shrink-0 font-mono text-[10px] text-[#6e778a]">
                        {groupDone}/{group.items.length}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {group.items.map((task) => (
                        <div
                          key={task.id}
                          className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <div className="flex min-w-0 items-center gap-1.5">
                              {task.status === 'queued' && (
                                <Clock className="h-3 w-3 shrink-0 text-[#6e778a]" />
                              )}
                              {task.status === 'uploading' && (
                                <Loader2 className="h-3 w-3 shrink-0 animate-spin text-blue-400" />
                              )}
                              {task.status === 'done' && (
                                <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                              )}
                              {task.status === 'error' && (
                                <XCircle className="h-3 w-3 shrink-0 text-rose-400" />
                              )}
                              <span className="truncate text-[#e5e9f2]">{task.fileName}</span>
                            </div>

                            <span className="shrink-0 font-mono text-[10px] text-[#98a1b3]">
                              {task.status === 'queued'
                                ? 'Wartet'
                                : task.status === 'error'
                                  ? 'Fehler'
                                  : `${task.progress}%`}
                            </span>
                          </div>

                          {task.status === 'uploading' && (
                            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
                              <div
                                className="h-full rounded-full bg-blue-500 transition-all duration-150"
                                style={{ width: `${task.progress}%` }}
                              />
                            </div>
                          )}

                          {task.error && (
                            <div className="mt-1 text-[10px] text-rose-300">{task.error}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
