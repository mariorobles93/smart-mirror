import { TestBed } from '@angular/core/testing';
import { CommandRegistryService } from '../../../core/commands';
import { MAX_QUEUE_LENGTH, MediaPlayerService, QUEUE_RANDOM } from './media-player.service';
import {
  QueueCommandsService,
  SPOKEN_CONFIRM_REMOVE,
  SPOKEN_QUEUE_FULL,
  toTrack,
} from './queue-commands.service';
import { FakeMediaProvider, track } from './testing';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function setup(random: () => number = Math.random) {
  TestBed.configureTestingModule({ providers: [{ provide: QUEUE_RANDOM, useValue: random }] });
  const player = TestBed.inject(MediaPlayerService);
  const audio = new FakeMediaProvider('audio');
  const youtube = new FakeMediaProvider('youtube');
  player.registerProvider(audio);
  player.registerProvider(youtube);
  const queue = TestBed.inject(QueueCommandsService);
  const registry = TestBed.inject(CommandRegistryService);
  return { player, audio, youtube, queue, registry };
}

const ids = (player: MediaPlayerService) => player.queue().map((t) => t.id);

describe('QueueCommandsService', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('registers media.enqueue, queue.remove and queue.clear', () => {
    const { registry } = setup();
    for (const cmd of ['media.enqueue', 'queue.remove', 'queue.clear'] as const) {
      expect(registry.has(cmd)).toBe(true);
    }
  });

  it('AC1: "play next" inserts the track right after the current one', async () => {
    const { player, registry } = setup();
    player.play(track('now'));
    await settle();
    for (const id of ['a', 'b', 'c']) player.enqueue(track(id));

    const result = await registry.dispatch('media.enqueue', {
      track: track('x'),
      playNext: true,
    });
    expect(result.ok).toBe(true);
    expect(ids(player)).toEqual(['x', 'a', 'b', 'c']);

    player.next();
    await settle();
    expect(player.current()?.id).toBe('x');
  });

  it('enqueue without playNext adds to the end', async () => {
    const { player, registry } = setup();
    player.enqueue(track('a'));
    await registry.dispatch('media.enqueue', { track: track('b') });
    expect(ids(player)).toEqual(['a', 'b']);
  });

  it('refuses a malformed track', async () => {
    const { player, registry } = setup();
    const bad = [undefined, 'a', { id: 'a' }, { ...track('a'), provider: 'vimeo' }];
    for (const t of bad) {
      const result = await registry.dispatch('media.enqueue', { track: t });
      expect(result).toEqual(expect.objectContaining({ ok: false, message: 'bad-args' }));
    }
    expect(player.queue()).toEqual([]);
  });

  it('toTrack keeps only the known fields', () => {
    expect(toTrack({ ...track('a'), extra: 1 })).toEqual(track('a'));
    expect(toTrack({ ...track('a'), durationSec: -1 })).toBeNull();
  });

  it('AC2: removing the playing track asks first, then the next track starts', async () => {
    const { player, audio, registry } = setup();
    player.play(track('a'));
    await settle();
    player.enqueue(track('b'));

    const asked = await registry.dispatch('queue.remove', { id: 'a' });
    expect(asked).toEqual({
      ok: false,
      message: 'confirm-required',
      spoken: SPOKEN_CONFIRM_REMOVE,
    });
    expect(player.current()?.id).toBe('a');

    const result = await registry.dispatch('queue.remove', { id: 'a', confirm: true });
    await settle();
    expect(result.ok).toBe(true);
    expect(player.current()?.id).toBe('b');
    expect(player.isPlaying()).toBe(true);
    expect(audio.calls).toContain('load:b');
    expect(player.queue()).toEqual([]);
  });

  it('removing the playing track with nothing queued stops playback', async () => {
    const { player, registry } = setup();
    player.play(track('a'));
    await settle();
    await registry.dispatch('queue.remove', { id: 'a', confirm: 'true' });
    expect(player.current()).toBeNull();
    expect(player.status()).toBe('idle');
  });

  it('removes a queued track by id, or one entry by index', async () => {
    const { player, registry } = setup();
    for (const id of ['a', 'b', 'c']) player.enqueue(track(id));
    expect((await registry.dispatch('queue.remove', { id: 'b' })).ok).toBe(true);
    expect(ids(player)).toEqual(['a', 'c']);
    expect((await registry.dispatch('queue.remove', { index: '1' })).ok).toBe(true);
    expect(ids(player)).toEqual(['a']);

    const missing = await registry.dispatch('queue.remove', { id: 'zzz' });
    expect(missing.message).toBe('not-in-queue');
    expect((await registry.dispatch('queue.remove', { index: 5 })).message).toBe('not-in-queue');
    expect((await registry.dispatch('queue.remove', {})).message).toBe('bad-args');
  });

  it('AC3: clearing lets the current track finish and nothing follows', async () => {
    const { player, audio, registry } = setup();
    player.play(track('a'));
    await settle();
    player.enqueue(track('b'));
    player.enqueue(track('c'));
    player.setRepeat('all');

    const result = await registry.dispatch('queue.clear');
    expect(result.ok).toBe(true);
    expect(player.queue()).toEqual([]);
    expect(player.current()?.id).toBe('a');
    expect(player.isPlaying()).toBe(true);
    expect(player.repeat()).toBe('off');

    audio.emit({ kind: 'ended' });
    await settle();
    expect(player.status()).toBe('idle');
    expect(audio.calls.filter((c) => c.startsWith('load:'))).toEqual(['load:a']);
  });

  it('reorders the queue and ignores bad indexes', () => {
    const { player, queue } = setup();
    for (const id of ['a', 'b', 'c', 'd']) player.enqueue(track(id));
    expect(queue.move(3, 0)).toBe(true);
    expect(ids(player)).toEqual(['d', 'a', 'b', 'c']);
    expect(queue.move(0, 2)).toBe(true);
    expect(ids(player)).toEqual(['a', 'b', 'd', 'c']);
    expect(queue.move(0, 4)).toBe(false);
    expect(queue.move(-1, 0)).toBe(false);
    expect(ids(player)).toEqual(['a', 'b', 'd', 'c']);
  });

  it('shuffles the upcoming tracks and keeps every one', async () => {
    // random() always 0: each step swaps with index 0 -> a known order.
    const { player, queue } = setup(() => 0);
    player.play(track('now'));
    await settle();
    for (const id of ['a', 'b', 'c', 'd']) player.enqueue(track(id));
    queue.shuffle();
    expect(ids(player)).toEqual(['b', 'c', 'd', 'a']);
    expect(player.current()?.id).toBe('now');
  });

  it('repeat one loops the track; next still moves on', async () => {
    const { player, audio } = setup();
    player.play(track('a'));
    await settle();
    player.enqueue(track('b'));
    player.setRepeat('one');

    audio.emit({ kind: 'ended' });
    await settle();
    expect(player.current()?.id).toBe('a');
    expect(audio.calls.filter((c) => c === 'load:a')).toHaveLength(2);

    player.next();
    await settle();
    expect(player.current()?.id).toBe('b');
  });

  it('repeat all cycles the queue', async () => {
    const { player, audio } = setup();
    player.play(track('a'));
    await settle();
    player.enqueue(track('b'));
    player.setRepeat('all');

    audio.emit({ kind: 'ended' });
    await settle();
    expect(player.current()?.id).toBe('b');
    expect(ids(player)).toEqual(['a']);

    audio.emit({ kind: 'ended' });
    await settle();
    expect(player.current()?.id).toBe('a');
  });

  it('repeat all with a single track loops it', async () => {
    const { player, audio } = setup();
    player.play(track('a'));
    await settle();
    player.setRepeat('all');
    audio.emit({ kind: 'ended' });
    await settle();
    expect(player.current()?.id).toBe('a');
    expect(player.isPlaying()).toBe(true);
  });

  describe('edge cases', () => {
    it('allows duplicates; removing by index drops only one copy', async () => {
      const { player, registry } = setup();
      for (let i = 0; i < 3; i++) {
        await registry.dispatch('media.enqueue', { track: track('a') });
      }
      expect(ids(player)).toEqual(['a', 'a', 'a']);
      await registry.dispatch('queue.remove', { index: 1 });
      expect(ids(player)).toEqual(['a', 'a']);
      await registry.dispatch('queue.remove', { id: 'a' });
      expect(player.queue()).toEqual([]);
    });

    it('caps a very large queue', async () => {
      const { player, registry } = setup();
      for (let i = 0; i < MAX_QUEUE_LENGTH; i++) player.enqueue(track(`t${i}`));
      expect(player.queue()).toHaveLength(MAX_QUEUE_LENGTH);

      const result = await registry.dispatch('media.enqueue', { track: track('extra') });
      expect(result).toEqual({ ok: false, message: 'queue-full', spoken: SPOKEN_QUEUE_FULL });
      expect(player.queue()).toHaveLength(MAX_QUEUE_LENGTH);

      const started = performance.now();
      player.shuffle();
      player.move(MAX_QUEUE_LENGTH - 1, 0);
      expect(performance.now() - started).toBeLessThan(100);
    });

    it('plays mixed media types from one queue with the right provider', async () => {
      const { player, audio, youtube } = setup();
      player.play(track('pod', { type: 'podcast' }));
      await settle();
      player.enqueue(track('vid', { type: 'video', provider: 'youtube' }));
      player.enqueue(track('song', { type: 'music' }));

      player.next();
      await settle();
      expect(player.current()?.id).toBe('vid');
      expect(youtube.calls).toContain('load:vid');

      youtube.emit({ kind: 'ended' });
      await settle();
      expect(player.current()?.id).toBe('song');
      expect(audio.calls).toContain('load:song');
    });
  });
});
