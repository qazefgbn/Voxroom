import {Mic, Play, Share2, Trash2} from 'lucide-react';
import type {RecordedTake} from '../types';
import {formatDateShort, formatTime} from '../lib/lyrics';
import {getTakeSettingsSummary} from '../lib/audioEngine';
import {VINYL_EMPTY_IMG} from '../lib/practiceSong';

interface TakesViewProps {
  takes: RecordedTake[];
  onOpenReplay: (takeId: string) => void;
  onDeleteTake: (takeId: string) => void;
  onGoStage: () => void;
}

export function TakesView({takes, onOpenReplay, onDeleteTake, onGoStage}: TakesViewProps) {
  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl" style={{color: 'var(--fg)'}}>
          Saved Takes
        </h1>
        <p className="text-sm" style={{color: 'var(--muted)'}}>
          Recorded audio stays private on this device. Replay with the lyric card or export to share with friends.
        </p>
      </div>

      {takes.length === 0 ? (
        <div
          className="flex flex-col items-center gap-4 rounded-2xl border p-8 text-center"
          style={{backgroundColor: 'var(--surface)', borderColor: 'var(--border)'}}
        >
          <img
            src={VINYL_EMPTY_IMG}
            alt="Headphones and studio record sleeve"
            className="h-36 w-36 rounded-2xl object-cover"
          />
          <div className="space-y-1.5">
            <p className="font-display text-lg font-semibold" style={{color: 'var(--fg)'}}>
              No recordings yet
            </p>
            <p className="max-w-sm text-sm" style={{color: 'var(--muted)'}}>
              Open the Stage, press Record, and sing a verse. Your take saves here with its synced lyric card ready to share.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoStage}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 text-sm font-medium cursor-pointer"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-fg)',
            }}
          >
            <Mic className="h-4 w-4" />
            <span>Go to Stage</span>
          </button>
        </div>
      ) : (
        <div
          className="divide-y overflow-hidden rounded-2xl border"
          style={{backgroundColor: 'var(--surface)', borderColor: 'var(--border)'}}
        >
          {takes.map((take) => {
            const highlightQuote =
              take.lyricSnapshot[take.highlightLineIndex]?.text ||
              take.lyricSnapshot[0]?.text ||
              '';
            return (
              <div
                key={take.id}
                className="flex flex-wrap items-center gap-3 p-4 sm:flex-nowrap sm:gap-4"
              >
                <button
                  type="button"
                  onClick={() => onOpenReplay(take.id)}
                  className="min-w-0 flex-1 space-y-1 text-left cursor-pointer"
                >
                  <p className="truncate font-display text-base font-semibold" style={{color: 'var(--fg)'}}>
                    {take.title}
                  </p>
                  <p className="truncate text-xs" style={{color: 'var(--muted)'}}>
                    {[
                      take.artist,
                      formatTime(take.durationSec),
                      getTakeSettingsSummary(take),
                      formatDateShort(take.createdAt),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {highlightQuote && (
                    <p className="truncate text-sm italic" style={{color: 'var(--fg)', opacity: 0.78}}>
                      “{highlightQuote}”
                    </p>
                  )}
                </button>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenReplay(take.id)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium whitespace-nowrap cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-fg)',
                    }}
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Replay</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenReplay(take.id)}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border cursor-pointer"
                    style={{borderColor: 'var(--border)', color: 'var(--fg)'}}
                    aria-label="Share lyric card"
                  >
                    <Share2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteTake(take.id)}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border cursor-pointer"
                    style={{borderColor: 'var(--border)', color: 'var(--muted)'}}
                    aria-label={`Delete recording for ${take.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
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
