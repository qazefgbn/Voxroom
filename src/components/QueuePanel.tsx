import {
  ArrowDown,
  ArrowUp,
  ListStart,
  Music2,
  Play,
  Scissors,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import type {Song} from '../types';

interface QueuePanelProps {
  queuedSongs: Song[];
  onPlayNow: (songId: string) => void;
  onPlayNext: (songId: string) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (songId: string) => void;
  onClear: () => void;
  onNextSong: () => void;
  onCutSong: () => void;
  onGoDiscover: () => void;
  fillHeight?: boolean;
}

export function QueuePanel({
  queuedSongs,
  onPlayNow,
  onPlayNext,
  onMove,
  onRemove,
  onClear,
  onNextSong,
  onCutSong,
  onGoDiscover,
  fillHeight = false,
}: QueuePanelProps) {
  return (
    <div className={fillHeight ? 'flex h-full min-h-0 flex-col gap-4' : 'space-y-4'}>
      {/* Quick Song Controls */}
      <div className="grid shrink-0 grid-cols-2 gap-2.5">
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

      {/* Pending List Header */}
      <div className="flex shrink-0 items-center justify-between">
        <span className="text-xs font-medium" style={{color: 'var(--muted)'}}>
          Pending list ({queuedSongs.length})
        </span>
        {queuedSongs.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 text-xs transition-opacity hover:opacity-80 cursor-pointer"
            style={{color: 'var(--muted)'}}
          >
            <Trash2 className="h-3 w-3" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {queuedSongs.length === 0 ? (
        <div
          className="space-y-3 rounded-xl border p-5 text-center"
          style={{backgroundColor: 'var(--bg)', borderColor: 'var(--border)'}}
        >
          <p className="text-xs leading-relaxed" style={{color: 'var(--muted)'}}>
            No songs waiting yet. Add tracks from Discover or your Library.
          </p>
          <button
            type="button"
            onClick={onGoDiscover}
            className="min-h-[40px] rounded-lg border px-3.5 text-xs font-medium cursor-pointer"
            style={{borderColor: 'var(--border)', color: 'var(--fg)'}}
          >
            Browse trending songs
          </button>
        </div>
      ) : (
        <div
          className={
            fillHeight
              ? 'min-h-0 flex-1 divide-y overflow-y-auto rounded-xl border'
              : 'max-h-64 divide-y overflow-y-auto rounded-xl border'
          }
          style={{backgroundColor: 'var(--bg)', borderColor: 'var(--border)'}}
        >
          {queuedSongs.map((song, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === queuedSongs.length - 1;
            return (
              <div
                key={`${song.id}-${idx}`}
                className="flex items-center gap-2.5 px-3 py-2.5 transition-colors"
                style={{
                  backgroundColor: isFirst
                    ? 'color-mix(in srgb, var(--accent-soft) 45%, transparent)'
                    : 'transparent',
                }}
              >
                <div
                  className="h-9 w-9 shrink-0 overflow-hidden rounded-lg border"
                  style={{
                    backgroundColor: 'var(--surface-subtle)',
                    borderColor: isFirst ? 'var(--accent)' : 'var(--border)',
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
                      <Music2 className="h-3.5 w-3.5" style={{color: 'var(--muted)'}} />
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onPlayNow(song.id)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <p
                    className="truncate text-xs font-semibold leading-snug"
                    style={{color: 'var(--fg)'}}
                  >
                    {song.title}
                  </p>
                  <p
                    className="truncate text-[11px] leading-snug"
                    style={{color: isFirst ? 'var(--accent)' : 'var(--muted)'}}
                  >
                    {isFirst ? `Up next · ${song.artist}` : song.artist}
                  </p>
                </button>

                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    disabled={isFirst}
                    onClick={() => onPlayNext(song.id)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:opacity-90 disabled:opacity-30 cursor-pointer"
                    style={{color: isFirst ? 'var(--accent)' : 'var(--fg)'}}
                    aria-label={isFirst ? `${song.title} is already up next` : `Play ${song.title} next`}
                    title={isFirst ? 'Already next in line' : 'Play next'}
                  >
                    <ListStart className="h-3.5 w-3.5 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onPlayNow(song.id)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-opacity hover:opacity-90 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-fg)',
                    }}
                    aria-label={`Play ${song.title} now`}
                    title="Play now"
                  >
                    <Play className="h-3 w-3 shrink-0 fill-current" />
                  </button>

                  <button
                    type="button"
                    disabled={isFirst}
                    onClick={() => onMove(idx, -1)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:opacity-80 disabled:opacity-25 cursor-pointer"
                    style={{color: 'var(--muted)'}}
                    aria-label={`Move ${song.title} up`}
                    title="Move up"
                  >
                    <ArrowUp className="h-3.5 w-3.5 shrink-0" />
                  </button>

                  <button
                    type="button"
                    disabled={isLast}
                    onClick={() => onMove(idx, 1)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:opacity-80 disabled:opacity-25 cursor-pointer"
                    style={{color: 'var(--muted)'}}
                    aria-label={`Move ${song.title} down`}
                    title="Move down"
                  >
                    <ArrowDown className="h-3.5 w-3.5 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemove(song.id)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:opacity-80 cursor-pointer"
                    style={{color: 'var(--muted)'}}
                    aria-label={`Remove ${song.title} from queue`}
                    title="Remove"
                  >
                    <X className="h-3.5 w-3.5 shrink-0" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
