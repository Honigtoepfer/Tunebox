import type { CreateCommentInput } from '../types/tunebox';

export function formatTimecode(seconds: number, withTenths = false): string {
  if (!Number.isFinite(seconds) || seconds < 0) return withTenths ? '0:00.0' : '0:00';
  const roundedTenths = Math.round(seconds * 10) / 10;
  const totalWhole = withTenths ? Math.floor(roundedTenths) : Math.floor(seconds);
  const mins = Math.floor(totalWhole / 60);
  const secs = totalWhole % 60;
  if (!withTenths) {
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }
  const tenths = Math.round((roundedTenths - totalWhole) * 10) % 10;
  return `${mins}:${secs.toString().padStart(2, '0')}.${tenths}`;
}

export function parseTimecode(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const val = Number(trimmed);
    return Number.isFinite(val) && val >= 0 ? Math.round(val * 10) / 10 : null;
  }

  const parts = trimmed.split(':');
  if (parts.length === 2) {
    const mins = Number(parts[0]);
    const secs = Number(parts[1]);
    if (
      Number.isFinite(mins) &&
      Number.isFinite(secs) &&
      mins >= 0 &&
      secs >= 0 &&
      secs < 60
    ) {
      return Math.round((mins * 60 + secs) * 10) / 10;
    }
  }
  return null;
}

export function encodeCommentContent(input: CreateCommentInput): string {
  const cleanText = input.content.trim();
  const hasStart = input.startTime !== null && Number.isFinite(input.startTime);
  const hasEnd = input.endTime !== null && Number.isFinite(input.endTime);

  let start = hasStart ? Math.max(0, Number(input.startTime)) : null;
  let end = hasEnd ? Math.max(0, Number(input.endTime)) : null;

  if (start !== null && end !== null) {
    if (end < start) {
      [start, end] = [end, start];
    }
    if (Math.abs(end - start) < 0.2) {
      end = null;
    }
  }

  const tags: string[] = [];
  if (input.versionNumber !== null && input.versionNumber !== undefined) {
    tags.push(`v${input.versionNumber}`);
  }
  if (start !== null && end !== null) {
    tags.push(`${formatTimecode(start, true)}–${formatTimecode(end, true)}`);
  } else if (start !== null) {
    tags.push(formatTimecode(start, true));
  }

  if (tags.length === 0) {
    return cleanText;
  }
  return `[${tags.join(' · ')}] ${cleanText}`;
}

const HEADER_RE = /^\s*\[([^\]]+)\]\s*([\s\S]*)$/;
const VERSION_RE = /^v(\d+)$/i;
const RANGE_RE = /^(\d+:\d{1,2}(?:\.\d+)?)\s*[–-]\s*(\d+:\d{1,2}(?:\.\d+)?)$/;

export function decodeCommentContent(raw: string): {
  text: string;
  startTime: number | null;
  endTime: number | null;
  versionNumber: number | null;
} {
  const match = raw.match(HEADER_RE);
  if (!match) {
    return { text: raw.trim(), startTime: null, endTime: null, versionNumber: null };
  }

  const header = match[1];
  const body = match[2].trim();
  const tokens = header.split('·').map((t) => t.trim());

  let startTime: number | null = null;
  let endTime: number | null = null;
  let versionNumber: number | null = null;
  let parsedAny = false;

  for (const token of tokens) {
    const vMatch = token.match(VERSION_RE);
    if (vMatch) {
      versionNumber = Number(vMatch[1]);
      parsedAny = true;
      continue;
    }

    const rMatch = token.match(RANGE_RE);
    if (rMatch) {
      const s = parseTimecode(rMatch[1]);
      const e = parseTimecode(rMatch[2]);
      if (s !== null && e !== null) {
        startTime = Math.min(s, e);
        endTime = Math.max(s, e);
        parsedAny = true;
        continue;
      }
    }

    const single = parseTimecode(token);
    if (single !== null) {
      startTime = single;
      parsedAny = true;
    }
  }

  if (!parsedAny) {
    return { text: raw.trim(), startTime: null, endTime: null, versionNumber: null };
  }

  return {
    text: body,
    startTime,
    endTime,
    versionNumber,
  };
}
