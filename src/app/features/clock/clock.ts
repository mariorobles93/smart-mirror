import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import type { AppSettings } from '@contracts/models';
import { SettingsService } from '../../core/config/settings.service';
import { ClockSource, MIRROR_LOCALE } from './clock-source';

export type Greeting = 'Good morning' | 'Good afternoon' | 'Good evening';

/** Morning 05:00 to 11:59, afternoon 12:00 to 17:59, evening 18:00 to 04:59. */
export function greetingFor(date: Date): Greeting {
  const h = date.getHours();
  if (h >= 5 && h < 12) return 'Good morning';
  if (h >= 12 && h < 18) return 'Good afternoon';
  return 'Good evening';
}

export interface ClockText {
  time: string;
  /** AM/PM marker in the locale's words; empty for the 24-hour clock. */
  period: string;
}

export function formatTime(
  date: Date,
  format: AppSettings['clockFormat'],
  locale: string,
): ClockText {
  const parts = new Intl.DateTimeFormat(locale, {
    hour: format === '24h' ? '2-digit' : 'numeric',
    minute: '2-digit',
    hourCycle: format === '24h' ? 'h23' : 'h12',
  }).formatToParts(date);
  const period = parts.find((p) => p.type === 'dayPeriod')?.value ?? '';
  const time = parts
    .filter((p) => p.type !== 'dayPeriod')
    .map((p) => p.value)
    .join('')
    .trim();
  return { time, period };
}

export function formatDate(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

/**
 * Large clock, date and greeting (U-01). It re-reads the wall clock every second, on the second,
 * so NTP corrections, DST changes and midnight show up within a second; the text only changes
 * when the minute does.
 */
@Component({
  selector: 'app-clock',
  templateUrl: './clock.html',
  styleUrl: './clock.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Clock {
  readonly #source = inject(ClockSource);
  readonly #settings = inject(SettingsService).settings;
  readonly #locale = inject(MIRROR_LOCALE);
  readonly #now = signal(this.#source.now(), {
    // Same minute (and day): no change, no re-render.
    equal: (a, b) => Math.floor(a.getTime() / 60_000) === Math.floor(b.getTime() / 60_000),
  });

  protected readonly time = computed(() =>
    formatTime(this.#now(), this.#settings().clockFormat, this.#locale),
  );
  protected readonly date = computed(() => formatDate(this.#now(), this.#locale));
  protected readonly greeting = computed(() => greetingFor(this.#now()));
  protected readonly iso = computed(() => this.#now().toISOString());

  constructor() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const now = this.#source.now();
      this.#now.set(now);
      // Wake just after the next whole second.
      timer = setTimeout(tick, 1000 - now.getMilliseconds() + 5);
    };
    tick();
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }
}
