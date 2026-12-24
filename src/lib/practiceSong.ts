import type {Song} from '../types';

export const PRACTICE_COVER_IMG = '/src/assets/images/practice_cover_minimal_1798109667372.jpg';
export const VINYL_EMPTY_IMG = '/src/assets/images/vinyl_headphones_minimal_1798109668053.jpg';
export const STAGE_BACKDROP_IMG = '/src/assets/images/studio_stage_backdrop_1798109669171.jpg';

export const PRACTICE_SONG_ID = 'voxroom-practice-midnight-room';

export const PRACTICE_SONG: Song = {
  id: PRACTICE_SONG_ID,
  title: 'Warm Up in the Quiet Room',
  artist: 'Voxroom Studio Stems',
  genre: 'minimal',
  sourceType: 'practice',
  hasLocalAudio: false,
  thumbnailUrl: PRACTICE_COVER_IMG,
  durationSec: 64,
  isLyricsSynced: true,
  lyricsSource: 'practice',
  lyricsSourceLabel: 'Studio Stems · Synced',
  lyricOffsetSec: 0,
  defaultPitch: 0,
  createdAt: 1735000000000,
  lyrics: [
    {timeSec: 0.0, text: 'Settle in and take a slow deep breath'},
    {timeSec: 4.0, text: 'Hear the warm chords moving through the room'},
    {timeSec: 8.0, text: 'Try the vocal toggle up or down'},
    {timeSec: 12.0, text: 'Find the pitch that fits your voice tonight'},
    {timeSec: 16.0, text: 'Every quiet note begins right here'},
    {timeSec: 20.0, text: 'Let the chorus lift you off the floor'},
    {timeSec: 24.0, text: 'Hold the phrase and add a touch of hall'},
    {timeSec: 28.0, text: 'Echo fading soft behind the door'},
    {timeSec: 32.0, text: 'No crowd waiting, just a single take'},
    {timeSec: 36.0, text: 'Step in close and let your tone ring clear'},
    {timeSec: 40.0, text: 'Turn the guide down low when you are ready'},
    {timeSec: 44.0, text: 'Let the bass line carry through the air'},
    {timeSec: 48.0, text: 'Sing it gentle or raise the key by two'},
    {timeSec: 52.0, text: 'Paste any link to load your favorite song'},
    {timeSec: 56.0, text: 'Save the take and share the lyric card'},
    {timeSec: 60.0, text: 'Your voice sounds right at home in here'},
  ],
};

// Note frequencies in Hz for our original stereo warm-up track
export const PRACTICE_CHORDS = [
  // Cmaj7 -> Am7 -> Fmaj7 -> G6 (16 bars total across 64s, 4s per bar)
  [261.63, 329.63, 392.0, 493.88],
  [220.0, 261.63, 329.63, 392.0],
  [174.61, 220.0, 261.63, 329.63],
  [196.0, 246.94, 293.66, 329.63],
];

export const PRACTICE_BASS = [130.81, 110.0, 87.31, 98.0];

// Guide vocal melody (frequency, relative start inside bar, duration)
export const PRACTICE_MELODY_BARS: Array<Array<[number, number, number]>> = [
  [
    [329.63, 0.25, 0.9],
    [392.0, 1.2, 0.9],
    [493.88, 2.2, 1.3],
  ],
  [
    [440.0, 0.25, 0.85],
    [392.0, 1.15, 0.9],
    [329.63, 2.15, 1.35],
  ],
  [
    [349.23, 0.25, 0.9],
    [329.63, 1.2, 0.85],
    [293.66, 2.15, 0.65],
    [329.63, 2.85, 0.9],
  ],
  [
    [392.0, 0.25, 1.0],
    [329.63, 1.35, 0.85],
    [293.66, 2.3, 1.4],
  ],
];
