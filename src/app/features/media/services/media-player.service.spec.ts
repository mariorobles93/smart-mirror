import { TestBed } from '@angular/core/testing';
import { AudioElementFactory } from './audio-element';
import { AudioProvider } from './audio.provider';
import { MediaPlayerService, provideMediaPlayer } from './media-player.service';
import { FakeAudioElement, FakeMediaProvider, track } from './testing';

/** Lets pending promise callbacks (load → play → status) run. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function setup() {
  TestBed.configureTestingModule({});
  const player = TestBed.inject(MediaPlayerService);
  const audio = new FakeMediaProvider('audio');
  player.registerProvider(audio);
  return { player, audio };
}

describe('MediaPlayerService', () => {
  afterEach(() => vi.useRealTimers());

  it('AC1: a podcast track plays through the audio provider and the signals update', async () => {
    const element = new FakeAudioElement();
    TestBed.configureTestingModule({
      providers: [
        provideMediaPlayer(),
        { provide: AudioElementFactory, useValue: { create: () => element } },
      ],
    });
    const player = TestBed.inject(MediaPlayerService);
    TestBed.inject(AudioProvider);
    const episode = track('ep1', { durationSec: 1800 });

    player.play(episode);
    expect(player.status()).toBe('loading');
    expect(player.current()).toEqual(episode);
    expect(element.src).toBe(episode.uri);

    element.fire('canplay');
    await settle();
    expect(element.playCalls).toBe(1);
    expect(player.isPlaying()).toBe(true);
    expect(player.duration()).toBe(1800);

    element.currentTime = 12;
    element.fire('timeupdate');
    expect(player.progress()).toBe(12);

    player.pause();
    expect(element.pauseCalls).toBeGreaterThan(0);
    expect(player.isPlaying()).toBe(false);
  });

  it('AC2: a provider error sets the error state and moves on to the next track', async () => {
    const { player, audio } = setup();
    player.enqueue(track('b'));
    player.play(track('a'));
    await settle();

    audio.emit({ kind: 'error', message: 'decode failed' });
    await settle();
    expect(player.error()).toEqual({ trackId: 'a', message: 'decode failed' });
    expect(player.current()?.id).toBe('b');
    expect(player.isPlaying()).toBe(true);
    expect(player.queue()).toEqual([]);
  });

  it('AC2: with nothing queued, an error stops playback', async () => {
    const { player, audio } = setup();
    player.play(track('a'));
    await settle();
    audio.emit({ kind: 'error', message: 'network' });
    expect(player.status()).toBe('error');
    expect(player.isPlaying()).toBe(false);
    expect(player.error()?.message).toBe('network');
  });

  it('a provider that fails to load is skipped', async () => {
    const { player, audio } = setup();
    audio.failIds.add('a');
    player.enqueue(track('b'));
    player.play(track('a'));
    await settle();
    expect(player.error()).toEqual({ trackId: 'a', message: 'cannot load a' });
    expect(player.current()?.id).toBe('b');
    expect(player.status()).toBe('playing');
  });

  it('AC3: a fake provider plays its tracks without any change to the service', async () => {
    const { player } = setup();
    const youtube = new FakeMediaProvider('youtube');
    player.registerProvider(youtube);
    player.setVolume(0.4);
    player.play(track('v1', { type: 'video', provider: 'youtube' }));
    await settle();
    expect(youtube.calls).toEqual(['load:v1', 'play']);
    expect(youtube.volume).toBe(0.4);
    expect(player.isPlaying()).toBe(true);
  });

  it('reports a missing provider as an error', async () => {
    const { player } = setup();
    player.play(track('s', { provider: 'spotify' }));
    await settle();
    expect(player.status()).toBe('error');
    expect(player.error()?.message).toMatch(/spotify/);
  });

  it('two sources at once: the later play wins and the earlier is paused', async () => {
    const { player, audio } = setup();
    const youtube = new FakeMediaProvider('youtube');
    player.registerProvider(youtube);
    audio.holdLoads = true;
    youtube.holdLoads = true;

    player.play(track('a'));
    player.play(track('v', { provider: 'youtube' }));
    expect(audio.calls).toContain('pause');

    youtube.resolveLoad('v');
    audio.resolveLoad('a'); // finishes late: must not start
    await settle();
    expect(player.current()?.id).toBe('v');
    expect(audio.calls).not.toContain('play');
    expect(youtube.calls).toContain('play');

    audio.emit({ kind: 'error', message: 'ignored, not active' });
    expect(player.error()).toBeNull();
  });

  it('pausing while loading means the load does not start playing', async () => {
    const { player, audio } = setup();
    audio.holdLoads = true;
    player.play(track('a'));
    player.pause();
    audio.resolveLoad('a');
    await settle();
    expect(audio.calls).not.toContain('play');
    expect(player.status()).toBe('paused');

    audio.holdLoads = false;
    player.play();
    await settle();
    expect(player.status()).toBe('playing');
  });

  it('resumes a paused track without reloading it', async () => {
    const { player, audio } = setup();
    player.play(track('a'));
    await settle();
    player.pause();
    player.play();
    await settle();
    expect(audio.calls.filter((c) => c.startsWith('load'))).toHaveLength(1);
    expect(player.isPlaying()).toBe(true);
  });

  it('throttles a flood of progress events but follows jumps', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { player, audio } = setup();
    player.play(track('a'));
    await settle();
    for (let i = 1; i <= 100; i++)
      audio.emit({ kind: 'progress', seconds: i / 100, duration: 600 });
    expect(player.progress()).toBe(0.01);
    vi.advanceTimersByTime(300);
    audio.emit({ kind: 'progress', seconds: 1.2, duration: 600 });
    expect(player.progress()).toBe(1.2);
    audio.emit({ kind: 'progress', seconds: 300, duration: 600 });
    expect(player.progress()).toBe(300);
  });

  it('ended advances the queue, and stops at the end', async () => {
    const { player, audio } = setup();
    player.enqueue(track('b'));
    player.play(track('a'));
    await settle();
    audio.emit({ kind: 'ended' });
    await settle();
    expect(player.current()?.id).toBe('b');
    audio.emit({ kind: 'ended' });
    expect(player.status()).toBe('idle');
    expect(player.isPlaying()).toBe(false);
    expect(player.error()).toBeNull();
  });

  it('ignores provider pause events while a new track loads', async () => {
    const { player, audio } = setup();
    audio.holdLoads = true;
    player.play(track('a'));
    audio.emit({ kind: 'state', playing: false });
    expect(player.status()).toBe('loading');
    audio.resolveLoad('a');
    await settle();
    expect(player.status()).toBe('playing');
    audio.emit({ kind: 'state', playing: false });
    expect(player.status()).toBe('paused');
  });

  it('manages the queue: append, play next, remove, clear, next', async () => {
    const { player } = setup();
    player.enqueue(track('a'));
    player.enqueue(track('b'));
    player.enqueue(track('c'), { playNext: true });
    expect(player.queue().map((t) => t.id)).toEqual(['c', 'a', 'b']);
    player.removeFromQueue('a');
    expect(player.queue().map((t) => t.id)).toEqual(['c', 'b']);
    player.play();
    await settle();
    expect(player.current()?.id).toBe('c');
    player.clearQueue();
    player.next();
    expect(player.current()?.id).toBe('c');
  });

  it('previous restarts after 3 s, otherwise goes back to the last track', async () => {
    const { player, audio } = setup();
    player.play(track('a'));
    await settle();
    player.play(track('b'));
    await settle();
    audio.emit({ kind: 'progress', seconds: 10, duration: 600 });
    player.previous();
    expect(audio.position).toBe(0);
    expect(player.current()?.id).toBe('b');

    player.previous();
    await settle();
    expect(player.current()?.id).toBe('a');
    expect(player.queue().map((t) => t.id)).toEqual(['b']);
  });

  it('clamps volume, rate and seek and passes them to the provider', async () => {
    const { player, audio } = setup();
    player.play(track('a', { durationSec: 100 }));
    await settle();
    player.setVolume(3);
    player.setRate(10);
    player.seek(500);
    expect(player.volume()).toBe(1);
    expect(audio.volume).toBe(1);
    expect(player.rate()).toBe(3);
    expect(audio.rate).toBe(3);
    expect(audio.position).toBe(100);
    player.setVolume(-1);
    expect(audio.volume).toBe(0);
  });

  it('stop forgets the current track but keeps the queue', async () => {
    const { player } = setup();
    player.enqueue(track('b'));
    player.play(track('a'));
    await settle();
    player.stop();
    expect(player.current()).toBeNull();
    expect(player.status()).toBe('idle');
    expect(player.queue()).toHaveLength(1);
  });
});
