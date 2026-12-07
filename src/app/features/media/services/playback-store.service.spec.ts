import { TestBed } from '@angular/core/testing';
import type { MediaTrack } from '@contracts/models';
import { LocalStore, MemoryStore } from '../../../core/storage/local-store';
import { MediaPlayerService } from './media-player.service';
import {
  PLAYBACK_NOW,
  POSITIONS_KEY,
  PlaybackStore,
  QUEUE_KEY,
  RESUME_REWIND_SECONDS,
} from './playback-store.service';
import { FakeMediaProvider, track } from './testing';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const step = async () => {
  await settle();
  TestBed.tick();
  await settle();
  TestBed.tick();
};

const episode = (id: string, extra: Partial<MediaTrack> = {}) =>
  track(id, { type: 'podcast', durationSec: 1800, ...extra });

function setup(storage = new MemoryStore()) {
  const clock = { now: 0 };
  TestBed.configureTestingModule({
    providers: [
      { provide: LocalStore, useValue: storage },
      { provide: PLAYBACK_NOW, useValue: () => clock.now },
    ],
  });
  const player = TestBed.inject(MediaPlayerService);
  const audio = new FakeMediaProvider('audio');
  player.registerProvider(audio);
  const store = TestBed.inject(PlaybackStore);
  TestBed.tick();
  return { player, audio, store, storage, clock };
}

describe('PlaybackStore', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('AC1: an episode stopped at 12:40 resumes within 5 s of 12:40', async () => {
    const { player, audio, store } = setup();
    player.play(episode('ep'));
    await step();
    audio.emit({ kind: 'progress', seconds: 760, duration: 1800 });
    await step();
    player.pause();
    await step();
    expect(store.position('ep')?.seconds).toBe(760);

    player.stop();
    await step();
    player.play(episode('ep'));
    await step();
    const seek = audio.calls.filter((c) => c.startsWith('seek:')).at(-1);
    const resumedAt = Number(seek?.slice(5));
    expect(resumedAt).toBe(760 - RESUME_REWIND_SECONDS);
    expect(Math.abs(resumedAt - 760)).toBeLessThanOrEqual(5);
    expect(player.progress()).toBe(resumedAt);
  });

  it('saves the position when switching track', async () => {
    const { player, audio, store } = setup();
    player.play(episode('a'));
    await step();
    audio.emit({ kind: 'progress', seconds: 300, duration: 1800 });
    await step();
    player.play(episode('b'));
    await step();
    expect(store.position('a')?.seconds).toBe(300);
  });

  it('writes the position at most every 10 s while playing', async () => {
    const { player, audio, store, clock } = setup();
    player.play(episode('a'));
    await step();
    clock.now = 20_000;
    audio.emit({ kind: 'progress', seconds: 30, duration: 1800 });
    await step();
    expect(store.position('a')?.seconds).toBe(30);

    clock.now = 25_000;
    audio.emit({ kind: 'progress', seconds: 35, duration: 1800 });
    await step();
    expect(store.position('a')?.seconds).toBe(30); // within 10 s of the last write

    clock.now = 30_000;
    audio.emit({ kind: 'progress', seconds: 40, duration: 1800 });
    await step();
    expect(store.position('a')?.seconds).toBe(40);
  });

  it('AC2: after a restart the queue is restored but not played', async () => {
    const storage = new MemoryStore();
    storage.write(
      QUEUE_KEY,
      JSON.stringify({ v: 1, current: episode('a'), queue: [episode('b'), episode('c')] }),
    );
    const { player, audio } = setup(storage);
    expect(player.current()?.id).toBe('a');
    expect(player.queue().map((t) => t.id)).toEqual(['b', 'c']);
    expect(player.isPlaying()).toBe(false);
    expect(player.status()).toBe('idle');
    expect(audio.calls).toEqual([]);

    player.play();
    await step();
    expect(audio.calls).toContain('load:a');
    expect(player.isPlaying()).toBe(true);
  });

  it('saves the queue and current track as they change', async () => {
    const { player, storage } = setup();
    player.play(episode('a'));
    player.enqueue(episode('b'));
    await step();
    const saved = JSON.parse(storage.read(QUEUE_KEY) ?? '{}') as {
      current: MediaTrack;
      queue: MediaTrack[];
    };
    expect(saved.current.id).toBe('a');
    expect(saved.queue.map((t) => t.id)).toEqual(['b']);
  });

  it('AC3: past 95% the episode is marked finished and starts over', async () => {
    const { player, audio, store } = setup();
    player.play(episode('ep'));
    await step();
    audio.emit({ kind: 'progress', seconds: 600, duration: 1800 });
    player.pause();
    await step();
    expect(store.position('ep')?.seconds).toBe(600);

    player.play();
    await step();
    audio.emit({ kind: 'progress', seconds: 1750, duration: 1800 });
    await step();
    audio.emit({ kind: 'ended' });
    await step();
    expect(store.isFinished('ep')).toBe(true);
    expect(store.position('ep')).toBeNull();

    const seeks = audio.calls.filter((c) => c.startsWith('seek:')).length;
    player.play(episode('ep'));
    await step();
    expect(audio.calls.filter((c) => c.startsWith('seek:'))).toHaveLength(seeks);
    expect(player.progress()).toBe(0);
  });

  it('only podcasts are remembered', async () => {
    const { player, audio, store } = setup();
    player.play(track('song', { type: 'music', durationSec: 200 }));
    await step();
    audio.emit({ kind: 'progress', seconds: 100, duration: 200 });
    player.pause();
    await step();
    expect(store.position('song')).toBeNull();
  });

  describe('edge cases', () => {
    it('cleared or corrupt storage starts empty without errors', () => {
      const storage = new MemoryStore();
      storage.write(POSITIONS_KEY, '{not json');
      storage.write(QUEUE_KEY, JSON.stringify({ queue: 'nope' }));
      const { player, store } = setup(storage);
      expect(store.position('x')).toBeNull();
      expect(player.current()).toBeNull();
      expect(player.queue()).toEqual([]);
    });

    it('drops malformed tracks from a saved queue', () => {
      const storage = new MemoryStore();
      storage.write(
        QUEUE_KEY,
        JSON.stringify({ v: 1, current: { id: 'x' }, queue: [episode('b'), { title: 'bad' }] }),
      );
      const { player } = setup(storage);
      expect(player.current()).toBeNull();
      expect(player.queue().map((t) => t.id)).toEqual(['b']);
    });

    it('a saved position beyond the new duration starts from the top', async () => {
      const storage = new MemoryStore();
      storage.write(
        POSITIONS_KEY,
        JSON.stringify({
          v: 1,
          positions: { ep: { seconds: 2000, duration: 2400, at: 1 } },
          finished: [],
        }),
      );
      const { player, audio, store } = setup(storage);
      player.play(episode('ep')); // now 1800 s long
      await step();
      expect(audio.calls.some((c) => c.startsWith('seek:'))).toBe(false);
      expect(store.position('ep')).toBeNull();
    });

    it('an episode removed from the feed fails over to the next and can be forgotten', async () => {
      const storage = new MemoryStore();
      storage.write(
        POSITIONS_KEY,
        JSON.stringify({ v: 1, positions: { gone: { seconds: 60, duration: 1800, at: 1 } } }),
      );
      const { player, audio, store } = setup(storage);
      audio.failIds.add('gone');
      player.enqueue(episode('next'));
      player.play(episode('gone'));
      await step();
      expect(player.current()?.id).toBe('next');
      expect(player.error()?.trackId).toBe('gone');

      store.forget('gone');
      expect(store.position('gone')).toBeNull();
    });
  });
});
