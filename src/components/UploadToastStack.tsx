import React from 'react';
import { CheckCircle2, Loader2, RotateCcw, X, XCircle } from 'lucide-react';
import type { UploadTask } from '../types/tunebox';

interface UploadToastStackProps {
  uploads: UploadTask[];
  undoDelete: { id: string; name: string } | null;
  errorBanner: string | null;
  onDismissError: () => void;
  onUndoDelete: () => void;
  onDismissUndo: () => void;
}

export const UploadToastStack: React.FC<UploadToastStackProps> = ({
  uploads,
  undoDelete,
  errorBanner,
  onDismissError,
  onUndoDelete,
  onDismissUndo,
}) => {
  if (uploads.length === 0 && !undoDelete && !errorBanner) return null;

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

      {uploads.map((task) => (
        <div key={task.id} className="studio-surface rounded-xl px-3.5 py-2.5 shadow-xl">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              {task.status === 'uploading' && (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-400" />
              )}
              {task.status === 'done' && (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              )}
              {task.status === 'error' && (
                <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
              )}
              <span className="truncate font-medium text-[#f5f7fa]">{task.fileName}</span>
            </div>
            <span className="shrink-0 font-mono text-[10px] text-[#98a1b3]">
              {task.status === 'error' ? 'Fehler' : `${task.progress}%`}
            </span>
          </div>

          {task.status === 'uploading' && (
            <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-blue-500 transition-all duration-150"
                style={{ width: `${task.progress}%` }}
              />
            </div>
          )}

          {task.error && <div className="mt-1 text-[10px] text-rose-300">{task.error}</div>}
        </div>
      ))}
    </div>
  );
};
