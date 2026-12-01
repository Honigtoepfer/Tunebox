import React, { useEffect, useRef, useState } from 'react';
import {
  GitBranch,
  ImagePlus,
  Loader2,
  MessageSquare,
  Trash2,
  X,
} from 'lucide-react';
import type { TrackItem } from '../types/tunebox';
import { isImageFile, MUSICAL_KEYS } from '../utils/coverArt';
import { stripAudioExtension } from '../utils/format';

export type InspectorTab = 'comments' | 'versions';

interface InspectorTrackHeaderProps {
  track: TrackItem;
  activeTab: InspectorTab;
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
}

export const InspectorTrackHeader: React.FC<InspectorTrackHeaderProps> = ({
  track,
  activeTab,
  commentCount,
  coverUrl,
  onSwitchTab,
  onClose,
  onUpdateTrackMeta,
  onUploadCover,
  onRemoveCover,
}) => {
  const [titleDraft, setTitleDraft] = useState(track.title ?? '');
  const [keyDraft, setKeyDraft] = useState(track.musicalKey ?? '');
  const [bpmDraft, setBpmDraft] = useState(track.bpm ? String(track.bpm) : '');
  const [coverBusy, setCoverBusy] = useState(false);
  const [coverDrag, setCoverDrag] = useState(false);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTitleDraft(track.title ?? '');
    setKeyDraft(track.musicalKey ?? '');
    setBpmDraft(track.bpm ? String(track.bpm) : '');
  }, [track.id, track.title, track.musicalKey, track.bpm]);

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (trimmed !== (track.title ?? '')) {
      void onUpdateTrackMeta(track.id, { title: trimmed });
    }
  };

  const commitKey = () => {
    const trimmed = keyDraft.trim();
    if (trimmed !== (track.musicalKey ?? '')) {
      void onUpdateTrackMeta(track.id, { musicalKey: trimmed });
    }
  };

  const commitBpm = () => {
    const num = bpmDraft.trim() ? Number(bpmDraft.trim()) : null;
    const valid = num !== null && Number.isFinite(num) && num > 0 ? Math.round(num) : null;
    if (valid !== (track.bpm ?? null)) {
      setBpmDraft(valid ? String(valid) : '');
      void onUpdateTrackMeta(track.id, { bpm: valid });
    }
  };

  const handleCoverFile = async (file: File) => {
    if (!isImageFile(file)) return;
    setCoverBusy(true);
    try {
      await onUploadCover(track.id, file);
    } finally {
      setCoverBusy(false);
    }
  };

  return (
    <div className="border-b border-white/10">
      {/* Title & Filename Row */}
      <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-semibold tracking-wider text-[#6e778a] uppercase">
            Song-Titel
          </div>
          <input
            type="text"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            placeholder={stripAudioExtension(track.name)}
            aria-label="Song-Titel"
            className="mt-0.5 w-full rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 -ml-1.5 text-base font-bold text-[#f5f7fa] placeholder-[#98a1b3]/70 transition hover:border-white/12 focus:border-blue-500/60 focus:bg-[#0a0b0e]/75 focus:outline-none"
          />
          <div className="mt-0.5 truncate font-mono text-[11px] text-[#6e778a]" title={track.name}>
            {track.name}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-lg p-1.5 text-[#98a1b3] transition hover:bg-white/10 hover:text-white"
          aria-label="Panel schließen"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Compact Cover Art + Key & BPM Strip */}
      <div className="flex items-center gap-3.5 px-5 pb-3.5">
        <input
          ref={coverInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void handleCoverFile(file);
          }}
        />

        {/* Square Cover Upload Slot */}
        <div className="group relative shrink-0">
          <button
            type="button"
            onClick={() => !coverBusy && coverInputRef.current?.click()}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('Files')) {
                e.preventDefault();
                setCoverDrag(true);
              }
            }}
            onDragLeave={() => setCoverDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setCoverDrag(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void handleCoverFile(file);
            }}
            title={coverUrl ? 'Cover-Bild ändern' : 'Cover-Bild hochladen'}
            className={`relative flex h-14 w-14 cursor-pointer items-center justify-center overflow-hidden rounded-xl border transition ${
              coverDrag
                ? 'border-blue-400 bg-blue-500/20'
                : coverUrl
                  ? 'border-white/15 bg-[#0a0b0e]'
                  : 'border-dashed border-white/20 bg-white/[0.03] text-[#98a1b3] hover:border-blue-400/60 hover:text-white'
            }`}
          >
            {coverBusy ? (
              <Loader2 className="h-5 w-5 animate-spin text-blue-400" />
            ) : coverUrl ? (
              <>
                <img
                  src={coverUrl}
                  alt={`Cover für ${track.name}`}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 flex items-center justify-center bg-black/55 opacity-0 transition group-hover:opacity-100">
                  <ImagePlus className="h-4 w-4 text-white" />
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center gap-0.5">
                <ImagePlus className="h-4 w-4 text-[#98a1b3]" />
                <span className="text-[9px] font-medium text-[#6e778a]">Cover</span>
              </div>
            )}
          </button>

          {coverUrl && !coverBusy && (
            <button
              type="button"
              onClick={() => void onRemoveCover(track)}
              title="Cover-Bild entfernen"
              className="absolute -top-1.5 -right-1.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-[#181c24] text-[#98a1b3] opacity-0 shadow transition group-hover:opacity-100 hover:bg-rose-600 hover:text-white"
            >
              <Trash2 className="h-2.5 w-2.5" />
            </button>
          )}
        </div>

        {/* Key & BPM Inputs */}
        <div className="grid flex-1 grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor={`track-key-${track.id}`}
              className="mb-1 block text-[10px] font-semibold tracking-wider text-[#6e778a] uppercase"
            >
              Key
            </label>
            <input
              id={`track-key-${track.id}`}
              type="text"
              list="tunebox-musical-keys"
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              onBlur={commitKey}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                }
              }}
              placeholder="z. B. Am"
              className="w-full rounded-lg border border-white/12 bg-[#0a0b0e]/75 px-2.5 py-1.5 font-mono text-xs text-[#f5f7fa] placeholder-[#555e70] focus:border-blue-500/60 focus:outline-none"
            />
            <datalist id="tunebox-musical-keys">
              {MUSICAL_KEYS.map((k) => (
                <option key={k} value={k} />
              ))}
            </datalist>
          </div>

          <div>
            <label
              htmlFor={`track-bpm-${track.id}`}
              className="mb-1 block text-[10px] font-semibold tracking-wider text-[#6e778a] uppercase"
            >
              BPM
            </label>
            <input
              id={`track-bpm-${track.id}`}
              type="number"
              min={30}
              max={300}
              value={bpmDraft}
              onChange={(e) => setBpmDraft(e.target.value)}
              onBlur={commitBpm}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                }
              }}
              placeholder="120"
              className="w-full rounded-lg border border-white/12 bg-[#0a0b0e]/75 px-2.5 py-1.5 font-mono text-xs text-[#f5f7fa] placeholder-[#555e70] focus:border-blue-500/60 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* 2-Tab Switcher */}
      <div className="grid grid-cols-2 px-5">
        <button
          type="button"
          onClick={() => onSwitchTab('comments')}
          className={`flex cursor-pointer items-center justify-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition ${
            activeTab === 'comments'
              ? 'border-blue-500 text-[#f5f7fa]'
              : 'border-transparent text-[#6e778a] hover:text-[#cbd2df]'
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          <span>Kommentare</span>
          <span className="rounded-md bg-white/[0.08] px-1.5 py-0.2 font-mono text-[10px] text-[#98a1b3]">
            {commentCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSwitchTab('versions')}
          className={`flex cursor-pointer items-center justify-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition ${
            activeTab === 'versions'
              ? 'border-blue-500 text-[#f5f7fa]'
              : 'border-transparent text-[#6e778a] hover:text-[#cbd2df]'
          }`}
        >
          <GitBranch className="h-3.5 w-3.5" />
          <span>Versionen</span>
          <span className="rounded-md bg-white/[0.08] px-1.5 py-0.2 font-mono text-[10px] text-[#98a1b3]">
            v{track.versionCount}
          </span>
        </button>
      </div>
    </div>
  );
};
