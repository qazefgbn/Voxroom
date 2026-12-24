import {useState} from 'react';
import {AlertCircle, Check, FileAudio, Link2, Loader2, Search, Upload} from 'lucide-react';
import type {GenreId, LyricsCandidate, LyricsSourceId, Song, YouTubeMetadata} from '../types';
import {formatTime, isLrcFormat, parseLrc, plainLyricsToLines} from '../lib/lyrics';
import {GENRE_THEMES, guessGenreFromMetadata} from '../lib/themes';

interface ImportViewProps {
  onSaveSong: (
    song: Song,
    audioFile?: File | null,
    instrumentalFile?: File | null
  ) => Promise<void>;
}

export function ImportView({onSaveSong}: ImportViewProps) {
  const [urlInput, setUrlInput] = useState('');
  const [instUrlInput, setInstUrlInput] = useState('');
  const [instYtMeta, setInstYtMeta] = useState<YouTubeMetadata | null>(null);
  const [loadingInstUrl, setLoadingInstUrl] = useState(false);
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [ytMeta, setYtMeta] = useState<YouTubeMetadata | null>(null);

  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [instrumentalFile, setInstrumentalFile] = useState<File | null>(null);
  const [audioDuration, setAudioDuration] = useState(0);

  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [genre, setGenre] = useState<GenreId>('minimal');

  // Lyrics search & manual editor
  const [lyricsMode, setLyricsMode] = useState<'search' | 'manual'>('search');
  const [lyricsQuery, setLyricsQuery] = useState('');
  const [searchingLyrics, setSearchingLyrics] = useState(false);
  const [lyricsError, setLyricsError] = useState<string | null>(null);
  const [lyricsResults, setLyricsResults] = useState<LyricsCandidate[]>([]);
  const [sourcesSearched, setSourcesSearched] = useState<string[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<LyricsCandidate | null>(null);
  const [previewCandidateId, setPreviewCandidateId] = useState<string | null>(null);
  const [manualLyrics, setManualLyrics] = useState('');

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  async function runLyricsSearch(trackHint: string, artistHint: string, qHint?: string) {
    const effectiveQ = (qHint ?? [artistHint, trackHint].filter(Boolean).join(' ')).trim();
    if (!effectiveQ) {
      setLyricsError('Enter a song title or artist to search lyrics.');
      return;
    }

    setSearchingLyrics(true);
    setLyricsError(null);
    setLyricsResults([]);

    try {
      const params = new URLSearchParams();
      if (effectiveQ) params.set('q', effectiveQ);
      if (trackHint.trim()) params.set('track_name', trackHint.trim());
      if (artistHint.trim()) params.set('artist_name', artistHint.trim());
      params.set('backups', 'true');

      const res = await fetch(`/api/lyrics/search?${params.toString()}`);
      const data = (await res.json()) as {
        results?: LyricsCandidate[];
        sourcesSearched?: string[];
        error?: string;
      };

      if (!res.ok) {
        setLyricsError(data.error || 'Could not search lyrics right now.');
        return;
      }

      const list = data.results ?? [];
      setLyricsResults(list);
      setSourcesSearched(data.sourcesSearched ?? ['LRCLIB', 'NetEase', 'Kugou', 'Lyrics.ovh']);
      if (list.length > 0) {
        setSelectedCandidate(list[0]);
      } else {
        setLyricsError('No match found across LRCLIB, NetEase, Kugou, or Lyrics.ovh. Try a shorter title or paste lyrics manually.');
      }
    } catch {
      setLyricsError('Network issue while searching lyrics. You can paste lyrics manually below.');
    } finally {
      setSearchingLyrics(false);
    }
  }

  async function handleFetchYouTube() {
    if (!urlInput.trim()) {
      setUrlError('Paste a YouTube or YouTube Music URL first.');
      return;
    }

    setLoadingUrl(true);
    setUrlError(null);
    setSaveError(null);

    try {
      const res = await fetch(`/api/youtube/oembed?url=${encodeURIComponent(urlInput.trim())}`);
      const data = (await res.json()) as YouTubeMetadata & {error?: string};

      if (!res.ok) {
        setUrlError(data.error || 'Unable to load details from this link.');
        return;
      }

      setYtMeta(data);
      setTitle(data.cleanedTitle);
      setArtist(data.cleanedArtist);
      setGenre(guessGenreFromMetadata(data.cleanedTitle, data.cleanedArtist));
      setLyricsQuery(`${data.cleanedArtist} ${data.cleanedTitle}`.trim());

      await runLyricsSearch(data.cleanedTitle, data.cleanedArtist);
    } catch {
      setUrlError('Could not connect to metadata service. Check the link and try again.');
    } finally {
      setLoadingUrl(false);
    }
  }

  async function handleFetchInstrumentalYouTube() {
    if (!instUrlInput.trim()) return;
    setLoadingInstUrl(true);
    setUrlError(null);
    try {
      const res = await fetch(`/api/youtube/oembed?url=${encodeURIComponent(instUrlInput.trim())}`);
      const data = (await res.json()) as YouTubeMetadata & {error?: string};
      if (!res.ok) {
        setUrlError(data.error || 'Could not load instrumental YouTube link.');
        return;
      }
      setInstYtMeta(data);
    } catch {
      setUrlError('Could not load instrumental YouTube link right now.');
    } finally {
      setLoadingInstUrl(false);
    }
  }

  function handleLocalFilePick(file: File) {
    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|m4a|ogg|flac|aac|webm)$/i.test(file.name)) {
      setSaveError('Please select a valid audio file (MP3, WAV, M4A, OGG, or FLAC).');
      return;
    }
    setSaveError(null);
    setAudioFile(file);

    // Derive default title/artist from filename if empty
    if (!title.trim()) {
      const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim();
      const parts = baseName.split(/\s+[-–—]\s+/);
      if (parts.length >= 2) {
        const nextArtist = parts[0].trim();
        const nextTitle = parts.slice(1).join(' - ').trim();
        setArtist((prev) => prev || nextArtist);
        setTitle(nextTitle);
        setGenre(guessGenreFromMetadata(nextTitle, nextArtist));
        setLyricsQuery(`${nextArtist} ${nextTitle}`);
      } else {
        setTitle(baseName);
        setGenre(guessGenreFromMetadata(baseName, artist));
        setLyricsQuery(baseName);
      }
    }

    // Read duration safely via temporary audio element
    const tempUrl = URL.createObjectURL(file);
    const probe = new Audio();
    probe.preload = 'metadata';
    probe.src = tempUrl;
    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration)) {
        setAudioDuration(probe.duration);
      }
      URL.revokeObjectURL(tempUrl);
    };
    probe.onerror = () => URL.revokeObjectURL(tempUrl);
  }

  async function handleSave() {
    setSaveError(null);
    if (!ytMeta && !audioFile && !instrumentalFile) {
      setSaveError('Import a YouTube / YouTube Music link or upload an original or instrumental audio file.');
      return;
    }
    if (!title.trim()) {
      setSaveError('Please enter a song title.');
      return;
    }

    let lyrics = [] as Song['lyrics'];
    let plainLyrics = '';
    let isLyricsSynced = false;
    let lyricsSource: LyricsSourceId | undefined;
    let lyricsSourceLabel: string | undefined;

    if (lyricsMode === 'manual' && manualLyrics.trim()) {
      const raw = manualLyrics.trim();
      if (isLrcFormat(raw)) {
        lyrics = parseLrc(raw);
        plainLyrics = lyrics.map((l) => l.text).join('\n');
        isLyricsSynced = lyrics.length > 0;
        lyricsSource = 'manual';
        lyricsSourceLabel = 'Manual LRC · Synced';
      } else {
        plainLyrics = raw;
        lyrics = plainLyricsToLines(raw, audioDuration || 210);
        isLyricsSynced = false;
        lyricsSource = 'manual';
        lyricsSourceLabel = 'Manual · Plain';
      }
    } else if (selectedCandidate) {
      if (selectedCandidate.isSynced && selectedCandidate.syncedLyrics) {
        lyrics = parseLrc(selectedCandidate.syncedLyrics);
        plainLyrics = selectedCandidate.plainLyrics ?? lyrics.map((l) => l.text).join('\n');
        isLyricsSynced = lyrics.length > 0;
      } else if (selectedCandidate.plainLyrics) {
        plainLyrics = selectedCandidate.plainLyrics;
        lyrics = plainLyricsToLines(
          selectedCandidate.plainLyrics,
          selectedCandidate.duration || audioDuration || 210
        );
        isLyricsSynced = false;
      }
      lyricsSource = selectedCandidate.source;
      lyricsSourceLabel = selectedCandidate.sourceLabel;
    }

    const hasAnyLocal = Boolean(audioFile || instrumentalFile);
    const sourceType: Song['sourceType'] =
      ytMeta && hasAnyLocal ? 'hybrid' : ytMeta ? 'youtube' : 'local';

    const newSong: Song = {
      id: `song-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: title.trim(),
      artist: artist.trim() || 'Unknown Artist',
      genre,
      sourceType,
      youtubeVideoId: ytMeta?.videoId,
      instrumentalYoutubeVideoId: instYtMeta?.videoId,
      hasLocalAudio: Boolean(audioFile),
      localFileName: audioFile?.name,
      hasInstrumentalAudio: Boolean(instrumentalFile),
      instrumentalFileName: instrumentalFile?.name,
      instrumentalOffsetSec: 0,
      thumbnailUrl: ytMeta?.thumbnailUrl || instYtMeta?.thumbnailUrl,
      durationSec: audioDuration || selectedCandidate?.duration || 0,
      lyrics,
      plainLyrics,
      isLyricsSynced,
      lyricsSource,
      lyricsSourceLabel,
      lyricOffsetSec: 0,
      defaultPitch: 0,
      createdAt: Date.now(),
    };

    setSaving(true);
    try {
      await onSaveSong(newSong, audioFile, instrumentalFile);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save this song.');
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-10">
      <div className="space-y-1.5">
        <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl" style={{color: 'var(--fg)'}}>
          Import a Song
        </h1>
        <p className="text-sm leading-relaxed" style={{color: 'var(--muted)'}}>
          Paste any YouTube or YouTube Music link, upload a local audio file for full pitch and vocal removal, or combine both. Lyrics search LRCLIB first and fall back to NetEase, Kugou, and Lyrics.ovh for classic English and Chinese tracks.
        </p>
      </div>

      {/* Step 1: Source Inputs */}
      <div className="grid gap-6 md:grid-cols-2">
        {/* YouTube / YT Music */}
        <section
          className="space-y-4 rounded-2xl border p-5"
          style={{backgroundColor: 'var(--surface)', borderColor: 'var(--border)'}}
        >
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4" style={{color: 'var(--accent)'}} />
            <h2 className="text-sm font-semibold" style={{color: 'var(--fg)'}}>
              YouTube or YouTube Music
            </h2>
          </div>

          <div className="flex gap-2">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleFetchYouTube();
              }}
              placeholder="https://music.youtube.com/watch?v=..."
              className="min-h-[44px] w-full rounded-xl border px-3.5 text-sm outline-none transition-colors"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--border)',
                color: 'var(--fg)',
              }}
            />
            <button
              type="button"
              onClick={handleFetchYouTube}
              disabled={loadingUrl}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              {loadingUrl ? <Loader2 className="h-4 w-4 animate-spin" /> : <span>Fetch</span>}
            </button>
          </div>

          {urlError && (
            <div className="flex items-start gap-2 text-xs" style={{color: 'var(--accent)'}}>
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{urlError}</span>
            </div>
          )}

          {ytMeta && (
            <div
              className="flex items-center gap-3 rounded-xl border p-2.5"
              style={{backgroundColor: 'var(--bg)', borderColor: 'var(--border)'}}
            >
              <img
                src={ytMeta.thumbnailUrl}
                alt={ytMeta.title}
                referrerPolicy="no-referrer"
                className="h-14 w-20 shrink-0 rounded-lg object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" style={{color: 'var(--fg)'}}>
                  {ytMeta.cleanedTitle}
                </p>
                <p className="truncate text-xs" style={{color: 'var(--muted)'}}>
                  {ytMeta.cleanedArtist || ytMeta.authorName}
                </p>
              </div>
            </div>
          )}

          {/* Optional Paired Instrumental YouTube Link */}
          <div className="space-y-2 border-t pt-3" style={{borderColor: 'var(--border)'}}>
            <span className="block text-xs" style={{color: 'var(--muted)'}}>
              Optional paired instrumental YouTube link (for instant switch)
            </span>
            <div className="flex gap-2">
              <input
                type="url"
                value={instUrlInput}
                onChange={(e) => setInstUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleFetchInstrumentalYouTube();
                }}
                placeholder="Karaoke / instrumental video URL"
                className="min-h-[40px] w-full rounded-xl border px-3 text-xs outline-none"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--border)',
                  color: 'var(--fg)',
                }}
              />
              <button
                type="button"
                onClick={handleFetchInstrumentalYouTube}
                disabled={loadingInstUrl || !instUrlInput.trim()}
                className="inline-flex min-h-[40px] shrink-0 items-center rounded-xl border px-3 text-xs font-medium disabled:opacity-45 cursor-pointer"
                style={{borderColor: 'var(--border)', color: 'var(--fg)'}}
              >
                {loadingInstUrl ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Pair'}
              </button>
            </div>
            {instYtMeta && (
              <p className="flex items-center gap-1.5 text-xs" style={{color: 'var(--accent)'}}>
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Paired: {instYtMeta.title}</span>
              </p>
            )}
          </div>
        </section>

        {/* Local Audio Upload */}
        <section
          className="space-y-4 rounded-2xl border p-5"
          style={{backgroundColor: 'var(--surface)', borderColor: 'var(--border)'}}
        >
          <div className="flex items-center gap-2">
            <FileAudio className="h-4 w-4" style={{color: 'var(--accent)'}} />
            <h2 className="text-sm font-semibold" style={{color: 'var(--fg)'}}>
              Local Audio (Full FX & Vocal Removal)
            </h2>
          </div>

          <label
            className="flex min-h-[104px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-center transition-colors"
            style={{
              backgroundColor: 'var(--bg)',
              borderColor: audioFile ? 'var(--accent)' : 'var(--border)',
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) handleLocalFilePick(dropped);
            }}
          >
            <Upload className="h-5 w-5" style={{color: 'var(--muted)'}} />
            {audioFile ? (
              <div className="space-y-0.5">
                <p className="max-w-[260px] truncate text-sm font-medium" style={{color: 'var(--fg)'}}>
                  {audioFile.name}
                </p>
                <p className="font-mono-num text-xs" style={{color: 'var(--muted)'}}>
                  {(audioFile.size / 1024 / 1024).toFixed(1)} MB
                  {audioDuration > 0 ? ` · ${formatTime(audioDuration)}` : ''}
                </p>
              </div>
            ) : (
              <div className="space-y-0.5">
                <p className="text-sm font-medium" style={{color: 'var(--fg)'}}>
                  Choose MP3, WAV, M4A, or OGG
                </p>
                <p className="text-xs" style={{color: 'var(--muted)'}}>
                  Unlocks live backing pitch shift & vocal reduction
                </p>
              </div>
            )}
            <input
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleLocalFilePick(f);
                e.target.value = '';
              }}
            />
          </label>

          {/* Optional Paired Instrumental File */}
          <div className="space-y-2 border-t pt-3" style={{borderColor: 'var(--border)'}}>
            <span className="block text-xs" style={{color: 'var(--muted)'}}>
              Optional matching instrumental audio (for zero-delay switch)
            </span>
            <label
              className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 text-xs font-medium transition-colors"
              style={{
                backgroundColor: instrumentalFile ? 'var(--accent-soft)' : 'var(--bg)',
                borderColor: instrumentalFile ? 'var(--accent)' : 'var(--border)',
                color: 'var(--fg)',
              }}
            >
              <span className="truncate">
                {instrumentalFile ? instrumentalFile.name : 'Choose instrumental MP3 / WAV / M4A'}
              </span>
              <Upload className="h-3.5 w-3.5 shrink-0" style={{color: 'var(--muted)'}} />
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setInstrumentalFile(f);
                    if (!title.trim()) {
                      const baseName = f.name.replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim();
                      setTitle(baseName);
                      setLyricsQuery(baseName);
                    }
                  }
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </section>
      </div>

      {/* Step 2: Track Details & Genre Theme */}
      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{backgroundColor: 'var(--surface)', borderColor: 'var(--border)'}}
      >
        <h2 className="text-sm font-semibold" style={{color: 'var(--fg)'}}>
          Track Details & Genre Style
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium" style={{color: 'var(--muted)'}}>
              Song title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. 月亮代表我的心 or Yesterday"
              className="min-h-[44px] w-full rounded-xl border px-3.5 text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--border)',
                color: 'var(--fg)',
              }}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium" style={{color: 'var(--muted)'}}>
              Artist
            </label>
            <input
              type="text"
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              placeholder="e.g. Teresa Teng or The Beatles"
              className="min-h-[44px] w-full rounded-xl border px-3.5 text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--border)',
                color: 'var(--fg)',
              }}
            />
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-medium" style={{color: 'var(--muted)'}}>
            Genre visual style
          </span>
          <div className="flex flex-wrap gap-2">
            {GENRE_THEMES.map((item) => {
              const active = genre === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setGenre(item.id)}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg)',
                    borderColor: active ? 'var(--accent)' : 'var(--border)',
                    color: 'var(--fg)',
                  }}
                >
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{backgroundColor: item.accent}}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Step 3: Multi-Source Lyrics Lookup or Manual Editor */}
      <section
        className="space-y-4 rounded-2xl border p-5"
        style={{backgroundColor: 'var(--surface)', borderColor: 'var(--border)'}}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold" style={{color: 'var(--fg)'}}>
            Lyrics
          </h2>
          <div
            className="inline-flex rounded-xl p-1"
            style={{backgroundColor: 'var(--surface-subtle)'}}
          >
            <button
              type="button"
              onClick={() => setLyricsMode('search')}
              className="min-h-[36px] rounded-lg px-3 text-xs font-medium whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: lyricsMode === 'search' ? 'var(--surface)' : 'transparent',
                color: lyricsMode === 'search' ? 'var(--fg)' : 'var(--muted)',
              }}
            >
              Search sources
            </button>
            <button
              type="button"
              onClick={() => setLyricsMode('manual')}
              className="min-h-[36px] rounded-lg px-3 text-xs font-medium whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: lyricsMode === 'manual' ? 'var(--surface)' : 'transparent',
                color: lyricsMode === 'manual' ? 'var(--fg)' : 'var(--muted)',
              }}
            >
              Paste / edit
            </button>
          </div>
        </div>

        {lyricsMode === 'search' ? (
          <div className="space-y-4">
            <div className="flex gap-2">
              <input
                type="text"
                value={lyricsQuery}
                onChange={(e) => setLyricsQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') runLyricsSearch(title, artist, lyricsQuery);
                }}
                placeholder="Search Chinese or English song title & artist"
                className="min-h-[44px] w-full rounded-xl border px-3.5 text-sm outline-none"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--border)',
                  color: 'var(--fg)',
                }}
              />
              <button
                type="button"
                onClick={() => runLyricsSearch(title, artist, lyricsQuery)}
                disabled={searchingLyrics}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-4 text-sm font-medium whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  borderColor: 'var(--border)',
                  color: 'var(--fg)',
                }}
              >
                {searchingLyrics ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                <span>Find</span>
              </button>
            </div>

            {sourcesSearched.length > 0 && (
              <p className="text-xs" style={{color: 'var(--muted)'}}>
                Checked {sourcesSearched.join(' · ')}
              </p>
            )}

            {lyricsError && (
              <div className="flex items-start gap-2 text-xs" style={{color: 'var(--accent)'}}>
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{lyricsError}</span>
              </div>
            )}

            {lyricsResults.length > 0 && (
              <div className="divide-y rounded-xl border" style={{borderColor: 'var(--border)'}}>
                {lyricsResults.map((item) => {
                  const key = `${item.source}:${item.id}`;
                  const isSelected =
                    selectedCandidate?.source === item.source &&
                    selectedCandidate?.id === item.id;
                  const isPreviewOpen = previewCandidateId === key;
                  const previewText = item.plainLyrics || item.syncedLyrics || '';

                  return (
                    <div key={key} className="p-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedCandidate(item)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="truncate text-sm font-medium"
                              style={{color: 'var(--fg)'}}
                            >
                              {item.trackName}
                            </span>
                            {isSelected && (
                              <Check className="h-4 w-4 shrink-0" style={{color: 'var(--accent)'}} />
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-xs" style={{color: 'var(--muted)'}}>
                            {[
                              item.artistName,
                              item.duration > 0 ? formatTime(item.duration) : '',
                              item.sourceLabel,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setPreviewCandidateId(isPreviewOpen ? null : key)
                          }
                          className="min-h-[36px] shrink-0 rounded-lg px-2.5 text-xs font-medium cursor-pointer"
                          style={{color: 'var(--muted)'}}
                        >
                          {isPreviewOpen ? 'Hide' : 'Preview'}
                        </button>
                      </div>

                      {isPreviewOpen && (
                        <pre
                          className="mt-3 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg p-3 font-sans text-xs leading-relaxed"
                          style={{
                            backgroundColor: 'var(--bg)',
                            color: 'var(--fg)',
                          }}
                        >
                          {previewText}
                        </pre>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <textarea
              rows={8}
              value={manualLyrics}
              onChange={(e) => setManualLyrics(e.target.value)}
              placeholder="Paste timestamped LRC lines ([00:12.40]First line...) or complete plain lyrics here."
              className="w-full rounded-xl border p-3.5 text-sm leading-relaxed outline-none"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--border)',
                color: 'var(--fg)',
              }}
            />
            <p className="text-xs" style={{color: 'var(--muted)'}}>
              Timestamped LRC lyrics sync automatically. Plain lyrics display cleanly on the stage in full reading mode, and you can also tap to sync them live.
            </p>
          </div>
        )}
      </section>

      {saveError && (
        <div
          className="flex items-center gap-2 rounded-xl border px-4 py-3 text-sm"
          style={{
            borderColor: 'var(--accent)',
            backgroundColor: 'var(--accent-soft)',
            color: 'var(--accent)',
          }}
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      <div className="flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-6 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 sm:w-auto cursor-pointer"
          style={{
            backgroundColor: 'var(--accent)',
            color: 'var(--accent-fg)',
          }}
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          <span>{saving ? 'Saving song…' : 'Open on Stage'}</span>
        </button>
      </div>
    </div>
  );
}
