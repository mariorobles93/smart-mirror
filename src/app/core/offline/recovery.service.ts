import { DestroyRef, ErrorHandler, Injectable, inject } from '@angular/core';
import { timer, type Subscription } from 'rxjs';
import { SignalState } from '../state/signal-state';
import { BrowserRuntime } from './browser-runtime';

/** Throw (or report) this when the app is in a state only a reload can fix. */
export class FatalError extends Error {
  override readonly name = 'FatalError';
}

/** Tuning for self-recovery. All reload delays stay under the 30 s of F-02 AC2. */
export const RECOVERY = {
  /** Reload delay after an unrecoverable error. */
  reloadDelayMs: 5_000,
  /** Reload delay when the previous fatal reload was recent, so a broken build does not spin. */
  backoffDelayMs: 25_000,
  /** A fatal reload within this long of the previous one uses the back-off delay. */
  backoffWindowMs: 120_000,
  /** This many errors inside `stormWindowMs` count as unrecoverable. */
  stormCount: 5,
  stormWindowMs: 30_000,
  /** Local time of the nightly reload against slow memory leaks. */
  nightlyAt: { hour: 3, minute: 30 },
} as const;

/** Session-storage key holding the ISO time of the last fatal reload. */
export const LAST_FATAL_RELOAD_KEY = 'mirror.recovery.lastFatalReload';

/** Messages of failed lazy-chunk loads (Chromium, Firefox, Safari): only a reload brings them back. */
const CHUNK_LOAD_FAILURE =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|ChunkLoadError/i;

export type ReloadReason = 'fatal-error' | 'error-storm' | 'nightly';

interface RecoveryState {
  /** Why a reload is scheduled, or null if none is. */
  pendingReload: ReloadReason | null;
  /** ISO 8601 time the pending reload happens. */
  reloadAt: string | null;
}

/** Whether an error, by itself, can only be fixed by reloading the page. */
export function isUnrecoverable(error: unknown): boolean {
  if (error instanceof FatalError) return true;
  if (error instanceof Error) return CHUNK_LOAD_FAILURE.test(`${error.name}: ${error.message}`);
  return typeof error === 'string' && CHUNK_LOAD_FAILURE.test(error);
}

/** Milliseconds from `now` until the next local `hour:minute` (always in the future). */
export function msUntilNext(now: Date, hour: number, minute: number): number {
  const next = new Date(now);
  next.setHours(hour, minute, 0, 0);
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
  return next.getTime() - now.getTime();
}

/**
 * Keeps the kiosk page alive without a human: reloads after unrecoverable errors (F-02 AC2) and
 * once a night. Single errors are only logged; reloading on every error could loop forever.
 */
@Injectable({ providedIn: 'root' })
export class RecoveryService {
  readonly #runtime = inject(BrowserRuntime);
  readonly #store = new SignalState<RecoveryState>({ pendingReload: null, reloadAt: null });
  #errorTimes: number[] = [];
  #pending: Subscription | null = null;
  #nightly: Subscription | null = null;

  readonly pendingReload = this.#store.select((s) => s.pendingReload);
  readonly reloadAt = this.#store.select((s) => s.reloadAt);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /** Schedules the nightly reload. Safe to call more than once. */
  start(): void {
    if (this.#nightly) return;
    const { hour, minute } = RECOVERY.nightlyAt;
    this.#nightly = timer(msUntilNext(this.#runtime.now(), hour, minute)).subscribe(() =>
      this.#reloadNow('nightly'),
    );
  }

  stop(): void {
    this.#nightly?.unsubscribe();
    this.#nightly = null;
    this.#pending?.unsubscribe();
    this.#pending = null;
  }

  /** Called for every uncaught error. Schedules a reload when the error is unrecoverable. */
  report(error: unknown): void {
    if (this.#pending) return;
    const now = this.#runtime.now().getTime();
    this.#errorTimes = [...this.#errorTimes, now].filter((t) => now - t < RECOVERY.stormWindowMs);
    if (isUnrecoverable(error)) this.#scheduleReload('fatal-error');
    else if (this.#errorTimes.length >= RECOVERY.stormCount) this.#scheduleReload('error-storm');
  }

  #scheduleReload(reason: ReloadReason): void {
    const now = this.#runtime.now();
    const last = Date.parse(this.#runtime.readSession(LAST_FATAL_RELOAD_KEY) ?? '');
    const recent = Number.isFinite(last) && now.getTime() - last < RECOVERY.backoffWindowMs;
    const delay = recent ? RECOVERY.backoffDelayMs : RECOVERY.reloadDelayMs;
    this.#store.set({
      pendingReload: reason,
      reloadAt: new Date(now.getTime() + delay).toISOString(),
    });
    console.error(`[recovery] unrecoverable error (${reason}); reloading in ${delay / 1000} s`);
    this.#pending = timer(delay).subscribe(() => {
      this.#runtime.writeSession(LAST_FATAL_RELOAD_KEY, this.#runtime.now().toISOString());
      this.#reloadNow(reason);
    });
  }

  #reloadNow(reason: ReloadReason): void {
    this.#store.set({ pendingReload: reason, reloadAt: this.#runtime.now().toISOString() });
    this.#runtime.reload();
  }
}

/** The app's ErrorHandler: logs as Angular does, then lets RecoveryService decide on a reload. */
@Injectable()
export class RecoveringErrorHandler extends ErrorHandler {
  readonly #recovery = inject(RecoveryService);

  override handleError(error: unknown): void {
    super.handleError(error);
    this.#recovery.report(error);
  }
}
