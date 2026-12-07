import { computed, signal, type Signal, type WritableSignal } from '@angular/core';

/**
 * The app's state pattern: one private writable signal per store, read-only signals out.
 *
 * - Expose `state` or `select(...)` results, never the writable signal.
 * - Change state only through `set` / `patch` / `update`, called from the owning service.
 * - Use RxJS only for streams and polling, then write results in here.
 */
export class SignalState<T extends object> {
  readonly #state: WritableSignal<T>;

  /** The whole state, read-only. */
  readonly state: Signal<T>;

  constructor(initial: T) {
    this.#state = signal(initial);
    this.state = this.#state.asReadonly();
  }

  /** A derived, read-only view of part of the state. */
  select<R>(selector: (state: T) => R): Signal<R> {
    return computed(() => selector(this.#state()));
  }

  set(next: T): void {
    this.#state.set(next);
  }

  /** Shallow-merge a partial change into the state. */
  patch(change: Partial<T>): void {
    this.#state.update((current) => ({ ...current, ...change }));
  }

  update(fn: (current: T) => T): void {
    this.#state.update(fn);
  }
}
