// Minimal typings for the two third-party scripts the S-01 media page loads at runtime.
// Only the members the spike uses; no packages added.

declare namespace Spotify {
  interface WebPlaybackState {
    paused: boolean;
    position: number;
    duration: number;
  }
  interface Player {
    connect(): Promise<boolean>;
    disconnect(): void;
    activateElement(): Promise<void>;
    pause(): Promise<void>;
    resume(): Promise<void>;
    seek(ms: number): Promise<void>;
    setVolume(v: number): Promise<void>;
    addListener(event: 'ready' | 'not_ready', cb: (e: { device_id: string }) => void): void;
    addListener(
      event: 'initialization_error' | 'authentication_error' | 'account_error' | 'playback_error',
      cb: (e: { message: string }) => void,
    ): void;
    addListener(event: 'player_state_changed', cb: (s: WebPlaybackState | null) => void): void;
  }
  interface PlayerConstructor {
    new (opts: {
      name: string;
      getOAuthToken: (cb: (token: string) => void) => void;
      volume?: number;
    }): Player;
  }
}

declare namespace YT {
  interface Player {
    cueVideoById(id: string): void;
    playVideo(): void;
    pauseVideo(): void;
    seekTo(seconds: number, allowSeekAhead: boolean): void;
    setVolume(v: number): void;
    setPlaybackRate(r: number): void;
    getPlayerState(): number;
    getCurrentTime(): number;
    getDuration(): number;
  }
  interface PlayerConstructor {
    new (
      host: HTMLElement | string,
      opts: {
        width?: string;
        height?: string;
        videoId?: string;
        playerVars?: Record<string, number | string>;
        events?: {
          onReady?: () => void;
          onStateChange?: (e: { data: number }) => void;
          onError?: (e: { data: number }) => void;
        };
      },
    ): Player;
  }
}

interface Window {
  Spotify?: { Player: Spotify.PlayerConstructor };
  onSpotifyWebPlaybackSDKReady?: () => void;
  YT?: {
    Player: YT.PlayerConstructor;
    PlayerState: { PLAYING: number; PAUSED: number; ENDED: number };
  };
  onYouTubeIframeAPIReady?: () => void;
}
