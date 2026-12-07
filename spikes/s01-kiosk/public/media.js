// S-01 media test page logic. Records pass/fail per check and saves the record to the collector.
import { SpotifySdkProvider, SpotifyConnectProvider, YouTubeProvider } from './providers.js';

const $ = (id) => document.getElementById(id);
const REDIRECT_URI = `${location.origin}/media.html`;
const SCOPES =
  'streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state';

const results = {
  time: new Date().toISOString(),
  userAgent: navigator.userAgent,
  screen: `${screen.width}x${screen.height}@${devicePixelRatio}`,
  widevine: null,
  spotifySdk: { status: 'not run', detail: '' },
  spotifyConnect: { status: 'not run', detail: '' },
  youtube: { status: 'not run', detail: '' },
  audio: null,
  notes: '',
};

function show(el, status, detail) {
  el.className = `row ${status === 'pass' ? 'pass' : status === 'fail' ? 'fail' : ''}`;
  el.textContent = `${status}${detail ? `: ${detail}` : ''}`;
  $('results').textContent = JSON.stringify(results, null, 2);
}

/** Pass once a provider reports playing and its position moves 5 s past where it started. */
function watchPlayback(provider, key, el) {
  let startAt = null;
  return provider.onEvent((e) => {
    const r = results[key];
    if (e.kind === 'error') {
      r.status = 'fail';
      r.detail = e.message;
      show(el, r.status, r.detail);
    }
    if (e.kind === 'progress') {
      startAt ??= e.seconds;
      if (r.status !== 'pass' && e.seconds - startAt >= 5) {
        r.status = 'pass';
        r.detail = `played ${Math.round(e.seconds - startAt)} s of ${Math.round(e.duration)} s`;
      }
      show(el, r.status, `${r.detail ? `${r.detail} · ` : ''}at ${e.seconds.toFixed(1)} s`);
    }
    if (e.kind === 'state' && r.status === 'not run') {
      r.status = 'started';
      show(el, r.status, e.playing ? 'playing' : 'paused');
    }
  });
}

async function guard(key, el, fn) {
  try {
    await fn();
  } catch (e) {
    results[key].status = 'fail';
    results[key].detail = e instanceof Error ? e.message : String(e);
    show(el, 'fail', results[key].detail);
  }
}

// ---- 1. Widevine ------------------------------------------------------------
async function checkWidevine() {
  const out = {
    emeAvailable: 'requestMediaKeySystemAccess' in navigator,
    supported: false,
    robustness: [],
  };
  if (out.emeAvailable) {
    for (const robustness of ['HW_SECURE_ALL', 'SW_SECURE_DECODE', 'SW_SECURE_CRYPTO', '']) {
      try {
        await navigator.requestMediaKeySystemAccess('com.widevine.alpha', [
          {
            initDataTypes: ['cenc'],
            audioCapabilities: [{ contentType: 'audio/mp4; codecs="mp4a.40.2"', robustness }],
            videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"', robustness }],
          },
        ]);
        out.supported = true;
        out.robustness.push(robustness || '(default)');
      } catch {
        // not available at this level
      }
    }
  }
  results.widevine = out;
  const info = await fetch('/info')
    .then((r) => r.json())
    .catch(() => ({ device: 'collector not reachable' }));
  $('env').className = `row ${out.supported ? 'pass' : 'fail'}`;
  $('env').textContent =
    `${info.device} · ${results.screen} · Widevine ${out.supported ? `available (${out.robustness.join(', ')})` : 'NOT available'}` +
    ` · ${navigator.userAgent}`;
  results.device = info.device;
  $('results').textContent = JSON.stringify(results, null, 2);
}

// ---- 2. Spotify PKCE sign-in (token in memory only) ---------------------------
let token = '';
const getToken = () => token;
const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

async function login() {
  const clientId = $('client-id').value.trim();
  if (!clientId) return ($('login-status').textContent = 'enter a client id');
  localStorage.setItem('s01.clientId', clientId);
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  sessionStorage.setItem('s01.verifier', verifier);
  const challenge = b64url(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)),
  );
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: SCOPES,
    redirect_uri: REDIRECT_URI,
    code_challenge_method: 'S256',
    code_challenge: challenge,
  });
  location.assign(`https://accounts.spotify.com/authorize?${q}`);
}

async function finishLogin() {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const clientId = localStorage.getItem('s01.clientId') ?? '';
  $('client-id').value = clientId;
  if (params.get('error')) $('login-status').textContent = `sign-in failed: ${params.get('error')}`;
  if (!code) return;
  history.replaceState(null, '', '/media.html');
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      client_id: clientId,
      code_verifier: sessionStorage.getItem('s01.verifier') ?? '',
    }),
  });
  sessionStorage.removeItem('s01.verifier');
  const body = await res.json();
  token = body.access_token ?? '';
  $('login-status').textContent = token
    ? 'signed in (token held in memory)'
    : `token exchange failed: ${JSON.stringify(body)}`;
}

const track = () => ({
  id: 't1',
  type: 'music',
  provider: 'spotify',
  title: 'S-01 test',
  uri: $('track').value.trim(),
});

// ---- 3. Web Playback SDK ------------------------------------------------------
const sdk = new SpotifySdkProvider(getToken);
watchPlayback(sdk, 'spotifySdk', $('sdk-status'));
$('sdk-connect').onclick = () =>
  guard('spotifySdk', $('sdk-status'), async () => {
    if (!token) throw new Error('sign in first');
    const id = await sdk.connect();
    results.spotifySdk.status = 'connected';
    show($('sdk-status'), 'connected', `device ${id}`);
  });
$('sdk-play').onclick = () =>
  guard('spotifySdk', $('sdk-status'), async () => {
    await sdk.load(track());
    await sdk.play();
  });
$('sdk-pause').onclick = () => sdk.pause();
$('sdk-seek').onclick = () => sdk.seek(60);
$('sdk-vol').onclick = () => sdk.setVolume(0.3);

// ---- 4. Spotify Connect fallback --------------------------------------------
let connect = null;
$('connect-list').onclick = () =>
  guard('spotifyConnect', $('connect-status'), async () => {
    if (!token) throw new Error('sign in first');
    const devices = await SpotifyConnectProvider.listDevices(token);
    $('connect-devices').replaceChildren(
      ...devices.map((d) => new Option(`${d.name} (${d.type})`, d.id)),
    );
    show(
      $('connect-status'),
      'listed',
      `${devices.length} device(s); open Spotify on a phone or speaker if none`,
    );
  });
$('connect-play').onclick = () =>
  guard('spotifyConnect', $('connect-status'), async () => {
    const id = $('connect-devices').value;
    if (!id) throw new Error('list and pick a device first');
    connect = new SpotifyConnectProvider(getToken, id);
    watchPlayback(connect, 'spotifyConnect', $('connect-status'));
    await connect.load(track());
    await connect.play();
  });
$('connect-pause').onclick = () => connect?.pause();

// ---- 5. YouTube ----------------------------------------------------------------
const yt = new YouTubeProvider($('yt-host'));
watchPlayback(yt, 'youtube', $('yt-status'));
$('yt-load').onclick = () =>
  guard('youtube', $('yt-status'), async () => {
    const uri = $('yt-id').value.trim();
    if (!uri) throw new Error('enter a video id');
    await yt.load({ id: 'v1', type: 'video', provider: 'youtube', title: 'S-01 test', uri });
    await yt.play();
  });
$('yt-pause').onclick = () => yt.pause();
$('yt-seek').onclick = () => yt.seek(60);

// ---- 6. Microphone ------------------------------------------------------------
$('mic').onclick = async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const devices = await navigator.mediaDevices.enumerateDevices();
    const audioCtx = new AudioContext();
    const analyser = audioCtx.createAnalyser();
    audioCtx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    let peak = 0;
    const until = performance.now() + 5000;
    $('mic-status').textContent = 'speak now…';
    await new Promise((done) => {
      const tick = () => {
        analyser.getFloatTimeDomainData(buf);
        peak = Math.max(peak, ...buf.map(Math.abs));
        if (performance.now() < until) requestAnimationFrame(tick);
        else done();
      };
      tick();
    });
    stream.getTracks().forEach((t) => t.stop());
    await audioCtx.close();
    results.audio = {
      inputs: devices.filter((d) => d.kind === 'audioinput').map((d) => d.label || '(unnamed)'),
      outputs: devices.filter((d) => d.kind === 'audiooutput').map((d) => d.label || '(unnamed)'),
      micPeak: Math.round(peak * 1000) / 1000,
    };
    $('mic-status').textContent =
      `peak level ${results.audio.micPeak} (0-1); ${results.audio.inputs.length} input(s), ${results.audio.outputs.length} output(s)`;
  } catch (e) {
    results.audio = { error: String(e) };
    $('mic-status').textContent = `failed: ${e}`;
  }
  $('results').textContent = JSON.stringify(results, null, 2);
};

// ---- 7. Save ----------------------------------------------------------------
$('save').onclick = async () => {
  results.notes = $('notes').value;
  const res = await fetch('/results/media', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(results),
  });
  $('save-status').textContent = res.ok
    ? `saved: ${(await res.json()).saved}`
    : `save failed: ${res.status}`;
};

$('redirect').textContent = REDIRECT_URI;
$('login').onclick = () => void login();
void checkWidevine();
void finishLogin();
