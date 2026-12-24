import {useEffect, useRef, useState} from 'react';
import {Download, Image as ImageIcon, Loader2, Pause, Play, Share2, X} from 'lucide-react';
import type {RecordedTake} from '../types';
import {findActiveLyricIndex, formatDateShort, formatPitch, formatTime} from '../lib/lyrics';
import {getRecordingBlob} from '../lib/storage';
import {downloadBlob, getAudioExtension, renderLyricCardPng, shareTakeFiles} from '../lib/shareCard';
import {getGenreTheme} from '../lib/themes';

interface ReplayModalProps {
  take: RecordedTake | null;
  onClose: () => void;
  onUpdateHighlightLine: (takeId: string, lineIndex: number) => void;
  onToast: (message: string) => void;
}

export function ReplayModal({
  take,
  onClose,
  onUpdateHighlightLine,
  onToast,
}: ReplayModalProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [blobRef, setBlobRef] = useState<Blob | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playTime, setPlayTime] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (!take) {
      setAudioUrl(null);
      setBlobRef(null);
      setIsPlaying(false);
      setPlayTime(0);
      return;
    }

    setSelectedIndex(take.highlightLineIndex || 0);
    let url: string | null = null;
    let cancelled = false;

    getRecordingBlob(take.id).then((blob) => {
      if (cancelled || !blob) return;
      url = URL.createObjectURL(blob);
      setBlobRef(blob);
      setAudioUrl(url);
    });

    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [take?.id]);

  if (!take) return null;

  const theme = getGenreTheme(take.genre);
  const effectiveSongTime = take.startOffsetSec + playTime;
  const activeLyricIdx = take.lyricSnapshot.length > 0
    ? findActiveLyricIndex(take.lyricSnapshot, effectiveSongTime)
    : -1;

  const displayedQuoteIdx = Math.max(
    0,
    Math.min(selectedIndex, Math.max(0, take.lyricSnapshot.length - 1))
  );
  const prevLine = displayedQuoteIdx > 0 ? take.lyricSnapshot[displayedQuoteIdx - 1]?.text : '';
  const heroLine = take.lyricSnapshot[displayedQuoteIdx]?.text || take.title;
  const nextLine =
    displayedQuoteIdx + 1 < take.lyricSnapshot.length
      ? take.lyricSnapshot[displayedQuoteIdx + 1]?.text
      : '';

  function togglePlayback() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => onToast('Tap play again to start audio.'));
    } else {
      el.pause();
    }
  }

  function handleSelectQuote(idx: number) {
    setSelectedIndex(idx);
    onUpdateHighlightLine(take!.id, idx);
  }

  async function handleDownloadCard() {
    if (!take) return;
    setExporting(true);
    try {
      const png = await renderLyricCardPng({...take, highlightLineIndex: selectedIndex});
      downloadBlob(png, `${take.title.replace(/[^\w\u4e00-\u9fff-]+/g, '_')}-lyric-card.png`);
      onToast('Lyric card saved as PNG.');
    } catch {
      onToast('Could not export lyric card image.');
    } finally {
      setExporting(false);
    }
  }

  function handleDownloadAudio() {
    if (!take || !blobRef) return;
    const ext = getAudioExtension(take.mimeType);
    downloadBlob(blobRef, `${take.title.replace(/[^\w\u4e00-\u9fff-]+/g, '_')}-take.${ext}`);
    onToast('Audio recording downloaded.');
  }

  async function handleShare() {
    if (!take) return;
    setExporting(true);
    try {
      const png = await renderLyricCardPng({...take, highlightLineIndex: selectedIndex});
      const files: File[] = [
        new File([png], `${take.title}-lyric-card.png`, {type: 'image/png'}),
      ];
      if (blobRef) {
        const ext = getAudioExtension(take.mimeType);
        files.push(new File([blobRef], `${take.title}-take.${ext}`, {type: take.mimeType || 'audio/webm'}));
      }

      const caption = `“${heroLine}” — ${take.title} (${take.artist}) recorded on Voxroom`;
      const outcome = await shareTakeFiles(take.title, caption, files);

      if (outcome === 'shared') {
        onToast('Shared successfully.');
      } else if (outcome === 'unsupported') {
        downloadBlob(png, `${take.title.replace(/[^\w\u4e00-\u9fff-]+/g, '_')}-lyric-card.png`);
        if (navigator.clipboard) {
          await navigator.clipboard.writeText(caption).catch(() => undefined);
        }
        onToast('Lyric card downloaded and caption copied to share.');
      }
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <button
        type="button"
        onClick={onClose}
        aria-label="Close replay"
        className="fixed inset-0 bg-black/55 backdrop-blur-xs"
      />
      <div
        className="relative z-10 flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border shadow-2xl"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--border)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{borderColor: 'var(--border)'}}
        >
          <div className="min-w-0">
            <h2 className="truncate font-display text-lg font-bold" style={{color: 'var(--fg)'}}>
              Lyric Card Replay
            </h2>
            <p className="truncate text-xs" style={{color: 'var(--muted)'}}>
              {take.title} · {take.artist}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl cursor-pointer"
            style={{color: 'var(--muted)'}}
            aria-label="Close replay modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="grid flex-1 gap-6 overflow-y-auto p-5 md:grid-cols-2">
          {/* Left: Styled Lyric Card Preview */}
          <div className="space-y-4">
            <div
              className="relative flex aspect-[4/5] flex-col justify-between overflow-hidden rounded-2xl border p-6 sm:p-7"
              style={{
                backgroundColor: theme.bg,
                borderColor: theme.border,
                color: theme.fg,
                backgroundImage: `radial-gradient(circle at 80% 18%, ${theme.accent}24, transparent 58%)`,
              }}
            >
              <div className="flex items-center justify-between border-b pb-3" style={{borderColor: theme.border}}>
                <span className="font-display text-sm font-bold">Voxroom</span>
                <span className="text-xs" style={{color: theme.muted}}>
                  {theme.label}
                </span>
              </div>

              <div className="my-auto space-y-3 py-4">
                <div className="h-1 w-10" style={{backgroundColor: theme.accent}} />
                {prevLine && (
                  <p className="line-clamp-2 text-sm opacity-45" style={{color: theme.muted}}>
                    {prevLine}
                  </p>
                )}
                <p
                  className="font-display text-2xl font-bold leading-tight sm:text-3xl"
                  style={{color: theme.fg, textWrap: 'balance'}}
                >
                  {heroLine}
                </p>
                {nextLine && (
                  <p className="line-clamp-2 text-sm opacity-50" style={{color: theme.muted}}>
                    {nextLine}
                  </p>
                )}
              </div>

              <div className="space-y-1 border-t pt-3.5" style={{borderColor: theme.border}}>
                <p className="truncate font-display text-base font-semibold">{take.title}</p>
                <p className="truncate text-xs" style={{color: theme.muted}}>
                  {[
                    take.artist,
                    formatTime(take.durationSec),
                    formatPitch(take.settingsSnapshot.pitchSemitones),
                    formatDateShort(take.createdAt),
                  ].join(' · ')}
                </p>
              </div>
            </div>

            {/* Audio Scrubber */}
            <div className="space-y-2.5">
              {audioUrl && (
                <audio
                  ref={audioRef}
                  src={audioUrl}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onEnded={() => setIsPlaying(false)}
                  onTimeUpdate={(e) => setPlayTime(e.currentTarget.currentTime)}
                />
              )}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={togglePlayback}
                  disabled={!audioUrl}
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl disabled:opacity-50 cursor-pointer"
                  style={{backgroundColor: 'var(--accent)', color: 'var(--accent-fg)'}}
                  aria-label={isPlaying ? 'Pause recording' : 'Play recording'}
                >
                  {isPlaying ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current" />}
                </button>
                <div className="min-w-0 flex-1 space-y-1">
                  <input
                    type="range"
                    min={0}
                    max={Math.max(take.durationSec, 1)}
                    step={0.1}
                    value={Math.min(playTime, Math.max(take.durationSec, 1))}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setPlayTime(next);
                      if (audioRef.current) audioRef.current.currentTime = next;
                    }}
                    className="studio-slider"
                    aria-label="Replay position"
                  />
                  <div className="flex justify-between font-mono-num text-xs" style={{color: 'var(--muted)'}}>
                    <span>{formatTime(playTime)}</span>
                    <span>{formatTime(take.durationSec)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Synced Lyrics Picker + Share Actions */}
          <div className="flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold" style={{color: 'var(--fg)'}}>
                  Pick a lyric line for your card
                </h3>
                <p className="text-xs" style={{color: 'var(--muted)'}}>
                  Lines highlight as your recording plays. Tap any line to feature it on the share card.
                </p>
              </div>

              <div
                className="max-h-72 space-y-1 overflow-y-auto rounded-2xl border p-2.5 sm:max-h-80"
                style={{backgroundColor: 'var(--bg)', borderColor: 'var(--border)'}}
              >
                {take.lyricSnapshot.length === 0 ? (
                  <p className="p-4 text-center text-xs" style={{color: 'var(--muted)'}}>
                    No lyrics attached to this take.
                  </p>
                ) : (
                  take.lyricSnapshot.map((line, idx) => {
                    const isPicked = idx === selectedIndex;
                    const isNowPlaying = idx === activeLyricIdx;
                    return (
                      <button
                        key={`${idx}-${line.text.slice(0, 10)}`}
                        type="button"
                        onClick={() => handleSelectQuote(idx)}
                        className="flex w-full items-start gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors cursor-pointer"
                        style={{
                          backgroundColor: isPicked
                            ? 'var(--accent-soft)'
                            : isNowPlaying
                              ? 'var(--surface)'
                              : 'transparent',
                          color: isPicked || isNowPlaying ? 'var(--fg)' : 'var(--muted)',
                          fontWeight: isPicked || isNowPlaying ? 600 : 400,
                        }}
                      >
                        <span className="font-mono-num mt-0.5 shrink-0 text-[11px] opacity-65">
                          {take.isLyricsSynced ? formatTime(line.timeSec) : String(idx + 1).padStart(2, '0')}
                        </span>
                        <span>{line.text}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleShare}
                disabled={exporting}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                style={{backgroundColor: 'var(--accent)', color: 'var(--accent-fg)'}}
              >
                {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
                <span>Share with friends</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadCard}
                  disabled={exporting}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium cursor-pointer"
                  style={{borderColor: 'var(--border)', color: 'var(--fg)'}}
                >
                  <ImageIcon className="h-4 w-4" />
                  <span>Save card PNG</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadAudio}
                  disabled={!blobRef}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium disabled:opacity-40 cursor-pointer"
                  style={{borderColor: 'var(--border)', color: 'var(--fg)'}}
                >
                  <Download className="h-4 w-4" />
                  <span>Save audio</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
