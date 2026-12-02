import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { DriveBackend, RepeatMode, TrackItem, TrackVersion } from '../types/tunebox';
import { extractWaveformPeaks, getFallbackWaveform } from '../utils/waveform';

export interface UpNextItem {
  queueId: string;
  track: TrackItem;
}

interface AudioPlayerContextValue {
  queue: TrackItem[];
  upNextQueue: UpNextItem[];
  currentTrack: TrackItem | null;
  currentVersion: TrackVersion | null;
  isPlaying: boolean;
  isLoading: boolean;
  error: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  waveformPeaks: number[];
  loopRange: { start: number; end: number } | null;
  playTrack: (track: TrackItem, nextQueue?: TrackItem[], version?: TrackVersion | null) => Promise<void>;
  addToUpNext: (track: TrackItem) => void;
  playUpNextItem: (queueId: string) => Promise<void>;
  removeFromUpNext: (queueId: string) => void;
  clearUpNext: () => void;
  resetQueue: (folderTracks?: TrackItem[]) => void;
  jumpToTime: (
    track: TrackItem,
    nextQueue: TrackItem[] | undefined,
    startTime: number,
    loopEnd?: number | null,
    version?: TrackVersion | null
  ) => Promise<void>;
  setLoopRange: (range: { start: number; end: number } | null) => void;
  togglePlay: () => Promise<void>;
  nextTrack: () => Promise<void>;
  prevTrack: () => Promise<void>;
  seek: (seconds: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  updateCurrentTrackMeta: (updated: Partial<TrackItem> & { id: string }) => void;
  stopAndClear: () => void;
  getAudioEnergy: () => number;
}

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

interface AudioPlayerProviderProps {
  backend: DriveBackend | null;
  children: React.ReactNode;
}

export const AudioPlayerProvider: React.FC<AudioPlayerProviderProps> = ({ backend, children }) => {
  const [queue, setQueue] = useState<TrackItem[]>([]);
  const [upNextQueue, setUpNextQueue] = useState<UpNextItem[]>([]);
  const [currentTrack, setCurrentTrack] = useState<TrackItem | null>(null);
  const [currentVersion, setCurrentVersion] = useState<TrackVersion | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('all');
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>(() => getFallbackWaveform('idle', 72));
  const [loopRange, setLoopRange] = useState<{ start: number; end: number } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const freqDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const smoothedEnergyRef = useRef(0);
  const loadSeqRef = useRef(0);
  const lastContextTrackIdRef = useRef<string | null>(null);

  // Refs for latest state inside event listeners
  const stateRef = useRef({
    queue,
    upNextQueue,
    currentTrack,
    currentVersion,
    shuffle,
    repeat,
    isPlaying,
    loopRange,
  });
  stateRef.current = {
    queue,
    upNextQueue,
    currentTrack,
    currentVersion,
    shuffle,
    repeat,
    isPlaying,
    loopRange,
  };

  const ensureAudioElement = useCallback(() => {
    if (!audioRef.current) {
      const audio = new Audio();
      audio.preload = 'auto';
      audio.volume = volume;
      audio.muted = isMuted;
      audioRef.current = audio;
    }
    return audioRef.current;
  }, [isMuted, volume]);

  const ensureAnalyser = useCallback(() => {
    const audio = ensureAudioElement();
    if (analyserRef.current && audioCtxRef.current) {
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      freqDataRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    } catch {
      // Fallback gracefully if Web Audio graph fails
    }
  }, [ensureAudioElement]);

  const playTrack = useCallback(
    async (
      track: TrackItem,
      nextQueue?: TrackItem[],
      version: TrackVersion | null = null,
      initialStartTime = 0,
      initialLoopRange: { start: number; end: number } | null = null,
      options?: { preserveQueue?: boolean }
    ) => {
      if (!backend) return;
      const seq = ++loadSeqRef.current;

      if (!options?.preserveQueue) {
        if (nextQueue) {
          setQueue(nextQueue);
          lastContextTrackIdRef.current = track.id;
        } else if (stateRef.current.queue.some((t) => t.id === track.id)) {
          lastContextTrackIdRef.current = track.id;
        } else {
          setQueue((prev) => [...prev, track]);
          lastContextTrackIdRef.current = track.id;
        }
      }

      setCurrentTrack(track);
      setCurrentVersion(version);
      setLoopRange(initialLoopRange);
      setError(null);
      setIsLoading(true);
      setCurrentTime(initialStartTime);
      setDuration(0);
      setWaveformPeaks(getFallbackWaveform(`${track.id}:${version?.id ?? 'current'}`, 72));

      try {
        const audio = ensureAudioElement();
        ensureAnalyser();
        audio.pause();

        const blob = await backend.fetchAudioBlob(track.id, version?.id);
        if (seq !== loadSeqRef.current) return;

        // Extract waveform asynchronously without blocking playback start
        void extractWaveformPeaks(blob, `${track.id}:${version?.id ?? 'current'}`, 72).then(
          (peaks) => {
            if (seq === loadSeqRef.current) {
              setWaveformPeaks(peaks);
            }
          }
        );

        if (objectUrlRef.current) {
          URL.revokeObjectURL(objectUrlRef.current);
          objectUrlRef.current = null;
        }

        const nextUrl = URL.createObjectURL(blob);
        objectUrlRef.current = nextUrl;
        audio.src = nextUrl;
        audio.currentTime = Math.max(0, initialStartTime);

        await audio.play();
        if (seq === loadSeqRef.current) {
          if (initialStartTime > 0 && Math.abs(audio.currentTime - initialStartTime) > 0.3) {
            audio.currentTime = initialStartTime;
          }
          setIsPlaying(true);
          setIsLoading(false);
        }
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        setIsPlaying(false);
        setIsLoading(false);
        setError(err instanceof Error ? err.message : 'Wiedergabe fehlgeschlagen.');
      }
    },
    [backend, ensureAnalyser, ensureAudioElement]
  );

  const jumpToTime = useCallback(
    async (
      track: TrackItem,
      nextQueue: TrackItem[] | undefined,
      startTime: number,
      loopEnd: number | null = null,
      version: TrackVersion | null = null
    ) => {
      const targetStart = Math.max(0, startTime);
      const nextLoop =
        loopEnd !== null && loopEnd > targetStart + 0.1
          ? { start: targetStart, end: loopEnd }
          : null;

      const sameTrack = stateRef.current.currentTrack?.id === track.id;
      const sameVersion =
        (version === null && stateRef.current.currentVersion === null) ||
        (version !== null && stateRef.current.currentVersion?.id === version.id);

      const audio = audioRef.current;
      if (sameTrack && sameVersion && audio && audio.src) {
        ensureAnalyser();
        setLoopRange(nextLoop);
        const clamped =
          Number.isFinite(audio.duration) && audio.duration > 0
            ? Math.min(audio.duration, targetStart)
            : targetStart;
        audio.currentTime = clamped;
        setCurrentTime(clamped);
        if (audio.paused) {
          try {
            await audio.play();
            setIsPlaying(true);
          } catch {
            // ignore play block
          }
        }
        return;
      }

      await playTrack(track, nextQueue, version, targetStart, nextLoop);
    },
    [ensureAnalyser, playTrack]
  );

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !stateRef.current.currentTrack) return;
    ensureAnalyser();
    if (audio.paused) {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Wiedergabe konnte nicht gestartet werden.');
      }
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [ensureAnalyser]);

  const addToUpNext = useCallback(
    (track: TrackItem) => {
      if (!stateRef.current.currentTrack) {
        void playTrack(track, [track], null);
        return;
      }
      const queueId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setUpNextQueue((prev) => [...prev, { queueId, track }]);
    },
    [playTrack]
  );

  const playUpNextItem = useCallback(
    async (queueId: string) => {
      const target = stateRef.current.upNextQueue.find((u) => u.queueId === queueId);
      if (!target) return;
      setUpNextQueue((prev) => prev.filter((u) => u.queueId !== queueId));
      await playTrack(target.track, undefined, null, 0, null, { preserveQueue: true });
    },
    [playTrack]
  );

  const removeFromUpNext = useCallback((queueId: string) => {
    setUpNextQueue((prev) => prev.filter((u) => u.queueId !== queueId));
  }, []);

  const clearUpNext = useCallback(() => {
    setUpNextQueue([]);
  }, []);

  const resetQueue = useCallback((folderTracks?: TrackItem[]) => {
    setUpNextQueue([]);
    const curr = stateRef.current.currentTrack;
    if (folderTracks && folderTracks.length > 0) {
      setQueue(folderTracks);
      lastContextTrackIdRef.current =
        curr && folderTracks.some((t) => t.id === curr.id) ? curr.id : null;
    } else if (curr) {
      setQueue([curr]);
      lastContextTrackIdRef.current = curr.id;
    } else {
      setQueue([]);
      lastContextTrackIdRef.current = null;
    }
  }, []);

  const nextTrack = useCallback(async () => {
    const {
      queue: q,
      upNextQueue: upNext,
      currentTrack: curr,
      shuffle: shuf,
      repeat: rep,
    } = stateRef.current;

    if (upNext.length > 0) {
      const [nextItem, ...rest] = upNext;
      setUpNextQueue(rest);
      await playTrack(nextItem.track, undefined, null, 0, null, { preserveQueue: true });
      return;
    }

    if (q.length === 0) return;

    const anchorId =
      curr && q.some((t) => t.id === curr.id) ? curr.id : lastContextTrackIdRef.current;

    if (shuf && q.length > 1) {
      const candidates = q.filter((t) => t.id !== anchorId);
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      if (pick) await playTrack(pick, q, null);
      return;
    }

    const idx = anchorId ? q.findIndex((t) => t.id === anchorId) : -1;
    if (idx >= 0 && idx < q.length - 1) {
      await playTrack(q[idx + 1], q, null);
    } else if (idx === -1 && q.length > 0) {
      await playTrack(q[0], q, null);
    } else if (rep === 'all' && q.length > 0) {
      await playTrack(q[0], q, null);
    } else {
      setIsPlaying(false);
    }
  }, [playTrack]);

  const prevTrack = useCallback(async () => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const { queue: q, currentTrack: curr } = stateRef.current;
    if (q.length === 0) return;
    const anchorId =
      curr && q.some((t) => t.id === curr.id) ? curr.id : lastContextTrackIdRef.current;
    const idx = anchorId ? q.findIndex((t) => t.id === anchorId) : 0;
    const prevIdx = idx > 0 ? idx - 1 : q.length - 1;
    await playTrack(q[prevIdx], q, null);
  }, [playTrack]);

  const seek = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(seconds)) return;
    const clamped = Math.max(0, Math.min(audio.duration || seconds, seconds));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (clamped > 0) setIsMuted(false);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
      audioRef.current.muted = false;
    }
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (audioRef.current) audioRef.current.muted = next;
      return next;
    });
  }, []);

  const toggleShuffle = useCallback(() => setShuffle((s) => !s), []);

  const cycleRepeat = useCallback(() => {
    setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'));
  }, []);

  const updateCurrentTrackMeta = useCallback((updated: Partial<TrackItem> & { id: string }) => {
    setCurrentTrack((prev) => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev));
    setQueue((prev) => prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t)));
    setUpNextQueue((prev) =>
      prev.map((item) =>
        item.track.id === updated.id ? { ...item, track: { ...item.track, ...updated } } : item
      )
    );
  }, []);

  const stopAndClear = useCallback(() => {
    loadSeqRef.current++;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setCurrentTrack(null);
    setCurrentVersion(null);
    setLoopRange(null);
    setQueue([]);
    setUpNextQueue([]);
    lastContextTrackIdRef.current = null;
    setIsPlaying(false);
    setIsLoading(false);
    setCurrentTime(0);
    setDuration(0);
  }, []);

  const getAudioEnergy = useCallback((): number => {
    const analyser = analyserRef.current;
    const data = freqDataRef.current;
    if (!analyser || !data || !stateRef.current.isPlaying) {
      smoothedEnergyRef.current *= 0.88;
      return smoothedEnergyRef.current;
    }
    analyser.getByteFrequencyData(data);
    let sum = 0;
    const bins = Math.min(18, data.length);
    for (let i = 0; i < bins; i++) {
      sum += data[i];
    }
    const instant = bins > 0 ? sum / (bins * 255) : 0;
    smoothedEnergyRef.current = smoothedEnergyRef.current * 0.72 + instant * 0.28;
    return smoothedEnergyRef.current;
  }, []);

  // Wire HTMLAudioElement events once
  useEffect(() => {
    const audio = ensureAudioElement();

    const onTimeUpdate = () => {
      const curr = audio.currentTime || 0;
      const activeLoop = stateRef.current.loopRange;
      if (activeLoop && curr >= activeLoop.end) {
        audio.currentTime = activeLoop.start;
        setCurrentTime(activeLoop.start);
        return;
      }
      setCurrentTime(curr);
    };
    const onLoadedMetadata = () => setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => {
      const { repeat: rep } = stateRef.current;
      if (rep === 'one') {
        audio.currentTime = 0;
        void audio.play().catch(() => {});
        return;
      }
      void nextTrack();
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('durationchange', onLoadedMetadata);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('durationchange', onLoadedMetadata);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
    };
  }, [ensureAudioElement, nextTrack]);

  // Global keyboard shortcuts when not typing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!stateRef.current.currentTrack) return;

      if (e.code === 'Space') {
        e.preventDefault();
        void togglePlay();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        seek((audioRef.current?.currentTime ?? 0) + 5);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        seek((audioRef.current?.currentTime ?? 0) - 5);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [seek, togglePlay]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      audioRef.current?.pause();
      void audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  return (
    <AudioPlayerContext.Provider
      value={{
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
        playTrack: (t, q, v) => playTrack(t, q, v),
        addToUpNext,
        playUpNextItem,
        removeFromUpNext,
        clearUpNext,
        resetQueue,
        jumpToTime,
        setLoopRange,
        togglePlay,
        nextTrack,
        prevTrack,
        seek,
        setVolume,
        toggleMute,
        toggleShuffle,
        cycleRepeat,
        updateCurrentTrackMeta,
        stopAndClear,
        getAudioEnergy,
      }}
    >
      {children}
    </AudioPlayerContext.Provider>
  );
};

export function useAudioPlayer(): AudioPlayerContextValue {
  const ctx = useContext(AudioPlayerContext);
  if (!ctx) {
    throw new Error('useAudioPlayer must be used inside AudioPlayerProvider');
  }
  return ctx;
}
