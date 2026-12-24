import type {RecordedTake} from '../types';
import {formatDateShort, formatPitch, formatTime} from './lyrics';
import {getGenreTheme} from './themes';

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const hasSpaces = /\s/.test(text);
  const tokens = hasSpaces ? text.split(/\s+/) : Array.from(text);
  const separator = hasSpaces ? ' ' : '';
  const lines: string[] = [];
  let current = '';

  for (const token of tokens) {
    const candidate = current ? `${current}${separator}${token}` : token;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = token;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function renderLyricCardPng(take: RecordedTake): Promise<Blob> {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable in this browser.');

  const theme = getGenreTheme(take.genre);

  // Canvas background
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, width, height);

  // Soft atmospheric glow matched to genre accent
  const glow = ctx.createRadialGradient(
    width * 0.78,
    height * 0.22,
    40,
    width * 0.78,
    height * 0.22,
    620
  );
  glow.addColorStop(0, `${theme.accent}24`);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Inner studio frame
  const pad = 72;
  ctx.fillStyle = theme.surface;
  roundRect(ctx, pad, pad, width - pad * 2, height - pad * 2, 36);
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header brand + genre metadata
  ctx.fillStyle = theme.fg;
  ctx.font = '700 34px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.fillText('Voxroom', pad + 64, pad + 92);

  ctx.fillStyle = theme.muted;
  ctx.font = '500 24px "DM Sans", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(theme.label, width - pad - 64, pad + 90);
  ctx.textAlign = 'left';

  // Hairline rule
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad + 64, pad + 132);
  ctx.lineTo(width - pad - 64, pad + 132);
  ctx.stroke();

  // Subtle accent marker line above lyric
  const contentX = pad + 64;
  const maxTextW = width - (pad + 64) * 2;
  ctx.fillStyle = theme.accent;
  ctx.fillRect(contentX, pad + 260, 56, 6);

  // Highlight lyric line + context neighbor lines
  const idx = Math.max(0, Math.min(take.highlightLineIndex, take.lyricSnapshot.length - 1));
  const prevLine = idx > 0 ? take.lyricSnapshot[idx - 1]?.text : '';
  const heroLine =
    take.lyricSnapshot[idx]?.text || take.title;
  const nextLine =
    idx + 1 < take.lyricSnapshot.length ? take.lyricSnapshot[idx + 1]?.text : '';

  let y = pad + 350;

  if (prevLine) {
    ctx.fillStyle = theme.muted;
    ctx.globalAlpha = 0.5;
    ctx.font = '400 34px "DM Sans", system-ui, sans-serif';
    for (const ln of wrapCanvasText(ctx, prevLine, maxTextW).slice(0, 2)) {
      ctx.fillText(ln, contentX, y);
      y += 48;
    }
    ctx.globalAlpha = 1;
    y += 28;
  }

  ctx.fillStyle = theme.fg;
  ctx.font = '700 66px "Bricolage Grotesque", "DM Sans", system-ui, sans-serif';
  const heroWrapped = wrapCanvasText(ctx, heroLine, maxTextW).slice(0, 5);
  for (const ln of heroWrapped) {
    ctx.fillText(ln, contentX, y);
    y += 84;
  }

  if (nextLine && y < height - pad - 310) {
    y += 26;
    ctx.fillStyle = theme.muted;
    ctx.globalAlpha = 0.55;
    ctx.font = '400 34px "DM Sans", system-ui, sans-serif';
    for (const ln of wrapCanvasText(ctx, nextLine, maxTextW).slice(0, 2)) {
      ctx.fillText(ln, contentX, y);
      y += 48;
    }
    ctx.globalAlpha = 1;
  }

  // Bottom metadata block
  const bottomRuleY = height - pad - 230;
  ctx.strokeStyle = theme.border;
  ctx.beginPath();
  ctx.moveTo(contentX, bottomRuleY);
  ctx.lineTo(width - contentX, bottomRuleY);
  ctx.stroke();

  ctx.fillStyle = theme.fg;
  ctx.font = '600 40px "Bricolage Grotesque", system-ui, sans-serif';
  const titleLine = wrapCanvasText(ctx, take.title, maxTextW)[0] ?? take.title;
  ctx.fillText(titleLine, contentX, bottomRuleY + 72);

  ctx.fillStyle = theme.muted;
  ctx.font = '400 28px "DM Sans", system-ui, sans-serif';
  ctx.fillText(take.artist || 'Recorded on Voxroom', contentX, bottomRuleY + 116);

  const details = [
    formatTime(take.durationSec),
    formatPitch(take.settingsSnapshot.pitchSemitones),
    take.settingsSnapshot.reverbPreset === 'dry'
      ? 'Dry vocal'
      : `${take.settingsSnapshot.reverbPreset} reverb`,
    formatDateShort(take.createdAt),
  ].join('  ·  ');

  ctx.fillStyle = theme.muted;
  ctx.font = '500 22px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(details, contentX, bottomRuleY + 164);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not export lyric card image.'));
      },
      'image/png',
      1
    );
  });
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getAudioExtension(mimeType: string): string {
  if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'm4a';
  if (mimeType.includes('ogg')) return 'ogg';
  if (mimeType.includes('wav')) return 'wav';
  return 'webm';
}

export async function shareTakeFiles(
  title: string,
  text: string,
  files: File[]
): Promise<'shared' | 'unsupported' | 'cancelled'> {
  if (typeof navigator === 'undefined' || !navigator.share) return 'unsupported';

  try {
    if (files.length > 0 && navigator.canShare && navigator.canShare({files})) {
      await navigator.share({title, text, files});
      return 'shared';
    }
    await navigator.share({title, text});
    return 'shared';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
    return 'unsupported';
  }
}
