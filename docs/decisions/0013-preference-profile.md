# 0013: Preference profile storage and validation

- Status: accepted
- Date: 2026-12-07
- Story: C-01

## Decision
**Same shape as settings (0006).** `ProfileService` (implements `ProfileApi`) starts synchronously from a `localStorage` copy (`mirror.profile`, via `LocalStore`), so the profile survives restarts even offline, and syncs with the proxy's `GET/PUT /api/profile` (`server/routes/profile/profile-route.mjs`, file `PROFILE_FILE`, default `data/profile.json`, git-ignored). Unsynced local changes are re-sent at start-up; the last write wins. The proxy file is the "backend DB later" placeholder; swapping it out does not touch the app. `provideProfile()` runs `load()` at start-up from `app.config.ts`, and the e2e mock server mounts the real route.

**One validator for both sides.** `src/app/features/profile/profile-schema.ts` (type-strippable, no runtime imports) holds `DEFAULT_PROFILE`, `validateProfile`, `normalizeProfile` and `mergeProfile`. Rejected changes keep the previous profile and set an extra `error` signal (outside the contract).

**Entry rules.** List entries are trimmed on update. An empty entry, or a duplicate compared case-insensitively ("Formula 1" = "formula 1"), is rejected with a message naming the list and the entry. Lists hold at most 500 entries of at most 200 characters (the route accepts bodies up to 2 MiB). Topic weights are numbers from -1 to 1 (for the recommender); speech rate 0.5 to 2; briefing time `HH:MM`; briefing days distinct integers 0 (Sunday) to 6.

**Defaults.** Empty lists and weights, so an empty profile behaves like V1; default voice, rate 1, auto briefing off at 07:00 on weekdays.

**Blocked sources.** `withoutBlockedSources(articles, profile)` drops articles whose `source` matches a blocked source case-insensitively. The news service (N-01) does not exist yet, so it must apply this filter to every list it shows.

## Consequences
- N-01 (and anything else that shows news) filters with `withoutBlockedSources(articles, profile())`.
- Any new `UserProfile` field needs a default and a check (the `Record<keyof UserProfile, Check>` type enforces the check).
- One profile only; multi-person households need a profile id in the contract later (additive).
