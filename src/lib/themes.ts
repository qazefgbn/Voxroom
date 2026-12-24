import type {GenreId} from '../types';

export interface GenreThemeMeta {
  id: GenreId;
  label: string;
  mood: string;
  bg: string;
  surface: string;
  fg: string;
  muted: string;
  border: string;
  accent: string;
  accentFg: string;
  isDark: boolean;
}

export const GENRE_THEMES: GenreThemeMeta[] = [
  {
    id: 'minimal',
    label: 'Minimalist Studio',
    mood: 'Default warm alabaster',
    bg: '#f7f6f3',
    surface: '#ffffff',
    fg: '#171614',
    muted: '#66635c',
    border: '#e4e0d8',
    accent: '#c84b31',
    accentFg: '#ffffff',
    isDark: false,
  },
  {
    id: 'pop',
    label: 'Pop',
    mood: 'Crisp coral-rose',
    bg: '#f8f5f8',
    surface: '#ffffff',
    fg: '#1b1724',
    muted: '#686075',
    border: '#e4dbe6',
    accent: '#cc3a64',
    accentFg: '#ffffff',
    isDark: false,
  },
  {
    id: 'rock',
    label: 'Rock / Indie',
    mood: 'Matte charcoal & amber',
    bg: '#121214',
    surface: '#1b1b1e',
    fg: '#f2efe9',
    muted: '#a29d93',
    border: '#2c2c32',
    accent: '#e58a33',
    accentFg: '#121214',
    isDark: true,
  },
  {
    id: 'rnb',
    label: 'R&B / Soul',
    mood: 'Deep plum & rose-gold',
    bg: '#18131a',
    surface: '#221b25',
    fg: '#f3ece4',
    muted: '#aa9ea6',
    border: '#362c3b',
    accent: '#d9829b',
    accentFg: '#18131a',
    isDark: true,
  },
  {
    id: 'lofi',
    label: 'Lo-Fi / Jazz',
    mood: 'Warm linen & olive',
    bg: '#f3ede2',
    surface: '#fbf8f2',
    fg: '#261e16',
    muted: '#695c4b',
    border: '#dcd1bd',
    accent: '#47684e',
    accentFg: '#ffffff',
    isDark: false,
  },
  {
    id: 'electronic',
    label: 'Electronic / K-Pop',
    mood: 'Obsidian & teal',
    bg: '#0e1117',
    surface: '#161b24',
    fg: '#eef3f8',
    muted: '#93a1b5',
    border: '#263042',
    accent: '#14b8a6',
    accentFg: '#0b1116',
    isDark: true,
  },
  {
    id: 'ballad',
    label: 'Ballad / Acoustic',
    mood: 'Misty stone & slate-blue',
    bg: '#f1f3f2',
    surface: '#fbfcfc',
    fg: '#1c2825',
    muted: '#5a6a66',
    border: '#d7dfdc',
    accent: '#366687',
    accentFg: '#ffffff',
    isDark: false,
  },
];

export function getGenreTheme(id: GenreId): GenreThemeMeta {
  return GENRE_THEMES.find((g) => g.id === id) ?? GENRE_THEMES[0];
}

export function guessGenreFromMetadata(title: string, artist: string): GenreId {
  const hay = `${title} ${artist}`.toLowerCase();

  if (/(rock|band|guitar|punk|metal|indie|oasis|nirvana|beyond|五月天|mayday|queen|beatles|信乐团)/.test(hay)) {
    return 'rock';
  }
  if (/(r&b|soul|groove|usher|alicia|frank ocean|sza|the weeknd|陶喆|方大同|周杰伦|jay chou)/.test(hay)) {
    return 'rnb';
  }
  if (/(jazz|lofi|lo-fi|bossa|swing|sinatra|norah|蔡琴|王菲|billie holiday)/.test(hay)) {
    return 'lofi';
  }
  if (/(edm|remix|dance|synth|electro|k-pop|kpop|bts|blackpink|newjeans|twice|aespa|disco)/.test(hay)) {
    return 'electronic';
  }
  if (/(ballad|acoustic|piano|情歌|慢歌|邓丽君|teresa teng|张国荣|leslie cheung|张学友|王杰|谭咏麟|陈百强|李宗盛|林忆莲|adele|celine|whitney|carpenter|bee gees|air supply)/.test(hay)) {
    return 'ballad';
  }
  if (/(pop|hit|single|dance|taylor|bruno|ariana|dua lipa|蔡依林|孙燕姿|梁静茹|陈奕迅|eason)/.test(hay)) {
    return 'pop';
  }

  return 'minimal';
}
