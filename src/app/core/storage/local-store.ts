import { DOCUMENT, Injectable, inject } from '@angular/core';

/**
 * Persistent key-value storage (the browser's `localStorage`), behind an injectable so tests can
 * swap in `MemoryStore`. Missing or blocked storage reads as empty; writes say whether they stuck.
 */
@Injectable({ providedIn: 'root' })
export class LocalStore {
  readonly #window = inject(DOCUMENT).defaultView;

  read(key: string): string | null {
    try {
      return this.#window?.localStorage.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  /** Returns false when the value could not be stored (storage full, blocked or missing). */
  write(key: string, value: string): boolean {
    try {
      const storage = this.#window?.localStorage;
      if (!storage) return false;
      storage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  remove(key: string): void {
    try {
      this.#window?.localStorage.removeItem(key);
    } catch {
      // Nothing to clean up if storage is unavailable.
    }
  }
}

/** In-memory `LocalStore` for tests: `{ provide: LocalStore, useValue: new MemoryStore() }`. */
export class MemoryStore implements Pick<LocalStore, 'read' | 'write' | 'remove'> {
  readonly values = new Map<string, string>();

  read(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  write(key: string, value: string): boolean {
    this.values.set(key, value);
    return true;
  }

  remove(key: string): void {
    this.values.delete(key);
  }
}
