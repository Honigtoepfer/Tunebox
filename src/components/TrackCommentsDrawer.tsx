import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  MessageSquare,
  Pencil,
  Play,
  Repeat,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useAudioPlayer } from '../context/AudioPlayerContext';
import type { CreateCommentInput, TrackComment, TrackItem } from '../types/tunebox';
import { formatTimecode, parseTimecode } from '../utils/comments';
import { formatRelativeDate } from '../utils/format';
import { InspectorTrackHeader, type InspectorTab } from './InspectorTrackHeader';

interface TrackCommentsDrawerProps {
  track: TrackItem;
  comments: TrackComment[];
  loading: boolean;
  allTracksInFolder: TrackItem[];
  coverUrl: string | null;
  onSwitchTab: (tab: InspectorTab) => void;
  onClose: () => void;
  onUpdateTrackMeta: (
    trackId: string,
    updates: { title?: string; musicalKey?: string; bpm?: number | null }
  ) => Promise<void>;
  onUploadCover: (trackId: string, file: File) => Promise<void>;
  onRemoveCover: (track: TrackItem) => Promise<void>;
  onAddComment: (trackId: string, input: CreateCommentInput) => Promise<void>;
  onUpdateComment: (
    trackId: string,
    commentId: string,
    input: CreateCommentInput
  ) => Promise<void>;
  onToggleResolved: (trackId: string, commentId: string, resolved: boolean) => Promise<void>;
  onDeleteComment: (trackId: string, commentId: string) => Promise<void>;
}

type ComposerMode = 'point' | 'range' | 'general';
type FilterMode = 'all' | 'open' | 'resolved';
type SortMode = 'timeline' | 'newest';

export const TrackCommentsDrawer: React.FC<TrackCommentsDrawerProps> = ({
  track,
  comments,
  loading,
  allTracksInFolder,
  coverUrl,
  onSwitchTab,
  onClose,
  onUpdateTrackMeta,
  onUploadCover,
  onRemoveCover,
  onAddComment,
  onUpdateComment,
  onToggleResolved,
  onDeleteComment,
}) => {
  const {
    currentTrack,
    currentTime,
    duration,
    waveformPeaks,
    loopRange,
    setLoopRange,
    playTrack,
    jumpToTime,
  } = useAudioPlayer();

  const isTrackLoaded = currentTrack?.id === track.id;

  const [mode, setMode] = useState<ComposerMode>('point');
  const [startInput, setStartInput] = useState('0:00');
  const [endInput, setEndInput] = useState('0:04');
  const [bodyInput, setBodyInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [sortMode, setSortMode] = useState<SortMode>('timeline');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');

  // Waveform drag selection state
  const waveRef = useRef<HTMLDivElement | null>(null);
  const dragAnchorRef = useRef<number | null>(null);
  const [dragSelection, setDragSelection] = useState<{ start: number; end: number } | null>(null);

  const visibleComments = useMemo(() => {
    const filtered = comments.filter((c) => {
      if (filterMode === 'open') return !c.resolved;
      if (filterMode === 'resolved') return c.resolved;
      return true;
    });

    filtered.sort((a, b) => {
      if (sortMode === 'newest') {
        return new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime();
      }
      // Timeline sort: timestamped items sorted ascending, general comments at the bottom
      const aHas = a.startTime !== null;
      const bHas = b.startTime !== null;
      if (aHas && bHas) {
        return a.startTime! - b.startTime!;
      }
      if (aHas) return -1;
      if (bHas) return 1;
      return new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime();
    });
    return filtered;
  }, [comments, filterMode, sortMode]);

  const timeFromClientX = (clientX: number): number => {
    const el = waveRef.current;
    if (!el || duration <= 0) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.round(ratio * duration * 10) / 10;
  };

  const handleWavePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isTrackLoaded || duration <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const t = timeFromClientX(e.clientX);
    dragAnchorRef.current = t;
    setDragSelection({ start: t, end: t });
  };

  const handleWavePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragAnchorRef.current === null) return;
    const t = timeFromClientX(e.clientX);
    setDragSelection({
      start: Math.min(dragAnchorRef.current, t),
      end: Math.max(dragAnchorRef.current, t),
    });
  };

  const handleWavePointerUp = () => {
    if (dragAnchorRef.current === null || !dragSelection) {
      dragAnchorRef.current = null;
      setDragSelection(null);
      return;
    }

    const { start, end } = dragSelection;
    dragAnchorRef.current = null;
    setDragSelection(null);

    if (end - start >= 0.4) {
      setMode('range');
      setStartInput(formatTimecode(start, true));
      setEndInput(formatTimecode(end, true));
      void jumpToTime(track, allTracksInFolder, start, null);
    } else {
      setMode('point');
      setStartInput(formatTimecode(start, true));
      void jumpToTime(track, allTracksInFolder, start, null);
    }
  };

  const captureCurrentToStart = () => {
    const val = isTrackLoaded ? currentTime : 0;
    setStartInput(formatTimecode(val, true));
  };

  const captureCurrentToEnd = () => {
    const val = isTrackLoaded ? currentTime : 0;
    setEndInput(formatTimecode(val, true));
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = bodyInput.trim();
    if (!trimmed) {
      setFormError('Bitte einen Kommentar eingeben.');
      return;
    }

    let startTime: number | null = null;
    let endTime: number | null = null;

    if (mode === 'point') {
      startTime = parseTimecode(startInput);
      if (startTime === null) {
        setFormError('Bitte gültigen Zeitpunkt eingeben (z. B. 0:42).');
        return;
      }
    } else if (mode === 'range') {
      startTime = parseTimecode(startInput);
      endTime = parseTimecode(endInput);
      if (startTime === null || endTime === null) {
        setFormError('Bitte Start- und Endzeit eingeben (z. B. 0:10 bis 0:25).');
        return;
      }
      if (endTime < startTime) {
        [startTime, endTime] = [endTime, startTime];
      }
      if (endTime - startTime < 0.2) {
        setFormError('Der Abschnitt muss mindestens 0,2 Sekunden lang sein.');
        return;
      }
    }

    setFormError(null);
    setSubmitting(true);
    try {
      await onAddComment(track.id, {
        content: trimmed,
        startTime,
        endTime,
        versionNumber: track.versionCount,
      });
      setBodyInput('');
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Kommentar konnte nicht gespeichert werden.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (c: TrackComment) => {
    setEditingId(c.id);
    setEditBody(c.content);
    setEditStart(c.startTime !== null ? formatTimecode(c.startTime, true) : '');
    setEditEnd(c.endTime !== null ? formatTimecode(c.endTime, true) : '');
  };

  const commitEdit = async (c: TrackComment) => {
    const trimmed = editBody.trim();
    if (!trimmed) return;
    const s = editStart.trim() ? parseTimecode(editStart) : null;
    const e = editEnd.trim() ? parseTimecode(editEnd) : null;
    await onUpdateComment(track.id, c.id, {
      content: trimmed,
      startTime: s,
      endTime: s !== null ? e : null,
      versionNumber: c.versionNumber,
    });
    setEditingId(null);
  };

  const toggleRangeLoop = (c: TrackComment) => {
    if (c.startTime === null || c.endTime === null) return;
    const isThisLooping =
      isTrackLoaded &&
      loopRange !== null &&
      Math.abs(loopRange.start - c.startTime) < 0.15 &&
      Math.abs(loopRange.end - c.endTime) < 0.15;

    if (isThisLooping) {
      setLoopRange(null);
    } else {
      void jumpToTime(track, allTracksInFolder, c.startTime, c.endTime);
    }
  };

  const progressRatio =
    isTrackLoaded && duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="fixed inset-0 bg-black/55 backdrop-blur-[2px]" onClick={onClose} />

      <aside className="studio-surface relative z-10 flex h-full w-full max-w-md flex-col border-y-0 border-r-0 shadow-2xl">
        <InspectorTrackHeader
          track={track}
          activeTab="comments"
          commentCount={comments.length}
          coverUrl={coverUrl}
          onSwitchTab={onSwitchTab}
          onClose={onClose}
          onUpdateTrackMeta={onUpdateTrackMeta}
          onUploadCover={onUploadCover}
          onRemoveCover={onRemoveCover}
        />

        {/* Scrollable Content */}
        <div className={`flex-1 space-y-4 overflow-y-auto p-5 ${currentTrack ? 'pb-28' : ''}`}>
          {/* Interactive Range-Select Mini-Waveform */}
          {isTrackLoaded && duration > 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#0a0b0e]/75 p-3">
              <div className="mb-1.5 flex items-center justify-between text-[10px] text-[#98a1b3]">
                <span>Klicken = Zeitpunkt · Ziehen = Abschnitt markieren</span>
                <span className="font-mono text-[#cbd2df]">
                  {formatTimecode(currentTime)} / {formatTimecode(duration)}
                </span>
              </div>

              <div
                ref={waveRef}
                onPointerDown={handleWavePointerDown}
                onPointerMove={handleWavePointerMove}
                onPointerUp={handleWavePointerUp}
                className="relative flex h-12 cursor-crosshair items-center gap-[2px] rounded-lg px-1 py-1 select-none"
              >
                {/* Existing range comment highlights */}
                {comments
                  .filter((c) => !c.resolved && c.startTime !== null && c.endTime !== null)
                  .map((c) => {
                    const leftPct = Math.min(100, (c.startTime! / duration) * 100);
                    const widthPct = Math.max(
                      1.5,
                      Math.min(100 - leftPct, ((c.endTime! - c.startTime!) / duration) * 100)
                    );
                    return (
                      <div
                        key={c.id}
                        className="pointer-events-none absolute inset-y-1 rounded bg-amber-500/20 ring-1 ring-amber-400/35"
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      />
                    );
                  })}

                {/* Active drag selection band */}
                {dragSelection && dragSelection.end - dragSelection.start > 0.1 && (
                  <div
                    className="pointer-events-none absolute inset-y-0.5 rounded bg-blue-500/30 ring-1 ring-blue-400"
                    style={{
                      left: `${(dragSelection.start / duration) * 100}%`,
                      width: `${((dragSelection.end - dragSelection.start) / duration) * 100}%`,
                    }}
                  />
                )}

                {/* Waveform Bars */}
                {waveformPeaks.map((peak, idx) => {
                  const played = (idx + 0.5) / waveformPeaks.length <= progressRatio;
                  return (
                    <div
                      key={idx}
                      className="relative z-10 flex-1 rounded-full"
                      style={{
                        height: `${Math.max(18, Math.round(peak * 100))}%`,
                        backgroundColor: played ? '#3b82f6' : 'rgba(255, 255, 255, 0.2)',
                      }}
                    />
                  );
                })}

                {/* Point comment pins */}
                {comments
                  .filter((c) => !c.resolved && c.startTime !== null && c.endTime === null)
                  .map((c) => {
                    const leftPct = Math.min(99, Math.max(1, (c.startTime! / duration) * 100));
                    return (
                      <div
                        key={c.id}
                        title={`${formatTimecode(c.startTime!)}: ${c.content}`}
                        className="pointer-events-none absolute bottom-0.5 z-20 h-2 w-2 -translate-x-1/2 rounded-full bg-amber-400 ring-2 ring-[#0a0b0e]"
                        style={{ left: `${leftPct}%` }}
                      />
                    );
                  })}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0a0b0e]/65 px-3.5 py-2.5">
              <span className="text-xs text-[#98a1b3]">
                Track abspielen, um direkt in der Waveform zu markieren
              </span>
              <button
                type="button"
                onClick={() => void playTrack(track, allTracksInFolder, null)}
                className="primary-button flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
              >
                <Play className="h-3 w-3" />
                Abspielen
              </button>
            </div>
          )}

          {/* Comment Composer */}
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-xl border border-white/10 bg-[#0a0b0e]/60 p-3.5"
          >
            {/* Mode Toggle */}
            <div className="mb-3 grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-[#0a0b0e] p-0.5">
              {(
                [
                  ['point', 'Zeitpunkt'],
                  ['range', 'Abschnitt'],
                  ['general', 'Allgemein'],
                ] as Array<[ComposerMode, string]>
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`cursor-pointer rounded-md py-1.5 text-[11px] font-semibold transition ${
                    mode === m
                      ? 'bg-blue-600 text-white'
                      : 'text-[#98a1b3] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {mode === 'point' && (
              <div className="mb-2.5 flex items-center gap-2">
                <label className="text-[11px] text-[#98a1b3]">Bei:</label>
                <input
                  type="text"
                  value={startInput}
                  onChange={(e) => setStartInput(e.target.value)}
                  placeholder="0:42"
                  className="w-20 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 font-mono text-xs text-white focus:border-blue-500/60 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={captureCurrentToStart}
                  title="Aktuelle Player-Position übernehmen"
                  className="cursor-pointer rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-[#cbd2df] hover:bg-white/[0.1] hover:text-white"
                >
                  Jetzt ({formatTimecode(isTrackLoaded ? currentTime : 0)})
                </button>
              </div>
            )}

            {mode === 'range' && (
              <div className="mb-2.5 flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1">
                  <span className="text-[11px] text-[#98a1b3]">Von:</span>
                  <input
                    type="text"
                    value={startInput}
                    onChange={(e) => setStartInput(e.target.value)}
                    placeholder="0:10"
                    className="w-18 rounded-lg border border-white/12 bg-white/[0.04] px-2 py-1 font-mono text-xs text-white focus:border-blue-500/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={captureCurrentToStart}
                    className="cursor-pointer rounded-md bg-white/[0.06] px-1.5 py-1 text-[10px] text-[#cbd2df] hover:bg-white/[0.12]"
                  >
                    Jetzt
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <span className="text-[11px] text-[#98a1b3]">Bis:</span>
                  <input
                    type="text"
                    value={endInput}
                    onChange={(e) => setEndInput(e.target.value)}
                    placeholder="0:25"
                    className="w-18 rounded-lg border border-white/12 bg-white/[0.04] px-2 py-1 font-mono text-xs text-white focus:border-blue-500/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={captureCurrentToEnd}
                    className="cursor-pointer rounded-md bg-white/[0.06] px-1.5 py-1 text-[10px] text-[#cbd2df] hover:bg-white/[0.12]"
                  >
                    Jetzt
                  </button>
                </div>
              </div>
            )}

            <textarea
              rows={2}
              value={bodyInput}
              onChange={(e) => setBodyInput(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              placeholder={
                mode === 'point'
                  ? 'Feedback zu dieser Stelle schreiben… (Strg+Enter)'
                  : mode === 'range'
                    ? 'Feedback zu diesem Abschnitt schreiben… (Strg+Enter)'
                    : 'Allgemeinen Mix-Hinweis oder Notiz schreiben…'
              }
              className="w-full resize-none rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-[#f5f7fa] placeholder-[#6e778a] focus:border-blue-500/60 focus:outline-none"
            />

            {formError && <p className="mt-1.5 text-[11px] text-rose-300">{formError}</p>}

            <div className="mt-2.5 flex items-center justify-between">
              <span className="font-mono text-[10px] text-[#6e778a]">
                Markiert für v{track.versionCount}
              </span>
              <button
                type="submit"
                disabled={submitting || !bodyInput.trim()}
                className="primary-button flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Kommentieren
              </button>
            </div>
          </form>

          {/* Filter & Sort Controls */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {(
                [
                  ['all', 'Alle'],
                  ['open', 'Offen'],
                  ['resolved', 'Erledigt'],
                ] as Array<[FilterMode, string]>
              ).map(([f, label]) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilterMode(f)}
                  className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                    filterMode === f
                      ? 'bg-white/[0.12] text-white'
                      : 'text-[#6e778a] hover:text-[#cbd2df]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setSortMode((s) => (s === 'timeline' ? 'newest' : 'timeline'))}
              className="flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 text-[11px] text-[#98a1b3] hover:text-white"
            >
              <ArrowUpDown className="h-3 w-3" />
              {sortMode === 'timeline' ? 'Nach Zeit' : 'Neueste'}
            </button>
          </div>

          {/* Comments List */}
          {loading ? (
            <div className="flex items-center justify-center py-10 text-xs text-[#98a1b3]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-blue-400" />
              Lade Kommentare…
            </div>
          ) : visibleComments.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/12 px-4 py-8 text-center">
              <MessageSquare className="mx-auto mb-2 h-5 w-5 text-[#6e778a]" />
              <div className="text-xs font-medium text-[#cbd2df]">Keine Kommentare vorhanden</div>
              <div className="mt-1 text-[11px] text-[#6e778a]">
                Markiere oben einen Zeitpunkt oder Abschnitt und hinterlasse eine Notiz.
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleComments.map((c) => {
                const isRange = c.startTime !== null && c.endTime !== null;
                const isPoint = c.startTime !== null && c.endTime === null;
                const isNearPlayhead =
                  isTrackLoaded &&
                  c.startTime !== null &&
                  (isRange
                    ? currentTime >= c.startTime && currentTime <= c.endTime!
                    : Math.abs(currentTime - c.startTime) <= 1.2);
                const isThisLooping =
                  isTrackLoaded &&
                  isRange &&
                  loopRange !== null &&
                  Math.abs(loopRange.start - c.startTime!) < 0.15 &&
                  Math.abs(loopRange.end - c.endTime!) < 0.15;
                const isEditing = editingId === c.id;

                return (
                  <div
                    key={c.id}
                    className={`rounded-xl border p-3.5 transition ${
                      c.resolved
                        ? 'border-white/[0.06] bg-white/[0.015] opacity-70'
                        : isNearPlayhead
                          ? 'border-blue-500/55 bg-blue-500/10'
                          : 'border-white/10 bg-white/[0.03]'
                    }`}
                  >
                    {/* Header Row: Timestamp Pill + Version + Loop + Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(isPoint || isRange) && (
                          <button
                            type="button"
                            onClick={() =>
                              void jumpToTime(track, allTracksInFolder, c.startTime!, null)
                            }
                            title="Zu dieser Stelle springen & abspielen"
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold transition ${
                              isRange
                                ? 'bg-amber-500/18 text-amber-300 hover:bg-amber-500/30'
                                : 'bg-blue-500/18 text-blue-300 hover:bg-blue-500/30'
                            }`}
                          >
                            <Play className="h-2.5 w-2.5" />
                            {isRange
                              ? `${formatTimecode(c.startTime!)} – ${formatTimecode(c.endTime!)}`
                              : formatTimecode(c.startTime!)}
                          </button>
                        )}

                        {isRange && (
                          <button
                            type="button"
                            onClick={() => toggleRangeLoop(c)}
                            title={
                              isThisLooping
                                ? 'Abschnitt-Loop beenden'
                                : 'Diesen Abschnitt in Endlosschleife abspielen'
                            }
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition ${
                              isThisLooping
                                ? 'border-blue-500 bg-blue-600 text-white'
                                : 'border-white/12 bg-white/[0.04] text-[#98a1b3] hover:text-white'
                            }`}
                          >
                            <Repeat className="h-2.5 w-2.5" />
                            Loop
                          </button>
                        )}

                        {!isPoint && !isRange && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-[#98a1b3]">
                            <Clock className="h-2.5 w-2.5" />
                            Allgemein
                          </span>
                        )}

                        {c.versionNumber !== null && (
                          <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-[#98a1b3]">
                            v{c.versionNumber}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void onToggleResolved(track.id, c.id, !c.resolved)}
                          title={c.resolved ? 'Wieder öffnen' : 'Als erledigt markieren'}
                          className={`cursor-pointer rounded-md p-1 transition ${
                            c.resolved
                              ? 'text-emerald-400 hover:bg-white/10'
                              : 'text-[#6e778a] hover:bg-white/10 hover:text-emerald-400'
                          }`}
                        >
                          {c.resolved ? (
                            <RotateCcw className="h-3.5 w-3.5" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => startEdit(c)}
                          title="Bearbeiten"
                          className="cursor-pointer rounded-md p-1 text-[#6e778a] hover:bg-white/10 hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => void onDeleteComment(track.id, c.id)}
                          title="Löschen"
                          className="cursor-pointer rounded-md p-1 text-[#6e778a] hover:bg-rose-500/20 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Content or Inline Editor */}
                    {isEditing ? (
                      <div className="mt-2.5 space-y-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editStart}
                            onChange={(e) => setEditStart(e.target.value)}
                            placeholder="Start (z. B. 0:12)"
                            className="w-24 rounded-lg border border-white/12 bg-[#0a0b0e] px-2 py-1 font-mono text-xs text-white focus:outline-none"
                          />
                          <input
                            type="text"
                            value={editEnd}
                            onChange={(e) => setEditEnd(e.target.value)}
                            placeholder="Ende (optional)"
                            className="w-24 rounded-lg border border-white/12 bg-[#0a0b0e] px-2 py-1 font-mono text-xs text-white focus:outline-none"
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={editBody}
                          onChange={(e) => setEditBody(e.target.value)}
                          className="w-full resize-none rounded-lg border border-blue-500/50 bg-[#0a0b0e] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="flex cursor-pointer items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-[#cbd2df]"
                          >
                            <X className="h-3 w-3" /> Abbrechen
                          </button>
                          <button
                            type="button"
                            onClick={() => void commitEdit(c)}
                            className="flex cursor-pointer items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white"
                          >
                            <Check className="h-3 w-3" /> Speichern
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p
                          className={`mt-2 text-xs leading-relaxed ${
                            c.resolved ? 'line-through text-[#98a1b3]' : 'text-[#e5e9f2]'
                          }`}
                        >
                          {c.content}
                        </p>
                        <div className="mt-2 flex items-center justify-between text-[10px] text-[#6e778a]">
                          <span>{c.authorName}</span>
                          <span>{formatRelativeDate(c.createdTime)}</span>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
