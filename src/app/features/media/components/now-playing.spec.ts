import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { CommandRegistryService } from '../../../core/commands';
import { MediaPlayerService } from '../services/media-player.service';
import { MediaSessionPort } from '../services/media-session';
import { FakeMediaProvider, track } from '../services/testing';
import { NOW_PLAYING_IDLE_FADE_MS, NowPlaying, formatTime } from './now-playing';

const noMediaSession = { supported: false, setActionHandler: () => false };

async function setup() {
  vi.useFakeTimers();
  TestBed.configureTestingModule({
    providers: [{ provide: MediaSessionPort, useValue: noMediaSession }],
  });
  const fixture = TestBed.createComponent(NowPlaying);
  const player = TestBed.inject(MediaPlayerService);
  // Replaces the real audio provider the widget registered.
  const audio = new FakeMediaProvider('audio');
  player.registerProvider(audio);
  await render(fixture);
  return { fixture, player, audio, el: fixture.nativeElement as HTMLElement };
}

async function render(fixture: ComponentFixture<NowPlaying>, ms = 0) {
  await vi.advanceTimersByTimeAsync(ms);
  fixture.detectChanges();
  await fixture.whenStable();
}

const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);

describe('NowPlaying', () => {
  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('starts the media commands when it loads', async () => {
    await setup();
    expect(TestBed.inject(CommandRegistryService).has('media.pause')).toBe(true);
  });

  it('AC1: shows artwork, title, artist and progress, updating live', async () => {
    const { fixture, player, audio, el } = await setup();
    player.play(
      track('a', {
        title: 'Morning Show',
        artist: 'Radio One',
        artworkUrl: 'https://img.example.test/a.jpg',
        durationSec: 200,
      }),
    );
    await render(fixture);

    expect(q(el, 'artwork')?.getAttribute('src')).toBe('https://img.example.test/a.jpg');
    expect(q(el, 'title')?.textContent).toBe('Morning Show');
    expect(q(el, 'artist')?.textContent).toBe('Radio One');
    expect(q(el, 'progress-fill')?.style.width).toBe('0%');

    audio.emit({ kind: 'progress', seconds: 50, duration: 200 });
    await render(fixture);
    expect(q(el, 'progress-fill')?.style.width).toBe('25%');
    expect(q(el, 'time')?.textContent).toContain('0:50');
    expect(q(el, 'time')?.textContent).toContain('3:20');

    player.play(track('b', { title: 'Next Episode', artist: 'Pod' }));
    await render(fixture);
    expect(q(el, 'title')?.textContent).toBe('Next Episode');
  });

  it('AC2: fades out after 30 s paused', async () => {
    const { fixture, player, el } = await setup();
    player.play(track('a'));
    await render(fixture);
    expect(el.classList.contains('faded')).toBe(false);

    player.pause();
    await render(fixture, NOW_PLAYING_IDLE_FADE_MS - 1000);
    expect(el.classList.contains('faded')).toBe(false);

    await render(fixture, 1000);
    expect(el.classList.contains('faded')).toBe(true);
    expect(el.getAttribute('aria-hidden')).toBe('true');

    player.play();
    await render(fixture);
    expect(el.classList.contains('faded')).toBe(false);
  });

  it('does not fade while playing', async () => {
    const { fixture, player, el } = await setup();
    player.play(track('a'));
    await render(fixture, NOW_PLAYING_IDLE_FADE_MS * 2);
    expect(el.classList.contains('faded')).toBe(false);
  });

  it('comes back when the track changes mid-fade', async () => {
    const { fixture, player, el } = await setup();
    player.play(track('a'));
    await render(fixture);
    player.pause();
    await render(fixture, NOW_PLAYING_IDLE_FADE_MS);
    expect(el.classList.contains('faded')).toBe(true);

    player.play(track('b', { title: 'New one' }));
    await render(fixture);
    expect(el.classList.contains('faded')).toBe(false);
    expect(q(el, 'title')?.textContent).toBe('New one');
  });

  it('AC3: shows a placeholder icon when artwork is missing or fails to load', async () => {
    const { fixture, player, el } = await setup();
    player.play(track('a'));
    await render(fixture);
    expect(q(el, 'artwork')).toBeNull();
    expect(q(el, 'artwork-placeholder')).not.toBeNull();

    player.play(track('b', { artworkUrl: 'https://img.example.test/broken.jpg' }));
    await render(fixture);
    q(el, 'artwork')?.dispatchEvent(new Event('error'));
    await render(fixture);
    expect(q(el, 'artwork')).toBeNull();
    expect(q(el, 'artwork-placeholder')).not.toBeNull();
  });

  it('shows nothing and is hidden when no track is loaded', async () => {
    const { el } = await setup();
    expect(q(el, 'title')).toBeNull();
    expect(el.classList.contains('faded')).toBe(true);
  });

  it('keeps the full text of a long title for truncation', async () => {
    const { fixture, player, el } = await setup();
    const long = 'A very long podcast episode title '.repeat(6).trim();
    player.play(track('a', { title: long }));
    await render(fixture);
    expect(q(el, 'title')?.getAttribute('title')).toBe(long);
  });
});

describe('formatTime', () => {
  it('formats seconds as m:ss or h:mm:ss', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(65.9)).toBe('1:05');
    expect(formatTime(3725)).toBe('1:02:05');
    expect(formatTime(Number.NaN)).toBe('0:00');
  });
});
