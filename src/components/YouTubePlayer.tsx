import {useEffect, useImperativeHandle, useRef, forwardRef, useState} from 'react';
import {AlertCircle} from 'lucide-react';

export interface YouTubePlayerHandle {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (percent: number) => void;
  setMuted: (muted: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
}

interface YouTubePlayerProps {
  videoId: string;
  volume: number; // 0 to 100
  muted: boolean;
  onReady?: (duration: number) => void;
  onStateChange?: (isPlaying: boolean) => void;
  onError?: (message: string) => void;
}

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  destroy: () => void;
}

interface YTGlobal {
  Player: new (
    el: HTMLElement | string,
    opts: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (ev: {target: YTPlayerInstance}) => void;
        onStateChange?: (ev: {data: number; target: YTPlayerInstance}) => void;
        onError?: (ev: {data: number}) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    PLAYING: number;
    PAUSED: number;
    ENDED: number;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTGlobal> | null = null;

function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const existingScript = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    const prevCallback = window.onYouTubeIframeAPIReady;

    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT && window.YT.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube player failed to initialize.'));
      }
    };

    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => reject(new Error('Unable to load YouTube player script.'));
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

export const YouTubePlayer = forwardRef<YouTubePlayerHandle, YouTubePlayerProps>(
  function YouTubePlayer({videoId, volume, muted, onReady, onStateChange, onError}, ref) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const playerRef = useRef<YTPlayerInstance | null>(null);
    const rawInstanceRef = useRef<YTPlayerInstance | null>(null);
    const isReadyRef = useRef(false);
    const [embedError, setEmbedError] = useState<string | null>(null);
    const volumeRef = useRef(volume);
    const mutedRef = useRef(muted);
    volumeRef.current = volume;
    mutedRef.current = muted;

    useImperativeHandle(ref, () => ({
      play: () => {
        const p = playerRef.current;
        if (isReadyRef.current && typeof p?.playVideo === 'function') {
          try {
            p.playVideo();
          } catch {
            // ignore transient iframe error
          }
        }
      },
      pause: () => {
        const p = playerRef.current;
        if (isReadyRef.current && typeof p?.pauseVideo === 'function') {
          try {
            p.pauseVideo();
          } catch {
            // ignore transient iframe error
          }
        }
      },
      seekTo: (seconds: number) => {
        const p = playerRef.current;
        if (isReadyRef.current && typeof p?.seekTo === 'function') {
          try {
            p.seekTo(Math.max(0, seconds), true);
          } catch {
            // ignore transient iframe error
          }
        }
      },
      setVolume: (percent: number) => {
        const p = playerRef.current;
        if (isReadyRef.current && typeof p?.setVolume === 'function') {
          try {
            p.setVolume(Math.max(0, Math.min(100, Math.round(percent))));
          } catch {
            // ignore transient iframe error
          }
        }
      },
      setMuted: (m: boolean) => {
        const p = playerRef.current;
        if (!isReadyRef.current || !p) return;
        try {
          if (m && typeof p.mute === 'function') p.mute();
          else if (!m && typeof p.unMute === 'function') p.unMute();
        } catch {
          // ignore transient iframe error
        }
      },
      getCurrentTime: () => {
        const p = playerRef.current;
        if (!isReadyRef.current || typeof p?.getCurrentTime !== 'function') return 0;
        try {
          const val = p.getCurrentTime();
          return Number.isFinite(val) ? val : 0;
        } catch {
          return 0;
        }
      },
      getDuration: () => {
        const p = playerRef.current;
        if (!isReadyRef.current || typeof p?.getDuration !== 'function') return 0;
        try {
          const val = p.getDuration();
          return Number.isFinite(val) ? val : 0;
        } catch {
          return 0;
        }
      },
    }));

    useEffect(() => {
      let cancelled = false;
      isReadyRef.current = false;
      playerRef.current = null;
      setEmbedError(null);

      loadYouTubeIframeApi()
        .then((YT) => {
          if (cancelled || !containerRef.current) return;
          containerRef.current.innerHTML = '';
          const host = document.createElement('div');
          containerRef.current.appendChild(host);

          const instance = new YT.Player(host, {
            videoId,
            width: '100%',
            height: '100%',
            playerVars: {
              playsinline: 1,
              rel: 0,
              modestbranding: 1,
              enablejsapi: 1,
              origin: window.location.origin,
            },
            events: {
              onReady: (ev) => {
                if (cancelled) return;
                playerRef.current = ev.target;
                isReadyRef.current = true;
                try {
                  if (typeof ev.target.setVolume === 'function') {
                    ev.target.setVolume(Math.round(volumeRef.current));
                  }
                  if (mutedRef.current && typeof ev.target.mute === 'function') {
                    ev.target.mute();
                  } else if (!mutedRef.current && typeof ev.target.unMute === 'function') {
                    ev.target.unMute();
                  }
                  const dur = typeof ev.target.getDuration === 'function' ? ev.target.getDuration() || 0 : 0;
                  onReady?.(dur);
                } catch {
                  onReady?.(0);
                }
              },
              onStateChange: (ev) => {
                if (cancelled) return;
                const playing = ev.data === YT.PlayerState.PLAYING;
                if (ev.data === YT.PlayerState.PLAYING || ev.data === YT.PlayerState.PAUSED || ev.data === YT.PlayerState.ENDED) {
                  onStateChange?.(playing);
                }
              },
              onError: (ev) => {
                if (cancelled) return;
                const msg =
                  ev.data === 101 || ev.data === 150 || ev.data === 153
                    ? 'The video owner disabled embedded playback here. You can attach a local audio file to sing with full studio FX.'
                    : 'This YouTube video could not be loaded. Try another link or attach a local audio file.';
                setEmbedError(msg);
                onError?.(msg);
              },
            },
          });

          rawInstanceRef.current = instance;
        })
        .catch(() => {
          if (!cancelled) {
            const msg = 'Could not load the YouTube player. Check your connection or attach a local audio file.';
            setEmbedError(msg);
            onError?.(msg);
          }
        });

      return () => {
        cancelled = true;
        isReadyRef.current = false;
        playerRef.current = null;
        try {
          if (typeof rawInstanceRef.current?.destroy === 'function') {
            rawInstanceRef.current.destroy();
          }
        } catch {
          // ignore
        }
        rawInstanceRef.current = null;
      };
    }, [videoId]);

    useEffect(() => {
      const p = playerRef.current;
      if (!isReadyRef.current || !p) return;
      try {
        if (typeof p.setVolume === 'function') {
          p.setVolume(Math.round(Math.max(0, Math.min(100, volume))));
        }
        if (muted && typeof p.mute === 'function') p.mute();
        else if (!muted && typeof p.unMute === 'function') p.unMute();
      } catch {
        // player may still be booting
      }
    }, [volume, muted]);

    if (embedError) {
      return (
        <div
          className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-2xl border p-6 text-center"
          style={{
            backgroundColor: 'var(--surface-subtle)',
            borderColor: 'var(--border)',
            color: 'var(--muted)',
          }}
        >
          <AlertCircle className="h-6 w-6" style={{color: 'var(--accent)'}} />
          <p className="max-w-xs text-sm leading-relaxed">{embedError}</p>
        </div>
      );
    }

    return (
      <div
        className="relative aspect-video w-full overflow-hidden rounded-2xl border"
        style={{
          backgroundColor: '#000',
          borderColor: 'var(--border)',
        }}
      >
        <div ref={containerRef} className="h-full w-full" />
      </div>
    );
  }
);
