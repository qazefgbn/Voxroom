import type {AudioSettings, GenreId, LyricScale, RecordedTake, Song} from '../types';

const SONGS_KEY = 'voxroom_songs_v1';
const TAKES_KEY = 'voxroom_takes_v1';
const ACTIVE_SONG_KEY = 'voxroom_active_song_v1';
const THEME_OVERRIDE_KEY = 'voxroom_theme_override_v1';
const AUDIO_SETTINGS_KEY = 'voxroom_audio_settings_v1';
const QUEUE_KEY = 'voxroom_queue_v1';
const LYRIC_SCALE_KEY = 'voxroom_lyric_scale_v1';

const DB_NAME = 'voxroom-media-db';
const DB_VERSION = 1;
const AUDIO_FILES_STORE = 'audioFiles';
const RECORDINGS_STORE = 'recordings';

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  vocalsEnabled: true,
  vocalVolume: 1,
  backingVolume: 0.85,
  pitchSemitones: 0,
  micGain: 1.0,
  micMonitor: false,
  reverbPreset: 'hall',
  reverbMix: 0.28,
  echoMix: 0.14,
  echoTimeSec: 0.26,
  tonePreset: 'warm',
  micPitchSemitones: 0,
};

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(AUDIO_FILES_STORE)) {
        db.createObjectStore(AUDIO_FILES_STORE);
      }
      if (!db.objectStoreNames.contains(RECORDINGS_STORE)) {
        db.createObjectStore(RECORDINGS_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open local storage database.'));
  });
}

async function putBlob(storeName: string, key: string, blob: Blob): Promise<void> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save audio on this device.'));
  });
}

async function getBlob(storeName: string, key: string): Promise<Blob | null> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Failed to read audio from this device.'));
  });
}

async function deleteBlob(storeName: string, key: string): Promise<void> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete audio from this device.'));
  });
}

export const saveSongAudioBlob = (songId: string, blob: Blob) =>
  putBlob(AUDIO_FILES_STORE, songId, blob);

export const getSongAudioBlob = (songId: string) =>
  getBlob(AUDIO_FILES_STORE, songId);

export const deleteSongAudioBlob = (songId: string) =>
  deleteBlob(AUDIO_FILES_STORE, songId);

export const saveSongInstrumentalBlob = (songId: string, blob: Blob) =>
  putBlob(AUDIO_FILES_STORE, `${songId}:inst`, blob);

export const getSongInstrumentalBlob = (songId: string) =>
  getBlob(AUDIO_FILES_STORE, `${songId}:inst`);

export const deleteSongInstrumentalBlob = (songId: string) =>
  deleteBlob(AUDIO_FILES_STORE, `${songId}:inst`);

export const saveRecordingBlob = (takeId: string, blob: Blob) =>
  putBlob(RECORDINGS_STORE, takeId, blob);

export const getRecordingBlob = (takeId: string) =>
  getBlob(RECORDINGS_STORE, takeId);

export const deleteRecordingBlob = (takeId: string) =>
  deleteBlob(RECORDINGS_STORE, takeId);

export function loadSongs(): Song[] {
  try {
    const raw = localStorage.getItem(SONGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSongs(songs: Song[]): void {
  try {
    localStorage.setItem(SONGS_KEY, JSON.stringify(songs));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadTakes(): RecordedTake[] {
  try {
    const raw = localStorage.getItem(TAKES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTakes(takes: RecordedTake[]): void {
  try {
    localStorage.setItem(TAKES_KEY, JSON.stringify(takes));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadActiveSongId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_SONG_KEY);
  } catch {
    return null;
  }
}

export function saveActiveSongId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_SONG_KEY, id);
  } catch {
    // ignore
  }
}

export function loadThemeOverride(): 'auto' | GenreId {
  try {
    const val = localStorage.getItem(THEME_OVERRIDE_KEY);
    if (
      val === 'auto' ||
      val === 'minimal' ||
      val === 'pop' ||
      val === 'rock' ||
      val === 'rnb' ||
      val === 'lofi' ||
      val === 'electronic' ||
      val === 'ballad'
    ) {
      return val;
    }
    return 'minimal';
  } catch {
    return 'minimal';
  }
}

export function saveThemeOverride(value: 'auto' | GenreId): void {
  try {
    localStorage.setItem(THEME_OVERRIDE_KEY, value);
  } catch {
    // ignore
  }
}

export function loadAudioSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(AUDIO_SETTINGS_KEY);
    if (!raw) return DEFAULT_AUDIO_SETTINGS;
    return {...DEFAULT_AUDIO_SETTINGS, ...JSON.parse(raw)};
  } catch {
    return DEFAULT_AUDIO_SETTINGS;
  }
}

export function saveAudioSettings(settings: AudioSettings): void {
  try {
    localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadQueue(): string[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveQueue(queueIds: string[]): void {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queueIds));
  } catch {
    // ignore
  }
}

export function loadLyricScale(): LyricScale {
  try {
    const val = localStorage.getItem(LYRIC_SCALE_KEY);
    if (val === 'sm' || val === 'md' || val === 'lg' || val === 'xl') {
      return val;
    }
    return 'md';
  } catch {
    return 'md';
  }
}

export function saveLyricScale(scale: LyricScale): void {
  try {
    localStorage.setItem(LYRIC_SCALE_KEY, scale);
  } catch {
    // ignore
  }
}
