import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CommandRegistryService } from '../../../core/commands';
import {
  MediaControlsService,
  MediaKeyBindings,
  SPOKEN_END_OF_QUEUE,
  SPOKEN_NOTHING_TO_PLAY,
} from './media-controls.service';
import { MediaPlayerService } from './media-player.service';
import { MediaSessionPort, type MediaKeyAction } from './media-session';
import { FakeMediaProvider, track } from './testing';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

class FakeMediaSession {
  supported = true;
  readonly unsupported = new Set<MediaKeyAction>();
  readonly handlers = new Map<MediaKeyAction, () => void>();

  setActionHandler(action: MediaKeyAction, handler: (() => void) | null): boolean {
    if (!this.supported || this.unsupported.has(action)) return false;
    if (handler) this.handlers.set(action, handler);
    else this.handlers.delete(action);
    return true;
  }
}

function setup(session = new FakeMediaSession()) {
  TestBed.configureTestingModule({
    providers: [{ provide: MediaSessionPort, useValue: session }],
  });
  const player = TestBed.inject(MediaPlayerService);
  const audio = new FakeMediaProvider('audio');
  player.registerProvider(audio);
  TestBed.inject(MediaControlsService);
  const registry = TestBed.inject(CommandRegistryService);
  return { player, audio, registry, session };
}

function press(key: string, init: KeyboardEventInit = {}, target?: HTMLElement): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  (target ?? TestBed.inject(DOCUMENT)).dispatchEvent(event);
  return event;
}

describe('MediaControlsService', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('registers the four playback commands', () => {
    const { registry } = setup();
    for (const cmd of ['media.play', 'media.pause', 'media.next', 'media.previous'] as const) {
      expect(registry.has(cmd)).toBe(true);
    }
  });

  it('AC1: pause stops audio and isPlaying is false within 300 ms', async () => {
    const { player, audio, registry } = setup();
    player.play(track('a'));
    await settle();
    expect(player.isPlaying()).toBe(true);

    const started = performance.now();
    const result = await registry.dispatch('media.pause');
    expect(performance.now() - started).toBeLessThan(300);
    expect(result.ok).toBe(true);
    expect(player.isPlaying()).toBe(false);
    expect(audio.calls.at(-1)).toBe('pause');
  });

  it('AC2: previous after 3 s restarts the track; within 3 s goes to the previous track', async () => {
    const { player, audio, registry } = setup();
    player.play(track('a'));
    await settle();
    player.enqueue(track('b'));
    await registry.dispatch('media.next');
    await settle();
    expect(player.current()?.id).toBe('b');

    audio.emit({ kind: 'progress', seconds: 5, duration: 600 });
    await registry.dispatch('media.previous');
    expect(player.current()?.id).toBe('b');
    expect(player.progress()).toBe(0);
    expect(audio.calls.at(-1)).toBe('seek:0');

    audio.emit({ kind: 'progress', seconds: 2, duration: 600 });
    await registry.dispatch('media.previous');
    await settle();
    expect(player.current()?.id).toBe('a');
    expect(player.queue().map((t) => t.id)).toEqual(['b']);
  });

  it('AC3: next after the last track ended with an empty queue stops without error', async () => {
    const { player, audio, registry } = setup();
    player.play(track('a'));
    await settle();
    audio.emit({ kind: 'ended' });

    const result = await registry.dispatch('media.next');
    expect(result).toEqual({ ok: true, message: 'end-of-queue', spoken: SPOKEN_END_OF_QUEUE });
    expect(player.isPlaying()).toBe(false);
    expect(player.status()).toBe('idle');
    expect(player.error()).toBeNull();
  });

  it('next with an empty queue while playing stops playback', async () => {
    const { player, registry } = setup();
    player.play(track('a'));
    await settle();
    await registry.dispatch('media.next');
    expect(player.isPlaying()).toBe(false);
    expect(player.current()).toBeNull();
  });

  it('play with nothing selected starts the queue, or does nothing when it is empty', async () => {
    const { player, registry } = setup();
    const empty = await registry.dispatch('media.play');
    expect(empty).toEqual({ ok: true, message: 'nothing-to-play', spoken: SPOKEN_NOTHING_TO_PLAY });
    expect(player.status()).toBe('idle');

    player.enqueue(track('q1'));
    await registry.dispatch('media.play');
    await settle();
    expect(player.current()?.id).toBe('q1');
    expect(player.isPlaying()).toBe(true);
  });

  it('play after pause resumes the current track', async () => {
    const { player, registry } = setup();
    player.play(track('a'));
    await settle();
    await registry.dispatch('media.pause');
    await registry.dispatch('media.play');
    await settle();
    expect(player.current()?.id).toBe('a');
    expect(player.isPlaying()).toBe(true);
  });

  it('rapid repeated next presses skip one track each and the last one wins', async () => {
    const { player, audio, registry } = setup();
    audio.holdLoads = true;
    for (const id of ['b', 'c', 'd']) player.enqueue(track(id));
    await Promise.all([
      registry.dispatch('media.next'),
      registry.dispatch('media.next'),
      registry.dispatch('media.next'),
    ]);
    expect(player.current()?.id).toBe('d');
    audio.resolveLoad('b');
    audio.resolveLoad('c');
    audio.resolveLoad('d');
    await settle();
    expect(player.current()?.id).toBe('d');
    expect(player.isPlaying()).toBe(true);
    expect(player.queue()).toEqual([]);
  });

  it('rapid play/pause toggles settle on the last request', async () => {
    const { player } = setup();
    const controls = TestBed.inject(MediaControlsService);
    player.play(track('a'));
    await settle();
    await controls.toggle();
    await controls.toggle();
    await controls.toggle();
    await settle();
    expect(player.isPlaying()).toBe(false);
  });
});

describe('MediaKeyBindings', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('binds Space, n, p and the media keys to the playback commands', async () => {
    const { player } = setup();
    TestBed.inject(MediaKeyBindings);
    player.enqueue(track('a'));
    player.enqueue(track('b'));

    const space = press(' ');
    expect(space.defaultPrevented).toBe(true);
    await settle();
    expect(player.current()?.id).toBe('a');
    expect(player.isPlaying()).toBe(true);

    press('MediaPlayPause');
    await settle();
    expect(player.isPlaying()).toBe(false);

    press('n');
    await settle();
    expect(player.current()?.id).toBe('b');

    press('MediaTrackPrevious');
    await settle();
    expect(player.current()?.id).toBe('a');
  });

  it('ignores auto-repeat, modifier keys and typing in form fields', async () => {
    const { player } = setup();
    TestBed.inject(MediaKeyBindings);
    player.enqueue(track('a'));

    press(' ', { repeat: true });
    press(' ', { ctrlKey: true });
    const input = TestBed.inject(DOCUMENT).createElement('input');
    TestBed.inject(DOCUMENT).body.appendChild(input);
    const typed = press(' ', {}, input);
    input.remove();
    await settle();

    expect(typed.defaultPrevented).toBe(false);
    expect(player.current()).toBeNull();
  });

  it('wires the OS media keys through the media session', async () => {
    const { player, session } = setup();
    const bindings = TestBed.inject(MediaKeyBindings);
    expect(bindings.mediaKeysSupported).toBe(true);
    player.play(track('a'));
    player.enqueue(track('b'));
    await settle();

    session.handlers.get('pause')?.();
    await settle();
    expect(player.isPlaying()).toBe(false);

    session.handlers.get('nexttrack')?.();
    await settle();
    expect(player.current()?.id).toBe('b');
  });

  it('keeps keyboard control when the kiosk has no media-key support', async () => {
    const session = new FakeMediaSession();
    session.supported = false;
    const { player } = setup(session);
    const bindings = TestBed.inject(MediaKeyBindings);
    expect(bindings.mediaKeysSupported).toBe(false);

    player.enqueue(track('a'));
    press('k');
    await settle();
    expect(player.isPlaying()).toBe(true);
  });

  it('unbinds keys and media-session handlers on destroy', () => {
    const { player, session } = setup();
    TestBed.inject(MediaKeyBindings);
    expect(session.handlers.size).toBe(5);
    TestBed.resetTestingModule();
    expect(session.handlers.size).toBe(0);
    player.enqueue(track('a'));
    press('n');
    expect(player.current()).toBeNull();
  });
});
