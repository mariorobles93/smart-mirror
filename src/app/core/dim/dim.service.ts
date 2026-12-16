import {
  DOCUMENT,
  DestroyRef,
  Injectable,
  InjectionToken,
  computed,
  inject,
  signal,
} from '@angular/core';
import type { AppSettings } from '@contracts/models';
import type { DimApi } from '@contracts/services';
import { SettingsService } from '../config/settings.service';

/** The wall clock (injectable so tests can set the time). */
export const DIM_NOW = new InjectionToken<() => Date>('DIM_NOW', {
  providedIn: 'root',
  factory: () => () => new Date(),
});

/**
 * IANA time zone for the night window. `undefined` (the default) uses the device's zone; set it
 * when the household's zone differs from the kiosk OS.
 */
export const DIM_TIME_ZONE = new InjectionToken<string | undefined>('DIM_TIME_ZONE', {
  providedIn: 'root',
  factory: () => undefined,
});

/** Random numbers in [0, 1) for the pixel shift. */
export const DIM_RANDOM = new InjectionToken<() => number>('DIM_RANDOM', {
  providedIn: 'root',
  factory: () => Math.random,
});

/** How often the pixel shift moves (ms). */
export const SHIFT_INTERVAL_MS = 5 * 60_000;
/** Largest shift in either direction (CSS px). */
export const MAX_SHIFT_PX = 10;
/** How often the night window is checked (ms). */
export const SCHEDULE_CHECK_MS = 15_000;
/** No input for this long (ms) dims the mirror to `IDLE_BRIGHTNESS`. */
export const IDLE_DIM_AFTER_MS = 15 * 60_000;
export const IDLE_BRIGHTNESS = 0.5;

const INPUT_EVENTS = ['keydown', 'pointerdown', 'pointermove', 'touchstart', 'wheel'] as const;

/** Minutes since local midnight for an `HH:MM` string, or null when malformed. */
export function parseMinutes(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** Whether `minute` (0..1439) falls in [start, end); a window with start > end crosses midnight. */
export function inWindow(minute: number, start: number, end: number): boolean {
  if (start === end) return false;
  return start < end ? minute >= start && minute < end : minute >= start || minute < end;
}

/** Minutes since midnight of `date` on the wall clock of `timeZone` (device zone if undefined). */
export function wallMinutes(date: Date, timeZone?: string): number {
  if (!timeZone) return date.getHours() * 60 + date.getMinutes();
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: 'hour' | 'minute') => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get('hour') * 60 + get('minute');
}

/** The amount of dimming (0 = full brightness) the night schedule asks for at `date`. */
export function scheduledDimming(date: Date, dim: AppSettings['dim'], timeZone?: string): number {
  const start = parseMinutes(dim.startTime);
  const end = parseMinutes(dim.endTime);
  if (start === null || end === null) return 0;
  if (!inWindow(wallMinutes(date, timeZone), start, end)) return 0;
  // `dim.level` is the night brightness; DimApi.level is how much to take away (decision 0017).
  return clamp01(1 - dim.level);
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

/**
 * Night dimming, idle dimming and the burn-in pixel shift for the whole mirror (F-03, CT-2
 * `DimApi`). The mirror shell applies `level` as `brightness(1 - level)` and `offset` as a
 * translate, both with a smooth transition.
 */
@Injectable({ providedIn: 'root' })
export class DimService implements DimApi {
  readonly #settings = inject(SettingsService).settings;
  readonly #now = inject(DIM_NOW);
  readonly #timeZone = inject(DIM_TIME_ZONE);
  readonly #random = inject(DIM_RANDOM);
  readonly #document = inject(DOCUMENT);

  readonly #clock = signal(this.#now());
  readonly #idle = signal(false);
  readonly #offset = signal({ x: 0, y: 0 });
  #idleTimer: ReturnType<typeof setTimeout> | undefined;

  /** Dimming from the night schedule alone. */
  readonly scheduled = computed(() =>
    scheduledDimming(this.#clock(), this.#settings().dim, this.#timeZone),
  );
  readonly level = computed(() =>
    Math.max(this.scheduled(), this.#idle() ? 1 - IDLE_BRIGHTNESS : 0),
  );
  readonly offset = this.#offset.asReadonly();

  constructor() {
    const schedule = setInterval(() => this.#clock.set(this.#now()), SCHEDULE_CHECK_MS);
    const shift = setInterval(() => this.#shift(), SHIFT_INTERVAL_MS);
    const onInput = () => this.wake();
    for (const type of INPUT_EVENTS) {
      this.#document.addEventListener(type, onInput, { passive: true });
    }
    this.wake();

    inject(DestroyRef).onDestroy(() => {
      clearInterval(schedule);
      clearInterval(shift);
      clearTimeout(this.#idleTimer);
      for (const type of INPUT_EVENTS) this.#document.removeEventListener(type, onInput);
    });
  }

  /** Someone is using the mirror: undo idle dimming and restart the idle timer. */
  wake(): void {
    this.#idle.set(false);
    clearTimeout(this.#idleTimer);
    this.#idleTimer = setTimeout(() => this.#idle.set(true), IDLE_DIM_AFTER_MS);
  }

  #shift(): void {
    const pick = () => Math.round((this.#random() * 2 - 1) * MAX_SHIFT_PX);
    const current = this.#offset();
    let next = { x: pick(), y: pick() };
    // Always move, so the same pixels are not lit for two intervals in a row.
    if (next.x === current.x && next.y === current.y) {
      next = { x: next.x === MAX_SHIFT_PX ? next.x - 1 : next.x + 1, y: next.y };
    }
    this.#offset.set(next);
  }
}
