export type GenreId =
  | 'minimal'
  | 'pop'
  | 'rock'
  | 'rnb'
  | 'lofi'
  | 'electronic'
  | 'ballad';

export type SongSourceType = 'practice' | 'youtube' | 'local' | 'hybrid';

export type LyricsSourceId = 'lrclib' | 'netease' | 'kugou' | 'lyricsovh' | 'manual' | 'practice';

export type ReverbPreset = 'dry' | 'room' | 'hall' | 'plate' | 'cathedral';

export type TonePreset = 'natural' | 'warm' | 'crisp' | 'radio';

export type AppView = 'stage' | 'discover' | 'library' | 'takes' | 'import';

export type LyricScale = 'sm' | 'md' | 'lg' | 'xl';

export interface LyricLine {
  timeSec: number;
  text: string;
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  genre: GenreId;
  sourceType: SongSourceType;
  youtubeVideoId?: string;
  instrumentalYoutubeVideoId?: string;
  hasLocalAudio: boolean;
  localFileName?: string;
  hasInstrumentalAudio?: boolean;
  instrumentalFileName?: string;
  instrumentalOffsetSec?: number;
  thumbnailUrl?: string;
  durationSec: number;
  lyrics: LyricLine[];
  plainLyrics?: string;
  isLyricsSynced: boolean;
  lyricsSource?: LyricsSourceId;
  lyricsSourceLabel?: string;
  lyricOffsetSec: number;
  defaultPitch: number;
  createdAt: number;
}

export interface AudioSettings {
  vocalsEnabled: boolean;
  vocalVolume: number; // 0 to 1
  backingVolume: number; // 0 to 1
  pitchSemitones: number; // -6 to +6
  micGain: number; // 0 to 2
  micMonitor: boolean; // default false to avoid feedback howl
  reverbPreset: ReverbPreset;
  reverbMix: number; // 0 to 1
  echoMix: number; // 0 to 1
  echoTimeSec: number; // 0.1 to 0.65
  tonePreset: TonePreset;
  micPitchSemitones: number; // -6 to +6
}

export interface RecordedTake {
  id: string;
  songId: string;
  title: string;
  artist: string;
  genre: GenreId;
  durationSec: number;
  createdAt: number;
  startOffsetSec: number;
  settingsSnapshot: AudioSettings;
  lyricSnapshot: LyricLine[];
  isLyricsSynced: boolean;
  plainLyrics?: string;
  highlightLineIndex: number;
  mimeType: string;
  includesBacking: boolean;
}

export interface LyricsCandidate {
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

export interface YouTubeMetadata {
  videoId: string;
  title: string;
  authorName: string;
  cleanedTitle: string;
  cleanedArtist: string;
  thumbnailUrl: string;
  watchUrl: string;
  embedUrl: string;
}

export interface RecommendedTrack {
  id: string;
  rank?: number;
  title: string;
  artist: string;
  genreName?: string;
  thumbnailUrl?: string;
  youtubeVideoId?: string;
  source: 'trending' | 'youtube-liked' | 'youtube-playlist' | 'youtube-trending';
  sourceLabel: string;
}

export interface YouTubePlaylist {
  id: string;
  title: string;
  itemCount: number;
  thumbnailUrl?: string;
}
