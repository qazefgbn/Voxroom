import {useEffect, useRef, useState} from 'react';
import {
  Check,
  Headphones,
  Mic,
  Minus,
  Pause,
  Play,
  Plus,
  Scissors,
  SkipForward,
  SlidersHorizontal,
  Square,
  Timer,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {AudioSettings, GenreId, LyricLine, LyricScale, Song} from '../types';
import {findActiveLyricIndex, formatPitch, formatTime} from '../lib/lyrics';
import {PRACTICE_COVER_IMG, STAGE_BACKDROP_IMG} from '../lib/practiceSong';
import {getGenreTheme} from '../lib/themes';
import {YouTubePlayer, type YouTubePlayerHandle} from './YouTubePlayer';
import {MixerBottomSheet, MixerControls} from './MixerControls';

interface StageViewProps {
  song: Song;
  settings: AudioSettings;
  themeOverride: 'auto' | GenreId;
  lyricScale: LyricScale;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  recordingState: 'idle' | 'countdown' | 'recording' | 'saving';
  countdownValue: number;
  recordElapsed: number;
  micLevel: number;
  mixerOpen: boolean;
  ytRef: React.RefObject<YouTubePlayerHandle | null>;
  ytInstRef: React.RefObject<YouTubePlayerHandle | null>;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onStartRecord: () => void;
  onStopRecord: () => void;
  onSettingsChange: (patch: Partial<AudioSettings>) => void;
  onToggleMonitor: () => void;
  onResetSettings: () => void;
  onLyricOffsetChange: (offset: number) => void;
  onLyricScaleChange: (scale: LyricScale) => void;
  onThemeChange: (val: 'auto' | GenreId) => void;
  onAttachLocalAudio: (file: File) => void;
  onAttachInstrumentalAudio: (file: File) => void;
  onInstrumentalOffsetChange: (offset: number) => void;
  onMixerOpenChange: (open: boolean) => void;
  onSaveManualSync: (syncedLines: LyricLine[]) => void;
  onYtReady: (duration: number) => void;
  onYtStateChange: (playing: boolean) => void;
  onGoImport: () => void;
  onNextSong: () => void;
  onCutSong: () => void;
  nextSong: Song | null;
}

const SCALE_ORDER: LyricScale[] = ['sm', 'md', 'lg', 'xl'];

const SCALE_STYLES: Record<
  LyricScale,
  {label: string; gap: string; active: string; inactive: string}
> = {
  sm: {
    label: 'S',
    gap: 'space-y-3',
    active: 'font-display text-lg font-bold leading-snug sm:text-xl lg:text-2xl',
    inactive: 'font-display text-sm font-medium leading-snug sm:text-base lg:text-lg',
  },
  md: {
    label: 'M',
    gap: 'space-y-4 sm:space-y-5',
    active: 'font-display text-2xl font-bold leading-snug sm:text-3xl lg:text-4xl',
    inactive: 'font-display text-lg font-medium leading-snug sm:text-xl lg:text-2xl',
  },
  lg: {
    label: 'L',
    gap: 'space-y-5 sm:space-y-6',
    active: 'font-display text-[28px] font-bold leading-tight sm:text-4xl lg:text-[42px]',
    inactive: 'font-display text-xl font-medium leading-snug sm:text-2xl lg:text-[26px]',
  },
  xl: {
    label: 'XL',
    gap: 'space-y-6 sm:space-y-7',
    active: 'font-display text-[32px] font-bold leading-tight sm:text-5xl lg:text-5xl',
    inactive: 'font-display text-2xl font-medium leading-snug sm:text-3xl lg:text-3xl',
  },
};

export function StageView({
  song,
  settings,
  themeOverride,
  lyricScale,
  isPlaying,
  currentTime,
  duration,
  recordingState,
  countdownValue,
  recordElapsed,
  micLevel,
  mixerOpen,
  ytRef,
  ytInstRef,
  onTogglePlay,
  onSeek,
  onStartRecord,
  onStopRecord,
  onSettingsChange,
  onToggleMonitor,
  onResetSettings,
  onLyricOffsetChange,
  onLyricScaleChange,
  onThemeChange,
  onAttachLocalAudio,
  onAttachInstrumentalAudio,
  onInstrumentalOffsetChange,
  onMixerOpenChange,
  onSaveManualSync,
  onYtReady,
  onYtStateChange,
  onGoImport,
  onNextSong,
  onCutSong,
  nextSong,
}: StageViewProps) {
  const lyricScrollRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [tapSyncMode, setTapSyncMode] = useState(false);
  const [tapSyncIndex, setTapSyncIndex] = useState(0);
  const [tapSyncDraft, setTapSyncDraft] = useState<LyricLine[]>([]);
  const [autoScrollPlain, setAutoScrollPlain] = useState(true);
  const [desktopSideTab, setDesktopSideTab] = useState<'controls' | 'lyrics'>('controls');

  const effectiveDuration = Math.max(duration || song.durationSec || 0, 1);
  const isYoutubeVisual =
    Boolean(song.youtubeVideoId) && !song.hasLocalAudio && !song.hasInstrumentalAudio;
  const hasPairedYoutube = isYoutubeVisual && Boolean(song.instrumentalYoutubeVideoId);
  const hasPairedStems =
    song.sourceType === 'practice' ||
    Boolean(song.hasLocalAudio && song.hasInstrumentalAudio) ||
    hasPairedYoutube;
  const supportsFullTrackFx =
    song.sourceType === 'practice' || song.hasLocalAudio || Boolean(song.hasInstrumentalAudio);
  const isInstrumentalActive = !settings.vocalsEnabled || settings.vocalVolume === 0;
  const activeGenreMeta = getGenreTheme(themeOverride === 'auto' ? song.genre : themeOverride);
  const scaleIdx = SCALE_ORDER.indexOf(lyricScale);
  const scaleStyle = SCALE_STYLES[lyricScale];

  const activeIndex =
    song.lyrics.length > 0 && (song.isLyricsSynced || autoScrollPlain)
      ? findActiveLyricIndex(
          song.lyrics,
          currentTime + (song.isLyricsSynced ? song.lyricOffsetSec : 0)
        )
      : -1;

  // Smoothly scroll the active lyric line into the vertical center
  useEffect(() => {
    if (tapSyncMode) return;
    if (activeIndex < 0) return;
    const container = lyricScrollRef.current;
    const activeEl = lineRefs.current[activeIndex];
    if (!container || !activeEl) return;

    const targetTop =
      activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth',
    });
  }, [activeIndex, tapSyncMode, lyricScale]);

  // Reset tap-sync when song changes
  useEffect(() => {
    setTapSyncMode(false);
    setTapSyncIndex(0);
    setTapSyncDraft([]);
  }, [song.id]);

  function beginTapSync() {
    setTapSyncDraft(song.lyrics.map((l) => ({...l})));
    setTapSyncIndex(0);
    setTapSyncMode(true);
    if (!isPlaying) onTogglePlay();
  }

  function handleStampLine() {
    if (tapSyncIndex >= tapSyncDraft.length) return;
    const updated = tapSyncDraft.map((l, i) =>
      i === tapSyncIndex ? {...l, timeSec: Number(currentTime.toFixed(2))} : l
    );
    setTapSyncDraft(updated);
    const nextIdx = tapSyncIndex + 1;
    setTapSyncIndex(nextIdx);
    const el = lineRefs.current[nextIdx];
    const container = lyricScrollRef.current;
    if (el && container) {
      container.scrollTo({
        top: Math.max(0, el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2),
        behavior: 'smooth',
      });
    }
    if (nextIdx >= updated.length) {
      onSaveManualSync(updated);
      setTapSyncMode(false);
    }
  }

  function handleToggleAudioOrVocal() {
    if (isInstrumentalActive) {
      onSettingsChange({
        vocalsEnabled: true,
        vocalVolume: settings.vocalVolume === 0 ? 1 : settings.vocalVolume,
      });
    } else {
      onSettingsChange({vocalsEnabled: false});
    }
  }

  const audioToggleLabelMobile = hasPairedStems
    ? isInstrumentalActive
      ? 'Inst'
      : 'Orig'
    : isYoutubeVisual
      ? isInstrumentalActive
        ? 'Off'
        : 'Audio'
      : isInstrumentalActive
        ? 'No Vox'
        : 'Vocals';

  const audioToggleLabelDesktop = hasPairedStems
    ? isInstrumentalActive
      ? 'Instrumental'
      : 'Original'
    : isYoutubeVisual
      ? isInstrumentalActive
        ? 'Audio Off'
        : 'Audio On'
      : isInstrumentalActive
        ? 'Vocals Off'
        : 'Vocals On';

  const sourceLabel =
    song.sourceType === 'hybrid'
      ? 'YouTube + Local audio'
      : song.sourceType === 'local'
        ? 'Local audio'
        : song.sourceType === 'practice'
          ? 'Studio stems'
          : 'YouTube';

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-3 pb-1 lg:grid lg:grid-cols-[380px_1fr] lg:items-start lg:gap-6 lg:pb-8 xl:grid-cols-[410px_1fr]">
      {/* Mobile Song Header with Audio On/Off on the right (visible above lyrics on mobile only) */}
      <div className="order-first flex shrink-0 items-center justify-between gap-2.5 lg:hidden">
        <div className="min-w-0 flex-1">
          <h1
            className="truncate font-display text-lg font-bold leading-tight tracking-tight sm:text-xl"
            style={{color: 'var(--fg)'}}
          >
            {song.title}
          </h1>
          <p className="truncate text-[11px] sm:text-xs" style={{color: 'var(--muted)'}}>
            {[song.artist, activeGenreMeta.label, sourceLabel].filter(Boolean).join(' · ')}
          </p>
          <p className="truncate text-[11px] sm:text-xs" style={{color: 'var(--muted)'}}>
            {nextSong
              ? `Next: ${nextSong.title} · ${nextSong.artist}`
              : 'Next: No song in pending list'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleToggleAudioOrVocal}
          aria-pressed={!isInstrumentalActive}
          aria-label={isInstrumentalActive ? 'Turn audio on' : 'Turn audio off'}
          className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap active:scale-95 cursor-pointer sm:min-h-[42px] sm:px-3"
          style={{
            backgroundColor: isInstrumentalActive ? 'var(--surface)' : 'var(--accent-soft)',
            borderColor: isInstrumentalActive ? 'var(--border)' : 'var(--accent)',
            color: isInstrumentalActive ? 'var(--muted)' : 'var(--accent)',
          }}
        >
          {isInstrumentalActive ? (
            <VolumeX className="h-4 w-4 shrink-0" />
          ) : (
            <Volume2 className="h-4 w-4 shrink-0" />
          )}
          <span>{audioToggleLabelMobile}</span>
        </button>
      </div>

      {/* Left Column (Desktop: left sticky; Mobile: below lyrics) */}
      <div className="order-2 shrink-0 space-y-2.5 lg:order-1 lg:sticky lg:top-20 lg:space-y-5">
        {/* Desktop Track Header + Next Song text-only */}
        <div className="hidden space-y-1 lg:block">
          <h1
            className="font-display text-2xl font-bold tracking-tight sm:text-[26px]"
            style={{color: 'var(--fg)', textWrap: 'balance'}}
          >
            {song.title}
          </h1>
          <p className="text-sm" style={{color: 'var(--muted)'}}>
            {[song.artist, activeGenreMeta.label, sourceLabel].filter(Boolean).join(' · ')}
          </p>
          <p className="truncate pt-0.5 text-xs" style={{color: 'var(--muted)'}}>
            {nextSong
              ? `Next: ${nextSong.title} · ${nextSong.artist}`
              : 'Next: No song in pending list'}
          </p>
        </div>

        {/* Video / Artwork Frame (always mounted & visible so YouTube playback works cleanly on mobile) */}
        {isYoutubeVisual && song.youtubeVideoId ? (
          <div className="relative mx-auto w-full max-w-[340px] space-y-2 overflow-hidden sm:max-w-[440px] lg:max-w-none">
            <YouTubePlayer
              ref={ytRef}
              videoId={song.youtubeVideoId}
              volume={
                hasPairedYoutube
                  ? isInstrumentalActive
                    ? 0
                    : 100
                  : settings.vocalsEnabled
                    ? settings.vocalVolume * 100
                    : 0
              }
              muted={hasPairedYoutube ? isInstrumentalActive : !settings.vocalsEnabled}
              onReady={onYtReady}
              onStateChange={onYtStateChange}
            />
            {hasPairedYoutube && song.instrumentalYoutubeVideoId && (
              <div
                className="pointer-events-none fixed left-0 top-0 h-px w-px overflow-hidden opacity-0"
                aria-hidden="true"
              >
                <YouTubePlayer
                  ref={ytInstRef}
                  videoId={song.instrumentalYoutubeVideoId}
                  volume={isInstrumentalActive ? 100 : 0}
                  muted={!isInstrumentalActive}
                />
              </div>
            )}
          </div>
        ) : (
          <div
            className="relative mx-auto aspect-[16/9] max-h-[190px] w-full max-w-[340px] overflow-hidden rounded-2xl border sm:max-h-[240px] sm:max-w-[440px] lg:aspect-[4/3] lg:max-h-none lg:max-w-none"
            style={{
              backgroundColor: 'var(--surface-subtle)',
              borderColor: 'var(--border)',
            }}
          >
            <img
              src={
                song.thumbnailUrl ||
                (song.sourceType === 'practice' ? PRACTICE_COVER_IMG : STAGE_BACKDROP_IMG)
              }
              alt={song.title}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 text-white">
              <div className="min-w-0">
                <p className="text-xs text-white/80">
                  {song.sourceType === 'practice'
                    ? 'Built-in multi-stem track'
                    : song.localFileName || 'Local audio file'}
                </p>
                <p className="font-mono-num text-xs text-white/95">
                  {supportsFullTrackFx
                    ? `Pitch ${formatPitch(settings.pitchSemitones)} · Vocals ${settings.vocalsEnabled ? `${Math.round(settings.vocalVolume * 100)}%` : 'Off'}`
                    : 'Ready to sing'}
                </p>
              </div>
              {song.youtubeVideoId && song.hasLocalAudio && (
                <span className="shrink-0 text-xs font-medium text-white/85">Full FX active</span>
              )}
            </div>
          </div>
        )}

        {/* Mobile Compact Mixer & Info Strip (Play/Record/Next/Cut/Audio live docked above footer) */}
        <div className="flex items-center justify-between gap-2 lg:hidden">
          <button
            type="button"
            onClick={() => onMixerOpenChange(true)}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border)',
              color: 'var(--fg)',
            }}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>
              Mixer & Pitch{supportsFullTrackFx ? ` · Key ${formatPitch(settings.pitchSemitones)}` : ''}
            </span>
          </button>
          {song.lyrics.length > 0 && !tapSyncMode && (
            <button
              type="button"
              onClick={beginTapSync}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border)',
                color: 'var(--muted)',
              }}
            >
              <Timer className="h-3.5 w-3.5" />
              <span>Sync</span>
            </button>
          )}
        </div>

        {/* Desktop Transport & Quick Controls Card (frequent actions prioritized at top) */}
        <div
          className="hidden space-y-3 rounded-2xl border p-4 lg:block"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border)',
          }}
        >
          {/* Scrubber */}
          <div className="space-y-1">
            <input
              type="range"
              min={0}
              max={effectiveDuration}
              step={0.1}
              value={Math.min(currentTime, effectiveDuration)}
              onChange={(e) => onSeek(Number(e.target.value))}
              className="studio-slider"
              aria-label="Playback position"
            />
            <div
              className="flex items-center justify-between font-mono-num text-[11px]"
              style={{color: 'var(--muted)'}}
            >
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(duration || song.durationSec || 0)}</span>
            </div>
          </div>

          {/* Primary Row: Play / Pause & Record / Stop */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onTogglePlay}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-opacity hover:opacity-90 whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: 'var(--fg)',
                borderColor: 'var(--fg)',
                color: 'var(--bg)',
              }}
            >
              {isPlaying ? (
                <>
                  <Pause className="h-4 w-4 shrink-0 fill-current" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 shrink-0 fill-current" />
                  <span>Play</span>
                </>
              )}
            </button>

            {recordingState === 'recording' ? (
              <button
                type="button"
                onClick={onStopRecord}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition-opacity hover:opacity-90 whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                }}
              >
                <Square className="h-3.5 w-3.5 shrink-0 fill-current" />
                <span className="font-mono-num">Stop · {formatTime(recordElapsed)}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartRecord}
                disabled={recordingState === 'countdown' || recordingState === 'saving'}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                }}
              >
                <Mic className="h-4 w-4 shrink-0" />
                <span>
                  {recordingState === 'countdown'
                    ? `Starting ${countdownValue}…`
                    : recordingState === 'saving'
                      ? 'Saving…'
                      : 'Record'}
                </span>
              </button>
            )}
          </div>

          {/* Secondary Quick Row: Next Song & Cut Song */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onNextSong}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: 'var(--surface-subtle)',
                borderColor: 'var(--border)',
                color: 'var(--fg)',
              }}
            >
              <SkipForward className="h-3.5 w-3.5 shrink-0" />
              <span>Next song</span>
            </button>

            <button
              type="button"
              onClick={onCutSong}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent)',
                color: 'var(--accent)',
              }}
            >
              <Scissors className="h-3.5 w-3.5 shrink-0" />
              <span>Cut song</span>
            </button>
          </div>

          {/* Utility Row: Audio On/Off & Live Monitoring */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleToggleAudioOrVocal}
              aria-pressed={!isInstrumentalActive}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: isInstrumentalActive
                  ? 'var(--surface-subtle)'
                  : 'var(--surface)',
                borderColor: isInstrumentalActive ? 'var(--border)' : 'var(--accent)',
                color: isInstrumentalActive ? 'var(--muted)' : 'var(--fg)',
              }}
              title={
                hasPairedStems
                  ? 'Switch between Original and Instrumental stems'
                  : 'Toggle track audio on or off'
              }
            >
              {isInstrumentalActive ? (
                <VolumeX className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{audioToggleLabelDesktop}</span>
            </button>

            <button
              type="button"
              onClick={onToggleMonitor}
              aria-pressed={settings.micMonitor}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: settings.micMonitor
                  ? 'var(--accent-soft)'
                  : 'var(--surface-subtle)',
                borderColor: settings.micMonitor ? 'var(--accent)' : 'var(--border)',
                color: settings.micMonitor ? 'var(--accent)' : 'var(--muted)',
              }}
              title="Toggle live headphone monitoring (use headphones to avoid feedback)"
            >
              <Headphones className="h-3.5 w-3.5 shrink-0" />
              <span>{settings.micMonitor ? 'Monitor On' : 'Monitor Off'}</span>
            </button>
          </div>

          <div
            className="flex w-full items-center justify-between font-mono-num text-xs"
            style={{color: 'var(--muted)'}}
          >
            <span>
              {song.hasLocalAudio && song.hasInstrumentalAudio
                ? 'Dual stems synced'
                : hasPairedYoutube
                  ? 'Dual YouTube synced'
                  : song.sourceType === 'practice'
                    ? 'Dual stems synced'
                    : supportsFullTrackFx
                      ? 'Center-channel vocal cut'
                      : 'Mic FX ready'}
            </span>
            {supportsFullTrackFx && <span>Key {formatPitch(settings.pitchSemitones)}</span>}
          </div>

          {/* Live Mic Meter during Recording */}
          {recordingState === 'recording' && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span style={{color: 'var(--accent)'}} className="font-medium">
                  Recording{' '}
                  {song.sourceType === 'youtube' && !song.hasLocalAudio
                    ? 'mic audio'
                    : 'vocal + music mix'}
                </span>
                <span className="font-mono-num" style={{color: 'var(--muted)'}}>
                  {Math.round(micLevel * 100)}%
                </span>
              </div>
              <div
                className="h-2 w-full overflow-hidden rounded-full"
                style={{backgroundColor: 'var(--surface-subtle)'}}
              >
                <div
                  className="h-full origin-left rounded-full transition-transform duration-75"
                  style={{
                    backgroundColor: 'var(--accent)',
                    transform: `scaleX(${Math.max(0.04, micLevel)})`,
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Desktop Inline Studio Mixer (frequent controls on top, rare controls collapsible) */}
        <div
          className="hidden rounded-2xl border p-5 lg:block"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border)',
          }}
        >
          <div
            className="mb-4 flex items-center justify-between border-b pb-3"
            style={{borderColor: 'var(--border)'}}
          >
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => setDesktopSideTab('controls')}
                className="text-sm font-semibold whitespace-nowrap cursor-pointer"
                style={{color: desktopSideTab === 'controls' ? 'var(--fg)' : 'var(--muted)'}}
              >
                Mixer & FX
              </button>
              <button
                type="button"
                onClick={() => setDesktopSideTab('lyrics')}
                className="text-sm font-semibold whitespace-nowrap cursor-pointer"
                style={{color: desktopSideTab === 'lyrics' ? 'var(--fg)' : 'var(--muted)'}}
              >
                Lyrics
              </button>
            </div>
          </div>

          {desktopSideTab === 'controls' ? (
            <MixerControls
              song={song}
              settings={settings}
              themeOverride={themeOverride}
              onChange={onSettingsChange}
              onToggleMonitor={onToggleMonitor}
              onReset={onResetSettings}
              onLyricOffsetChange={onLyricOffsetChange}
              onThemeChange={onThemeChange}
              onAttachLocalAudio={onAttachLocalAudio}
              onAttachInstrumentalAudio={onAttachInstrumentalAudio}
              onInstrumentalOffsetChange={onInstrumentalOffsetChange}
              supportsFullTrackFx={supportsFullTrackFx}
            />
          ) : (
            <div className="space-y-4">
              <p className="text-xs leading-relaxed" style={{color: 'var(--muted)'}}>
                Source: {song.lyricsSourceLabel ?? 'No source attached'}
              </p>
              {song.lyrics.length > 0 && (
                <button
                  type="button"
                  onClick={beginTapSync}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--surface-subtle)',
                    borderColor: 'var(--border)',
                    color: 'var(--fg)',
                  }}
                >
                  <Timer className="h-4 w-4" />
                  <span>Re-sync lines manually (Tap to sync)</span>
                </button>
              )}
              <button
                type="button"
                onClick={onGoImport}
                className="inline-flex min-h-[42px] w-full items-center justify-center rounded-xl border text-xs font-medium cursor-pointer"
                style={{
                  borderColor: 'var(--border)',
                  color: 'var(--fg)',
                }}
              >
                Import another song or lyrics
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Dominant Synchronized Lyric Stage (Mobile: TOP of page; Desktop: right column) */}
      <section
        className="order-1 relative flex h-[clamp(180px,36dvh,460px)] flex-col overflow-hidden rounded-3xl border sm:h-[clamp(220px,42dvh,520px)] lg:order-2 lg:h-[calc(100dvh-128px)] lg:min-h-[520px]"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--border)',
          backgroundImage: 'radial-gradient(circle at 85% 15%, var(--stage-glow), transparent 55%)',
        }}
      >
        {/* Lyric Stage Top Strip: Source + Lyric Size / Row Density Controls */}
        <div
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 sm:px-5 sm:py-3"
          style={{borderColor: 'var(--border)'}}
        >
          <p className="truncate text-xs font-medium" style={{color: 'var(--muted)'}}>
            {tapSyncMode
              ? `Syncing ${Math.min(tapSyncIndex + 1, tapSyncDraft.length)}/${tapSyncDraft.length}`
              : song.lyrics.length > 0
                ? song.isLyricsSynced
                  ? `Synced · ${song.lyricsSourceLabel ?? 'LRC'}`
                  : `Plain · ${song.lyricsSourceLabel ?? 'Reading'}`
                : 'No lyrics loaded'}
          </p>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Adjust Lyrics Size / Rows Shown */}
            {song.lyrics.length > 0 && (
              <div
                className="inline-flex items-center rounded-lg border p-0.5"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--border)',
                }}
                aria-label="Lyrics text size"
              >
                <button
                  type="button"
                  disabled={scaleIdx <= 0}
                  onClick={() => onLyricScaleChange(SCALE_ORDER[Math.max(0, scaleIdx - 1)])}
                  className="flex h-7 w-7 items-center justify-center rounded-md disabled:opacity-35 cursor-pointer"
                  style={{color: 'var(--fg)'}}
                  aria-label="Smaller lyrics (more rows)"
                  title="More rows"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span
                  className="font-mono-num min-w-[26px] text-center text-[11px] font-semibold"
                  style={{color: 'var(--fg)'}}
                  title="Lyrics size"
                >
                  {scaleStyle.label}
                </span>
                <button
                  type="button"
                  disabled={scaleIdx >= SCALE_ORDER.length - 1}
                  onClick={() =>
                    onLyricScaleChange(
                      SCALE_ORDER[Math.min(SCALE_ORDER.length - 1, scaleIdx + 1)]
                    )
                  }
                  className="flex h-7 w-7 items-center justify-center rounded-md disabled:opacity-35 cursor-pointer"
                  style={{color: 'var(--fg)'}}
                  aria-label="Larger lyrics (fewer rows)"
                  title="Larger text"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {song.lyrics.length > 0 && !song.isLyricsSynced && !tapSyncMode && (
              <button
                type="button"
                onClick={() => setAutoScrollPlain((v) => !v)}
                className="min-h-[32px] rounded-lg border px-2 text-[11px] font-medium whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: autoScrollPlain ? 'var(--accent-soft)' : 'transparent',
                  borderColor: autoScrollPlain ? 'var(--accent)' : 'var(--border)',
                  color: autoScrollPlain ? 'var(--accent)' : 'var(--muted)',
                }}
              >
                {autoScrollPlain ? 'Auto-scroll' : 'Static'}
              </button>
            )}

            {song.lyrics.length > 0 && !tapSyncMode && (
              <button
                type="button"
                onClick={beginTapSync}
                className="hidden min-h-[32px] rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap cursor-pointer lg:inline-flex lg:items-center"
                style={{borderColor: 'var(--border)', color: 'var(--muted)'}}
              >
                Tap to sync
              </button>
            )}

            {tapSyncMode && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onSaveManualSync(tapSyncDraft);
                    setTapSyncMode(false);
                  }}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium cursor-pointer"
                  style={{backgroundColor: 'var(--accent)', color: 'var(--accent-fg)'}}
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Save</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTapSyncMode(false)}
                  className="inline-flex min-h-[32px] items-center justify-center rounded-lg border px-2 text-xs cursor-pointer"
                  style={{borderColor: 'var(--border)', color: 'var(--muted)'}}
                  aria-label="Cancel tap sync"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Scrollable Lyric Lines */}
        {song.lyrics.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="font-display text-lg font-semibold sm:text-xl" style={{color: 'var(--fg)'}}>
              Ready when your lyrics are
            </p>
            <p className="max-w-sm text-xs sm:text-sm" style={{color: 'var(--muted)'}}>
              Import lyrics from LRCLIB, NetEase, Kugou, or Lyrics.ovh — or paste plain text or LRC lines directly.
            </p>
            <button
              type="button"
              onClick={onGoImport}
              className="min-h-[42px] rounded-xl px-5 text-sm font-medium cursor-pointer"
              style={{backgroundColor: 'var(--accent)', color: 'var(--accent-fg)'}}
            >
              Add lyrics or song
            </button>
          </div>
        ) : (
          <div
            ref={lyricScrollRef}
            className="no-scrollbar relative flex-1 overflow-y-auto overscroll-contain px-4 py-[10vh] sm:px-9 lg:py-[18vh]"
          >
            <div className={`mx-auto max-w-2xl ${scaleStyle.gap}`}>
              {(tapSyncMode ? tapSyncDraft : song.lyrics).map((line, index) => {
                const isActive = tapSyncMode ? index === tapSyncIndex : index === activeIndex;
                const isPast = tapSyncMode
                  ? index < tapSyncIndex
                  : activeIndex >= 0 && index < activeIndex;
                const isPlainStatic = !song.isLyricsSynced && !autoScrollPlain && !tapSyncMode;

                return (
                  <button
                    key={`${index}-${line.text.slice(0, 12)}`}
                    ref={(el) => {
                      lineRefs.current[index] = el;
                    }}
                    type="button"
                    onClick={() => {
                      if (tapSyncMode) return;
                      if (song.isLyricsSynced || autoScrollPlain) {
                        onSeek(
                          Math.max(
                            0,
                            line.timeSec - (song.isLyricsSynced ? song.lyricOffsetSec : 0)
                          )
                        );
                      }
                    }}
                    className="block w-full text-left transition-all duration-200 ease-out cursor-pointer"
                    style={{
                      transform:
                        isActive && !isPlainStatic ? 'translateX(4px) scale(1.015)' : 'none',
                      transformOrigin: 'left center',
                    }}
                  >
                    <span
                      className={
                        isPlainStatic
                          ? scaleStyle.inactive
                          : isActive
                            ? scaleStyle.active
                            : scaleStyle.inactive
                      }
                      style={{
                        color: isPlainStatic
                          ? 'var(--fg)'
                          : isActive
                            ? 'var(--fg)'
                            : isPast
                              ? 'var(--lyric-inactive)'
                              : 'var(--muted)',
                        opacity: isPlainStatic ? 0.92 : isActive ? 1 : isPast ? 0.48 : 0.68,
                      }}
                    >
                      {line.text}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Tap-to-Sync Floating Action Bar */}
        {tapSyncMode && (
          <div
            className="shrink-0 border-t p-3 sm:p-4"
            style={{backgroundColor: 'var(--surface)', borderColor: 'var(--border)'}}
          >
            <button
              type="button"
              onClick={handleStampLine}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              <Timer className="h-4 w-4" />
              <span>
                Stamp line {Math.min(tapSyncIndex + 1, tapSyncDraft.length)} at{' '}
                <span className="font-mono-num">{formatTime(currentTime)}</span>
              </span>
            </button>
          </div>
        )}
      </section>

      {/* Mobile Docked Stage Action Bar (above footer): Record, Cut, Play, Next, Monitoring */}
      <div
        className="fixed bottom-[calc(3.5rem+max(0.25rem,env(safe-area-inset-bottom)))] left-0 right-0 z-30 border-t backdrop-blur-md md:bottom-0 lg:hidden"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--surface) 96%, transparent)',
          borderColor: 'var(--border)',
        }}
      >
        {/* Slim Scrubber Edge */}
        <div className="relative flex items-center gap-2 px-3 pt-1.5 pb-0.5">
          <span className="font-mono-num text-[10px]" style={{color: 'var(--muted)'}}>
            {formatTime(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={effectiveDuration}
            step={0.1}
            value={Math.min(currentTime, effectiveDuration)}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="studio-slider flex-1"
            aria-label="Playback position"
          />
          <span className="font-mono-num text-[10px]" style={{color: 'var(--muted)'}}>
            {formatTime(duration || song.durationSec || 0)}
          </span>
        </div>

        {/* Live Mic Meter during mobile recording */}
        {recordingState === 'recording' && (
          <div className="h-0.5 w-full overflow-hidden" style={{backgroundColor: 'var(--surface-subtle)'}}>
            <div
              className="h-full origin-left transition-transform duration-75"
              style={{
                backgroundColor: 'var(--accent)',
                transform: `scaleX(${Math.max(0.05, micLevel)})`,
              }}
            />
          </div>
        )}

        {/* 5-Button Single Row: Record, Cut, Play (centered hero), Next, Monitor */}
        <div className="grid grid-cols-5 items-center gap-0.5 px-1.5 pt-0.5 pb-1.5">
          {/* 1. Record / Stop */}
          {recordingState === 'recording' ? (
            <button
              type="button"
              onClick={onStopRecord}
              className="flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl active:scale-95 transition-transform cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent)',
              }}
              aria-label="Stop recording"
            >
              <Square className="h-4.5 w-4.5 fill-current" />
              <span className="font-mono-num text-[10px] font-semibold">
                {formatTime(recordElapsed)}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartRecord}
              disabled={recordingState === 'countdown' || recordingState === 'saving'}
              className="flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl active:scale-95 transition-transform disabled:opacity-50 cursor-pointer"
              style={{color: 'var(--accent)'}}
              aria-label="Record performance"
            >
              <Mic className="h-5 w-5" />
              <span className="text-[10px] font-semibold">
                {recordingState === 'countdown'
                  ? `${countdownValue}…`
                  : recordingState === 'saving'
                    ? 'Saving'
                    : 'Record'}
              </span>
            </button>
          )}

          {/* 2. Cut */}
          <button
            type="button"
            onClick={onCutSong}
            className="flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl active:scale-95 transition-transform cursor-pointer"
            style={{color: 'var(--fg)'}}
            aria-label="Cut song"
          >
            <Scissors className="h-5 w-5" />
            <span className="text-[10px] font-semibold">Cut</span>
          </button>

          {/* 3. Play / Pause (prominent center button) */}
          <button
            type="button"
            onClick={onTogglePlay}
            className="mx-auto flex h-[50px] w-full max-w-[68px] flex-col items-center justify-center gap-0.5 rounded-2xl shadow-sm active:scale-95 transition-transform cursor-pointer"
            style={{
              backgroundColor: 'var(--fg)',
              color: 'var(--bg)',
            }}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? (
              <Pause className="h-5 w-5 fill-current" />
            ) : (
              <Play className="h-5 w-5 fill-current" />
            )}
            <span className="text-[9px] font-semibold leading-none">
              {isPlaying ? 'Pause' : 'Play'}
            </span>
          </button>

          {/* 4. Next */}
          <button
            type="button"
            onClick={onNextSong}
            className="flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl active:scale-95 transition-transform cursor-pointer"
            style={{color: 'var(--fg)'}}
            aria-label="Next song"
          >
            <SkipForward className="h-5 w-5" />
            <span className="text-[10px] font-semibold">Next</span>
          </button>

          {/* 5. Monitoring */}
          <button
            type="button"
            onClick={onToggleMonitor}
            aria-pressed={settings.micMonitor}
            className="flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl active:scale-95 transition-transform cursor-pointer"
            style={{
              backgroundColor: settings.micMonitor ? 'var(--accent-soft)' : 'transparent',
              color: settings.micMonitor ? 'var(--accent)' : 'var(--muted)',
            }}
            aria-label={settings.micMonitor ? 'Turn monitoring off' : 'Turn monitoring on'}
          >
            <Headphones className="h-5 w-5" />
            <span className="text-[10px] font-semibold">
              {settings.micMonitor ? 'Mon On' : 'Monitor'}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Slide-Up Audio Mixer Sheet */}
      <MixerBottomSheet
        open={mixerOpen}
        onClose={() => onMixerOpenChange(false)}
        song={song}
        settings={settings}
        themeOverride={themeOverride}
        onChange={onSettingsChange}
        onToggleMonitor={onToggleMonitor}
        onReset={onResetSettings}
        onLyricOffsetChange={onLyricOffsetChange}
        onThemeChange={onThemeChange}
        onAttachLocalAudio={onAttachLocalAudio}
        onAttachInstrumentalAudio={onAttachInstrumentalAudio}
        onInstrumentalOffsetChange={onInstrumentalOffsetChange}
        supportsFullTrackFx={supportsFullTrackFx}
      />
    </div>
  );
}
