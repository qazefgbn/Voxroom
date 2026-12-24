import {initializeApp, getApps} from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type {RecommendedTrack, YouTubePlaylist} from '../types';

export const YOUTUBE_SCOPES = ['https://www.googleapis.com/auth/youtube.readonly'];

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';
const YT_ENABLE_API_URL = `https://console.cloud.google.com/apis/library/youtube.googleapis.com?project=${encodeURIComponent(firebaseConfig.projectId)}`;

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of YOUTUBE_SCOPES) {
  provider.addScope(scope);
}
// Ensure Google shows the account picker and explicit YouTube read-permission prompt
provider.setCustomParameters({
  prompt: 'consent select_account',
});

export type YouTubeApiErrorCode =
  | 'unauthorized'
  | 'api_disabled'
  | 'insufficient_scope'
  | 'no_channel'
  | 'quota'
  | 'unknown';

export class YouTubeApiError extends Error {
  code: YouTubeApiErrorCode;
  status: number;
  actionUrl?: string;
  actionLabel?: string;

  constructor(
    code: YouTubeApiErrorCode,
    message: string,
    status: number,
    options?: {actionUrl?: string; actionLabel?: string}
  ) {
    super(message);
    this.name = 'YouTubeApiError';
    this.code = code;
    this.status = status;
    this.actionUrl = options?.actionUrl;
    this.actionLabel = options?.actionLabel;
  }
}

interface GoogleErrorPayload {
  error?: {
    code?: number;
    status?: string;
    message?: string;
    errors?: Array<{reason?: string; message?: string; domain?: string}>;
    details?: Array<{
      reason?: string;
      metadata?: {activationUrl?: string; service?: string};
    }>;
  };
}

async function parseYouTubeError(res: Response, fallbackMessage: string): Promise<YouTubeApiError> {
  if (res.status === 401) {
    return new YouTubeApiError(
      'unauthorized',
      'Your YouTube session expired. Please sign in again.',
      401
    );
  }

  let payload: GoogleErrorPayload | null = null;
  try {
    payload = (await res.json()) as GoogleErrorPayload;
  } catch {
    payload = null;
  }

  const errObj = payload?.error;
  const primaryReason = errObj?.errors?.[0]?.reason ?? '';
  const detailInfo = errObj?.details?.find((d) => d.reason || d.metadata?.activationUrl);
  const detailReason = detailInfo?.reason ?? '';
  const activationUrl = detailInfo?.metadata?.activationUrl;
  const rawMessage = errObj?.message ?? '';
  const lower = `${primaryReason} ${detailReason} ${rawMessage}`.toLowerCase();

  if (
    primaryReason === 'accessNotConfigured' ||
    detailReason === 'SERVICE_DISABLED' ||
    lower.includes('has not been used in project') ||
    lower.includes('is disabled')
  ) {
    return new YouTubeApiError(
      'api_disabled',
      'YouTube Data API v3 is not enabled yet for this app’s Google Cloud project. Enable it once, then tap Try again.',
      res.status,
      {
        actionUrl: activationUrl || YT_ENABLE_API_URL,
        actionLabel: 'Enable YouTube Data API',
      }
    );
  }

  if (
    primaryReason === 'insufficientPermissions' ||
    (primaryReason === 'forbidden' && lower.includes('insufficient')) ||
    detailReason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' ||
    lower.includes('insufficient authentication scopes')
  ) {
    return new YouTubeApiError(
      'insufficient_scope',
      'Google did not grant permission to read your YouTube library. Reconnect and allow YouTube access.',
      res.status
    );
  }

  if (
    primaryReason === 'youtubeSignupRequired' ||
    lower.includes('youtubesignuprequired') ||
    lower.includes('channelnotfound') ||
    lower.includes('does not have a youtube channel')
  ) {
    return new YouTubeApiError(
      'no_channel',
      'This Google account doesn’t have a YouTube channel yet. Create one on YouTube, then tap Try again.',
      res.status,
      {
        actionUrl: 'https://www.youtube.com/create_channel',
        actionLabel: 'Create YouTube channel',
      }
    );
  }

  if (
    primaryReason === 'quotaExceeded' ||
    primaryReason === 'dailyLimitExceeded' ||
    lower.includes('quota')
  ) {
    return new YouTubeApiError(
      'quota',
      'The daily YouTube API limit has been reached. Try again later or browse Trending Charts below.',
      res.status
    );
  }

  if (primaryReason === 'channelSuspended' || primaryReason === 'channelClosed') {
    return new YouTubeApiError(
      'no_channel',
      'The YouTube channel linked to this Google account is unavailable.',
      res.status
    );
  }

  const conciseDetail = rawMessage
    ? `${fallbackMessage} (${rawMessage.slice(0, 140)})`
    : `${fallbackMessage} (HTTP ${res.status})`;

  return new YouTubeApiError('unknown', conciseDetail, res.status);
}

// Keep OAuth access token strictly in memory (never localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function initYouTubeAuth(
  onAuthSuccess: (user: User, token: string) => void,
  onAuthCleared: () => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      onAuthSuccess(user, cachedAccessToken);
    } else if (!isSigningIn) {
      if (!user) cachedAccessToken = null;
      onAuthCleared();
    }
  });
}

export async function signInWithYouTube(): Promise<{user: User; accessToken: string}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain YouTube access token.');
    }
    cachedAccessToken = credential.accessToken;
    return {user: result.user, accessToken: cachedAccessToken};
  } finally {
    isSigningIn = false;
  }
}

export function getCachedYouTubeToken(): string | null {
  return cachedAccessToken;
}

export async function signOutYouTube(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

function splitYouTubeTrack(rawTitle: string, channelTitle: string): {title: string; artist: string} {
  const cleaned = rawTitle
    .replace(/\s*[\[(](official|lyric|lyrics|audio|video|music video|mv|m\/v|hd|4k|hq|ktv|karaoke|ver\.?|version|live|remaster(?:ed)?|cc|sub(?:titled)?|动态歌词|歌詞|歌词|完整版|高清|純享|纯享)[^\])]*[\])]/gi, '')
    .replace(/\s*\|\s*.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  const artistClean = channelTitle
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s*Official$/i, '')
    .trim();

  const dashSplit = cleaned.split(/\s+[-–—]\s+/);
  if (dashSplit.length >= 2) {
    return {
      artist: dashSplit[0].trim() || artistClean,
      title: dashSplit.slice(1).join(' - ').trim(),
    };
  }

  return {
    title: cleaned || rawTitle,
    artist: artistClean,
  };
}

export async function fetchYouTubeLikedMusic(token: string): Promise<RecommendedTrack[]> {
  const res = await fetch(
    `${YT_API_BASE}/videos?part=snippet&myRating=like&maxResults=30`,
    {headers: {Authorization: `Bearer ${token}`, Accept: 'application/json'}}
  );
  if (!res.ok) {
    throw await parseYouTubeError(res, 'Could not load your liked YouTube Music tracks.');
  }

  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        channelTitle?: string;
        categoryId?: string;
        thumbnails?: {high?: {url?: string}; medium?: {url?: string}};
      };
    }>;
  };

  const allItems = data.items ?? [];
  const musicOnly = allItems.filter((item) => item.snippet?.categoryId === '10');
  const sourceList = musicOnly.length >= 4 ? musicOnly : allItems;

  if (sourceList.length > 0) {
    return sourceList.slice(0, 24).map((item) => {
      const parsed = splitYouTubeTrack(item.snippet?.title ?? 'Untitled', item.snippet?.channelTitle ?? '');
      return {
        id: `yt-like-${item.id}`,
        title: parsed.title,
        artist: parsed.artist,
        thumbnailUrl:
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
        youtubeVideoId: item.id,
        source: 'youtube-liked',
        sourceLabel: 'YouTube Music · Liked',
      };
    });
  }

  // Fallback for accounts with YouTube Music-only likes ("LM" special playlist)
  try {
    const lmTracks = await fetchYouTubePlaylistTracks(token, 'LM', 'YouTube Music · Liked');
    return lmTracks.map((t) => ({...t, source: 'youtube-liked'}));
  } catch {
    return [];
  }
}

export async function fetchYouTubeTrendingMusic(
  token: string,
  regionCode = 'US'
): Promise<RecommendedTrack[]> {
  const res = await fetch(
    `${YT_API_BASE}/videos?part=snippet&chart=mostPopular&videoCategoryId=10&regionCode=${regionCode.toUpperCase()}&maxResults=24`,
    {headers: {Authorization: `Bearer ${token}`, Accept: 'application/json'}}
  );
  if (!res.ok) {
    throw await parseYouTubeError(res, 'Could not load YouTube Music trending tracks.');
  }

  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        channelTitle?: string;
        thumbnails?: {high?: {url?: string}; medium?: {url?: string}};
      };
    }>;
  };

  return (data.items ?? []).map((item, idx) => {
    const parsed = splitYouTubeTrack(item.snippet?.title ?? 'Untitled', item.snippet?.channelTitle ?? '');
    return {
      id: `yt-trend-${item.id}`,
      rank: idx + 1,
      title: parsed.title,
      artist: parsed.artist,
      thumbnailUrl:
        item.snippet?.thumbnails?.high?.url ||
        item.snippet?.thumbnails?.medium?.url ||
        `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
      youtubeVideoId: item.id,
      source: 'youtube-trending',
      sourceLabel: `YouTube Music · ${regionCode.toUpperCase()}`,
    };
  });
}

export async function fetchYouTubePlaylists(token: string): Promise<YouTubePlaylist[]> {
  const res = await fetch(
    `${YT_API_BASE}/playlists?part=snippet,contentDetails&mine=true&maxResults=20`,
    {headers: {Authorization: `Bearer ${token}`, Accept: 'application/json'}}
  );
  if (!res.ok) {
    throw await parseYouTubeError(res, 'Could not load your playlists.');
  }

  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      snippet?: {title?: string; thumbnails?: {medium?: {url?: string}}};
      contentDetails?: {itemCount?: number};
    }>;
  };

  return (data.items ?? []).map((p) => ({
    id: p.id,
    title: p.snippet?.title ?? 'Playlist',
    itemCount: p.contentDetails?.itemCount ?? 0,
    thumbnailUrl: p.snippet?.thumbnails?.medium?.url,
  }));
}

export async function fetchYouTubePlaylistTracks(
  token: string,
  playlistId: string,
  playlistTitle: string
): Promise<RecommendedTrack[]> {
  const res = await fetch(
    `${YT_API_BASE}/playlistItems?part=snippet&playlistId=${encodeURIComponent(playlistId)}&maxResults=30`,
    {headers: {Authorization: `Bearer ${token}`, Accept: 'application/json'}}
  );
  if (!res.ok) {
    throw await parseYouTubeError(res, 'Could not load playlist songs.');
  }

  const data = (await res.json()) as {
    items?: Array<{
      snippet?: {
        title?: string;
        videoOwnerChannelTitle?: string;
        resourceId?: {videoId?: string};
        thumbnails?: {high?: {url?: string}; medium?: {url?: string}};
      };
    }>;
  };

  return (data.items ?? [])
    .filter(
      (i) =>
        i.snippet?.resourceId?.videoId &&
        i.snippet?.title !== 'Deleted video' &&
        i.snippet?.title !== 'Private video'
    )
    .map((item) => {
      const videoId = item.snippet!.resourceId!.videoId!;
      const parsed = splitYouTubeTrack(
        item.snippet?.title ?? 'Untitled',
        item.snippet?.videoOwnerChannelTitle ?? ''
      );
      return {
        id: `yt-pl-${videoId}`,
        title: parsed.title,
        artist: parsed.artist,
        thumbnailUrl:
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        youtubeVideoId: videoId,
        source: 'youtube-playlist',
        sourceLabel: playlistTitle,
      };
    });
}
