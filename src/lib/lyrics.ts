import type {LyricLine} from '../types';

const LRC_TAG_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const LRC_META_REGEX = /^\[(?:ar|ti|al|by|offset|length|re|ve|id):/i;

export function parseLrc(raw: string): LyricLine[] {
  const lines: LyricLine[] = [];
  let globalOffsetSec = 0;

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const offsetMatch = line.match(/^\[offset:\s*(-?\d+)\s*\]$/i);
    if (offsetMatch) {
      globalOffsetSec = Number(offsetMatch[1]) / 1000;
      continue;
    }

    if (LRC_META_REGEX.test(line)) continue;

    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    LRC_TAG_REGEX.lastIndex = 0;

    while ((match = LRC_TAG_REGEX.exec(line)) !== null) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fracRaw = match[3] ?? '0';
      const frac = fracRaw.length === 1
        ? Number(fracRaw) / 10
        : fracRaw.length === 2
          ? Number(fracRaw) / 100
          : Number(fracRaw) / 1000;
      timestamps.push(minutes * 60 + seconds + frac);
    }

    const text = line.replace(LRC_TAG_REGEX, '').trim();
    if (timestamps.length > 0 && text) {
      for (const ts of timestamps) {
        lines.push({
          timeSec: Math.max(0, ts + globalOffsetSec),
          text,
        });
      }
    }
  }

  return lines.sort((a, b) => a.timeSec - b.timeSec);
}

export function isLrcFormat(raw: string): boolean {
  return /\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/.test(raw);
}

export function plainLyricsToLines(raw: string, durationSec = 0): LyricLine[] {
  const cleanedLines = raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (cleanedLines.length === 0) return [];

  // Keep untimed line indices spaced softly only for fallback scroll estimation
  const span = durationSec > 20 ? durationSec * 0.88 : cleanedLines.length * 4;
  const startPad = durationSec > 20 ? Math.min(8, durationSec * 0.04) : 0;
  const step = span / Math.max(1, cleanedLines.length);

  return cleanedLines.map((text, idx) => ({
    timeSec: Number((startPad + idx * step).toFixed(2)),
    text,
  }));
}

export function serializeToLrc(lines: LyricLine[]): string {
  return lines
    .map((line) => {
      const total = Math.max(0, line.timeSec);
      const mins = Math.floor(total / 60);
      const secs = Math.floor(total % 60);
      const hundredths = Math.floor((total - Math.floor(total)) * 100);
      return `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}]${line.text}`;
    })
    .join('\n');
}

export function findActiveLyricIndex(lines: LyricLine[], timeSec: number): number {
  if (lines.length === 0) return -1;
  if (timeSec < lines[0].timeSec) return -1;

  let low = 0;
  let high = lines.length - 1;
  let result = 0;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lines[mid].timeSec <= timeSec) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatPitch(semitones: number): string {
  if (semitones === 0) return '0 st';
  return `${semitones > 0 ? '+' : ''}${semitones} st`;
}

export function formatDateShort(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
  }).format(new Date(timestamp));
}
