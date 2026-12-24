import {useEffect, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  AlertCircle,
  ExternalLink,
  ListMusic,
  Loader2,
  LogOut,
  Music2,
  Play,
  Plus,
  RefreshCw,
} from 'lucide-react';
import type {RecommendedTrack, YouTubePlaylist} from '../types';
import {
  fetchYouTubeLikedMusic,
  fetchYouTubePlaylists,
  fetchYouTubePlaylistTracks,
  fetchYouTubeTrendingMusic,
  YouTubeApiError,
} from '../lib/youtubeAuth';

interface DiscoverErrorState {
  message: string;
  code?: YouTubeApiError['code'];
  actionUrl?: string;
  actionLabel?: string;
}

function toErrorState(err: unknown, fallback: string): DiscoverErrorState {
  if (err instanceof YouTubeApiError) {
    return {
      message: err.message,
      code: err.code,
      actionUrl: err.actionUrl,
      actionLabel: err.actionLabel,
    };
  }
  return {
    message: err instanceof Error ? err.message : fallback,
  };
}

interface DiscoverViewProps {
  ytUser: User | null;
  ytToken: string | null;
  isSigningIn: boolean;
  authNotice: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onAuthExpired: () => void;
  onPlayTrack: (track: RecommendedTrack) => Promise<void>;
  onQueueTrack: (track: RecommendedTrack) => Promise<void>;
}

const REGIONS = [
  {code: 'us', label: 'US / Global'},
  {code: 'hk', label: 'Hong Kong'},
  {code: 'tw', label: 'Taiwan'},
  {code: 'my', label: 'Malaysia'},
  {code: 'sg', label: 'Singapore'},
  {code: 'jp', label: 'Japan'},
  {code: 'kr', label: 'Korea'},
  {code: 'gb', label: 'UK'},
];

export function DiscoverView({
  ytUser,
  ytToken,
  isSigningIn,
  authNotice,
  onSignIn,
  onSignOut,
  onAuthExpired,
  onPlayTrack,
  onQueueTrack,
}: DiscoverViewProps) {
  const [region, setRegion] = useState('us');
  const [activeTab, setActiveTab] = useState<'trending' | 'liked' | 'playlists'>('trending');

  const [trendingItems, setTrendingItems] = useState<RecommendedTrack[]>([]);
  const [loadingTrending, setLoadingTrending] = useState(true);
  const [trendingError, setTrendingError] = useState<DiscoverErrorState | null>(null);

  const [likedItems, setLikedItems] = useState<RecommendedTrack[]>([]);
  const [loadingLiked, setLoadingLiked] = useState(false);
  const [likedError, setLikedError] = useState<DiscoverErrorState | null>(null);

  const [playlists, setPlaylists] = useState<YouTubePlaylist[]>([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState<YouTubePlaylist | null>(null);
  const [playlistTracks, setPlaylistTracks] = useState<RecommendedTrack[]>([]);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);
  const [playlistError, setPlaylistError] = useState<DiscoverErrorState | null>(null);

  const [busyTrackId, setBusyTrackId] = useState<string | null>(null);
  const [trendRefreshTick, setTrendRefreshTick] = useState(0);

  // Load user's liked songs & playlists once YouTube Music is connected; reset on disconnect
  useEffect(() => {
    if (ytToken) {
      loadPersonalData(ytToken);
    } else {
      setLikedItems([]);
      setLikedError(null);
      setPlaylists([]);
      setSelectedPlaylist(null);
      setPlaylistTracks([]);
      setPlaylistError(null);
    }
  }, [ytToken]);

  // Load trending songs (YouTube Data API when connected, Apple Music RSS public chart otherwise)
  useEffect(() => {
    let cancelled = false;
    async function loadTrends() {
      setLoadingTrending(true);
      setTrendingError(null);
      try {
        if (ytToken) {
          const ytTrends = await fetchYouTubeTrendingMusic(ytToken, region);
          if (!cancelled) {
            setTrendingItems(ytTrends);
            setLoadingTrending(false);
            return;
          }
        }
      } catch (err) {
        if (err instanceof YouTubeApiError && err.code === 'unauthorized') {
          onAuthExpired();
        }
        // Fall through smoothly to public trending chart
      }

      try {
        const res = await fetch(`/api/charts/trending?region=${region}&limit=24`);
        const data = (await res.json()) as {items?: RecommendedTrack[]; error?: string};
        if (!res.ok) throw new Error(data.error || 'Could not load trending songs.');
        if (!cancelled) setTrendingItems(data.items ?? []);
      } catch (err) {
        if (!cancelled) {
          setTrendingError(toErrorState(err, 'Unable to load trending songs.'));
        }
      } finally {
        if (!cancelled) setLoadingTrending(false);
      }
    }

    loadTrends();
    return () => {
      cancelled = true;
    };
  }, [region, ytToken, trendRefreshTick]);

  async function loadPersonalData(token: string) {
    setLoadingLiked(true);
    setLikedError(null);
    setLoadingPlaylists(true);
    setPlaylistError(null);

    const likedTask = (async () => {
      try {
        const likes = await fetchYouTubeLikedMusic(token);
        setLikedItems(likes);
      } catch (err) {
        if (err instanceof YouTubeApiError && err.code === 'unauthorized') {
          onAuthExpired();
          return;
        }
        setLikedError(toErrorState(err, 'Could not load your liked YouTube Music tracks.'));
      } finally {
        setLoadingLiked(false);
      }
    })();

    const playlistsTask = (async () => {
      try {
        const lists = await fetchYouTubePlaylists(token);
        setPlaylists(lists);
        if (lists.length > 0) {
          const target =
            (selectedPlaylist && lists.find((p) => p.id === selectedPlaylist.id)) || lists[0];
          setSelectedPlaylist(target);
          const tracks = await fetchYouTubePlaylistTracks(token, target.id, target.title);
          setPlaylistTracks(tracks);
        } else {
          setSelectedPlaylist(null);
          setPlaylistTracks([]);
        }
      } catch (err) {
        if (err instanceof YouTubeApiError && err.code === 'unauthorized') {
          onAuthExpired();
          return;
        }
        setPlaylistError(toErrorState(err, 'Could not load your playlists.'));
      } finally {
        setLoadingPlaylists(false);
      }
    })();

    await Promise.all([likedTask, playlistsTask]);
  }

  async function handleOpenPlaylist(token: string, pl: YouTubePlaylist) {
    setSelectedPlaylist(pl);
    setLoadingPlaylists(true);
    setPlaylistError(null);
    try {
      const tracks = await fetchYouTubePlaylistTracks(token, pl.id, pl.title);
      setPlaylistTracks(tracks);
    } catch (err) {
      if (err instanceof YouTubeApiError && err.code === 'unauthorized') {
        onAuthExpired();
        return;
      }
      setPlaylistError(toErrorState(err, 'Could not load playlist songs.'));
    } finally {
      setLoadingPlaylists(false);
    }
  }

  async function handleQueueClick(track: RecommendedTrack) {
    setBusyTrackId(`q:${track.id}`);
    try {
      await onQueueTrack(track);
    } finally {
      setBusyTrackId(null);
    }
  }

  async function handlePlayClick(track: RecommendedTrack) {
    setBusyTrackId(`p:${track.id}`);
    try {
      await onPlayTrack(track);
    } finally {
      setBusyTrackId(null);
    }
  }

  const displayedItems =
    activeTab === 'liked'
      ? likedItems
      : activeTab === 'playlists'
        ? playlistTracks
        : trendingItems;

  const isLoadingList =
    activeTab === 'liked'
      ? loadingLiked
      : activeTab === 'playlists'
        ? loadingPlaylists
        : loadingTrending;

  const activeError =
    activeTab === 'liked'
      ? likedError
      : activeTab === 'playlists'
        ? playlistError
        : trendingError;

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      {/* Header & YouTube Music Connect Card */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl" style={{color: 'var(--fg)'}}>
            Discover Songs
          </h1>
          <p className="text-sm" style={{color: 'var(--muted)'}}>
            Browse trending hits across regions or connect YouTube Music for your liked songs and playlists.
          </p>
        </div>

        {/* Connect / Connected status */}
        {ytUser && ytToken ? (
          <div
            className="flex items-center gap-3 rounded-xl border px-3.5 py-2"
            style={{backgroundColor: 'var(--surface)', borderColor: 'var(--border)'}}
          >
            {ytUser.photoURL ? (
              <img
                src={ytUser.photoURL}
                alt={ytUser.displayName || 'Connected account'}
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-full object-cover"
              />
            ) : (
              <div
                className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold"
                style={{backgroundColor: 'var(--accent-soft)', color: 'var(--accent)'}}
              >
                {(ytUser.displayName || 'U').slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold" style={{color: 'var(--fg)'}}>
                {ytUser.displayName || 'YouTube connected'}
              </p>
              <p className="truncate text-[11px]" style={{color: 'var(--muted)'}}>
                YouTube Music synced
              </p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="ml-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border cursor-pointer"
              style={{borderColor: 'var(--border)', color: 'var(--muted)'}}
              aria-label="Disconnect YouTube Music"
              title="Disconnect"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            disabled={isSigningIn}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2.5 rounded-xl border bg-white px-4 text-sm font-medium text-[#1f1f1f] shadow-xs transition-colors hover:bg-neutral-50 disabled:opacity-60 whitespace-nowrap cursor-pointer"
            style={{borderColor: '#dadce0'}}
          >
            <svg viewBox="0 0 48 48" className="h-4 w-4 shrink-0" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
            </svg>
            <span>{isSigningIn ? 'Connecting…' : 'Sign in with Google'}</span>
          </button>
        )}
      </div>

      {authNotice && (
        <div
          className="flex items-center gap-2 rounded-xl border px-4 py-3 text-xs"
          style={{
            borderColor: 'var(--accent)',
            backgroundColor: 'var(--accent-soft)',
            color: 'var(--accent)',
          }}
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{authNotice}</span>
        </div>
      )}

      {/* Source Tabs + Region Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex rounded-xl p-1"
          style={{backgroundColor: 'var(--surface-subtle)'}}
        >
          <button
            type="button"
            onClick={() => setActiveTab('trending')}
            className="min-h-[38px] rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor: activeTab === 'trending' ? 'var(--surface)' : 'transparent',
              color: activeTab === 'trending' ? 'var(--fg)' : 'var(--muted)',
              boxShadow: activeTab === 'trending' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
            }}
          >
            {ytToken ? 'YouTube Trending' : 'Trending Charts'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('liked')}
            className="min-h-[38px] rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor: activeTab === 'liked' ? 'var(--surface)' : 'transparent',
              color: activeTab === 'liked' ? 'var(--fg)' : 'var(--muted)',
              boxShadow: activeTab === 'liked' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
            }}
          >
            Liked Songs
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('playlists')}
            className="min-h-[38px] rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor: activeTab === 'playlists' ? 'var(--surface)' : 'transparent',
              color: activeTab === 'playlists' ? 'var(--fg)' : 'var(--muted)',
              boxShadow: activeTab === 'playlists' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
            }}
          >
            Playlists
          </button>
        </div>

        {activeTab === 'trending' && (
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
            {REGIONS.map((r) => {
              const active = region === r.code;
              return (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => setRegion(r.code)}
                  className="min-h-[36px] shrink-0 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--fg)' : 'var(--surface)',
                    borderColor: active ? 'var(--fg)' : 'var(--border)',
                    color: active ? 'var(--bg)' : 'var(--muted)',
                  }}
                >
                  {r.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Playlist Picker Strip when signed in */}
      {activeTab === 'playlists' && ytToken && playlists.length > 0 && (
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          {playlists.map((pl) => {
            const active = selectedPlaylist?.id === pl.id;
            return (
              <button
                key={pl.id}
                type="button"
                onClick={() => handleOpenPlaylist(ytToken, pl)}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-medium whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface)',
                  borderColor: active ? 'var(--accent)' : 'var(--border)',
                  color: 'var(--fg)',
                }}
              >
                <ListMusic className="h-3.5 w-3.5 shrink-0" style={{color: active ? 'var(--accent)' : 'var(--muted)'}} />
                <span>{pl.title}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Signed-out prompt specifically for personal tabs */}
      {(activeTab === 'liked' || activeTab === 'playlists') && !ytToken ? (
        <div
          className="flex flex-col items-center gap-4 rounded-2xl border p-8 text-center"
          style={{backgroundColor: 'var(--surface)', borderColor: 'var(--border)'}}
        >
          <Music2 className="h-7 w-7" style={{color: 'var(--accent)'}} />
          <div className="space-y-1">
            <p className="font-display text-lg font-semibold" style={{color: 'var(--fg)'}}>
              Connect YouTube Music
            </p>
            <p className="max-w-sm text-sm" style={{color: 'var(--muted)'}}>
              Sign in with Google to view your liked songs and YouTube Music playlists and queue them straight into karaoke.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            disabled={isSigningIn}
            className="min-h-[44px] rounded-xl px-5 text-sm font-semibold cursor-pointer"
            style={{backgroundColor: 'var(--accent)', color: 'var(--accent-fg)'}}
          >
            {isSigningIn ? 'Connecting…' : 'Sign in with Google'}
          </button>
        </div>
      ) : isLoadingList ? (
        <div
          className="flex flex-col items-center justify-center gap-3 rounded-2xl border py-14"
          style={{backgroundColor: 'var(--surface)', borderColor: 'var(--border)'}}
        >
          <Loader2 className="h-5 w-5 animate-spin" style={{color: 'var(--accent)'}} />
          <p className="text-sm" style={{color: 'var(--muted)'}}>
            Loading songs…
          </p>
        </div>
      ) : activeError ? (
        <div
          className="flex flex-col items-center gap-3 rounded-2xl border p-8 text-center"
          style={{backgroundColor: 'var(--surface)', borderColor: 'var(--border)'}}
        >
          <AlertCircle className="h-5 w-5" style={{color: 'var(--accent)'}} />
          <p className="max-w-md text-sm" style={{color: 'var(--muted)'}}>
            {activeError.message}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {activeError.code === 'insufficient_scope' && (
              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-xs font-semibold cursor-pointer"
                style={{backgroundColor: 'var(--accent)', color: 'var(--accent-fg)'}}
              >
                <span>{isSigningIn ? 'Connecting…' : 'Reconnect & allow access'}</span>
              </button>
            )}
            {activeError.actionUrl && activeError.actionLabel && (
              <a
                href={activeError.actionUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold"
                style={{backgroundColor: 'var(--accent)', color: 'var(--accent-fg)'}}
              >
                <span>{activeError.actionLabel}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                if (ytToken && activeTab !== 'trending') loadPersonalData(ytToken);
                else setTrendRefreshTick((t) => t + 1);
              }}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-4 text-xs font-medium cursor-pointer"
              style={{borderColor: 'var(--border)', color: 'var(--fg)'}}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Try again</span>
            </button>
          </div>
        </div>
      ) : displayedItems.length === 0 ? (
        <div
          className="rounded-2xl border p-10 text-center text-sm"
          style={{backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--muted)'}}
        >
          No songs found in this list yet.
        </div>
      ) : (
        <div
          className="divide-y overflow-hidden rounded-2xl border"
          style={{backgroundColor: 'var(--surface)', borderColor: 'var(--border)'}}
        >
          {displayedItems.map((track) => {
            const queueing = busyTrackId === `q:${track.id}`;
            const playingNow = busyTrackId === `p:${track.id}`;
            return (
              <div
                key={track.id}
                className="flex items-center gap-3 p-3 sm:gap-4 sm:p-4"
              >
                {typeof track.rank === 'number' && (
                  <span
                    className="font-mono-num w-6 shrink-0 text-center text-xs font-medium"
                    style={{color: 'var(--muted)'}}
                  >
                    {track.rank}
                  </span>
                )}

                <div
                  className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border sm:h-14 sm:w-14"
                  style={{backgroundColor: 'var(--surface-subtle)', borderColor: 'var(--border)'}}
                >
                  {track.thumbnailUrl ? (
                    <img
                      src={track.thumbnailUrl}
                      alt={track.title}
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
                  <p className="truncate font-display text-sm font-semibold sm:text-base" style={{color: 'var(--fg)'}}>
                    {track.title}
                  </p>
                  <p className="truncate text-xs" style={{color: 'var(--muted)'}}>
                    {[track.artist, track.genreName || track.sourceLabel].filter(Boolean).join(' · ')}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    disabled={Boolean(busyTrackId)}
                    onClick={() => handleQueueClick(track)}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border px-2.5 text-xs font-medium transition-opacity hover:opacity-85 disabled:opacity-45 whitespace-nowrap cursor-pointer sm:px-3"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--border)',
                      color: 'var(--fg)',
                    }}
                    title="Add to pending list"
                  >
                    {queueing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span className="hidden sm:inline">Queue</span>
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(busyTrackId)}
                    onClick={() => handlePlayClick(track)}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl transition-opacity hover:opacity-90 disabled:opacity-45 cursor-pointer"
                    style={{backgroundColor: 'var(--accent)', color: 'var(--accent-fg)'}}
                    aria-label={`Sing ${track.title}`}
                    title="Sing now"
                  >
                    {playingNow ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4 fill-current" />
                    )}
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
