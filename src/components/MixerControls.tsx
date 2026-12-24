import {useState} from 'react';
import {
  ChevronDown,
  Headphones,
  Minus,
  Plus,
  RotateCcw,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {AudioSettings, GenreId, ReverbPreset, Song, TonePreset} from '../types';
import {formatPitch} from '../lib/lyrics';
import {GENRE_THEMES, getGenreTheme} from '../lib/themes';

interface MixerControlsProps {
  song: Song;
  settings: AudioSettings;
  themeOverride: 'auto' | GenreId;
  onChange: (patch: Partial<AudioSettings>) => void;
  onToggleMonitor?: () => void;
  onReset: () => void;
  onLyricOffsetChange: (offset: number) => void;
  onThemeChange: (value: 'auto' | GenreId) => void;
  onAttachLocalAudio: (file: File) => void;
  onAttachInstrumentalAudio: (file: File) => void;
  onInstrumentalOffsetChange: (offset: number) => void;
  supportsFullTrackFx: boolean;
  compact?: boolean;
}

const REVERB_PRESETS: Array<{id: ReverbPreset; label: string}> = [
  {id: 'dry', label: 'Dry'},
  {id: 'room', label: 'Room'},
  {id: 'plate', label: 'Plate'},
  {id: 'hall', label: 'Hall'},
  {id: 'cathedral', label: 'Cathedral'},
];

const TONE_PRESETS: Array<{id: TonePreset; label: string}> = [
  {id: 'natural', label: 'Natural'},
  {id: 'warm', label: 'Warm'},
  {id: 'crisp', label: 'Crisp'},
  {id: 'radio', label: 'Radio'},
];

function CollapsibleSection({
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  title: string;
  summary?: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section
      className="overflow-hidden rounded-xl border"
      style={{
        backgroundColor: 'var(--bg)',
        borderColor: 'var(--border)',
      }}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-[44px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors cursor-pointer"
      >
        <span className="text-sm font-semibold" style={{color: 'var(--fg)'}}>
          {title}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {summary && (
            <span className="text-xs font-medium" style={{color: 'var(--muted)'}}>
              {summary}
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
            style={{color: 'var(--muted)'}}
          />
        </span>
      </button>
      {open && (
        <div
          className="space-y-4 border-t px-3.5 py-4"
          style={{borderColor: 'var(--border)', backgroundColor: 'var(--surface)'}}
        >
          {children}
        </div>
      )}
    </section>
  );
}

export function MixerControls({
  song,
  settings,
  themeOverride,
  onChange,
  onToggleMonitor,
  onReset,
  onLyricOffsetChange,
  onThemeChange,
  onAttachLocalAudio,
  onAttachInstrumentalAudio,
  onInstrumentalOffsetChange,
  supportsFullTrackFx,
  compact = false,
}: MixerControlsProps) {
  const [micOpen, setMicOpen] = useState(false);
  const [styleOpen, setStyleOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);

  const isYoutubeOnly =
    song.sourceType === 'youtube' && !song.hasLocalAudio && !song.hasInstrumentalAudio;
  const hasPairedStems =
    song.sourceType === 'practice' ||
    Boolean(song.hasLocalAudio && song.hasInstrumentalAudio) ||
    Boolean(song.youtubeVideoId && song.instrumentalYoutubeVideoId);
  const isInstrumentalMode = !settings.vocalsEnabled || settings.vocalVolume === 0;
  const activeReverbLabel =
    REVERB_PRESETS.find((p) => p.id === settings.reverbPreset)?.label ?? 'Hall';
  const activeToneLabel =
    TONE_PRESETS.find((t) => t.id === settings.tonePreset)?.label ?? 'Warm';
  const activeThemeLabel =
    themeOverride === 'auto'
      ? `Auto · ${getGenreTheme(song.genre).label.split(' ')[0]}`
      : getGenreTheme(themeOverride).label.split(' ')[0];

  return (
    <div className={compact ? 'space-y-5' : 'space-y-5'}>
      {/* High-Frequency: Track Volume & Guide (single Audio On/Off when no paired stems) */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold" style={{color: 'var(--fg)'}}>
            {hasPairedStems
              ? 'Original / Instrumental'
              : isYoutubeOnly
                ? 'Track Volume & Guide'
                : 'Vocals & Backing'}
          </h3>
          {!hasPairedStems && (
            <button
              type="button"
              onClick={() => onChange({vocalsEnabled: !settings.vocalsEnabled})}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              style={{
                backgroundColor: settings.vocalsEnabled
                  ? 'var(--accent)'
                  : 'var(--surface-subtle)',
                borderColor: settings.vocalsEnabled ? 'var(--accent)' : 'var(--border)',
                color: settings.vocalsEnabled ? 'var(--accent-fg)' : 'var(--fg)',
              }}
            >
              {settings.vocalsEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span>
                {isYoutubeOnly
                  ? settings.vocalsEnabled
                    ? 'Audio On'
                    : 'Audio Off'
                  : settings.vocalsEnabled
                    ? 'Vocals On'
                    : 'Vocals Off'}
              </span>
            </button>
          )}
        </div>

        {/* Show segmented Original / Instrumental switch ONLY when two true stems are paired */}
        {hasPairedStems && (
          <div
            className="grid grid-cols-2 gap-1 rounded-xl p-1"
            style={{backgroundColor: 'var(--surface-subtle)'}}
          >
            <button
              type="button"
              onClick={() =>
                onChange({
                  vocalsEnabled: true,
                  vocalVolume: settings.vocalVolume === 0 ? 1 : settings.vocalVolume,
                })
              }
              className="min-h-[40px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: !isInstrumentalMode ? 'var(--surface)' : 'transparent',
                color: !isInstrumentalMode ? 'var(--fg)' : 'var(--muted)',
                boxShadow: !isInstrumentalMode ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              Original Track
            </button>
            <button
              type="button"
              onClick={() => onChange({vocalsEnabled: false})}
              className="min-h-[40px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: isInstrumentalMode ? 'var(--surface)' : 'transparent',
                color: isInstrumentalMode ? 'var(--fg)' : 'var(--muted)',
                boxShadow: isInstrumentalMode ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              Instrumental
            </button>
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span style={{color: 'var(--muted)'}}>
              {hasPairedStems
                ? 'Original ↔ Instrumental blend'
                : isYoutubeOnly
                  ? 'Track volume'
                  : 'Original singer vocals'}
            </span>
            <span className="font-mono-num font-medium" style={{color: 'var(--fg)'}}>
              {settings.vocalsEnabled ? `${Math.round(settings.vocalVolume * 100)}%` : '0%'}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={settings.vocalsEnabled ? Math.round(settings.vocalVolume * 100) : 0}
            onChange={(e) => {
              const v = Number(e.target.value) / 100;
              onChange({vocalVolume: v, vocalsEnabled: v > 0});
            }}
            className="studio-slider"
            aria-label={isYoutubeOnly ? 'Track volume' : 'Original vocal volume'}
          />
          {hasPairedStems && (
            <p className="text-xs leading-relaxed" style={{color: 'var(--muted)'}}>
              Both tracks play locked together for zero-delay, synced switching.
            </p>
          )}
        </div>

        {!isYoutubeOnly && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span style={{color: 'var(--muted)'}}>Backing output volume</span>
              <span className="font-mono-num font-medium" style={{color: 'var(--fg)'}}>
                {Math.round(settings.backingVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(settings.backingVolume * 100)}
              onChange={(e) => onChange({backingVolume: Number(e.target.value) / 100})}
              className="studio-slider"
              aria-label="Backing output volume"
            />
          </div>
        )}
      </section>

      <div className="border-t" style={{borderColor: 'var(--border)'}} />

      {/* High-Frequency: Song Pitch */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold" style={{color: 'var(--fg)'}}>
            Song Key & Pitch
          </h3>
          <span className="font-mono-num text-xs font-medium" style={{color: 'var(--fg)'}}>
            {formatPitch(settings.pitchSemitones)}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={!supportsFullTrackFx}
            onClick={() => onChange({pitchSemitones: Math.max(-6, settings.pitchSemitones - 1)})}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors disabled:opacity-40 cursor-pointer"
            style={{
              backgroundColor: 'var(--surface-subtle)',
              borderColor: 'var(--border)',
              color: 'var(--fg)',
            }}
            aria-label="Lower song pitch"
          >
            <Minus className="h-4 w-4" />
          </button>

          <input
            type="range"
            min={-6}
            max={6}
            step={1}
            disabled={!supportsFullTrackFx}
            value={settings.pitchSemitones}
            onChange={(e) => onChange({pitchSemitones: Number(e.target.value)})}
            className="studio-slider"
            aria-label="Song pitch shift in semitones"
          />

          <button
            type="button"
            disabled={!supportsFullTrackFx}
            onClick={() => onChange({pitchSemitones: Math.min(6, settings.pitchSemitones + 1)})}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors disabled:opacity-40 cursor-pointer"
            style={{
              backgroundColor: 'var(--surface-subtle)',
              borderColor: 'var(--border)',
              color: 'var(--fg)',
            }}
            aria-label="Raise song pitch"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center justify-between text-xs" style={{color: 'var(--muted)'}}>
          <span>-6 lower</span>
          <span>
            {supportsFullTrackFx
              ? 'Synced with lyrics'
              : 'Attach local audio to shift key'}
          </span>
          <span>+6 higher</span>
        </div>
      </section>

      {/* Low-Frequency Collapsible Sections */}
      <div className="space-y-2.5 pt-1">
        {/* 1. Microphone Effects (collapsed by default) */}
        <CollapsibleSection
          title="Microphone Effects"
          summary={`${activeReverbLabel} · ${activeToneLabel}`}
          open={micOpen}
          onToggle={() => setMicOpen((v) => !v)}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs" style={{color: 'var(--muted)'}}>
              Headphone monitoring
            </span>
            <button
              type="button"
              onClick={() => {
                if (onToggleMonitor) onToggleMonitor();
                else onChange({micMonitor: !settings.micMonitor});
              }}
              aria-pressed={settings.micMonitor}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              style={{
                backgroundColor: settings.micMonitor ? 'var(--accent-soft)' : 'transparent',
                borderColor: settings.micMonitor ? 'var(--accent)' : 'var(--border)',
                color: settings.micMonitor ? 'var(--accent)' : 'var(--muted)',
              }}
              title="Use headphones when live monitoring is on"
            >
              <Headphones className="h-3.5 w-3.5" />
              <span>Monitor {settings.micMonitor ? 'On' : 'Off'}</span>
            </button>
          </div>

          <div className="space-y-2">
            <span className="block text-xs" style={{color: 'var(--muted)'}}>
              Space / Reverb
            </span>
            <div
              className="grid grid-cols-5 gap-1 rounded-xl p-1"
              style={{backgroundColor: 'var(--surface-subtle)'}}
            >
              {REVERB_PRESETS.map((preset) => {
                const active = settings.reverbPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChange({reverbPreset: preset.id})}
                    className="min-h-[36px] rounded-lg px-1 text-[11px] font-medium transition-colors whitespace-nowrap truncate cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--surface)' : 'transparent',
                      color: active ? 'var(--fg)' : 'var(--muted)',
                      boxShadow: active ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span style={{color: 'var(--muted)'}}>Reverb mix</span>
                <span className="font-mono-num" style={{color: 'var(--fg)'}}>
                  {Math.round(settings.reverbMix * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(settings.reverbMix * 100)}
                onChange={(e) => onChange({reverbMix: Number(e.target.value) / 100})}
                className="studio-slider"
                aria-label="Reverb mix"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span style={{color: 'var(--muted)'}}>Echo</span>
                <span className="font-mono-num" style={{color: 'var(--fg)'}}>
                  {Math.round(settings.echoMix * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(settings.echoMix * 100)}
                onChange={(e) => onChange({echoMix: Number(e.target.value) / 100})}
                className="studio-slider"
                aria-label="Echo amount"
              />
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs" style={{color: 'var(--muted)'}}>
              Vocal tone
            </span>
            <div
              className="grid grid-cols-4 gap-1 rounded-xl p-1"
              style={{backgroundColor: 'var(--surface-subtle)'}}
            >
              {TONE_PRESETS.map((tone) => {
                const active = settings.tonePreset === tone.id;
                return (
                  <button
                    key={tone.id}
                    type="button"
                    onClick={() => onChange({tonePreset: tone.id})}
                    className="min-h-[36px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--surface)' : 'transparent',
                      color: active ? 'var(--fg)' : 'var(--muted)',
                      boxShadow: active ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                    }}
                  >
                    {tone.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span style={{color: 'var(--muted)'}}>Mic level</span>
                <span className="font-mono-num" style={{color: 'var(--fg)'}}>
                  {Math.round(settings.micGain * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={200}
                step={5}
                value={Math.round(settings.micGain * 100)}
                onChange={(e) => onChange({micGain: Number(e.target.value) / 100})}
                className="studio-slider"
                aria-label="Microphone gain"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span style={{color: 'var(--muted)'}}>Mic pitch</span>
                <span className="font-mono-num" style={{color: 'var(--fg)'}}>
                  {formatPitch(settings.micPitchSemitones)}
                </span>
              </div>
              <input
                type="range"
                min={-6}
                max={6}
                step={1}
                value={settings.micPitchSemitones}
                onChange={(e) => onChange({micPitchSemitones: Number(e.target.value)})}
                className="studio-slider"
                aria-label="Microphone pitch shift"
              />
            </div>
          </div>
        </CollapsibleSection>

        {/* 2. Attach / Pair Local Audio (collapsed by default) */}
        {song.sourceType !== 'practice' && (
          <CollapsibleSection
            title={
              song.hasLocalAudio || song.hasInstrumentalAudio
                ? 'Paired Audio Files'
                : 'Attach Local Audio'
            }
            summary={
              song.hasLocalAudio && song.hasInstrumentalAudio
                ? 'Synced'
                : song.hasLocalAudio
                  ? 'Original attached'
                  : 'For Pitch & FX'
            }
            open={attachOpen}
            onToggle={() => setAttachOpen((v) => !v)}
          >
            <p className="text-xs leading-relaxed" style={{color: 'var(--muted)'}}>
              {song.hasLocalAudio || song.hasInstrumentalAudio
                ? 'Attach a matching instrumental file for zero-delay Original / Instrumental switching.'
                : 'Attach a local MP3, WAV, or M4A to unlock zero-delay switching, vocal removal, and track pitch shift.'}
            </p>
            <div className="flex flex-wrap gap-2">
              {!song.hasLocalAudio && (
                <label
                  className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--surface-subtle)',
                    borderColor: 'var(--border)',
                    color: 'var(--fg)',
                  }}
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Attach original</span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) onAttachLocalAudio(file);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
              <label
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  borderColor: 'var(--border)',
                  color: 'var(--fg)',
                }}
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{song.hasInstrumentalAudio ? 'Replace instrumental' : 'Attach instrumental'}</span>
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onAttachInstrumentalAudio(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            {song.hasLocalAudio && song.hasInstrumentalAudio && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <span style={{color: 'var(--muted)'}}>Instrumental sync offset</span>
                  <span className="font-mono-num" style={{color: 'var(--fg)'}}>
                    {(song.instrumentalOffsetSec ?? 0) >= 0
                      ? `+${(song.instrumentalOffsetSec ?? 0).toFixed(2)}s`
                      : `${(song.instrumentalOffsetSec ?? 0).toFixed(2)}s`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onInstrumentalOffsetChange(
                        Number(((song.instrumentalOffsetSec ?? 0) - 0.1).toFixed(2))
                      )
                    }
                    className="min-h-[34px] rounded-lg border px-2 font-mono-num text-[11px] cursor-pointer"
                    style={{borderColor: 'var(--border)', color: 'var(--fg)'}}
                  >
                    -0.1s
                  </button>
                  <input
                    type="range"
                    min={-5}
                    max={5}
                    step={0.05}
                    value={song.instrumentalOffsetSec ?? 0}
                    onChange={(e) => onInstrumentalOffsetChange(Number(e.target.value))}
                    className="studio-slider"
                    aria-label="Instrumental sync offset"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onInstrumentalOffsetChange(
                        Number(((song.instrumentalOffsetSec ?? 0) + 0.1).toFixed(2))
                      )
                    }
                    className="min-h-[34px] rounded-lg border px-2 font-mono-num text-[11px] cursor-pointer"
                    style={{borderColor: 'var(--border)', color: 'var(--fg)'}}
                  >
                    +0.1s
                  </button>
                </div>
              </div>
            )}
          </CollapsibleSection>
        )}

        {/* 3. Timing & Visual Style (collapsed by default) */}
        <CollapsibleSection
          title="Timing & Visual Style"
          summary={activeThemeLabel}
          open={styleOpen}
          onToggle={() => setStyleOpen((v) => !v)}
        >
          {song.isLyricsSynced && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span style={{color: 'var(--muted)'}}>Lyric timing offset</span>
                <span className="font-mono-num font-medium" style={{color: 'var(--fg)'}}>
                  {song.lyricOffsetSec >= 0
                    ? `+${song.lyricOffsetSec.toFixed(1)}s`
                    : `${song.lyricOffsetSec.toFixed(1)}s`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onLyricOffsetChange(Number((song.lyricOffsetSec - 0.5).toFixed(1)))
                  }
                  className="min-h-[38px] rounded-lg border px-2.5 font-mono-num text-xs cursor-pointer"
                  style={{borderColor: 'var(--border)', color: 'var(--fg)'}}
                >
                  -0.5s
                </button>
                <input
                  type="range"
                  min={-10}
                  max={10}
                  step={0.1}
                  value={song.lyricOffsetSec}
                  onChange={(e) => onLyricOffsetChange(Number(e.target.value))}
                  className="studio-slider"
                  aria-label="Lyric timing offset"
                />
                <button
                  type="button"
                  onClick={() =>
                    onLyricOffsetChange(Number((song.lyricOffsetSec + 0.5).toFixed(1)))
                  }
                  className="min-h-[38px] rounded-lg border px-2.5 font-mono-num text-xs cursor-pointer"
                  style={{borderColor: 'var(--border)', color: 'var(--fg)'}}
                >
                  +0.5s
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span style={{color: 'var(--muted)'}}>Visual style</span>
              <button
                type="button"
                onClick={() => onThemeChange(themeOverride === 'auto' ? 'minimal' : 'auto')}
                className="text-xs font-medium underline-offset-4 hover:underline cursor-pointer"
                style={{color: 'var(--accent)'}}
              >
                {themeOverride === 'auto' ? 'Auto by song genre' : 'Manual style'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {GENRE_THEMES.map((theme) => {
                const active =
                  themeOverride === theme.id ||
                  (themeOverride === 'auto' && song.genre === theme.id);
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => onThemeChange(theme.id)}
                    className="flex min-h-[40px] items-center gap-2 rounded-xl border px-2.5 text-left text-xs font-medium transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface)',
                      borderColor: active ? 'var(--accent)' : 'var(--border)',
                      color: 'var(--fg)',
                    }}
                  >
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full border"
                      style={{
                        backgroundColor: theme.bg,
                        borderColor: theme.accent,
                        boxShadow: `inset 0 0 0 3px ${theme.accent}`,
                      }}
                    />
                    <span className="truncate">{theme.label.split(' ')[0]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t pt-3" style={{borderColor: 'var(--border)'}}>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex min-h-[38px] items-center gap-2 text-xs font-medium transition-opacity hover:opacity-80 cursor-pointer"
              style={{color: 'var(--muted)'}}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset mix settings</span>
            </button>
          </div>
        </CollapsibleSection>
      </div>
    </div>
  );
}

interface MixerBottomSheetProps extends MixerControlsProps {
  open: boolean;
  onClose: () => void;
}

export function MixerBottomSheet({open, onClose, ...props}: MixerBottomSheetProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center lg:hidden">
      <button
        type="button"
        aria-label="Close mixer"
        onClick={onClose}
        className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
      />
      <div
        className="relative z-10 flex max-h-[82vh] w-full flex-col rounded-t-3xl border-t shadow-2xl"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--border)',
        }}
      >
        <div className="flex flex-col items-center pt-2.5">
          <div className="h-1 w-10 rounded-full" style={{backgroundColor: 'var(--border)'}} />
        </div>
        <div
          className="flex items-center justify-between border-b px-5 py-3"
          style={{borderColor: 'var(--border)'}}
        >
          <h2 className="font-display text-base font-semibold" style={{color: 'var(--fg)'}}>
            Studio Mixer & Effects
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl cursor-pointer"
            style={{color: 'var(--muted)'}}
            aria-label="Close mixer panel"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-5 pb-8">
          <MixerControls {...props} compact />
        </div>
      </div>
    </div>
  );
}
