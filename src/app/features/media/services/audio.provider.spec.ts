import { TestBed } from '@angular/core/testing';
import type { ProviderEvent } from '@contracts/services';
import { AudioElementFactory } from './audio-element';
import { AudioProvider, LOAD_TIMEOUT_MS } from './audio.provider';
import { FakeAudioElement, track } from './testing';

function setup() {
  const element = new FakeAudioElement();
  TestBed.configureTestingModule({
    providers: [{ provide: AudioElementFactory, useValue: { create: () => element } }],
  });
  const provider = TestBed.inject(AudioProvider);
  const events: ProviderEvent[] = [];
  provider.onEvent((e) => events.push(e));
  return { element, provider, events };
}

describe('AudioProvider', () => {
  afterEach(() => vi.useRealTimers());

  it('loads a track and resolves once it can play', async () => {
    const { element, provider } = setup();
    const loading = provider.load(track('a'));
    expect(element.src).toBe('https://media.example.test/a.mp3');
    expect(element.preload).toBe('auto');
    element.fire('canplay');
    await expect(loading).resolves.toBeUndefined();
  });

  it('rejects a load that fails, with a readable reason, without an error event', async () => {
    const { element, provider, events } = setup();
    const loading = provider.load(track('a'));
    element.fail(4);
    await expect(loading).rejects.toThrow(/not supported/);
    expect(events).toEqual([]);
  });

  it('rejects a load that never finishes', async () => {
    vi.useFakeTimers();
    const { provider } = setup();
    const loading = provider.load(track('a'));
    const check = expect(loading).rejects.toThrow(/Timed out/);
    vi.advanceTimersByTime(LOAD_TIMEOUT_MS);
    await check;
  });

  it('rejects the earlier load when a new one starts', async () => {
    const { element, provider } = setup();
    const first = provider.load(track('a'));
    const second = provider.load(track('b'));
    element.fire('canplay');
    await expect(first).rejects.toThrow(/superseded/);
    await expect(second).resolves.toBeUndefined();
  });

  it('maps controls onto the element', async () => {
    const { element, provider } = setup();
    const loading = provider.load(track('a'));
    element.fire('canplay');
    await loading;
    await provider.play();
    provider.pause();
    provider.seek(-5);
    provider.setVolume(2);
    provider.setRate(1.5);
    expect(element.playCalls).toBe(1);
    expect(element.pauseCalls).toBe(1);
    expect(element.currentTime).toBe(0);
    expect(element.volume).toBe(1);
    expect(element.playbackRate).toBe(1.5);
  });

  it('turns element events into provider events, throttling progress', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { element, provider, events } = setup();
    const loading = provider.load(track('a', { durationSec: 600 }));
    element.fire('canplay');
    await loading;

    element.fire('playing');
    for (let i = 0; i < 50; i++) {
      element.currentTime = i;
      element.fire('timeupdate');
    }
    vi.advanceTimersByTime(300);
    element.currentTime = 60;
    element.fire('timeupdate');
    element.fire('pause');
    element.currentTime = 599;
    element.fire('ended');

    expect(events).toEqual([
      { kind: 'state', playing: true },
      { kind: 'progress', seconds: 0, duration: 600 },
      { kind: 'progress', seconds: 60, duration: 600 },
      { kind: 'state', playing: false },
      { kind: 'ended' },
    ]);
  });

  it('reports a stream that ends well before its duration as an error', async () => {
    const { element, provider, events } = setup();
    const loading = provider.load(track('a'));
    element.duration = 1200;
    element.fire('canplay');
    await loading;
    element.currentTime = 300;
    element.fire('ended');
    expect(events).toEqual([{ kind: 'error', message: 'The stream ended unexpectedly.' }]);
  });

  it('reports errors during playback', async () => {
    const { element, provider, events } = setup();
    const loading = provider.load(track('a'));
    element.fire('canplay');
    await loading;
    element.fail(2);
    expect(events).toEqual([{ kind: 'error', message: 'A network error stopped the audio.' }]);
  });
});
