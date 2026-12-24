import {useMemo, useState} from 'react';
import {Music2, Play, Plus, Search, Trash2, Upload} from 'lucide-react';
import type {GenreId, Song} from '../types';
import {formatTime} from '../lib/lyrics';
import {GENRE_THEMES} from '../lib/themes';
import {PRACTICE_SONG_ID, VINYL_EMPTY_IMG} from '../lib/practiceSong';

interface LibraryViewProps {
  songs: Song[];
  activeSongId: string;
  queueIds: string[];
  onSelectSong: (songId: string) => void;
  onAddToQueue: (songId: string) => void;
  onDeleteSong: (songId: string) => void;
  onAttachAudio: (songId: string, file: File) => void;
  onGoImport: () => void;
}

const SOURCE_TEXT: Record<Song['sourceType'], string> = {
  practice: 'Studio stems',
  youtube: 'YouTube',
  local: 'Local audio',
  hybrid: 'YouTube + Local audio',
};

export function LibraryView({
  songs,
  activeSongId,
  queueIds,
  onSelectSong,
  onAddToQueue,
  onDeleteSong,
  onAttachAudio,
  onGoImport,
}: LibraryViewProps) {
  const [query, setQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState<'all' | GenreId>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return songs.filter((song) => {
      if (genreFilter !== 'all' && song.genre !== genreFilter) return false;
      if (!q) return true;
      return (
        song.title.toLowerCase().includes(q) ||
        song.artist.toLowerCase().includes(q)
      );
    });
  }, [songs, query, genreFilter]);

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl" style={{color: 'var(--fg)'}}>
            Song Library
          </h1>
          <p className="text-sm" style={{color: 'var(--muted)'}}>
            {songs.length} {songs.length === 1 ? 'song' : 'songs'} stored on this device
          </p>
        </div>

        <button
          type="button"
          onClick={onGoImport}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-sm font-medium transition-opacity hover:opacity-90 whitespace-nowrap cursor-pointer"
          style={{
            backgroundColor: 'var(--accent)',
            color: 'var(--accent-fg)',
          }}
        >
          <Plus className="h-4 w-4" />
          <span>Import song</span>
        </button>
      </div>

      {/* Search + Genre Filter */}
      <div className="space-y-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
            style={{color: 'var(--muted)'}}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by title or artist"
            className="min-h-[44px] w-full rounded-xl border pl-10 pr-4 text-sm outline-none"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border)',
              color: 'var(--fg)',
            }}
          />
        </div>

        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setGenreFilter('all')}
            className="min-h-[38px] shrink-0 rounded-lg border px-3 text-xs font-medium whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor: genreFilter === 'all' ? 'var(--fg)' : 'var(--surface)',
              borderColor: genreFilter === 'all' ? 'var(--fg)' : 'var(--border)',
              color: genreFilter === 'all' ? 'var(--bg)' : 'var(--muted)',
            }}
          >
            All
          </button>
          {GENRE_THEMES.map((g) => {
            const active = genreFilter === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setGenreFilter(g.id)}
                className="min-h-[38px] shrink-0 rounded-lg border px-3 text-xs font-medium whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface)',
                  borderColor: active ? 'var(--accent)' : 'var(--border)',
                  color: active ? 'var(--fg)' : 'var(--muted)',
                }}
              >
                {g.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Song Rows */}
      {filtered.length === 0 ? (
        <div
          className="flex flex-col items-center gap-4 rounded-2xl border p-8 text-center"
          style={{backgroundColor: 'var(--surface)', borderColor: 'var(--border)'}}
        >
          <img
            src={VINYL_EMPTY_IMG}
            alt="Empty song library"
            className="h-32 w-32 rounded-2xl object-cover"
          />
          <div className="space-y-1">
            <p className="font-medium" style={{color: 'var(--fg)'}}>
              No matching songs
            </p>
            <p className="text-sm" style={{color: 'var(--muted)'}}>
              Try clearing your filter or import a new track from YouTube or your device.
            </p>
          </div>
        </div>
      ) : (
        <div
          className="divide-y overflow-hidden rounded-2xl border"
          style={{backgroundColor: 'var(--surface)', borderColor: 'var(--border)'}}
        >
          {filtered.map((song) => {
            const isActive = song.id === activeSongId;
            const genreMeta = GENRE_THEMES.find((g) => g.id === song.genre);
            return (
              <div
                key={song.id}
                className="flex flex-wrap items-center gap-3 p-3.5 transition-colors sm:flex-nowrap sm:gap-4 sm:p-4"
                style={{
                  backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                }}
              >
                <button
                  type="button"
                  onClick={() => onSelectSong(song.id)}
                  className="flex min-w-0 flex-1 items-center gap-3.5 text-left cursor-pointer"
                >
                  <div
                    className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border"
                    style={{
                      backgroundColor: 'var(--surface-subtle)',
                      borderColor: 'var(--border)',
                    }}
                  >
                    {song.thumbnailUrl ? (
                      <img
                        src={song.thumbnailUrl}
                        alt={song.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <Music2 className="h-5 w-5" style={{color: 'var(--muted)'}} />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p
                      className="truncate font-display text-base font-semibold"
                      style={{color: 'var(--fg)'}}
                    >
                      {song.title}
                    </p>
                    <p className="truncate text-xs" style={{color: 'var(--muted)'}}>
                      {[
                        song.artist,
                        SOURCE_TEXT[song.sourceType],
                        song.hasInstrumentalAudio || song.instrumentalYoutubeVideoId
                          ? 'Paired instrumental'
                          : '',
                        genreMeta?.label.split(' ')[0],
                        song.durationSec > 0 ? formatTime(song.durationSec) : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    <p className="truncate text-xs" style={{color: 'var(--muted)'}}>
                      {song.lyrics.length > 0
                        ? song.isLyricsSynced
                          ? `Synced lyrics (${song.lyricsSourceLabel ?? 'LRC'})`
                          : `Complete plain lyrics (${song.lyricsSourceLabel ?? 'Reading mode'})`
                        : 'No lyrics attached'}
                    </p>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-2">
                  {song.sourceType === 'youtube' && !song.hasLocalAudio && (
                    <label
                      className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap"
                      style={{
                        backgroundColor: 'var(--surface)',
                        borderColor: 'var(--border)',
                        color: 'var(--fg)',
                      }}
                      title="Attach a local MP3/WAV to enable full pitch shift & vocal removal"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Attach audio</span>
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) onAttachAudio(song.id, file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}

                  <button
                    type="button"
                    onClick={() => onAddToQueue(song.id)}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border px-2.5 text-xs font-medium whitespace-nowrap cursor-pointer"
                    style={{
                      backgroundColor: queueIds.includes(song.id) ? 'var(--accent-soft)' : 'var(--bg)',
                      borderColor: queueIds.includes(song.id) ? 'var(--accent)' : 'var(--border)',
                      color: queueIds.includes(song.id) ? 'var(--accent)' : 'var(--fg)',
                    }}
                    title="Add to pending list"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">
                      {queueIds.includes(song.id) ? 'Queued' : 'Queue'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectSong(song.id)}
                    className="flex h-10 w-10 items-center justify-center rounded-xl transition-opacity hover:opacity-90 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-fg)',
                    }}
                    aria-label={`Sing ${song.title}`}
                  >
                    <Play className="h-4 w-4 fill-current" />
                  </button>

                  {song.id !== PRACTICE_SONG_ID && (
                    <button
                      type="button"
                      onClick={() => onDeleteSong(song.id)}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border transition-opacity hover:opacity-80 cursor-pointer"
                      style={{
                        borderColor: 'var(--border)',
                        color: 'var(--muted)',
                      }}
                      aria-label={`Remove ${song.title}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
