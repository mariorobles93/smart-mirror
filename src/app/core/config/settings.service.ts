import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  Injectable,
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
  type EnvironmentProviders,
} from '@angular/core';
import type { ApiError, AppSettings } from '@contracts/models';
import type { SettingsApi } from '@contracts/services';
import { firstValueFrom } from 'rxjs';
import { SignalState } from '../state/signal-state';
import { LocalStore } from '../storage/local-store';
import { APP_ENVIRONMENT } from './app-environment';
import { mergeSettings, normalizeSettings, validateSettings } from './settings-schema';

/** Local cache key. The proxy's settings file is the source of truth; this copy covers offline starts. */
export const SETTINGS_STORAGE_KEY = 'mirror.settings';

interface CachedSettings {
  settings: unknown;
  /** False while the last local change has not reached the proxy yet. */
  synced: boolean;
}

interface SettingsState {
  settings: AppSettings;
  /** Why the last change was refused, for the owner. Null after a change is accepted. */
  error: string | null;
}

/**
 * Central settings (F-05). Widgets read `settings()` and so follow every accepted change at once,
 * without a reload. `update` rejects invalid changes, keeping the previous value and setting
 * `error`. Accepted changes are cached locally and sent to `/api/settings`; when two edits race,
 * the last write wins.
 */
@Injectable({ providedIn: 'root' })
export class SettingsService implements SettingsApi {
  readonly #http = inject(HttpClient);
  readonly #store = inject(LocalStore);
  readonly #url = `${inject(APP_ENVIRONMENT).apiBase}/settings`;
  readonly #state = new SignalState<SettingsState>({
    settings: normalizeSettings(this.#readCache()?.settings),
    error: null,
  });
  /** Bumped on every accepted change, so slower server replies never overwrite newer settings. */
  #revision = 0;

  readonly settings = this.#state.select((s) => s.settings);
  readonly error = this.#state.select((s) => s.error);

  update(patch: Partial<AppSettings>): void {
    const next = mergeSettings(this.settings(), patch);
    const errors = validateSettings(next);
    if (errors.length > 0) {
      this.#state.patch({ error: errors.join(' ') });
      return;
    }
    this.#revision++;
    this.#state.set({ settings: next, error: null });
    this.#writeCache(next, false);
    void this.#push(next, this.#revision);
  }

  /**
   * Brings the settings up to date with the proxy at start-up: re-sends a local change that never
   * reached it, otherwise adopts the proxy's copy. Offline, the cached settings stay in use.
   */
  async load(): Promise<void> {
    const cached = this.#readCache();
    const revision = this.#revision;
    if (cached && !cached.synced) {
      await this.#push(this.settings(), revision);
      return;
    }
    try {
      const remote = await firstValueFrom(this.#http.get<unknown>(this.#url));
      if (revision !== this.#revision) return;
      const settings = normalizeSettings(remote);
      this.#state.patch({ settings });
      this.#writeCache(settings, true);
    } catch {
      // Proxy unreachable: keep the cached (or default) settings.
    }
  }

  async #push(settings: AppSettings, revision: number): Promise<void> {
    try {
      await firstValueFrom(this.#http.put<unknown>(this.#url, settings));
      if (revision === this.#revision) this.#writeCache(settings, true);
    } catch (err) {
      const apiError = err instanceof HttpErrorResponse ? (err.error as ApiError | null) : null;
      if (err instanceof HttpErrorResponse && err.status === 400 && apiError?.message) {
        this.#state.patch({ error: apiError.message });
      }
      // Otherwise the proxy is unreachable: the change stays cached as unsynced and is re-sent.
    }
  }

  #readCache(): CachedSettings | null {
    const raw = this.#store.read(SETTINGS_STORAGE_KEY);
    if (raw === null) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null && 'settings' in parsed) {
        return { settings: parsed.settings, synced: 'synced' in parsed && parsed.synced === true };
      }
    } catch {
      // Corrupted cache: fall through to defaults.
    }
    return null;
  }

  #writeCache(settings: AppSettings, synced: boolean): void {
    const cache: CachedSettings = { settings, synced };
    this.#store.write(SETTINGS_STORAGE_KEY, JSON.stringify(cache));
  }
}

/** Loads settings from the proxy at start-up without holding up the first render. */
export function provideSettings(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideAppInitializer(() => {
      void inject(SettingsService).load();
    }),
  ]);
}
