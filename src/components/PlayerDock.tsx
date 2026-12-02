import React, { useRef, useState } from 'react';
import {
  Disc3,
  GitBranch,
  ListMusic,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAudioPlayer } from '../context/AudioPlayerContext';
import type { TrackComment, TrackItem } from '../types/tunebox';
import { formatTimecode } from '../utils/comments';
import { formatDuration, getTrackDisplayTitle } from '../utils/format';

interface PlayerDockProps {
  comments: TrackComment[];
  coverUrl: string | null;
  currentFolderTracks: TrackItem[];
  onOpenVersionsForTrack: (track: TrackItem) => void;
  onOpenCommentsForTrack: (track: TrackItem) => void;
}

export const PlayerDock: React.FC<PlayerDockProps> = ({
  comments,
  coverUrl,
  currentFolderTracks,
  onOpenVersionsForTrack,
  onOpenCommentsForTrack,
}) => {
  const {
    queue,
    upNextQueue,
    currentTrack,
    currentVersion,
    isPlaying,
    isLoading,
    error,
    currentTime,
    duration,
    volume,
    isMuted,
    shuffle,
    repeat,
    waveformPeaks,
    loopRange,
    setLoopRange,
    playTrack,
    playUpNextItem,
    removeFromUpNext,
    clearUpNext,
    resetQueue,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
  } = useAudioPlayer();

  const [queueOpen, setQueueOpen] = useState(false);
  const waveformRef = useRef<HTMLDivElement | null>(null);
  const isScrubbingRef = useRef(false);

  if (!currentTrack) return null;

  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  const seekAtPointer = (clientX: number) => {
    const el = waveformRef.current;
    if (!el || duration <= 0) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    seek(ratio * duration);
  };

  const versionLabel = currentVersion
    ? `v${currentVersion.versionNumber} · Vorschau`
    : `v${currentTrack.versionCount}`;

  const openTimestampedComments = comments.filter((c) => !c.resolved && c.startTime !== null);

  return (
    <div className="fixed inset-x-0 bottom-3 z-50 px-3 sm:bottom-4 sm:px-6">
      <div className="relative mx-auto max-w-6xl">
        {/* Queue Popover */}
        {queueOpen && (
          <div className="studio-surface absolute right-0 bottom-full mb-3 w-full max-w-sm rounded-2xl p-3.5 shadow-2xl">
            <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#f5f7fa]">
                <ListMusic className="h-4 w-4 text-blue-400" />
                <span>Wiedergabeliste</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => resetQueue(currentFolderTracks)}
                  title="Warteschlange auf aktuellen Ordner zurücksetzen"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#98a1b3] transition hover:bg-white/10 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  Zurücksetzen
                </button>
                <button
                  type="button"
                  onClick={() => setQueueOpen(false)}
                  aria-label="Wiedergabeliste schließen"
                  className="cursor-pointer rounded-lg p-1 text-[#98a1b3] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
              {/* Aktueller Track */}
              <div>
                <div className="mb-1 px-1 text-[10px] font-semibold tracking-wider text-[#6e778a] uppercase">
                  Läuft gerade
                </div>
                <div className="flex items-center justify-between gap-2 rounded-lg bg-blue-600/20 px-2.5 py-2 text-xs text-white">
                  <span className="truncate font-semibold">
                    {getTrackDisplayTitle(currentTrack)}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-blue-300">
                    v{currentTrack.versionCount}
                  </span>
                </div>
              </div>

              {/* Als Nächstes (gestapelte Cross-Folder Queue) */}
              {upNextQueue.length > 0 && (
                <div>
                  <div className="mb-1 flex items-center justify-between px-1">
                    <span className="text-[10px] font-semibold tracking-wider text-blue-300 uppercase">
                      Als Nächstes ({upNextQueue.length})
                    </span>
                    <button
                      type="button"
                      onClick={clearUpNext}
                      className="cursor-pointer text-[10px] font-medium text-[#98a1b3] hover:text-white"
                    >
                      Leeren
                    </button>
                  </div>
                  <div className="space-y-1">
                    {upNextQueue.map((item, idx) => (
                      <div
                        key={item.queueId}
                        className="group flex items-center justify-between gap-1.5 rounded-lg border border-blue-500/20 bg-blue-500/[0.08] px-2 py-1.5 text-xs text-[#e5e9f2] transition hover:bg-blue-500/[0.15]"
                      >
                        <button
                          type="button"
                          onClick={() => void playUpNextItem(item.queueId)}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                        >
                          <span className="w-4 font-mono text-[10px] text-blue-300">
                            {idx + 1}
                          </span>
                          <span className="truncate font-medium">
                            {getTrackDisplayTitle(item.track)}
                          </span>
                        </button>
                        <span className="shrink-0 font-mono text-[10px] text-blue-300">
                          v{item.track.versionCount}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeFromUpNext(item.queueId)}
                          aria-label={`${getTrackDisplayTitle(item.track)} aus Warteschlange entfernen`}
                          className="cursor-pointer rounded p-0.5 text-[#98a1b3] hover:bg-white/10 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Weiter aus Ordner */}
              {queue.length > 0 && (
                <div>
                  <div className="mb-1 px-1 text-[10px] font-semibold tracking-wider text-[#6e778a] uppercase">
                    Weiter aus Ordner ({queue.length})
                  </div>
                  <div className="space-y-1">
                    {queue.map((item, idx) => {
                      const active = item.id === currentTrack.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => void playTrack(item, queue, null)}
                          className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                            active
                              ? 'bg-white/[0.09] text-white'
                              : 'text-[#98a1b3] hover:bg-white/[0.06] hover:text-white'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="w-4 font-mono text-[10px] text-[#6e778a]">
                              {idx + 1}
                            </span>
                            <span className="truncate font-medium">
                              {getTrackDisplayTitle(item)}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] text-blue-300">
                            v{item.versionCount}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Main Floating Dock */}
        <div className="studio-surface rounded-2xl px-4 py-3 shadow-2xl shadow-black/75">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-5">
            {/* Left: Cover Square + Track Info */}
            <div className="flex min-w-0 items-center gap-3 md:w-64 lg:w-72">
              <button
                type="button"
                onClick={() => onOpenCommentsForTrack(currentTrack)}
                title="Track-Details & Cover öffnen"
                className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-white/12 bg-white/[0.05] text-blue-400"
              >
                {coverUrl ? (
                  <img
                    src={coverUrl}
                    alt={`Cover für ${currentTrack.name}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Disc3
                    className={`h-5 w-5 ${isPlaying ? 'animate-spin' : ''}`}
                    style={{ animationDuration: '6s' }}
                  />
                )}
              </button>

              <div className="min-w-0 flex-1">
                <div
                  className="truncate text-sm font-semibold text-[#f5f7fa]"
                  title={currentTrack.name}
                >
                  {getTrackDisplayTitle(currentTrack)}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenVersionsForTrack(currentTrack)}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                      currentVersion
                        ? 'bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                        : 'bg-blue-500/18 text-blue-300 hover:bg-blue-500/30'
                    }`}
                  >
                    <GitBranch className="h-2.5 w-2.5" />
                    {versionLabel}
                  </button>

                  {(currentTrack.musicalKey || currentTrack.bpm) && (
                    <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-[#98a1b3]">
                      {[
                        currentTrack.musicalKey || null,
                        currentTrack.bpm ? `${currentTrack.bpm} BPM` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  )}

                  {loopRange && (
                    <button
                      type="button"
                      onClick={() => setLoopRange(null)}
                      title="Abschnitt-Loop beenden"
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-blue-600/25 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blue-200 hover:bg-blue-600/40"
                    >
                      <Repeat className="h-2.5 w-2.5" />
                      {formatTimecode(loopRange.start)}–{formatTimecode(loopRange.end)}
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}

                  {error && <span className="truncate text-[10px] text-rose-300">{error}</span>}
                </div>
              </div>
            </div>

            {/* Center: Transport + Interactive Waveform Scrubber */}
            <div className="flex flex-1 flex-col items-center gap-1.5">
              <div className="flex items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  title="Zufallswiedergabe"
                  className={`cursor-pointer rounded-lg p-1.5 transition ${
                    shuffle ? 'text-blue-400' : 'text-[#6e778a] hover:text-white'
                  }`}
                >
                  <Shuffle className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => void prevTrack()}
                  title="Vorheriger Track"
                  className="cursor-pointer rounded-lg p-1.5 text-[#cbd2df] transition hover:bg-white/10 hover:text-white"
                >
                  <SkipBack className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => void togglePlay()}
                  title={isPlaying ? 'Pause (Leertaste)' : 'Abspielen (Leertaste)'}
                  className="primary-button flex h-9 w-9 cursor-pointer items-center justify-center rounded-full"
                >
                  {isLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="h-4 w-4" />
                  ) : (
                    <Play className="ml-0.5 h-4 w-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void nextTrack()}
                  title="Nächster Track"
                  className="cursor-pointer rounded-lg p-1.5 text-[#cbd2df] transition hover:bg-white/10 hover:text-white"
                >
                  <SkipForward className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={cycleRepeat}
                  title={`Wiederholen: ${repeat === 'off' ? 'Aus' : repeat === 'all' ? 'Alle' : 'Einzeln'}`}
                  className={`cursor-pointer rounded-lg p-1.5 transition ${
                    repeat !== 'off' ? 'text-blue-400' : 'text-[#6e778a] hover:text-white'
                  }`}
                >
                  {repeat === 'one' ? (
                    <Repeat1 className="h-4 w-4" />
                  ) : (
                    <Repeat className="h-4 w-4" />
                  )}
                </button>
              </div>

              {/* Waveform Scrubber with Comment Pins & Range Highlights */}
              <div className="flex w-full max-w-xl items-center gap-2.5">
                <span className="w-9 text-right font-mono text-[10px] text-[#98a1b3]">
                  {formatDuration(currentTime)}
                </span>

                <div
                  ref={waveformRef}
                  role="slider"
                  aria-label="Audio-Fortschritt"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(duration)}
                  aria-valuenow={Math.round(currentTime)}
                  onPointerDown={(e) => {
                    isScrubbingRef.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    seekAtPointer(e.clientX);
                  }}
                  onPointerMove={(e) => {
                    if (isScrubbingRef.current) seekAtPointer(e.clientX);
                  }}
                  onPointerUp={() => {
                    isScrubbingRef.current = false;
                  }}
                  className="relative flex h-7 flex-1 cursor-pointer items-center gap-[2px] py-1 select-none"
                >
                  {/* Range Comment Bands */}
                  {duration > 0 &&
                    openTimestampedComments
                      .filter((c) => c.endTime !== null)
                      .map((c) => {
                        const leftPct = Math.min(100, (c.startTime! / duration) * 100);
                        const widthPct = Math.max(
                          1.5,
                          Math.min(100 - leftPct, ((c.endTime! - c.startTime!) / duration) * 100)
                        );
                        return (
                          <div
                            key={c.id}
                            title={`${formatTimecode(c.startTime!)}–${formatTimecode(c.endTime!)}: ${c.content}`}
                            className="pointer-events-none absolute inset-y-0.5 rounded bg-amber-500/20"
                            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          />
                        );
                      })}

                  {waveformPeaks.map((peak, idx) => {
                    const barPos = (idx + 0.5) / waveformPeaks.length;
                    const played = barPos <= progressRatio;
                    return (
                      <div
                        key={idx}
                        className="relative z-10 flex-1 rounded-full transition-colors duration-100"
                        style={{
                          height: `${Math.max(18, Math.round(peak * 100))}%`,
                          backgroundColor: played ? '#3b82f6' : 'rgba(255, 255, 255, 0.16)',
                        }}
                      />
                    );
                  })}

                  {/* Point / Range Start Pins */}
                  {duration > 0 &&
                    openTimestampedComments.map((c) => {
                      const leftPct = Math.min(99, Math.max(1, (c.startTime! / duration) * 100));
                      return (
                        <div
                          key={c.id}
                          title={`${formatTimecode(c.startTime!)}: ${c.content}`}
                          className={`pointer-events-none absolute bottom-0 z-20 h-1.5 w-1.5 -translate-x-1/2 rounded-full ring-1 ring-[#0a0b0e] ${
                            c.endTime !== null ? 'bg-amber-400' : 'bg-blue-400'
                          }`}
                          style={{ left: `${leftPct}%` }}
                        />
                      );
                    })}
                </div>

                <span className="w-9 font-mono text-[10px] text-[#98a1b3]">
                  {formatDuration(duration)}
                </span>
              </div>
            </div>

            {/* Right: Comments, Queue & Volume */}
            <div className="hidden items-center justify-end gap-2 md:flex md:w-56 lg:w-64">
              <button
                type="button"
                onClick={() => onOpenCommentsForTrack(currentTrack)}
                title="Kommentare & Details öffnen"
                className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-[#98a1b3] transition hover:border-white/20 hover:text-white"
              >
                <MessageSquare className="h-3.5 w-3.5 text-blue-400" />
                <span className="font-mono text-[11px]">{comments.length}</span>
              </button>

              <button
                type="button"
                onClick={() => setQueueOpen((o) => !o)}
                title="Wiedergabeliste anzeigen"
                className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  queueOpen || upNextQueue.length > 0
                    ? 'border-blue-500/45 bg-blue-500/18 text-white'
                    : 'border-white/10 bg-white/[0.04] text-[#98a1b3] hover:text-white'
                }`}
              >
                <ListMusic className="h-3.5 w-3.5" />
                <span className="font-mono text-[11px]">{queue.length}</span>
                {upNextQueue.length > 0 && (
                  <span className="rounded bg-blue-500 px-1 py-0.2 font-mono text-[10px] font-semibold text-white">
                    +{upNextQueue.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={toggleMute}
                title={isMuted ? 'Ton an' : 'Stummschalten'}
                className="cursor-pointer rounded-lg p-1.5 text-[#98a1b3] hover:text-white"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4 text-rose-400" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>

              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={isMuted ? 0 : volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="Lautstärke"
                className="tunebox-slider w-16 lg:w-20"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
