import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {User} from 'firebase/auth';
import {Compass, Disc3, Library, ListMusic, Mic, PanelRightClose, PlusCircle} from 'lucide-react';
import type {
  AppView,
  AudioSettings,
  GenreId,
  LyricLine,
  LyricScale,
  LyricsCandidate,
  RecommendedTrack,
  RecordedTake,
  Song,
} from './types';
import {KaraokeAudioEngine} from './lib/audioEngine';
import {findActiveLyricIndex, parseLrc, plainLyricsToLines} from './lib/lyrics';
import {PRACTICE_SONG, PRACTICE_SONG_ID} from './lib/practiceSong';
import {
  resolveYouTubeVideoWithFallback,
  searchLyricsWithFallback,
} from './lib/standaloneApi';
import {guessGenreFromMetadata} from './lib/themes';
import {
  DEFAULT_AUDIO_SETTINGS,
  deleteRecordingBlob,
  deleteSongAudioBlob,
  deleteSongInstrumentalBlob,
  getSongAudioBlob,
  getSongInstrumentalBlob,
  loadActiveSongId,
  loadAudioSettings,
  loadLyricScale,
  loadQueue,
  loadSongs,
  loadTakes,
  loadThemeOverride,
  saveActiveSongId,
  saveAudioSettings,
  saveLyricScale,
  saveQueue,
  saveRecordingBlob,
  saveSongAudioBlob,
  saveSongInstrumentalBlob,
  saveSongs,
  saveTakes,
  saveThemeOverride,
} from './lib/storage';
import {initYouTubeAuth, signInWithYouTube, signOutYouTube} from './lib/youtubeAuth';
import {DiscoverView} from './components/DiscoverView';
import {ImportView} from './components/ImportView';
import {LibraryView} from './components/LibraryView';
import {PWAInstallButton} from './components/PWAInstallButton';
import {QueuePanel} from './components/QueuePanel';
import {ReplayModal} from './components/ReplayModal';
import {StageView} from './components/StageView';
import {TakesView} from './components/TakesView';
import type {YouTubePlayerHandle} from './components/YouTubePlayer';

const DESKTOP_NAV: Array<{id: AppView; label: string; icon: typeof Mic}> = [
  {id: 'stage', label: 'Stage', icon: Mic},
  {id: 'discover', label: 'Discover', icon: Compass},
  {id: 'library', label: 'Library', icon: Library},
  {id: 'takes', label: 'Takes', icon: Disc3},
];

const MOBILE_NAV: Array<{id: AppView; label: string; icon: typeof Mic}> = [
  {id: 'stage', label: 'Stage', icon: Mic},
  {id: 'discover', label: 'Discover', icon: Compass},
  {id: 'library', label: 'Library', icon: Library},
  {id: 'takes', label: 'Takes', icon: Disc3},
  {id: 'import', label: 'Import', icon: PlusCircle},
];

function ensureInitialSongs(): Song[] {
  const stored = loadSongs();
  if (stored.some((s) => s.id === PRACTICE_SONG_ID)) {
    return stored;
  }
  return [PRACTICE_SONG, ...stored];
}

export default function App() {
  const [songs, setSongs] = useState<Song[]>(ensureInitialSongs);
  const [activeSongId, setActiveSongId] = useState<string>(() => {
    const saved = loadActiveSongId();
    const list = ensureInitialSongs();
    return saved && list.some((s) => s.id === saved) ? saved : list[0].id;
  });
  const [queueIds, setQueueIds] = useState<string[]>(loadQueue);
  const [takes, setTakes] = useState<RecordedTake[]>(loadTakes);
  const [activeView, setActiveView] = useState<AppView>('stage');
  const [themeOverride, setThemeOverride] = useState<'auto' | GenreId>(loadThemeOverride);
  const [lyricScale, setLyricScale] = useState<LyricScale>(loadLyricScale);
  const [settings, setSettings] = useState<AudioSettings>(loadAudioSettings);
  const [mixerOpen, setMixerOpen] = useState(false);
  const [queueMenuOpen, setQueueMenuOpen] = useState(false);
  const [replayTakeId, setReplayTakeId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // YouTube Music OAuth state (in-memory token only)
  const [ytUser, setYtUser] = useState<User | null>(null);
  const [ytToken, setYtToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(PRACTICE_SONG.durationSec);

  // Recording state
  const [recordingState, setRecordingState] = useState<'idle' | 'countdown' | 'recording' | 'saving'>('idle');
  const [countdownValue, setCountdownValue] = useState(3);
  const [recordElapsed, setRecordElapsed] = useState(0);
  const [micLevel, setMicLevel] = useState(0);

  const engineRef = useRef<KaraokeAudioEngine | null>(null);
  const ytRef = useRef<YouTubePlayerHandle | null>(null);
  const ytInstRef = useRef<YouTubePlayerHandle | null>(null);
  const recordStartOffsetRef = useRef(0);
  const recordStartedAtRef = useRef(0);
  const countdownTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const autoAdvanceLockRef = useRef(false);

  const activeSong = songs.find((s) => s.id === activeSongId) ?? songs[0] ?? PRACTICE_SONG;
  const activeThemeGenre: GenreId = themeOverride === 'auto' ? activeSong.genre : themeOverride;
  const replayTake = takes.find((t) => t.id === replayTakeId) ?? null;

  const queuedSongs = useMemo(
    () =>
      queueIds
        .map((id) => songs.find((s) => s.id === id))
        .filter((s): s is Song => Boolean(s)),
    [queueIds, songs]
  );

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Initialize Firebase Auth listener for YouTube Music connection
  useEffect(() => {
    return initYouTubeAuth(
      (user, token) => {
        setYtUser(user);
        setYtToken(token);
      },
      () => {
        setYtUser(null);
        setYtToken(null);
      }
    );
  }, []);

  // Create Web Audio engine once
  useEffect(() => {
    const engine = new KaraokeAudioEngine(settings);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Apply genre theme attribute
  useEffect(() => {
    document.documentElement.setAttribute('data-genre', activeThemeGenre);
  }, [activeThemeGenre]);

  // Allow Escape key to collapse the pending list side menu
  useEffect(() => {
    if (!queueMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQueueMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [queueMenuOpen]);

  // Persist structured data to localStorage
  useEffect(() => {
    saveSongs(songs);
  }, [songs]);

  useEffect(() => {
    saveQueue(queueIds);
  }, [queueIds]);

  useEffect(() => {
    saveTakes(takes);
  }, [takes]);

  useEffect(() => {
    saveActiveSongId(activeSongId);
  }, [activeSongId]);

  useEffect(() => {
    saveThemeOverride(themeOverride);
  }, [themeOverride]);

  useEffect(() => {
    saveLyricScale(lyricScale);
  }, [lyricScale]);

  useEffect(() => {
    saveAudioSettings(settings);
    engineRef.current?.applySettings(settings);
  }, [settings]);

  // Clean dangling IDs from queue if songs are deleted
  useEffect(() => {
    setQueueIds((prev) => {
      const valid = prev.filter((id) => songs.some((s) => s.id === id));
      return valid.length === prev.length ? prev : valid;
    });
  }, [songs]);

  // Load local Original + Instrumental audio blobs into Web Audio engine whenever active song changes
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.stopAllBacking();
    engine.setInstrumentalOffsetSec(activeSong.instrumentalOffsetSec ?? 0);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(activeSong.durationSec || 0);
    autoAdvanceLockRef.current = false;

    const hasAnyLocal = Boolean(activeSong.hasLocalAudio || activeSong.hasInstrumentalAudio);
    if (hasAnyLocal) {
      Promise.all([
        activeSong.hasLocalAudio ? getSongAudioBlob(activeSong.id) : Promise.resolve(null),
        activeSong.hasInstrumentalAudio ? getSongInstrumentalBlob(activeSong.id) : Promise.resolve(null),
      ])
        .then(async ([origBlob, instBlob]) => {
          if (origBlob) {
            const dur = await engine.loadLocalBlob(origBlob);
            setDuration(dur);
          } else {
            engine.clearLocalBuffer();
          }
          if (instBlob) {
            const dur = await engine.loadInstrumentalBlob(instBlob);
            if (!origBlob) setDuration(dur);
          } else {
            engine.clearInstrumentalBuffer();
          }
        })
        .catch(() => showToast('Could not decode local audio file.'));
    } else {
      engine.clearLocalBuffer();
      engine.clearInstrumentalBuffer();
      if (activeSong.sourceType === 'practice') {
        setDuration(PRACTICE_SONG.durationSec);
      }
    }
  }, [activeSong.id, activeSong.hasLocalAudio, activeSong.hasInstrumentalAudio]);

  useEffect(() => {
    engineRef.current?.setInstrumentalOffsetSec(activeSong.instrumentalOffsetSec ?? 0);
  }, [activeSong.instrumentalOffsetSec]);

  const advanceToNextSong = useCallback(
    (reason: 'next' | 'cut' | 'ended') => {
      // Stop any ongoing countdown or recording safely when cutting a song
      if (reason === 'cut') {
        if (countdownTimerRef.current !== null) {
          window.clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        engineRef.current?.stopAllBacking();
        ytRef.current?.pause();
        ytInstRef.current?.pause();
        if (recordingState === 'recording') {
          engineRef.current?.stopRecording().catch(() => undefined);
        }
        setRecordingState('idle');
        setMicLevel(0);
      }

      if (queueIds.length > 0) {
        const nextId = queueIds[0];
        const nextSong = songs.find((s) => s.id === nextId);
        setQueueIds((prev) => prev.slice(1));
        if (nextSong) {
          setActiveSongId(nextSong.id);
          setActiveView('stage');
          showToast(
            reason === 'cut'
              ? `Cut song — now playing “${nextSong.title}”`
              : `Up next: “${nextSong.title}”`
          );
          return;
        }
      }

      // Fallback when queue is empty: cycle to next song in Library
      if (songs.length > 1) {
        const currentIdx = songs.findIndex((s) => s.id === activeSongId);
        const nextSong = songs[(currentIdx + 1) % songs.length];
        if (nextSong && reason !== 'ended') {
          setActiveSongId(nextSong.id);
          showToast(
            reason === 'cut'
              ? `Cut song — switched to “${nextSong.title}”`
              : `Skipped to “${nextSong.title}”`
          );
          return;
        }
      }

      if (reason === 'cut') {
        engineRef.current?.stopAllBacking();
        ytRef.current?.pause();
        ytInstRef.current?.pause();
        setIsPlaying(false);
        setCurrentTime(0);
        showToast('Song cut. Add more songs from Discover or Library.');
      } else if (reason === 'next') {
        showToast('No pending songs in queue yet.');
      }
    },
    [queueIds, songs, activeSongId, recordingState, showToast]
  );

  // Sync playback position, auto-advance on song end, and animate mic peak meter
  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      const engine = engineRef.current;
      if (isPlaying) {
        if ((activeSong.hasLocalAudio || activeSong.hasInstrumentalAudio) && engine) {
          const t = engine.getLocalCurrentTime();
          setCurrentTime(t);
          if (duration > 0 && t >= duration - 0.08 && !autoAdvanceLockRef.current) {
            autoAdvanceLockRef.current = true;
            setIsPlaying(false);
            if (queueIds.length > 0 && recordingState === 'idle') {
              advanceToNextSong('ended');
            }
          }
        } else if (activeSong.sourceType === 'practice' && engine) {
          const t = engine.getPracticeCurrentTime();
          setCurrentTime(t);
          if (t >= PRACTICE_SONG.durationSec - 0.08 && !autoAdvanceLockRef.current) {
            autoAdvanceLockRef.current = true;
            setIsPlaying(false);
            if (queueIds.length > 0 && recordingState === 'idle') {
              advanceToNextSong('ended');
            }
          }
        } else if (activeSong.youtubeVideoId && ytRef.current) {
          const t = ytRef.current.getCurrentTime();
          const d = ytRef.current.getDuration();
          if (d > 0 && Math.abs(d - duration) > 0.5) setDuration(d);
          if (Number.isFinite(t)) setCurrentTime(t);
        }
      }

      if (recordingState === 'recording' && engine) {
        setMicLevel(engine.getMicLevel());
        setRecordElapsed((Date.now() - recordStartedAtRef.current) / 1000);
      }

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    isPlaying,
    recordingState,
    activeSong.id,
    activeSong.hasLocalAudio,
    activeSong.hasInstrumentalAudio,
    activeSong.sourceType,
    activeSong.youtubeVideoId,
    duration,
    queueIds.length,
    advanceToNextSong,
  ]);

  async function handleYouTubeSignIn() {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const {user, accessToken} = await signInWithYouTube();
      setYtUser(user);
      setYtToken(accessToken);
      showToast('Connected to YouTube Music.');
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as {code?: unknown}).code) : '';
      if (code === 'auth/unauthorized-domain') {
        setAuthNotice('This domain is not authorized in Firebase Auth yet. Add it in Firebase Console → Authentication → Settings.');
      } else if (code === 'auth/operation-not-supported-in-this-environment') {
        setAuthNotice('Google Sign-In popups are restricted in this mobile WebView. Use the Import tab to paste YouTube links directly.');
      } else {
        setAuthNotice('Sign-in was cancelled or blocked. Allow pop-ups and try again, or paste YouTube links in Import.');
      }
    } finally {
      setIsSigningIn(false);
    }
  }

  async function handleYouTubeSignOut() {
    await signOutYouTube();
    setYtUser(null);
    setYtToken(null);
    showToast('Disconnected YouTube Music.');
  }

  // Convert a discovered or YouTube track into a full Voxroom Song with auto-fetched lyrics
  async function resolveTrackToSong(track: RecommendedTrack): Promise<Song> {
    // Reuse existing song if same YouTube video ID is already in library
    if (track.youtubeVideoId) {
      const existing = songs.find((s) => s.youtubeVideoId === track.youtubeVideoId);
      if (existing) return existing;
    }
    const existingByMeta = songs.find(
      (s) =>
        s.title.toLowerCase() === track.title.toLowerCase() &&
        s.artist.toLowerCase() === track.artist.toLowerCase()
    );
    if (existingByMeta) return existingByMeta;

    let videoId = track.youtubeVideoId;
    let thumbnailUrl = track.thumbnailUrl;

    if (!videoId) {
      const q = `${track.artist} ${track.title} official`.trim();
      const resolved = await resolveYouTubeVideoWithFallback(q, ytToken);
      videoId = resolved.videoId;
      thumbnailUrl = thumbnailUrl || resolved.thumbnailUrl;
    }

    // Auto-fetch best lyrics across LRCLIB -> NetEase -> Kugou -> Lyrics.ovh
    let lyrics: LyricLine[] = [];
    let plainLyrics = '';
    let isLyricsSynced = false;
    let lyricsSource: Song['lyricsSource'];
    let lyricsSourceLabel: string | undefined;
    let songDuration = 0;

    try {
      const {results} = await searchLyricsWithFallback({
        q: `${track.artist} ${track.title}`.trim(),
        trackName: track.title,
        artistName: track.artist,
        backups: true,
      });
      const best = results[0];
      if (best) {
        songDuration = best.duration || 0;
        if (best.isSynced && best.syncedLyrics) {
          lyrics = parseLrc(best.syncedLyrics);
          plainLyrics = best.plainLyrics ?? lyrics.map((l) => l.text).join('\n');
          isLyricsSynced = lyrics.length > 0;
        } else if (best.plainLyrics) {
          plainLyrics = best.plainLyrics;
          lyrics = plainLyricsToLines(best.plainLyrics, best.duration || 210);
          isLyricsSynced = false;
        }
        lyricsSource = best.source;
        lyricsSourceLabel = best.sourceLabel;
      }
    } catch {
      // Lyrics can still be added later
    }

    const newSong: Song = {
      id: `song-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: track.title,
      artist: track.artist,
      genre: guessGenreFromMetadata(track.title, track.artist),
      sourceType: 'youtube',
      youtubeVideoId: videoId,
      hasLocalAudio: false,
      thumbnailUrl: thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      durationSec: songDuration,
      lyrics,
      plainLyrics,
      isLyricsSynced,
      lyricsSource,
      lyricsSourceLabel,
      lyricOffsetSec: 0,
      defaultPitch: 0,
      createdAt: Date.now(),
    };

    setSongs((prev) => (prev.some((s) => s.id === newSong.id) ? prev : [newSong, ...prev]));
    return newSong;
  }

  async function handleQueueDiscoveredTrack(track: RecommendedTrack) {
    try {
      const song = await resolveTrackToSong(track);
      setQueueIds((prev) => (prev.includes(song.id) ? prev : [...prev, song.id]));
      showToast(`Added “${song.title}” to pending list.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add song to queue.');
    }
  }

  async function handlePlayDiscoveredTrack(track: RecommendedTrack) {
    try {
      const song = await resolveTrackToSong(track);
      setActiveSongId(song.id);
      setActiveView('stage');
      showToast(`Loaded “${song.title}” onto the Stage.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load that song.');
    }
  }

  function handleAddSongIdToQueue(songId: string) {
    const song = songs.find((s) => s.id === songId);
    if (!song) return;
    setQueueIds((prev) => {
      if (prev.includes(songId)) {
        showToast(`“${song.title}” is already in your pending list.`);
        return prev;
      }
      showToast(`Added “${song.title}” to pending list.`);
      return [...prev, songId];
    });
  }

  function handleMoveQueue(index: number, direction: -1 | 1) {
    setQueueIds((prev) => {
      const next = [...prev];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }

  function handlePlayQueuedNow(songId: string) {
    const song = songs.find((s) => s.id === songId);
    if (!song) return;
    setQueueIds((prev) => prev.filter((id) => id !== songId));
    setActiveSongId(songId);
    setActiveView('stage');
    showToast(`Playing “${song.title}”.`);
  }

  function handlePlayNextInQueue(songId: string) {
    const song = songs.find((s) => s.id === songId);
    if (!song) return;
    setQueueIds((prev) => {
      if (prev[0] === songId) return prev;
      return [songId, ...prev.filter((id) => id !== songId)];
    });
    showToast(`“${song.title}” moved to play next.`);
  }

  async function handleTogglePlay() {
    const engine = engineRef.current;
    const hasAnyLocal = Boolean(activeSong.hasLocalAudio || activeSong.hasInstrumentalAudio);
    if (isPlaying) {
      if (hasAnyLocal) engine?.stopLocal();
      else if (activeSong.sourceType === 'practice') engine?.stopPractice();
      else {
        ytRef.current?.pause();
        ytInstRef.current?.pause();
      }
      setIsPlaying(false);
      return;
    }

    autoAdvanceLockRef.current = false;

    if (hasAnyLocal && engine) {
      const startAt = duration > 0 && currentTime >= duration - 0.2 ? 0 : currentTime;
      await engine.playLocal(startAt);
      setIsPlaying(true);
    } else if (activeSong.sourceType === 'practice' && engine) {
      const startAt = currentTime >= PRACTICE_SONG.durationSec - 0.2 ? 0 : currentTime;
      await engine.playPractice(startAt);
      setIsPlaying(true);
    } else if (activeSong.youtubeVideoId) {
      ytRef.current?.play();
      if (activeSong.instrumentalYoutubeVideoId) {
        ytInstRef.current?.seekTo(currentTime + (activeSong.instrumentalOffsetSec ?? 0));
        ytInstRef.current?.play();
      }
      setIsPlaying(true);
    }
  }

  async function handleSeek(sec: number) {
    const clamped = Math.max(0, sec);
    setCurrentTime(clamped);
    const engine = engineRef.current;
    const hasAnyLocal = Boolean(activeSong.hasLocalAudio || activeSong.hasInstrumentalAudio);

    if (hasAnyLocal && engine) {
      if (isPlaying) await engine.playLocal(clamped);
    } else if (activeSong.sourceType === 'practice' && engine) {
      if (isPlaying) await engine.playPractice(clamped);
    } else if (activeSong.youtubeVideoId) {
      ytRef.current?.seekTo(clamped);
      if (activeSong.instrumentalYoutubeVideoId) {
        ytInstRef.current?.seekTo(Math.max(0, clamped + (activeSong.instrumentalOffsetSec ?? 0)));
      }
    }
  }

  async function handleToggleMonitor() {
    const engine = engineRef.current;
    if (settings.micMonitor) {
      setSettings((prev) => ({...prev, micMonitor: false}));
      showToast('Live monitoring off.');
      return;
    }

    if (!engine) return;
    try {
      await engine.enableMic();
      setSettings((prev) => ({...prev, micMonitor: true}));
      showToast('Monitoring on — use headphones to avoid feedback.');
    } catch {
      setSettings((prev) => ({...prev, micMonitor: false}));
      showToast('Microphone permission is required for live monitoring.');
    }
  }

  async function handleStartRecord() {
    const engine = engineRef.current;
    if (!engine || recordingState !== 'idle') return;

    try {
      await engine.enableMic();
    } catch {
      showToast('Microphone permission is required to record your performance.');
      return;
    }

    setRecordingState('countdown');
    setCountdownValue(3);

    let count = 3;
    const timer = window.setInterval(async () => {
      count -= 1;
      if (count > 0) {
        setCountdownValue(count);
        return;
      }
      window.clearInterval(timer);
      countdownTimerRef.current = null;

      const includesBacking =
        activeSong.sourceType === 'practice' ||
        activeSong.hasLocalAudio ||
        Boolean(activeSong.hasInstrumentalAudio);
      recordStartOffsetRef.current = currentTime;
      recordStartedAtRef.current = Date.now();
      setRecordElapsed(0);

      try {
        await engine.startRecording(includesBacking);
        setRecordingState('recording');
        if (!isPlaying) {
          await handleTogglePlay();
        }
      } catch {
        setRecordingState('idle');
        showToast('Could not start recording on this browser.');
      }
    }, 800);
    countdownTimerRef.current = timer;
  }

  async function handleStopRecord() {
    const engine = engineRef.current;
    if (!engine || recordingState !== 'recording') return;

    setRecordingState('saving');
    try {
      const {blob, mimeType} = await engine.stopRecording();
      const recordedDur = Math.max(1, (Date.now() - recordStartedAtRef.current) / 1000);
      const takeId = `take-${Date.now()}`;

      const highlightIdx = Math.max(
        0,
        activeSong.lyrics.length > 0
          ? findActiveLyricIndex(activeSong.lyrics, recordStartOffsetRef.current + recordedDur * 0.45)
          : 0
      );

      const newTake: RecordedTake = {
        id: takeId,
        songId: activeSong.id,
        title: activeSong.title,
        artist: activeSong.artist,
        genre: activeThemeGenre,
        durationSec: recordedDur,
        createdAt: Date.now(),
        startOffsetSec: recordStartOffsetRef.current,
        settingsSnapshot: {...settings},
        lyricSnapshot: activeSong.lyrics,
        isLyricsSynced: activeSong.isLyricsSynced,
        plainLyrics: activeSong.plainLyrics,
        highlightLineIndex: highlightIdx,
        mimeType,
        includesBacking:
          activeSong.sourceType === 'practice' ||
          activeSong.hasLocalAudio ||
          Boolean(activeSong.hasInstrumentalAudio),
      };

      await saveRecordingBlob(takeId, blob);
      setTakes((prev) => [newTake, ...prev]);
      setRecordingState('idle');
      setMicLevel(0);
      setReplayTakeId(takeId);
      showToast('Take saved on this device.');
    } catch {
      setRecordingState('idle');
      showToast('Could not save recording. Please try again.');
    }
  }

  async function handleSaveSong(
    newSong: Song,
    audioFile?: File | null,
    instrumentalFile?: File | null
  ) {
    if (audioFile) {
      await saveSongAudioBlob(newSong.id, audioFile);
    }
    if (instrumentalFile) {
      await saveSongInstrumentalBlob(newSong.id, instrumentalFile);
    }
    setSongs((prev) => [newSong, ...prev]);
    setActiveSongId(newSong.id);
    setActiveView('stage');
    if (themeOverride === 'auto') {
      document.documentElement.setAttribute('data-genre', newSong.genre);
    }
    showToast(`Loaded “${newSong.title}” onto the Stage.`);
  }

  async function handleAttachLocalAudio(songId: string, file: File) {
    try {
      await saveSongAudioBlob(songId, file);
      setSongs((prev) =>
        prev.map((s) =>
          s.id === songId
            ? {
                ...s,
                hasLocalAudio: true,
                localFileName: file.name,
                sourceType: s.youtubeVideoId ? 'hybrid' : 'local',
              }
            : s
        )
      );
      if (songId === activeSongId && engineRef.current) {
        const dur = await engineRef.current.loadLocalBlob(file);
        setDuration(dur);
      }
      showToast('Original audio attached — pitch shift & vocal reduction unlocked.');
    } catch {
      showToast('Could not read that audio file.');
    }
  }

  async function handleAttachInstrumentalAudio(songId: string, file: File) {
    try {
      await saveSongInstrumentalBlob(songId, file);
      setSongs((prev) =>
        prev.map((s) =>
          s.id === songId
            ? {
                ...s,
                hasInstrumentalAudio: true,
                instrumentalFileName: file.name,
                sourceType: s.youtubeVideoId ? 'hybrid' : 'local',
              }
            : s
        )
      );
      if (songId === activeSongId && engineRef.current) {
        const dur = await engineRef.current.loadInstrumentalBlob(file);
        setDuration(dur);
      }
      showToast('Instrumental paired — zero-delay Original / Instrumental switch ready.');
    } catch {
      showToast('Could not read that instrumental audio file.');
    }
  }

  function handleInstrumentalOffsetChange(offset: number) {
    setSongs((prev) =>
      prev.map((s) => (s.id === activeSong.id ? {...s, instrumentalOffsetSec: offset} : s))
    );
    engineRef.current?.setInstrumentalOffsetSec(offset);
  }

  async function handleDeleteSong(songId: string) {
    if (songId === PRACTICE_SONG_ID) return;
    await deleteSongAudioBlob(songId).catch(() => undefined);
    await deleteSongInstrumentalBlob(songId).catch(() => undefined);
    setSongs((prev) => {
      const next = prev.filter((s) => s.id !== songId);
      if (activeSongId === songId) {
        setActiveSongId(next[0]?.id ?? PRACTICE_SONG_ID);
      }
      return next;
    });
    showToast('Song removed from library.');
  }

  async function handleDeleteTake(takeId: string) {
    await deleteRecordingBlob(takeId).catch(() => undefined);
    setTakes((prev) => prev.filter((t) => t.id !== takeId));
    if (replayTakeId === takeId) setReplayTakeId(null);
    showToast('Recording deleted.');
  }

  function handleSaveManualSync(syncedLines: LyricLine[]) {
    setSongs((prev) =>
      prev.map((s) =>
        s.id === activeSong.id
          ? {
              ...s,
              lyrics: syncedLines,
              isLyricsSynced: true,
              lyricsSourceLabel: 'Manual sync · LRC',
            }
          : s
      )
    );
    showToast('Custom lyric sync saved.');
  }

  function handleLyricOffsetChange(offset: number) {
    setSongs((prev) =>
      prev.map((s) => (s.id === activeSong.id ? {...s, lyricOffsetSec: offset} : s))
    );
  }

  function handleUpdateHighlightLine(takeId: string, lineIndex: number) {
    setTakes((prev) =>
      prev.map((t) => (t.id === takeId ? {...t, highlightLineIndex: lineIndex} : t))
    );
  }

  return (
    <div
      className="flex min-h-dvh w-full flex-col"
      style={{backgroundColor: 'var(--bg)', color: 'var(--fg)'}}
    >
      {/* Top Bar: Clean 3-zone desktop contract / compact edge-to-edge mobile bar */}
      <header
        className="sticky top-0 z-30 shrink-0 border-b backdrop-blur-md pt-safe"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg) 88%, transparent)',
          borderColor: 'var(--border)',
        }}
      >
        <div className="mx-auto flex h-11 max-w-7xl items-center justify-between gap-3 px-safe sm:h-12 sm:gap-8 sm:px-6 lg:h-14">
          <button
            type="button"
            onClick={() => setActiveView('stage')}
            className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0 cursor-pointer"
            style={{color: 'var(--fg)'}}
          >
            Voxroom
          </button>

          <nav className="hidden items-center gap-7 md:flex">
            {DESKTOP_NAV.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className="relative text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  style={{color: active ? 'var(--fg)' : 'var(--muted)'}}
                >
                  {item.label}
                  {active && (
                    <span
                      className="absolute -bottom-1 left-0 right-0 h-0.5 rounded-full"
                      style={{backgroundColor: 'var(--accent)'}}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <PWAInstallButton />
            {/* Desktop only: Import Song placed BEFORE Queue (mobile uses footer Import icon) */}
            <button
              type="button"
              onClick={() => setActiveView('import')}
              className="hidden min-h-[34px] items-center rounded-lg px-3.5 text-xs font-semibold transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer md:inline-flex"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              Import Song
            </button>

            <button
              type="button"
              onClick={() => setQueueMenuOpen((v) => !v)}
              aria-expanded={queueMenuOpen}
              aria-controls="pending-list-drawer"
              aria-label={`Toggle pending song list (${queuedSongs.length})`}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:px-3"
              style={{
                backgroundColor: queueMenuOpen ? 'var(--accent-soft)' : 'var(--surface)',
                borderColor: queueMenuOpen ? 'var(--accent)' : 'var(--border)',
                color: queueMenuOpen ? 'var(--accent)' : 'var(--fg)',
              }}
            >
              <ListMusic className="h-3.5 w-3.5 shrink-0" />
              <span>Queue</span>
              <span className="font-mono-num">{queuedSongs.length}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={
          activeView === 'stage'
            ? 'flex flex-1 flex-col px-safe pt-2.5 pb-[calc(9.5rem+max(0.25rem,env(safe-area-inset-bottom)))] sm:px-6 sm:pt-4 md:pb-24 lg:pt-6 lg:pb-10'
            : 'flex-1 px-safe pt-4 pb-[calc(5rem+max(0.25rem,env(safe-area-inset-bottom)))] sm:px-6 sm:pt-5 md:pb-10 lg:pt-6'
        }
      >
        {activeView === 'stage' && (
          <StageView
            song={activeSong}
            settings={settings}
            themeOverride={themeOverride}
            lyricScale={lyricScale}
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            recordingState={recordingState}
            countdownValue={countdownValue}
            recordElapsed={recordElapsed}
            micLevel={micLevel}
            mixerOpen={mixerOpen}
            ytRef={ytRef}
            ytInstRef={ytInstRef}
            onTogglePlay={handleTogglePlay}
            onSeek={handleSeek}
            onStartRecord={handleStartRecord}
            onStopRecord={handleStopRecord}
            onSettingsChange={(patch) => setSettings((prev) => ({...prev, ...patch}))}
            onToggleMonitor={handleToggleMonitor}
            onResetSettings={() => setSettings(DEFAULT_AUDIO_SETTINGS)}
            onLyricOffsetChange={handleLyricOffsetChange}
            onLyricScaleChange={setLyricScale}
            onThemeChange={setThemeOverride}
            onAttachLocalAudio={(file) => handleAttachLocalAudio(activeSong.id, file)}
            onAttachInstrumentalAudio={(file) => handleAttachInstrumentalAudio(activeSong.id, file)}
            onInstrumentalOffsetChange={handleInstrumentalOffsetChange}
            onMixerOpenChange={setMixerOpen}
            onSaveManualSync={handleSaveManualSync}
            onYtReady={(dur) => {
              if (dur > 0) setDuration(dur);
            }}
            onYtStateChange={(playing) => setIsPlaying(playing)}
            onGoImport={() => setActiveView('import')}
            onNextSong={() => advanceToNextSong('next')}
            onCutSong={() => advanceToNextSong('cut')}
            nextSong={queuedSongs[0] ?? null}
          />
        )}

        {activeView === 'discover' && (
          <DiscoverView
            ytUser={ytUser}
            ytToken={ytToken}
            isSigningIn={isSigningIn}
            authNotice={authNotice}
            onSignIn={handleYouTubeSignIn}
            onSignOut={handleYouTubeSignOut}
            onAuthExpired={() => {
              setYtToken(null);
              setAuthNotice('Your YouTube session expired. Please sign in again to refresh personal picks.');
            }}
            onPlayTrack={handlePlayDiscoveredTrack}
            onQueueTrack={handleQueueDiscoveredTrack}
          />
        )}

        {activeView === 'library' && (
          <LibraryView
            songs={songs}
            activeSongId={activeSong.id}
            queueIds={queueIds}
            onSelectSong={(id) => {
              setActiveSongId(id);
              setActiveView('stage');
            }}
            onAddToQueue={handleAddSongIdToQueue}
            onDeleteSong={handleDeleteSong}
            onAttachAudio={handleAttachLocalAudio}
            onGoImport={() => setActiveView('import')}
          />
        )}

        {activeView === 'takes' && (
          <TakesView
            takes={takes}
            onOpenReplay={(id) => setReplayTakeId(id)}
            onDeleteTake={handleDeleteTake}
            onGoStage={() => setActiveView('stage')}
          />
        )}

        {activeView === 'import' && <ImportView onSaveSong={handleSaveSong} />}
      </main>

      {/* Mobile Bottom Navigation Bar (5 evenly distributed thumb tabs) */}
      <nav
        aria-label="Primary mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t backdrop-blur-md md:hidden pb-safe"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--surface) 92%, transparent)',
          borderColor: 'var(--border)',
        }}
      >
        <div className="grid h-14 grid-cols-5 items-center">
          {MOBILE_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 cursor-pointer"
                style={{color: active ? 'var(--accent)' : 'var(--muted)'}}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 1.9} />
                <span className="text-[10px] font-medium tracking-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Collapsible Pending List Side Menu */}
      <div
        className={`fixed inset-0 z-50 transition-opacity duration-200 ${
          queueMenuOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
        aria-hidden={!queueMenuOpen}
      >
        <button
          type="button"
          tabIndex={queueMenuOpen ? 0 : -1}
          aria-label="Collapse pending list"
          onClick={() => setQueueMenuOpen(false)}
          className="fixed inset-0 bg-black/35 backdrop-blur-[1px] cursor-pointer"
        />
        <aside
          id="pending-list-drawer"
          aria-label="Pending song list"
          className={`fixed inset-y-0 right-0 z-10 flex w-[360px] max-w-[96vw] flex-col border-l shadow-2xl transition-transform duration-250 ease-out sm:w-[440px] ${
            queueMenuOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border)',
          }}
        >
          <div
            className="flex min-h-[3.5rem] shrink-0 items-center justify-between border-b px-4 pt-safe"
            style={{borderColor: 'var(--border)'}}
          >
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold" style={{color: 'var(--fg)'}}>
                Pending List
              </h2>
              <p className="truncate text-[11px]" style={{color: 'var(--muted)'}}>
                {queuedSongs.length === 0
                  ? 'No songs waiting'
                  : `Next: ${queuedSongs[0].title}`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setQueueMenuOpen(false)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border cursor-pointer"
              style={{borderColor: 'var(--border)', color: 'var(--muted)'}}
              aria-label="Collapse side menu"
              title="Collapse"
            >
              <PanelRightClose className="h-4 w-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 p-4 pb-safe">
            <QueuePanel
              fillHeight
              queuedSongs={queuedSongs}
              onPlayNow={(id) => {
                handlePlayQueuedNow(id);
                setQueueMenuOpen(false);
              }}
              onPlayNext={handlePlayNextInQueue}
              onMove={handleMoveQueue}
              onRemove={(id) => setQueueIds((prev) => prev.filter((item) => item !== id))}
              onClear={() => {
                setQueueIds([]);
                showToast('Pending list cleared.');
              }}
              onNextSong={() => advanceToNextSong('next')}
              onCutSong={() => advanceToNextSong('cut')}
              onGoDiscover={() => {
                setQueueMenuOpen(false);
                setActiveView('discover');
              }}
            />
          </div>
        </aside>
      </div>

      {/* Lyric Card Replay & Share Modal */}
      <ReplayModal
        take={replayTake}
        onClose={() => setReplayTakeId(null)}
        onUpdateHighlightLine={handleUpdateHighlightLine}
        onToast={showToast}
      />

      {/* Quiet Toast Feedback */}
      {toast && (
        <div
          className={`pointer-events-none fixed left-1/2 z-50 -translate-x-1/2 ${
            activeView === 'stage'
              ? 'bottom-40 md:bottom-24 lg:bottom-6'
              : 'bottom-20 md:bottom-6'
          }`}
        >
          <div
            className="rounded-xl px-4 py-2.5 text-xs font-medium shadow-lg whitespace-nowrap"
            style={{
              backgroundColor: 'var(--fg)',
              color: 'var(--bg)',
            }}
          >
            {toast}
          </div>
        </div>
      )}
    </div>
  );
}
