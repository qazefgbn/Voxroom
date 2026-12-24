import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

app.use(express.json({limit: '2mb'}));

interface LyricsCandidate {
  id: string;
  source: 'lrclib' | 'netease' | 'kugou' | 'lyricsovh';
  sourceLabel: string;
  trackName: string;
  artistName: string;
  albumName: string;
  duration: number;
  isSynced: boolean;
  hasPlain: boolean;
  syncedLyrics: string | null;
  plainLyrics: string | null;
  accessKey?: string;
}

const DEFAULT_TIMEOUT_MS = 7500;
const USER_AGENT = 'Voxroom Karaoke Studio/1.0 (https://voxroom.app)';

function withTimeout(ms: number): AbortSignal {
  return AbortSignal.timeout(ms);
}

function extractYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Allow pasting a raw 11-char video ID directly
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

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

function cleanVideoTitleAndArtist(
  rawTitle: string,
  authorName: string
): {cleanedTitle: string; cleanedArtist: string} {
  let title = rawTitle
    .replace(/\s*[\[(](official|lyric|lyrics|audio|video|music video|mv|m\/v|hd|4k|hq|ktv|karaoke|ver\.?|version|live|remaster(?:ed)?|cc|sub(?:titled)?|动态歌词|歌詞|歌词|完整版|高清|純享|纯享|原唱|伴奏)[^\])]*[\])]/gi, '')
    .replace(/\s*\|\s*.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  let artist = authorName
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s*Official$/i, '')
    .trim();

  // Check for Chinese corner brackets like 《月亮代表我的心》
  const bookMatch = title.match(/^(.+?)\s*[《「]([^》」]+)[》」]/);
  if (bookMatch) {
    const maybeArtist = bookMatch[1].replace(/[-–—]/g, '').trim();
    const maybeSong = bookMatch[2].trim();
    if (maybeSong) {
      return {
        cleanedArtist: maybeArtist || artist,
        cleanedTitle: maybeSong,
      };
    }
  }

  // Split "Artist - Song Title"
  const dashSplit = title.split(/\s+[-–—]\s+/);
  if (dashSplit.length >= 2) {
    const left = dashSplit[0].trim();
    const right = dashSplit.slice(1).join(' - ').trim();
    if (left && right) {
      // Remove trailing ft./feat. from song title when guessing search term
      return {
        cleanedArtist: left,
        cleanedTitle: right.replace(/\s*\(?(ft\.?|feat\.?)\s+[^)]+\)?/gi, '').trim(),
      };
    }
  }

  return {
    cleanedTitle: title || rawTitle.trim(),
    cleanedArtist: artist,
  };
}

function hasCjk(text: string): boolean {
  return /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(text);
}

function stripLrcTimestamps(lrc: string): string {
  return lrc
    .split(/\r?\n/)
    .map((line) => line.replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g, '').trim())
    .filter((line) => line && !/^\[[a-z]{2,}:/i.test(line))
    .join('\n');
}

function isUsefulLrc(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return /\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/.test(raw);
}

function cleanPlainText(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// 1. LRCLIB search
async function searchLrcLib(
  q: string,
  trackName: string,
  artistName: string
): Promise<LyricsCandidate[]> {
  try {
    const params = new URLSearchParams();
    if (trackName) params.set('track_name', trackName);
    if (artistName) params.set('artist_name', artistName);
    if (!trackName && q) params.set('q', q);

    let res = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
      headers: {'User-Agent': USER_AGENT, Accept: 'application/json'},
      signal: withTimeout(DEFAULT_TIMEOUT_MS),
    });

    let items: Array<Record<string, unknown>> = res.ok ? await res.json() : [];

    // Fallback to fuzzy q search if structured search returned nothing
    if ((!Array.isArray(items) || items.length === 0) && q && (trackName || artistName)) {
      const qRes = await fetch(
        `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`,
        {
          headers: {'User-Agent': USER_AGENT, Accept: 'application/json'},
          signal: withTimeout(DEFAULT_TIMEOUT_MS),
        }
      );
      if (qRes.ok) {
        items = await qRes.json();
      }
    }

    if (!Array.isArray(items)) return [];

    return items
      .filter((item) => Boolean(item.syncedLyrics || item.plainLyrics))
      .slice(0, 8)
      .map((item) => {
        const synced = typeof item.syncedLyrics === 'string' && item.syncedLyrics.trim() ? item.syncedLyrics : null;
        const plain = typeof item.plainLyrics === 'string' && item.plainLyrics.trim() ? item.plainLyrics : null;
        return {
          id: String(item.id ?? ''),
          source: 'lrclib' as const,
          sourceLabel: synced ? 'LRCLIB · Synced' : 'LRCLIB · Plain',
          trackName: String(item.trackName ?? trackName ?? 'Untitled'),
          artistName: String(item.artistName ?? artistName ?? ''),
          albumName: String(item.albumName ?? ''),
          duration: Number(item.duration ?? 0),
          isSynced: Boolean(synced && isUsefulLrc(synced)),
          hasPlain: Boolean(plain || synced),
          syncedLyrics: synced,
          plainLyrics: plain ?? (synced ? stripLrcTimestamps(synced) : null),
        };
      });
  } catch {
    return [];
  }
}

// 2. NetEase Cloud Music search (strong for 60s/70s/80s/90s Mandarin, Cantonese, HK/TW & English classics)
async function searchNetEase(query: string): Promise<LyricsCandidate[]> {
  if (!query.trim()) return [];
  try {
    const searchUrl = `https://music.163.com/api/search/get/?s=${encodeURIComponent(query)}&type=1&limit=5&offset=0`;
    const res = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Voxroom/1.0)',
        Referer: 'https://music.163.com/',
        Accept: 'application/json',
      },
      signal: withTimeout(DEFAULT_TIMEOUT_MS),
    });

    if (!res.ok) return [];
    const json = (await res.json()) as {
      result?: {
        songs?: Array<{
          id: number;
          name: string;
          duration?: number;
          artists?: Array<{name: string}>;
          album?: {name?: string};
        }>;
      };
    };

    const songs = json.result?.songs ?? [];
    if (songs.length === 0) return [];

    // Pre-fetch lyrics for top 3 matches in parallel so results are ready immediately
    const topSongs = songs.slice(0, 3);
    const enriched = await Promise.all(
      topSongs.map(async (song): Promise<LyricsCandidate | null> => {
        try {
          const lyrRes = await fetch(
            `https://music.163.com/api/song/lyric?id=${song.id}&lv=-1&kv=1&tv=-1`,
            {
              headers: {
                'User-Agent': 'Mozilla/5.0 (compatible; Voxroom/1.0)',
                Referer: 'https://music.163.com/',
              },
              signal: withTimeout(5500),
            }
          );
          if (!lyrRes.ok) return null;
          const lyrJson = (await lyrRes.json()) as {lrc?: {lyric?: string}};
          const rawLrc = lyrJson.lrc?.lyric?.trim() ?? '';
          if (!rawLrc) return null;

          const synced = isUsefulLrc(rawLrc) ? rawLrc : null;
          const plain = cleanPlainText(synced ? stripLrcTimestamps(synced) : rawLrc);
          if (!plain) return null;

          return {
            id: String(song.id),
            source: 'netease',
            sourceLabel: synced ? 'NetEase · Synced' : 'NetEase · Plain',
            trackName: song.name,
            artistName: (song.artists ?? []).map((a) => a.name).join(', '),
            albumName: song.album?.name ?? '',
            duration: song.duration ? Math.round(song.duration / 1000) : 0,
            isSynced: Boolean(synced),
            hasPlain: Boolean(plain),
            syncedLyrics: synced,
            plainLyrics: plain,
          };
        } catch {
          return null;
        }
      })
    );

    return enriched.filter((item): item is LyricsCandidate => item !== null);
  } catch {
    return [];
  }
}

// 3. Kugou Music search (backup for Chinese/Cantonese/Mandarin/English classics)
async function searchKugou(query: string): Promise<LyricsCandidate[]> {
  if (!query.trim()) return [];
  try {
    const searchUrl = `https://krcs.kugou.com/search?ver=1&man=yes&client=mobi&keyword=${encodeURIComponent(query)}&duration=&hash=`;
    const res = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Voxroom/1.0)',
        Accept: 'application/json',
      },
      signal: withTimeout(DEFAULT_TIMEOUT_MS),
    });

    if (!res.ok) return [];
    const json = (await res.json()) as {
      candidates?: Array<{
        id: string;
        accesskey: string;
        song?: string;
        singer?: string;
        duration?: number;
      }>;
    };

    const candidates = (json.candidates ?? []).slice(0, 3);
    if (candidates.length === 0) return [];

    const enriched = await Promise.all(
      candidates.map(async (c): Promise<LyricsCandidate | null> => {
        try {
          const dlUrl = `https://lyrics.kugou.com/download?ver=1&client=pc&id=${encodeURIComponent(c.id)}&accesskey=${encodeURIComponent(c.accesskey)}&fmt=lrc&charset=utf8`;
          const dlRes = await fetch(dlUrl, {
            headers: {'User-Agent': 'Mozilla/5.0 (compatible; Voxroom/1.0)'},
            signal: withTimeout(5500),
          });
          if (!dlRes.ok) return null;
          const dlJson = (await dlRes.json()) as {content?: string};
          if (!dlJson.content) return null;

          const decoded = Buffer.from(dlJson.content, 'base64').toString('utf-8').trim();
          if (!decoded) return null;

          const synced = isUsefulLrc(decoded) ? decoded : null;
          const plain = cleanPlainText(synced ? stripLrcTimestamps(synced) : decoded);
          if (!plain) return null;

          return {
            id: c.id,
            source: 'kugou',
            sourceLabel: synced ? 'Kugou · Synced' : 'Kugou · Plain',
            trackName: c.song || query,
            artistName: c.singer || '',
            albumName: '',
            duration: c.duration ? Math.round(c.duration / 1000) : 0,
            isSynced: Boolean(synced),
            hasPlain: Boolean(plain),
            syncedLyrics: synced,
            plainLyrics: plain,
            accessKey: c.accesskey,
          };
        } catch {
          return null;
        }
      })
    );

    return enriched.filter((item): item is LyricsCandidate => item !== null);
  } catch {
    return [];
  }
}

// 4. lyrics.ovh plain-text backup (strong for classic English 60s/70s/80s/90s tracks)
async function searchLyricsOvh(trackName: string, artistName: string): Promise<LyricsCandidate[]> {
  if (!trackName.trim() || !artistName.trim()) return [];
  try {
    const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artistName.trim())}/${encodeURIComponent(trackName.trim())}`;
    const res = await fetch(url, {
      headers: {'User-Agent': USER_AGENT, Accept: 'application/json'},
      signal: withTimeout(DEFAULT_TIMEOUT_MS),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {lyrics?: string};
    const plain = cleanPlainText(json.lyrics);
    if (!plain || plain.length < 20) return [];

    return [
      {
        id: `${artistName}::${trackName}`,
        source: 'lyricsovh',
        sourceLabel: 'Lyrics.ovh · Plain',
        trackName: trackName.trim(),
        artistName: artistName.trim(),
        albumName: '',
        duration: 0,
        isSynced: false,
        hasPlain: true,
        syncedLyrics: null,
        plainLyrics: plain,
      },
    ];
  } catch {
    return [];
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ok: true});
});

app.get('/api/youtube/oembed', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
  const videoId = extractYouTubeVideoId(rawUrl);

  if (!videoId) {
    res.status(400).json({
      error: 'Please enter a valid YouTube or YouTube Music video URL.',
    });
    return;
  }

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
    const oembedRes = await fetch(oembedUrl, {
      headers: {'User-Agent': USER_AGENT, Accept: 'application/json'},
      signal: withTimeout(DEFAULT_TIMEOUT_MS),
    });

    if (!oembedRes.ok) {
      res.status(404).json({
        error: 'Could not load video details. Check that the video is public and embeddable.',
      });
      return;
    }

    const data = (await oembedRes.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };

    const title = data.title ?? 'Untitled Track';
    const authorName = data.author_name ?? '';
    const {cleanedTitle, cleanedArtist} = cleanVideoTitleAndArtist(title, authorName);

    res.json({
      videoId,
      title,
      authorName,
      cleanedTitle,
      cleanedArtist,
      thumbnailUrl: data.thumbnail_url ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      watchUrl: canonicalUrl,
      embedUrl: `https://www.youtube.com/embed/${videoId}`,
    });
  } catch {
    res.status(502).json({
      error: 'Unable to reach YouTube metadata service right now. You can still enter the song details manually.',
      videoId,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    });
  }
});

const ALLOWED_REGIONS = new Set(['us', 'gb', 'hk', 'tw', 'my', 'sg', 'jp', 'kr', 'ca', 'au']);

app.get('/api/charts/trending', async (req, res) => {
  const rawRegion = typeof req.query.region === 'string' ? req.query.region.toLowerCase() : 'us';
  const region = ALLOWED_REGIONS.has(rawRegion) ? rawRegion : 'us';
  const rawLimit = Number(req.query.limit ?? 24);
  const limit = Number.isFinite(rawLimit) ? Math.max(5, Math.min(50, Math.floor(rawLimit))) : 24;

  try {
    const feedUrl = `https://rss.marketingtools.apple.com/api/v2/${region}/music/most-played/${limit}/songs.json`;
    const feedRes = await fetch(feedUrl, {
      headers: {'User-Agent': USER_AGENT, Accept: 'application/json'},
      signal: withTimeout(DEFAULT_TIMEOUT_MS),
    });

    if (!feedRes.ok) {
      res.status(502).json({error: 'Unable to load trending music charts right now.'});
      return;
    }

    const data = (await feedRes.json()) as {
      feed?: {
        title?: string;
        updated?: string;
        results?: Array<{
          id?: string;
          name?: string;
          artistName?: string;
          artworkUrl100?: string;
          url?: string;
          genres?: Array<{name?: string}>;
        }>;
      };
    };

    const items = (data.feed?.results ?? []).map((item, idx) => ({
      id: item.id || `${region}-${idx}`,
      rank: idx + 1,
      title: item.name || 'Untitled',
      artist: item.artistName || 'Unknown Artist',
      genreName: item.genres?.[0]?.name || '',
      thumbnailUrl: item.artworkUrl100
        ? item.artworkUrl100.replace('100x100bb', '400x400bb')
        : '',
      source: 'trending' as const,
      sourceLabel: `Trending · ${region.toUpperCase()}`,
    }));

    res.json({
      region,
      feedTitle: data.feed?.title || 'Top Songs',
      updated: data.feed?.updated || '',
      items,
    });
  } catch {
    res.status(502).json({error: 'Could not reach music charts service right now.'});
  }
});

app.get('/api/youtube/search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) {
    res.status(400).json({error: 'Provide a search query.'});
    return;
  }

  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  if (authHeader.startsWith('Bearer ')) {
    try {
      const apiUrl = `https://youtube.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&videoCategoryId=10&maxResults=3&q=${encodeURIComponent(q)}`;
      const ytRes = await fetch(apiUrl, {
        headers: {Authorization: authHeader, Accept: 'application/json'},
        signal: withTimeout(DEFAULT_TIMEOUT_MS),
      });
      if (ytRes.ok) {
        const ytJson = (await ytRes.json()) as {
          items?: Array<{
            id?: {videoId?: string};
            snippet?: {title?: string; channelTitle?: string; thumbnails?: {high?: {url?: string}; medium?: {url?: string}}};
          }>;
        };
        const first = ytJson.items?.find((i) => i.id?.videoId);
        if (first?.id?.videoId) {
          const videoId = first.id.videoId;
          res.json({
            videoId,
            title: first.snippet?.title || q,
            channelTitle: first.snippet?.channelTitle || '',
            thumbnailUrl:
              first.snippet?.thumbnails?.high?.url ||
              first.snippet?.thumbnails?.medium?.url ||
              `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          });
          return;
        }
      }
    } catch {
      // Fall through to public search resolver
    }
  }

  // Public keyless fallback: resolve the top playable video ID from YouTube search HTML
  try {
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgIQAQ%253D%253D`;
    const htmlRes = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: withTimeout(DEFAULT_TIMEOUT_MS),
    });

    if (!htmlRes.ok) {
      res.status(502).json({error: 'Unable to find a matching YouTube video right now.'});
      return;
    }

    const html = await htmlRes.text();
    const match = html.match(/"videoId":"([a-zA-Z0-9_-]{11})"/);
    if (!match) {
      res.status(404).json({error: 'No playable YouTube video found for this song.'});
      return;
    }

    const videoId = match[1];
    res.json({
      videoId,
      title: q,
      channelTitle: '',
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    });
  } catch {
    res.status(502).json({error: 'Could not reach YouTube search right now.'});
  }
});

app.get('/api/lyrics/search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const trackName = typeof req.query.track_name === 'string' ? req.query.track_name.trim() : '';
  const artistName = typeof req.query.artist_name === 'string' ? req.query.artist_name.trim() : '';
  const includeBackups = req.query.backups !== 'false';

  const combinedQuery = q || [artistName, trackName].filter(Boolean).join(' ').trim();
  if (!combinedQuery && !trackName) {
    res.status(400).json({error: 'Enter a song title, artist, or keyword to search lyrics.'});
    return;
  }

  // Always check LRCLIB first; also fan out to Chinese/classic backup sources immediately
  // if CJK characters are present or backup mode is enabled and LRCLIB yields few synced hits.
  const isCjkQuery = hasCjk(combinedQuery);
  const effectiveTrack = trackName || combinedQuery;

  const [lrclibResults, neteasePre, kugouPre] = await Promise.all([
    searchLrcLib(combinedQuery, trackName, artistName),
    isCjkQuery || includeBackups ? searchNetEase(combinedQuery) : Promise.resolve([]),
    isCjkQuery ? searchKugou(combinedQuery) : Promise.resolve([]),
  ]);

  let results: LyricsCandidate[] = [...lrclibResults, ...neteasePre, ...kugouPre];

  // If backup coverage is still thin, query Kugou & lyrics.ovh as fallback sources
  if (includeBackups && (results.length < 3 || !results.some((r) => r.isSynced))) {
    const extraPromises: Array<Promise<LyricsCandidate[]>> = [];
    if (!isCjkQuery) extraPromises.push(searchKugou(combinedQuery));
    if (artistName && effectiveTrack) {
      extraPromises.push(searchLyricsOvh(effectiveTrack, artistName));
    }
    const extraLists = await Promise.all(extraPromises);
    for (const list of extraLists) {
      results.push(...list);
    }
  } else if (includeBackups && artistName && effectiveTrack && lrclibResults.length === 0) {
    const ovhResults = await searchLyricsOvh(effectiveTrack, artistName);
    results.push(...ovhResults);
  }

  // Deduplicate by source + id + title/artist, keeping synced versions first
  const seen = new Set<string>();
  const deduped: LyricsCandidate[] = [];
  for (const item of results) {
    const key = `${item.source}:${item.id}:${item.trackName.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }

  deduped.sort((a, b) => {
    if (a.isSynced !== b.isSynced) return a.isSynced ? -1 : 1;
    const order = {lrclib: 0, netease: 1, kugou: 2, lyricsovh: 3};
    return order[a.source] - order[b.source];
  });

  const sourcesSearched = [
    'LRCLIB',
    ...(includeBackups || isCjkQuery ? ['NetEase'] : []),
    ...(includeBackups || isCjkQuery ? ['Kugou'] : []),
    ...(includeBackups && artistName ? ['Lyrics.ovh'] : []),
  ];

  res.json({
    results: deduped.slice(0, 14),
    sourcesSearched,
  });
});

async function startServer() {
  if (!isProduction) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Voxroom server listening on http://localhost:${PORT}`);
  });
}

startServer();
