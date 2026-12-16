import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  Injectable,
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
  type EnvironmentProviders,
} from '@angular/core';
import type { ApiError, UserProfile } from '@contracts/models';
import type { ProfileApi } from '@contracts/services';
import { firstValueFrom } from 'rxjs';
import { APP_ENVIRONMENT } from '../../core/config/app-environment';
import { SignalState } from '../../core/state/signal-state';
import { LocalStore } from '../../core/storage/local-store';
import { mergeProfile, normalizeProfile, validateProfile } from './profile-schema';

/** Local copy of the profile. The app starts from it, so the profile survives restarts offline. */
export const PROFILE_STORAGE_KEY = 'mirror.profile';

interface CachedProfile {
  profile: unknown;
  /** False while the last local change has not reached the proxy yet. */
  synced: boolean;
}

interface ProfileState {
  profile: UserProfile;
  /** Why the last change was refused, for the owner. Null after a change is accepted. */
  error: string | null;
}

/**
 * The household's preference profile (C-01): topics, keywords, blocked sources, podcasts, YouTube
 * channels and speech settings. One profile in V2. `update` rejects an empty or duplicate entry
 * (and any other invalid value), keeping the previous profile and setting `error`. Accepted
 * changes are kept in `localStorage` and sent to `/api/profile`; the last write wins.
 */
@Injectable({ providedIn: 'root' })
export class ProfileService implements ProfileApi {
  readonly #http = inject(HttpClient);
  readonly #store = inject(LocalStore);
  readonly #url = `${inject(APP_ENVIRONMENT).apiBase}/profile`;
  readonly #state = new SignalState<ProfileState>({
    profile: normalizeProfile(this.#readCache()?.profile),
    error: null,
  });
  /** Bumped on every accepted change, so slower server replies never overwrite a newer profile. */
  #revision = 0;

  readonly profile = this.#state.select((s) => s.profile);
  readonly error = this.#state.select((s) => s.error);

  update(patch: Partial<UserProfile>): void {
    const next = mergeProfile(this.profile(), patch);
    const errors = validateProfile(next);
    if (errors.length > 0) {
      this.#state.patch({ error: errors.join(' ') });
      return;
    }
    this.#revision++;
    this.#state.set({ profile: next, error: null });
    this.#writeCache(next, false);
    void this.#push(next, this.#revision);
  }

  /**
   * Brings the profile up to date with the proxy at start-up: re-sends a local change that never
   * reached it, otherwise adopts the proxy's copy. Offline, the cached profile stays in use.
   */
  async load(): Promise<void> {
    const cached = this.#readCache();
    const revision = this.#revision;
    if (cached && !cached.synced) {
      await this.#push(this.profile(), revision);
      return;
    }
    try {
      const remote = await firstValueFrom(this.#http.get<unknown>(this.#url));
      if (revision !== this.#revision) return;
      const profile = normalizeProfile(remote);
      this.#state.patch({ profile });
      this.#writeCache(profile, true);
    } catch {
      // Proxy unreachable: keep the cached (or default) profile.
    }
  }

  async #push(profile: UserProfile, revision: number): Promise<void> {
    try {
      await firstValueFrom(this.#http.put<unknown>(this.#url, profile));
      if (revision === this.#revision) this.#writeCache(profile, true);
    } catch (err) {
      const apiError = err instanceof HttpErrorResponse ? (err.error as ApiError | null) : null;
      if (err instanceof HttpErrorResponse && err.status === 400 && apiError?.message) {
        this.#state.patch({ error: apiError.message });
      }
      // Otherwise the proxy is unreachable: the change stays cached as unsynced and is re-sent.
    }
  }

  #readCache(): CachedProfile | null {
    const raw = this.#store.read(PROFILE_STORAGE_KEY);
    if (raw === null) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null && 'profile' in parsed) {
        return { profile: parsed.profile, synced: 'synced' in parsed && parsed.synced === true };
      }
    } catch {
      // Corrupted cache: fall through to defaults.
    }
    return null;
  }

  #writeCache(profile: UserProfile, synced: boolean): void {
    const cache: CachedProfile = { profile, synced };
    this.#store.write(PROFILE_STORAGE_KEY, JSON.stringify(cache));
  }
}

/** Loads the profile from the proxy at start-up without holding up the first render. */
export function provideProfile(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideAppInitializer(() => {
      void inject(ProfileService).load();
    }),
  ]);
}
