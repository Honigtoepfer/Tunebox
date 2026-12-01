const AUDIO_EXTENSIONS = new Set([
  'wav',
  'mp3',
  'flac',
  'm4a',
  'aac',
  'ogg',
  'oga',
  'opus',
  'aif',
  'aiff',
  'webm',
  'wma',
  'alac',
]);

const EXT_TO_MIME: Record<string, string> = {
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/opus',
  aif: 'audio/aiff',
  aiff: 'audio/aiff',
  webm: 'audio/webm',
  wma: 'audio/x-ms-wma',
  alac: 'audio/mp4',
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const now = Date.now();
  const diffMs = now - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  const diffHrs = Math.floor(diffMs / 3_600_000);
  const diffDays = Math.floor(diffMs / 86_400_000);

  if (diffMin < 1) return 'Gerade eben';
  if (diffMin < 60) return `vor ${diffMin} Min.`;
  if (diffHrs < 24) return `vor ${diffHrs} Std.`;
  if (diffDays === 1) return 'Gestern';
  if (diffDays < 7) return `vor ${diffDays} Tagen`;

  return date.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: 'short',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

export function formatExactDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx <= 0 || idx === filename.length - 1) return '';
  return filename.slice(idx + 1).toLowerCase();
}

export function getAudioFormatBadge(name: string, mimeType = ''): string {
  const ext = getExtension(name);
  if (ext) {
    if (ext === 'aif') return 'AIFF';
    return ext.toUpperCase();
  }
  const lowerMime = mimeType.toLowerCase();
  if (lowerMime.includes('wav')) return 'WAV';
  if (lowerMime.includes('mpeg') || lowerMime.includes('mp3')) return 'MP3';
  if (lowerMime.includes('flac')) return 'FLAC';
  if (lowerMime.includes('mp4') || lowerMime.includes('m4a')) return 'M4A';
  if (lowerMime.includes('ogg')) return 'OGG';
  if (lowerMime.includes('aac')) return 'AAC';
  if (lowerMime.includes('aiff')) return 'AIFF';
  return 'AUDIO';
}

export function inferAudioMimeType(file: File): string {
  if (file.type && file.type.startsWith('audio/')) {
    return file.type;
  }
  const ext = getExtension(file.name);
  return EXT_TO_MIME[ext] ?? 'audio/mpeg';
}

export function isAudioFile(name: string, mimeType = ''): boolean {
  if (mimeType.toLowerCase().startsWith('audio/')) return true;
  const ext = getExtension(name);
  return AUDIO_EXTENSIONS.has(ext);
}

export function stripAudioExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  if (idx <= 0) return name;
  const ext = name.slice(idx + 1).toLowerCase();
  return AUDIO_EXTENSIONS.has(ext) ? name.slice(0, idx) : name;
}

export function preserveExtensionRename(oldName: string, newInput: string): string {
  const trimmed = newInput.trim();
  if (!trimmed) return oldName;
  const oldExt = getExtension(oldName);
  const newExt = getExtension(trimmed);
  if (oldExt && !newExt) {
    return `${trimmed}.${oldExt}`;
  }
  return trimmed;
}

export function hasCustomTitle(track: { title?: string }): boolean {
  return Boolean(track.title && track.title.trim().length > 0);
}

export function getTrackDisplayTitle(track: { title?: string; name: string }): string {
  const custom = track.title?.trim();
  return custom && custom.length > 0 ? custom : stripAudioExtension(track.name);
}
