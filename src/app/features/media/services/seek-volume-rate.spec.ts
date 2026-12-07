import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CommandRegistryService } from '../../../core/commands';
import {
  MediaControlsService,
  MediaKeyBindings,
  SEEK_STEP_SECONDS,
  SPOKEN_NO_RATE,
  SPOKEN_NO_VOLUME,
  SPOKEN_NOT_SEEKABLE,
} from './media-controls.service';
import { MediaPlayerService } from './media-player.service';
import { MediaSessionPort } from './media-session';
import { FakeMediaProvider, track } from './testing';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** An iframe-style player that cannot change its volume. */
class NoVolumeProvider extends FakeMediaProvider {
  readonly volumeControl = false;
  setVolumeCalls = 0;
  override setVolume(v: number): void {
    this.setVolumeCalls++;
    super.setVolume(v);
  }
}

function setup() {
  TestBed.configureTestingModule({
    providers: [
      { provide: MediaSessionPort, useValue: { supported: false, setActionHandler: () => false } },
    ],
  });
  const player = TestBed.inject(MediaPlayerService);
  const audio = new FakeMediaProvider('audio');
  player.registerProvider(audio);
  const controls = TestBed.inject(MediaControlsService);
  const registry = TestBed.inject(CommandRegistryService);
  return { player, audio, controls, registry };
}

const press = (key: string, init: KeyboardEventInit = {}) =>
  TestBed.inject(DOCUMENT).dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
  );

describe('seek, volume and speed (P-03)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('AC1: seeking a playing podcast to 30 s continues from 30 s and updates progress', async () => {
    const { player, audio, registry } = setup();
    player.play(track('pod', { type: 'podcast', durationSec: 1800 }));
    await settle();

    const result = await registry.dispatch('media.seek', { seconds: 30 });
    expect(result.ok).toBe(true);
    expect(audio.position).toBe(30);
    expect(player.progress()).toBe(30);
    expect(player.isPlaying()).toBe(true);

    audio.emit({ kind: 'progress', seconds: 31, duration: 1800 });
    expect(player.progress()).toBe(31);
  });

  it('AC2: a volume of 1.4 is clamped to 1.0', async () => {
    const { player, audio, registry } = setup();
    player.play(track('a'));
    await settle();
    player.setVolume(0.5);

    const result = await registry.dispatch('media.volume', { level: 1.4 });
    expect(result.ok).toBe(true);
    expect(player.volume()).toBe(1);
    expect(audio.volume).toBe(1);

    await registry.dispatch('media.volume', { level: -2 });
    expect(player.volume()).toBe(0);
  });

  it('AC3: seeking a live stream is ignored', async () => {
    const { player, audio, registry } = setup();
    player.play(track('radio', { type: 'music', durationSec: undefined }));
    await settle();
    expect(player.seekable()).toBe(false);

    const result = await registry.dispatch('media.seek', { seconds: 30 });
    expect(result).toEqual({ ok: false, message: 'not-seekable', spoken: SPOKEN_NOT_SEEKABLE });
    player.seek(30);
    expect(audio.calls.some((c) => c.startsWith('seek'))).toBe(false);
    expect(player.progress()).toBe(0);
  });

  it('seeking beyond the end stops at the end; before the start stops at 0', async () => {
    const { player, audio, registry } = setup();
    player.play(track('a', { durationSec: 100 }));
    await settle();
    await registry.dispatch('media.seek', { seconds: 500 });
    expect(audio.position).toBe(100);
    await registry.dispatch('media.seek', { delta: -1000 });
    expect(audio.position).toBe(0);
  });

  it('seeks relative to the current position and accepts voice slot strings', async () => {
    const { player, audio, registry } = setup();
    player.play(track('a', { durationSec: 600 }));
    await settle();
    audio.emit({ kind: 'progress', seconds: 100, duration: 600 });
    await registry.dispatch('media.seek', { delta: '-15' });
    expect(audio.position).toBe(85);
    await registry.dispatch('media.volume', { level: '0.25' });
    expect(player.volume()).toBe(0.25);
  });

  it('rejects seek or volume without an amount', async () => {
    const { registry } = setup();
    expect((await registry.dispatch('media.seek', {})).message).toBe('bad-args');
    expect((await registry.dispatch('media.volume', { level: 'loud' })).message).toBe('bad-args');
  });

  it('sets podcast speed within 0.5x to 3x', async () => {
    const { player, audio, controls } = setup();
    player.play(track('pod', { type: 'podcast' }));
    await settle();
    expect(controls.setRate(1.5).ok).toBe(true);
    expect(audio.rate).toBe(1.5);
    controls.setRate(5);
    expect(player.rate()).toBe(3);
    controls.setRate(0.1);
    expect(player.rate()).toBe(0.5);
  });

  it('does not change the speed of music, and music plays at normal speed', async () => {
    const { player, audio, controls } = setup();
    player.play(track('pod', { type: 'podcast' }));
    await settle();
    controls.setRate(2);
    expect(audio.rate).toBe(2);

    player.play(track('song', { type: 'music' }));
    await settle();
    expect(player.rateAdjustable()).toBe(false);
    expect(audio.rate).toBe(1);
    expect(controls.setRate(1.5)).toEqual({
      ok: false,
      message: 'not-supported',
      spoken: SPOKEN_NO_RATE,
    });
    expect(audio.rate).toBe(1);

    // Back on a podcast the chosen speed returns.
    player.play(track('pod2', { type: 'podcast' }));
    await settle();
    expect(audio.rate).toBe(2);
  });

  it('leaves providers without volume control alone', async () => {
    const { player, registry } = setup();
    const video = new NoVolumeProvider('youtube');
    player.registerProvider(video);
    player.play(track('vid', { type: 'video', provider: 'youtube' }));
    await settle();

    expect(player.volumeControl()).toBe(false);
    const result = await registry.dispatch('media.volume', { level: 0.2 });
    expect(result).toEqual({ ok: false, message: 'no-volume-control', spoken: SPOKEN_NO_VOLUME });
    expect(video.setVolumeCalls).toBe(0);
  });

  it('treats a provider whose setVolume throws as having no volume control', async () => {
    const { player, audio } = setup();
    audio.setVolume = () => {
      throw new Error('not allowed');
    };
    player.play(track('a'));
    await settle();
    expect(player.isPlaying()).toBe(true);
    expect(player.volumeControl()).toBe(false);
  });

  it('binds arrows to seek and volume (holding repeats) and < > to speed', async () => {
    const { player, audio } = setup();
    TestBed.inject(MediaKeyBindings);
    player.play(track('pod', { type: 'podcast', durationSec: 600 }));
    await settle();
    audio.emit({ kind: 'progress', seconds: 100, duration: 600 });
    player.setVolume(0.5);

    press('ArrowRight');
    await settle();
    expect(audio.position).toBe(100 + SEEK_STEP_SECONDS);
    press('ArrowLeft', { repeat: true });
    await settle();
    expect(audio.position).toBe(100);

    press('ArrowUp');
    await settle();
    expect(player.volume()).toBeCloseTo(0.6);
    press('ArrowDown');
    press('ArrowDown');
    await settle();
    expect(player.volume()).toBeCloseTo(0.4);

    press('>');
    await settle();
    expect(player.rate()).toBe(1.25);
    press('<', { repeat: true });
    await settle();
    expect(player.rate()).toBe(1.25);
  });
});
