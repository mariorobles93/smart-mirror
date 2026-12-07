// Throwaway MediaProvider adapters (CT-2) used as the S-01 test target.
// Type-checked against contracts/services.ts:  npx tsc -p spikes/s01-kiosk/tsconfig.json
// Not production code: P-06b and P-01b build the real providers.

/** @typedef {import('../../../contracts/services').MediaProvider} MediaProvider */
/** @typedef {import('../../../contracts/services').ProviderEvent} ProviderEvent */
/** @typedef {import('../../../contracts/models').MediaTrack} MediaTrack */

const SPOTIFY_API = 'https://api.spotify.com/v1';

/**
 * The loaded third-party global, or a clear error if its script has not run.
 * @template {'Spotify' | 'YT'} K
 * @param {K} name
 * @returns {NonNullable<Window[K]>}
 */
function sdk(name) {
  const g = window[name];
  if (!g) throw new Error(`${name} SDK not loaded`);
  return /** @type {NonNullable<Window[K]>} */ (g);
}

class Emitter {
  /** @type {Set<(e: ProviderEvent) => void>} */
  listeners = new Set();
  /** @param {ProviderEvent} e */
  emit(e) {
    for (const cb of this.listeners) cb(e);
  }
  /** @param {(e: ProviderEvent) => void} cb */
  onEvent(cb) {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }
}

/**
 * @param {string} token
 * @param {string} path
 * @param {RequestInit} [init]
 */
export async function spotifyApi(token, path, init = {}) {
  const res = await fetch(`${SPOTIFY_API}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok)
    throw new Error(`Spotify ${init.method ?? 'GET'} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json().catch(() => null);
}

/**
 * Plays in this browser through the Spotify Web Playback SDK. Needs Widevine (EME) and a Premium account.
 * @implements {MediaProvider}
 */
export class SpotifySdkProvider extends Emitter {
  /** @type {'spotify'} */
  id = 'spotify';
  /** @type {Spotify.Player | null} */
  player = null;
  /** @type {string | null} */
  deviceId = null;
  /** @type {string | null} */
  uri = null;
  started = false;
  wasPlaying = false;

  /** @param {() => string} getToken */
  constructor(getToken) {
    super();
    this.getToken = getToken;
  }

  /** Loads the SDK and connects; resolves with the device id or rejects with the SDK's error. */
  connect() {
    return new Promise((resolve, reject) => {
      const start = () => {
        const player = new (sdk('Spotify').Player)({
          name: 'Smart Mirror S-01',
          getOAuthToken: (cb) => cb(this.getToken()),
          volume: 0.5,
        });
        this.player = player;
        player.addListener('ready', ({ device_id }) => {
          this.deviceId = device_id;
          resolve(device_id);
        });
        player.addListener('not_ready', () =>
          this.emit({ kind: 'error', message: 'device went offline' }),
        );
        for (const kind of /** @type {const} */ ([
          'initialization_error',
          'authentication_error',
          'account_error',
          'playback_error',
        ])) {
          player.addListener(kind, ({ message }) => {
            this.emit({ kind: 'error', message: `${kind}: ${message}` });
            reject(new Error(`${kind}: ${message}`));
          });
        }
        player.addListener('player_state_changed', (state) => {
          if (!state) return;
          this.emit({ kind: 'state', playing: !state.paused });
          this.emit({
            kind: 'progress',
            seconds: state.position / 1000,
            duration: state.duration / 1000,
          });
          if (this.wasPlaying && state.paused && state.position === 0) this.emit({ kind: 'ended' });
          this.wasPlaying = !state.paused;
        });
        player.connect().then((ok) => {
          if (!ok) reject(new Error('player.connect() returned false'));
        });
      };
      if (window.Spotify) return start();
      window.onSpotifyWebPlaybackSDKReady = start;
      const s = document.createElement('script');
      s.src = 'https://sdk.scdn.co/spotify-player.js';
      s.onerror = () => reject(new Error('could not load the SDK script'));
      document.head.append(s);
    });
  }

  /** @param {MediaTrack} track */
  async load(track) {
    if (!this.deviceId) await this.connect();
    this.uri = track.uri;
    this.started = false;
  }

  async play() {
    if (!this.player || !this.deviceId || !this.uri) throw new Error('load() first');
    // Browsers need a gesture before audio; activateElement satisfies that inside the click handler.
    await this.player.activateElement();
    if (this.started) return this.player.resume();
    await spotifyApi(
      this.getToken(),
      `/me/player/play?device_id=${encodeURIComponent(this.deviceId)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ uris: [this.uri] }),
      },
    );
    this.started = true;
  }

  pause() {
    void this.player?.pause();
  }
  /** @param {number} seconds */
  seek(seconds) {
    void this.player?.seek(Math.round(seconds * 1000));
  }
  /** @param {number} v */
  setVolume(v) {
    void this.player?.setVolume(Math.min(1, Math.max(0, v)));
  }
}

/**
 * Fallback when DRM fails: remote-control another Spotify Connect device (phone, speaker, TV) via the Web API.
 * @implements {MediaProvider}
 */
export class SpotifyConnectProvider extends Emitter {
  /** @type {'spotify'} */
  id = 'spotify';
  /** @type {string | null} */
  uri = null;
  started = false;
  /** @type {ReturnType<typeof setInterval> | undefined} */
  poll;

  /**
   * @param {() => string} getToken
   * @param {string} deviceId target Connect device
   */
  constructor(getToken, deviceId) {
    super();
    this.getToken = getToken;
    this.deviceId = deviceId;
  }

  /** @param {string} token */
  static async listDevices(token) {
    const res =
      /** @type {{ devices: { id: string; name: string; type: string; is_active: boolean }[] }} */ (
        await spotifyApi(token, '/me/player/devices')
      );
    return res.devices;
  }

  /** @param {MediaTrack} track */
  async load(track) {
    this.uri = track.uri;
    this.started = false;
  }

  async play() {
    if (!this.uri) throw new Error('load() first');
    const q = `?device_id=${encodeURIComponent(this.deviceId)}`;
    await spotifyApi(this.getToken(), `/me/player/play${q}`, {
      method: 'PUT',
      body: this.started ? undefined : JSON.stringify({ uris: [this.uri] }),
    });
    this.started = true;
    this.emit({ kind: 'state', playing: true });
    clearInterval(this.poll);
    // No push channel for remote devices: poll the playback state (cost: 1 request / 5 s while playing).
    this.poll = setInterval(async () => {
      try {
        const s =
          /** @type {{ is_playing: boolean; progress_ms: number; item?: { duration_ms: number } } | null} */ (
            await spotifyApi(this.getToken(), '/me/player')
          );
        if (!s) return;
        this.emit({
          kind: 'progress',
          seconds: s.progress_ms / 1000,
          duration: (s.item?.duration_ms ?? 0) / 1000,
        });
        this.emit({ kind: 'state', playing: s.is_playing });
      } catch (e) {
        this.emit({ kind: 'error', message: String(e) });
      }
    }, 5000);
  }

  pause() {
    clearInterval(this.poll);
    spotifyApi(this.getToken(), `/me/player/pause?device_id=${encodeURIComponent(this.deviceId)}`, {
      method: 'PUT',
    })
      .then(() => this.emit({ kind: 'state', playing: false }))
      .catch((e) => this.emit({ kind: 'error', message: String(e) }));
  }
  /** @param {number} seconds */
  seek(seconds) {
    spotifyApi(
      this.getToken(),
      `/me/player/seek?position_ms=${Math.round(seconds * 1000)}&device_id=${encodeURIComponent(this.deviceId)}`,
      {
        method: 'PUT',
      },
    ).catch((e) => this.emit({ kind: 'error', message: String(e) }));
  }
  /** @param {number} v */
  setVolume(v) {
    const pct = Math.round(Math.min(1, Math.max(0, v)) * 100);
    spotifyApi(
      this.getToken(),
      `/me/player/volume?volume_percent=${pct}&device_id=${encodeURIComponent(this.deviceId)}`,
      {
        method: 'PUT',
      },
    ).catch((e) => this.emit({ kind: 'error', message: String(e) }));
  }
}

/**
 * YouTube IFrame Player API.
 * @implements {MediaProvider}
 */
export class YouTubeProvider extends Emitter {
  /** @type {'youtube'} */
  id = 'youtube';
  /** @type {YT.Player | null} */
  player = null;
  /** @type {ReturnType<typeof setInterval> | undefined} */
  poll;

  /** @param {HTMLElement} host element the player replaces */
  constructor(host) {
    super();
    this.host = host;
  }

  /** @returns {Promise<YT.Player>} */
  ensurePlayer() {
    if (this.player) return Promise.resolve(this.player);
    return new Promise((resolve, reject) => {
      const create = () => {
        const player = new (sdk('YT').Player)(this.host, {
          width: '100%',
          height: '100%',
          playerVars: { controls: 0, playsinline: 1, rel: 0 },
          events: {
            onReady: () => {
              this.player = player;
              resolve(player);
            },
            onStateChange: (e) => {
              const S = sdk('YT').PlayerState;
              if (e.data === S.PLAYING) this.emit({ kind: 'state', playing: true });
              if (e.data === S.PAUSED) this.emit({ kind: 'state', playing: false });
              if (e.data === S.ENDED) this.emit({ kind: 'ended' });
            },
            // 2 bad id, 5 HTML5 error, 100 not found, 101/150 embedding disabled.
            onError: (e) => this.emit({ kind: 'error', message: `YouTube error ${e.data}` }),
          },
        });
      };
      if (window.YT?.Player) return create();
      window.onYouTubeIframeAPIReady = create;
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = () => reject(new Error('could not load the IFrame API'));
      document.head.append(s);
    });
  }

  /** @param {MediaTrack} track uri is a video id or a youtube.com / youtu.be URL */
  async load(track) {
    const id = /(?:v=|youtu\.be\/|embed\/)([\w-]{11})/.exec(track.uri)?.[1] ?? track.uri;
    const player = await this.ensurePlayer();
    player.cueVideoById(id);
    clearInterval(this.poll);
    this.poll = setInterval(() => {
      if (player.getPlayerState() === sdk('YT').PlayerState.PLAYING) {
        this.emit({
          kind: 'progress',
          seconds: player.getCurrentTime(),
          duration: player.getDuration(),
        });
      }
    }, 1000);
  }

  async play() {
    this.player?.playVideo();
  }
  pause() {
    this.player?.pauseVideo();
  }
  /** @param {number} seconds */
  seek(seconds) {
    this.player?.seekTo(seconds, true);
  }
  /** @param {number} v */
  setVolume(v) {
    this.player?.setVolume(Math.round(Math.min(1, Math.max(0, v)) * 100));
  }
  /** @param {number} r */
  setRate(r) {
    this.player?.setPlaybackRate(r);
  }
}
