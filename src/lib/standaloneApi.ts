import type {LyricsCandidate, RecommendedTrack, YouTubeMetadata} from '../types';

function extractYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, '').replace(/^m\./, '').toLowerCase();
  const isYouTube =
    host === 'youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'youtu.be';
  if (!isYouTube) return null;

  if (host === 'youtu.be') {
    const id = parsed.pathname.split('/').filter(Boolean)[0];
    return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  }

  const v = parsed.searchParams.get('v');
  if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;

  const segments = parsed.pathname.split('/').filter(Boolean);
  for (const prefix of ['embed', 'shorts', 'live', 'v']) {
    const idx = segments.indexOf(prefix);
    if (idx !== -1 && segments[idx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(segments[idx + 1])) {
      return segments[idx + 1];
    }
  }
  return null;
}

function cleanTitleAndArtist(
  rawTitle: string,
  authorName: string
): {cleanedTitle: string; cleanedArtist: string} {
  const title = rawTitle
    .replace(
      /\s*[\[(](official|lyric|lyrics|audio|video|music video|mv|m\/v|hd|4k|hq|ktv|karaoke|ver\.?|version|live|remaster(?:ed)?|cc|sub(?:titled)?|动态歌词|歌詞|歌词|完整版|高清|純享|纯享|原唱|伴奏)[^\])]*[\])]/gi,
      ''
    )
    .replace(/\s*\|\s*.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  const artist = authorName
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s*Official$/i, '')
    .trim();

  const bookMatch = title.match(/^(.+?)\s*[《「]([^》」]+)[》」]/);
  if (bookMatch) {
    const maybeArtist = bookMatch[1].replace(/[-–—]/g, '').trim();
    const maybeSong = bookMatch[2].trim();
    if (maybeSong) {
      return {cleanedArtist: maybeArtist || artist, cleanedTitle: maybeSong};
    }
  }

  const dashSplit = title.split(/\s+[-–—]\s+/);
  if (dashSplit.length >= 2) {
    const left = dashSplit[0].trim();
    const right = dashSplit.slice(1).join(' - ').trim();
    if (left && right) {
      return {
        cleanedArtist: left,
        cleanedTitle: right.replace(/\s*\(?(ft\.?|feat\.?)\s+[^)]+\)?/gi, '').trim(),
      };
    }
  }

  return {cleanedTitle: title || rawTitle.trim(), cleanedArtist: artist};
}

function isUsefulLrc(raw: string | null | undefined): boolean {
  return Boolean(raw && /\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/.test(raw));
}

function stripLrcTimestamps(lrc: string): string {
  return lrc
    .split(/\r?\n/)
    .map((line) => line.replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g, '').trim())
    .filter((line) => line && !/^\[[a-z]{2,}:/i.test(line))
    .join('\n');
}

function isJsonResponse(res: Response): boolean {
  return (res.headers.get('content-type') || '').includes('application/json');
}

const REGION_FALLBACK_TERMS: Record<string, string> = {
  us: 'pop hits',
  gb: 'uk pop',
  hk: 'cantopop',
  tw: 'mandopop',
  my: 'mandopop malaysia',
  sg: 'singapore pop',
  jp: 'jpop',
  kr: 'kpop',
};

export async function fetchTrendingChartsWithFallback(
  region: string,
  limit = 24
): Promise<RecommendedTrack[]> {
  try {
    const res = await fetch(
      `/api/charts/trending?region=${encodeURIComponent(region)}&limit=${limit}`
    );
    if (isJsonResponse(res)) {
      const data = (await res.json()) as {items?: RecommendedTrack[]; error?: string};
      if (!res.ok) throw new Error(data.error || 'Could not load trending songs.');
      return data.items ?? [];
    }
  } catch (err) {
    if (err instanceof Error && err.message === 'Could not load trending songs.') {
      throw err;
    }
  }

  // Standalone APK fallback: query CORS-enabled iTunes Search API directly
  const term = REGION_FALLBACK_TERMS[region.toLowerCase()] || 'pop';
  const itunesRes = await fetch(
    `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=${encodeURIComponent(region.toLowerCase())}&media=music&entity=song&limit=${limit}`
  );
  if (!itunesRes.ok) {
    throw new Error('Could not load music discovery tracks right now.');
  }
  const itunesData = (await itunesRes.json()) as {
    results?: Array<{
      trackId?: number;
      trackName?: string;
      artistName?: string;
      artworkUrl100?: string;
      primaryGenreName?: string;
    }>;
  };
  return (itunesData.results ?? []).map((item, idx) => ({
    id: String(item.trackId ?? `${region}-${idx}`),
    rank: idx + 1,
    title: item.trackName || 'Untitled',
    artist: item.artistName || 'Unknown Artist',
    genreName: item.primaryGenreName || '',
    thumbnailUrl: item.artworkUrl100
      ? item.artworkUrl100.replace('100x100bb', '400x400bb')
      : '',
    source: 'trending',
    sourceLabel: `Discover · ${region.toUpperCase()}`,
  }));
}

export async function resolveYouTubeVideoWithFallback(
  query: string,
  ytToken: string | null
): Promise<{videoId: string; thumbnailUrl?: string}> {
  const headers: Record<string, string> = {};
  if (ytToken) headers.Authorization = `Bearer ${ytToken}`;

  try {
    const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(query)}`, {headers});
    if (isJsonResponse(res)) {
      const data = (await res.json()) as {
        videoId?: string;
        thumbnailUrl?: string;
        error?: string;
      };
      if (res.ok && data.videoId) {
        return {videoId: data.videoId, thumbnailUrl: data.thumbnailUrl};
      }
      throw new Error(data.error || `Could not find a playable YouTube video for “${query}”.`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Could not find')) throw err;
  }

  // Standalone APK fallback when user has signed in with YouTube Music OAuth
  if (ytToken) {
    const apiUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&videoCategoryId=10&maxResults=3&q=${encodeURIComponent(query)}`;
    const ytRes = await fetch(apiUrl, {
      headers: {Authorization: `Bearer ${ytToken}`, Accept: 'application/json'},
    });
    if (ytRes.ok) {
      const ytJson = (await ytRes.json()) as {
        items?: Array<{
          id?: {videoId?: string};
          snippet?: {thumbnails?: {high?: {url?: string}; medium?: {url?: string}}};
        }>;
      };
      const first = ytJson.items?.find((i) => i.id?.videoId);
      if (first?.id?.videoId) {
        const videoId = first.id.videoId;
        return {
          videoId,
          thumbnailUrl:
            first.snippet?.thumbnails?.high?.url ||
            first.snippet?.thumbnails?.medium?.url ||
            `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        };
      }
    }
  }

  throw new Error(
    'Direct YouTube link import works offline in the APK — paste a YouTube URL in Import, or sign in with YouTube Music to search songs.'
  );
}

export async function fetchYouTubeOembedWithFallback(rawUrl: string): Promise<YouTubeMetadata> {
  // Prefer backend route when running with Express server
  try {
    const res = await fetch(`/api/youtube/oembed?url=${encodeURIComponent(rawUrl.trim())}`);
    if (isJsonResponse(res)) {
      const data = (await res.json()) as YouTubeMetadata & {error?: string};
      if (!res.ok) throw new Error(data.error || 'Unable to load details from this link.');
      return data;
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Please enter')) throw err;
  }

  // Standalone fallback (bundled Android APK): call YouTube's CORS-enabled oEmbed directly
  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) {
    throw new Error('Please enter a valid YouTube or YouTube Music video URL.');
  }

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const oembedRes = await fetch(
    `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`
  );
  if (!oembedRes.ok) {
    throw new Error('Could not load video details. Check that the video is public and embeddable.');
  }

  const data = (await oembedRes.json()) as {
    title?: string;
    author_name?: string;
    thumbnail_url?: string;
  };
  const title = data.title ?? 'Untitled Track';
  const authorName = data.author_name ?? '';
  const {cleanedTitle, cleanedArtist} = cleanTitleAndArtist(title, authorName);

  return {
    videoId,
    title,
    authorName,
    cleanedTitle,
    cleanedArtist,
    thumbnailUrl: data.thumbnail_url ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    watchUrl: canonicalUrl,
    embedUrl: `https://www.youtube.com/embed/${videoId}`,
  };
}

export async function searchLyricsWithFallback(opts: {
  q: string;
  trackName?: string;
  artistName?: string;
  backups?: boolean;
}): Promise<{results: LyricsCandidate[]; sourcesSearched: string[]}> {
  const params = new URLSearchParams();
  if (opts.q.trim()) params.set('q', opts.q.trim());
  if (opts.trackName?.trim()) params.set('track_name', opts.trackName.trim());
  if (opts.artistName?.trim()) params.set('artist_name', opts.artistName.trim());
  params.set('backups', opts.backups === false ? 'false' : 'true');

  // Prefer backend multi-source route when running with Express server
  try {
    const res = await fetch(`/api/lyrics/search?${params.toString()}`);
    if (isJsonResponse(res)) {
      const data = (await res.json()) as {
        results?: LyricsCandidate[];
        sourcesSearched?: string[];
        error?: string;
      };
      if (res.ok) {
        return {
          results: data.results ?? [],
          sourcesSearched: data.sourcesSearched ?? ['LRCLIB', 'NetEase', 'Kugou', 'Lyrics.ovh'],
        };
      }
      throw new Error(data.error || 'Could not search lyrics right now.');
    }
  } catch {
    // Fall through to CORS-enabled public sources for standalone APK mode
  }

  const results: LyricsCandidate[] = [];
  const sourcesSearched = ['LRCLIB'];

  try {
    const lrcParams = new URLSearchParams();
    if (opts.trackName?.trim()) lrcParams.set('track_name', opts.trackName.trim());
    if (opts.artistName?.trim()) lrcParams.set('artist_name', opts.artistName.trim());
    if (!opts.trackName?.trim() && opts.q.trim()) lrcParams.set('q', opts.q.trim());

    let lrcRes = await fetch(`https://lrclib.net/api/search?${lrcParams.toString()}`);
    let items: Array<Record<string, unknown>> = lrcRes.ok ? await lrcRes.json() : [];

    if ((!Array.isArray(items) || items.length === 0) && opts.q.trim()) {
      lrcRes = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(opts.q.trim())}`);
      if (lrcRes.ok) items = await lrcRes.json();
    }

    if (Array.isArray(items)) {
      for (const item of items.slice(0, 8)) {
        const synced =
          typeof item.syncedLyrics === 'string' && item.syncedLyrics.trim()
            ? item.syncedLyrics
            : null;
        const plain =
          typeof item.plainLyrics === 'string' && item.plainLyrics.trim()
            ? item.plainLyrics
            : null;
        if (!synced && !plain) continue;
        results.push({
          id: String(item.id ?? ''),
          source: 'lrclib',
          sourceLabel: synced ? 'LRCLIB · Synced' : 'LRCLIB · Plain',
          trackName: String(item.trackName ?? opts.trackName ?? 'Untitled'),
          artistName: String(item.artistName ?? opts.artistName ?? ''),
          albumName: String(item.albumName ?? ''),
          duration: Number(item.duration ?? 0),
          isSynced: Boolean(synced && isUsefulLrc(synced)),
          hasPlain: Boolean(plain || synced),
          syncedLyrics: synced,
          plainLyrics: plain ?? (synced ? stripLrcTimestamps(synced) : null),
        });
      }
    }
  } catch {
    // Continue to Lyrics.ovh backup
  }

  if (opts.artistName?.trim() && opts.trackName?.trim()) {
    sourcesSearched.push('Lyrics.ovh');
    try {
      const ovhRes = await fetch(
        `https://api.lyrics.ovh/v1/${encodeURIComponent(opts.artistName.trim())}/${encodeURIComponent(opts.trackName.trim())}`
      );
      if (ovhRes.ok) {
        const json = (await ovhRes.json()) as {lyrics?: string};
        const plain = (json.lyrics || '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
        if (plain.length >= 20) {
          results.push({
            id: `${opts.artistName}::${opts.trackName}`,
            source: 'lyricsovh',
            sourceLabel: 'Lyrics.ovh · Plain',
            trackName: opts.trackName.trim(),
            artistName: opts.artistName.trim(),
            albumName: '',
            duration: 0,
            isSynced: false,
            hasPlain: true,
            syncedLyrics: null,
            plainLyrics: plain,
          });
        }
      }
    } catch {
      // No backup available
    }
  }

  results.sort((a, b) => Number(b.isSynced) - Number(a.isSynced));
  return {results, sourcesSearched};
}
