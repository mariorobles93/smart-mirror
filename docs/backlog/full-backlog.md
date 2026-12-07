# Smart Mirror: User Story Backlog (V1–V5)

Angular web application · OpenWeather API · Google News RSS · Two-way mirror display

## How to read this backlog

**Story format:** As a \[type of user\], I want \[capability\], So that \[value\]. Each story also lists Actor, Goal, Value, Scope, Acceptance Criteria (Given/When/Then), Edge Cases and an INVEST check.

| Item | Key |
| --- | --- |
| **MoSCoW** | **Must** = release fails without it · **Should** = important, but a workaround exists · **Could** = nice to have, cut first · **Won’t** = explicitly deferred (this release) |
| **Size** | Story points (Fibonacci). **S** = 1–3 · **M** = 5 · **L** = 8 · **XL** = 13 (must be split before sprint planning) |
| **INVEST** | ✔ = passes · ⚠ = concern, with a note on how to fix it. I = Independent, N = Negotiable, V = Valuable, E = Estimable, S = Small, T = Testable |
| **Actors** | **Mirror owner** (installs and configures) · **Household member** (glances at or talks to the mirror) · **Developer** (maintains the system) |

**ID prefixes:** F = Foundations, W = Weather, N = News, U = UI, C = Catered content (V2), P = Player (V3), H = Smart home (V4), V = Voice (V5), S = Technical spikes.

## Technical assumptions: Angular web application

The mirror is a single-page web application built with Angular and run full-screen in a browser on the mirror device. Stories describe behaviour; these assumptions shape how they are built.

- **Framework:** Angular (current LTS), standalone components, Signals for state, RxJS for polling and streams, TypeScript strict mode.
- **Structure:** feature folders (weather, news, media, smart-home, voice, profile) loaded lazily by route, shared core services, and a MirrorShell component that hosts the widgets.
- **Backend:** a small Node proxy (F-04) serves the built Angular app and the API. Secrets never ship in the browser bundle.
- **Delivery:** installable PWA with an Angular service worker for offline data (F-07), running in kiosk-mode Chromium. The companion page (C-02) is a second route served by the same backend.
- **Browser APIs:** Web Speech, HTML5 audio, WebSocket and browser storage are each wrapped in an injectable Angular service so they can be mocked and swapped.
- **Quality:** unit tests, end-to-end tests at 1080×1920 and CI on every commit (F-08). Acceptance criteria become automated tests where practical.
- **Definition of Done:** acceptance criteria pass, CI is green, no console errors, correct rendering at 1080×1920, and no secrets in the bundle.

## Contracts (write first, shared by all stories)

These contracts live in a shared `contracts/` package (TypeScript types plus an OpenAPI file) imported by both the Angular app and the proxy. Each story names the contracts it **provides** and **uses**, so an agent or developer loads only the relevant contract and module instead of reading the whole codebase.

### CT-1 · Shared models

```ts
// contracts/models.ts (all dates are ISO 8601 strings in transit)
export interface WeatherCondition { id: number; main: string; description: string; iconCode: string }
export interface CurrentWeather { temp: number; feelsLike: number; humidity: number; windSpeed: number; sunrise: string; sunset: string; condition: WeatherCondition }
export interface HourlyForecast { time: string; temp: number; precipChance: number; condition: WeatherCondition }
export interface DailyForecast { date: string; tempHigh: number; tempLow: number; precipChance: number; condition: WeatherCondition }
export interface WeatherAlert { event: string; severity: string; endsAt: string }
export interface WeatherData { location: { name: string; lat: number; lon: number }; timezone: string; current: CurrentWeather; hourly: HourlyForecast[]; daily: DailyForecast[]; alerts?: WeatherAlert[] }
export interface NewsArticle { id: string; title: string; source: string; publishedAt: string; link: string; summary?: string; topic?: string }
export interface AppSettings { units: 'metric' | 'imperial'; clockFormat: '12h' | '24h'; location: { name: string; lat: number; lon: number }; newsCountry: string; newsLanguage: string; newsCategories: string[]; refreshIntervals: { weatherMin: number; newsMin: number }; dim: { startTime: string; endTime: string; level: number }; home?: { visibleEntityIds: string[]; favouriteIds: string[]; rooms: Record<string, string> } }
export interface UserProfile { topics: string[]; keywords: string[]; blockedSources: string[]; topicWeights: Record<string, number>; podcastShows: string[]; youtubeChannels: string[]; ttsSettings: { voice: string; rate: number; autoBriefing: boolean; briefingTime: string; briefingDays: number[] } }
export interface PodcastShow { id: string; title: string; publisher: string; artworkUrl: string; feedUrl: string }
export interface PodcastEpisode { id: string; showId: string; showTitle: string; title: string; audioUrl: string; durationSec: number; publishedAt: string; artworkUrl: string; isNew?: boolean }
export interface VideoItem { id: string; title: string; channel: string; thumbnailUrl: string; durationSec: number }
export type MediaType = 'music' | 'podcast' | 'video';
export interface MediaTrack { id: string; type: MediaType; provider: 'audio' | 'youtube' | 'spotify'; title: string; artist?: string; artworkUrl?: string; uri: string; durationSec?: number }
export interface SmartDevice { entityId: string; name: string; room?: string; domain: 'light' | 'switch' | 'climate' | 'lock' | 'sensor' | 'camera'; state: string; attributes: Record<string, unknown>; available: boolean }
export interface Scene { id: string; name: string; icon: string }
export type IntentName = 'GET_WEATHER' | 'READ_NEWS' | 'MEDIA_CONTROL' | 'HOME_CONTROL' | 'UNKNOWN';
export interface VoiceIntent { name: IntentName; slots: Record<string, string>; confidence: number }
export interface ApiResult<T> { data: T; fetchedAt: string; stale: boolean }
export interface ApiError { code: 'UPSTREAM' | 'RATE_LIMIT' | 'BAD_REQUEST' | 'AUTH' | 'NOT_FOUND'; message: string }
```

### CT-2 · Angular service interfaces

```ts
// contracts/services.ts
import type { Signal } from '@angular/core';
import type { Observable } from 'rxjs';

export interface WeatherApi { weather: Signal<WeatherData | null>; loading: Signal<boolean>; error: Signal<ApiError | null>; stale: Signal<boolean>; lastUpdated: Signal<Date | null>; refresh(): void }
export interface IconMapper { getIcon(conditionId: number, isNight: boolean): string }
export interface NewsApi { articles: Signal<NewsArticle[]>; current: Signal<NewsArticle | null>; stale: Signal<boolean>; refresh(): void; next(): void; previous(): void }
export interface TtsApi { state: Signal<'idle' | 'speaking' | 'paused'>; currentArticleId: Signal<string | null>; speak(text: string): Promise<void>; readArticles(items: NewsArticle[]): void; pause(): void; resume(): void; skip(): void; stop(): void }
export interface SettingsApi { settings: Signal<AppSettings>; update(patch: Partial<AppSettings>): void }
export interface ProfileApi { profile: Signal<UserProfile>; update(patch: Partial<UserProfile>): void }
export interface RecommendationApi { score(a: NewsArticle, p: UserProfile): number; rank(list: NewsArticle[], p: UserProfile): NewsArticle[] }
export interface DimApi { level: Signal<number>; offset: Signal<{ x: number; y: number }> }

export type ProviderEvent =
  | { kind: 'progress'; seconds: number; duration: number }
  | { kind: 'state'; playing: boolean }
  | { kind: 'ended' }
  | { kind: 'error'; message: string };
export interface MediaProvider { readonly id: MediaTrack['provider']; load(track: MediaTrack): Promise<void>; play(): Promise<void>; pause(): void; seek(seconds: number): void; setVolume(v: number): void; setRate?(r: number): void; onEvent(cb: (e: ProviderEvent) => void): () => void }
export interface PlayerApi { current: Signal<MediaTrack | null>; queue: Signal<MediaTrack[]>; isPlaying: Signal<boolean>; progress: Signal<number>; volume: Signal<number>; registerProvider(p: MediaProvider): void; play(track?: MediaTrack): void; pause(): void; next(): void; previous(): void; seek(s: number): void; setVolume(v: number): void; setRate(r: number): void; enqueue(t: MediaTrack, opts?: { playNext?: boolean }): void; removeFromQueue(id: string): void; clearQueue(): void }
export interface DuckingApi { duck(reason: string): void; release(reason: string): void }

export interface SmartHomeApi { devices: Signal<SmartDevice[]>; scenes: Signal<Scene[]>; connected: Signal<boolean>; toggle(entityId: string): Promise<void>; setAttributes(entityId: string, attrs: Record<string, unknown>): Promise<void>; activateScene(id: string): Promise<void>; lock(entityId: string): Promise<void>; requestUnlock(entityId: string): Promise<{ confirmationId: string }>; confirmUnlock(confirmationId: string, pin: string): Promise<void> }

export interface WakeWordApi { onWake(cb: () => void): () => void; setSensitivity(v: number): void; pause(): void; resume(): void }
export interface SpeechToText { listen(opts?: { timeoutMs?: number }): Promise<string> }
export interface IntentParser { parse(text: string): VoiceIntent }
export interface VoiceApi { state: Signal<'idle' | 'listening' | 'processing' | 'speaking' | 'muted'>; transcript: Signal<string>; muted: Signal<boolean>; startListening(): void; stopListening(): void; setMuted(m: boolean): void }
export interface CommandRegistry { register(cmd: CommandName, handler: (args: Record<string, unknown>) => Promise<CommandResult>): void; dispatch(cmd: CommandName, args?: Record<string, unknown>): Promise<CommandResult> }
export interface RemoteChannelApi { connected: Signal<boolean>; messages$: Observable<RemoteMessage>; send(msg: RemoteMessage): void }
```

### CT-3 · Proxy HTTP API

All responses are JSON with ISO 8601 dates. Reads return `ApiResult<T>`; failures return `ApiError` with a matching HTTP status.

| Method | Path | Returns | Used by |
| --- | --- | --- | --- |
| GET | `/api/weather?lat&lon&units` | `ApiResult<WeatherData>` | W-01 to W-08, V-05 |
| GET | `/api/geocode?q` | `{ name, lat, lon, country }[]` | W-06 |
| GET | `/api/news?country&lang&category&q` | `ApiResult<NewsArticle[]>` | N-01 to N-04, C-03a |
| GET, PUT | `/api/settings` | `AppSettings` | F-05, C-02b |
| GET, PUT | `/api/profile` | `UserProfile` | C-01, C-02b, C-04 |
| POST | `/api/pair/request`, `/api/pair/verify` | PIN request, session token | C-02a |
| GET | `/api/podcasts/search?q` | `PodcastShow[]` | C-09a |
| GET | `/api/podcasts/{showId}/episodes` | `ApiResult<PodcastEpisode[]>` | C-09b |
| GET | `/api/videos?channels` | `ApiResult<VideoItem[]>` | C-08a |
| GET | `/api/spotify/login`, `/callback`, `/token`, `/playlists` | OAuth redirect, access token, `MediaTrack[]` groups | P-06a to P-06c |
| GET | `/api/home/entities` | `SmartDevice[]` | H-01, H-02 |
| POST | `/api/home/service` | `{ entityId, action, attrs }` result | H-03 to H-07 |
| WS | `/ws/home` | Home Assistant `state_changed` relay | H-06, H-09 |
| WS | `/ws/remote` | `RemoteMessage` (CT-4) | C-02c, P-09 |

### CT-4 · Command and remote protocol

The phone remote and voice control use the **same command names**, and both dispatch through `CommandRegistry`. Voice intents (V-03) map to these names; no feature handles voice or remote separately.

```ts
// contracts/remote.ts
export type CommandName =
  | 'news.read' | 'news.next' | 'news.previous' | 'news.stop' | 'news.feedback' | 'briefing.toggle' | 'weather.show'
  | 'media.play' | 'media.pause' | 'media.next' | 'media.previous' | 'media.seek' | 'media.volume' | 'media.enqueue'
  | 'queue.remove' | 'queue.clear'
  | 'home.toggle' | 'home.set' | 'home.scene' | 'home.lock' | 'home.unlock.request' | 'home.unlock.confirm'
  | 'voice.mute' | 'voice.unmute';
export interface CommandResult { ok: boolean; message?: string; spoken?: string }
export interface RemoteMessage { v: 1; id: string; type: 'command' | 'state' | 'event' | 'ack' | 'error'; name: string; args?: Record<string, unknown>; ts: string }
```

| State topic (mirror to phone) | Payload |
| --- | --- |
| `news.state` | current article id, reading state |
| `media.state` | `MediaTrack`, isPlaying, progress, queue |
| `home.state` | changed `SmartDevice` entries |
| `voice.state` | VoiceApi state, muted flag |
| `settings.changed` | updated `AppSettings` or `UserProfile` |

### CT-5 · Module map

- **Angular app (`src/app`):** `core/config`, `core/storage`, `core/dim`, `core/offline`, `core/remote`, `core/commands`, `features/weather`, `features/news`, `features/clock`, `features/profile`, `features/media`, `features/smart-home`, `features/voice`, `features/companion` (phone route), `layout/mirror-shell`, `shared` (pipes, styles, utils).
- **Proxy (`server/`):** `routes/*` (weather, geocode, news, settings, profile, pairing, podcasts, videos, spotify, home), `ws/` (home, remote), `cache`, `rss`.
- **Other:** `contracts/`, `tests/` and `e2e/`, `docs/decisions`, `spikes/`, `ops/kiosk`.

### CT-6 · Rules for changing contracts

- A contract changes first, in its own small commit, before any story code that depends on it.
- Within version 1, changes are additive only: new optional fields, new commands, new routes.
- Both the app and the proxy type-check against `contracts/`, and proxy responses are validated against the OpenAPI file in CI (F-08).
- A story that needs a contract change lists it under **Interfaces** as “changes”.

## Repository layout: one file per story

Each story lives in its own file, so a developer or agent loads roughly 500 tokens of story instead of the whole backlog.

```
repo/
  AGENTS.md                  project guide (next section)
  contracts/                 CT-1 to CT-6 as code: models.ts, services.ts, remote.ts, openapi.yaml
  docs/
    backlog/
      index.md               one row per story: ID, title, priority, size, wave, status
      deps.yaml              dependency graph (below)
      stories/
        F-01.md ... V-11.md  one file per story (77 files)
    decisions/               decision records from spikes S-01, S-02, S-03
  src/app/                   Angular app (module map in CT-5)
  server/                    Node proxy
  tests/  e2e/  ops/kiosk/  spikes/
```

Story file template:

```md
---
id: W-04
title: Weather icon mapping
release: V1
priority: Must          # Must | Should | Could | Won't
size: 3                 # story points
wave: 1                 # from deps.yaml
needs: [F-06]           # hard dependencies, copied from deps.yaml
status: todo            # todo | in-progress | done
contracts: [CT-1, CT-2]
modules: [features/weather/services, assets/icons]
---
As a [user], I want [capability], So that [value].

**Provides:** IconMapper (CT-2)
**Uses:** WeatherCondition (CT-1)

## Scope
...

## Acceptance criteria
1. Given ... When ... Then ...

## Edge cases
- ...
```

- **Loading rule:** work on a story means loading `AGENTS.md`, that story file, the contracts it names and the folders in its `modules`. Nothing else.
- **What stays here:** story files hold the story, scope, interfaces, criteria and edge cases. The INVEST evaluation and rationale stay in this document.
- **Status in one place:** `index.md` is generated from the front matter by a small script, so statuses are only edited in the story file.
- **Ready rule:** a story is ready when every ID in `needs` has status `done`.

## Project guide (AGENTS.md)

Keep this file under about 700 tokens. It is loaded with every story.

```md
# Smart Mirror: project guide

## What this is
Angular single-page web app (run full-screen in kiosk Chromium) plus a small Node proxy. Weather, news, media, smart home, voice. Backlog: docs/backlog/.

## How to pick work
1. Open docs/backlog/index.md. Take the lowest-wave story with status todo whose `needs` are all done (see deps.yaml).
2. Load only: this file, the story file, the contracts it names, the folders listed in its `modules`.
3. Set status to in-progress. When finished, set it to done.

## Commands
npm ci | npm start (app :4200, proxy :3000) | npm test | npm run e2e | npm run lint | npm run build | npm run contracts:check

## Conventions
- Angular standalone components, Signals for state, RxJS only for streams and polling, strict TypeScript, no `any`.
- Features are lazy-loaded by route under src/app/features/<name>. Shared code goes in shared/.
- Every browser API (speech, audio, WebSocket, storage) sits behind an injectable service from contracts/services.ts so tests can mock it.
- Dates are ISO 8601 strings over the wire.
- UI: pure #000 background, light text, no filled panels, relative units. Check at 1080x1920.
- Secrets live only in server environment variables, never in src/ or the bundle.
- Contracts change first, in their own commit, and only additively (CT-6).

## Definition of done
Acceptance criteria pass as automated tests, CI is green, no console errors, renders at 1080x1920, no secrets in the bundle, contracts unchanged unless the story says it changes them, story status updated.

## Do not
Read the whole backlog. Refactor outside the story's modules. Add a dependency without a note in docs/decisions.
```

## Dependency graph

Only hard dependencies are listed: a story cannot start until every one is done. A wave is the earliest build step once those are met; release order still sets priority. The graph has no cycles and the longest chains are seven stories (C-10 and V-07).

| Gate story | Unlocks | Why it gates |
| --- | --- | --- |
| F-06 Scaffold and contracts | Every story except F-01 and the spikes | The project and `contracts/` must exist |
| F-04 Proxy | W-06, W-07, N-01, C-02a, H-01 | All server routes |
| V-04 Command registry (pulled forward to V2) | C-02c, C-05, P-02, H-03, V-03b, V-03c, V-05 to V-07 | One dispatch point for phone remote and voice |
| C-02a Pairing | C-02b, C-02c, P-06a, H-05 | Authenticated phone session |
| C-02c Remote channel | C-04, C-08b, P-06c, P-09, H-03 | The only input before voice exists |
| P-01a Player core | P-01b, P-02 to P-09, C-10 | Common provider interface |
| H-01 Home Assistant link | H-02 to H-10 | All device stories |
| V-03a Intent parser | V-03b, V-03c, V-05, V-07, V-10, V-11 | Testable with text, no microphone |
| Spikes S-01, S-02, S-03 | S-01: P-06a, P-06b, V-01a. S-02: C-05, V-01a, V-02. S-03: F-04, N-01, W-08, C-08a | Decisions before estimates |

| Wave | Stories ready once earlier waves are done |
| --- | --- |
| 0 | S-01, S-02, S-03, F-01, F-06 |
| 1 | F-02, F-04, F-05, F-08, U-02, W-04, V-04, V-03a, V-02, V-01a, P-01a |
| 2 | F-03, U-01, W-05, W-06, W-07, N-01, C-01, C-02a, H-01, P-02, P-03, P-04, P-05, P-08, V-01b, V-03b, V-03c, V-08, V-09, V-11 |
| 3 | W-01, W-02, W-03, W-08, N-03, N-04, C-02b, C-02c, C-03a, C-08a, P-06a, H-02, H-06 |
| 4 | F-07, N-02, C-03b, C-05, C-08b, C-09a, P-06b, P-09, H-03, H-04, H-07, H-08, H-09, H-10 |
| 5 | C-04, C-06, C-07, C-09b, C-11, P-01b, P-06c, P-07, H-05, V-05, V-06, V-10 |
| 6 | C-10, V-07 |

Machine-readable graph (`docs/backlog/deps.yaml`):

```yaml
# needs = hard dependencies. soft = nicer if done first, not blocking.
S-01: { wave: 0, needs: [] }
S-02: { wave: 0, needs: [] }
S-03: { wave: 0, needs: [] }
F-01: { wave: 0, needs: [] }
F-02: { wave: 1, needs: [F-06] }
F-03: { wave: 2, needs: [F-05, U-02] }
F-04: { wave: 1, needs: [F-06, S-03] }
F-05: { wave: 1, needs: [F-06] }
F-06: { wave: 0, needs: [] }
F-07: { wave: 4, needs: [F-06, W-07, N-04] }
F-08: { wave: 1, needs: [F-06] }
U-01: { wave: 2, needs: [F-05, U-02] }
U-02: { wave: 1, needs: [F-06, F-01] }
W-01: { wave: 3, needs: [W-07, W-04, U-02] }
W-02: { wave: 3, needs: [W-07, W-04, U-02] }
W-03: { wave: 3, needs: [W-07, W-04, U-02] }
W-04: { wave: 1, needs: [F-06] }
W-05: { wave: 2, needs: [F-05] }
W-06: { wave: 2, needs: [F-04, F-05] }
W-07: { wave: 2, needs: [F-04, F-05] }
W-08: { wave: 3, needs: [W-07, S-03] }
N-01: { wave: 2, needs: [F-04, S-03] }
N-02: { wave: 4, needs: [N-04, U-02] }
N-03: { wave: 3, needs: [N-01, F-05] }
N-04: { wave: 3, needs: [N-01, F-05] }
C-01: { wave: 2, needs: [F-05] }
C-02a: { wave: 2, needs: [F-04] }
C-02b: { wave: 3, needs: [C-02a, C-01] }
C-02c: { wave: 3, needs: [C-02a, V-04] }
C-03a: { wave: 3, needs: [C-01, N-01] }
C-03b: { wave: 4, needs: [C-03a] }
C-04: { wave: 5, needs: [C-02c, C-03b] }
C-05: { wave: 4, needs: [N-04, V-04, S-02] }
C-06: { wave: 5, needs: [C-05, W-07, C-01], soft: [P-07] }
C-07: { wave: 5, needs: [C-05, C-01] }
C-08a: { wave: 3, needs: [C-01, S-03] }
C-08b: { wave: 4, needs: [C-08a, C-02c] }
C-09a: { wave: 4, needs: [C-01, C-02b] }
C-09b: { wave: 5, needs: [C-09a] }
C-10: { wave: 6, needs: [C-09b, P-01a] }
C-11: { wave: 5, needs: [C-05] }            # deferred
P-01a: { wave: 1, needs: [F-06] }
P-01b: { wave: 5, needs: [P-01a, C-08b] }
P-02: { wave: 2, needs: [P-01a, V-04] }
P-03: { wave: 2, needs: [P-01a] }
P-04: { wave: 2, needs: [P-01a] }
P-05: { wave: 2, needs: [P-01a, U-02] }
P-06a: { wave: 3, needs: [C-02a, S-01] }
P-06b: { wave: 4, needs: [P-01a, P-06a, S-01] }
P-06c: { wave: 5, needs: [P-06b, C-02c] }
P-07: { wave: 5, needs: [C-05, P-01a] }
P-08: { wave: 2, needs: [P-01a] }
P-09: { wave: 4, needs: [C-02c, P-01a] }
H-01: { wave: 2, needs: [F-04] }
H-02: { wave: 3, needs: [H-01, U-02] }
H-03: { wave: 4, needs: [H-02, V-04, C-02c] }
H-04: { wave: 4, needs: [H-02] }
H-05: { wave: 5, needs: [H-03, C-02a] }
H-06: { wave: 3, needs: [H-01] }
H-07: { wave: 4, needs: [H-02] }
H-08: { wave: 4, needs: [H-02, C-02b] }
H-09: { wave: 4, needs: [H-06, U-02] }
H-10: { wave: 4, needs: [H-02] }            # deferred
V-01a: { wave: 1, needs: [F-06, S-01, S-02] }
V-01b: { wave: 2, needs: [V-01a] }
V-02: { wave: 1, needs: [S-02], soft: [V-01a] }
V-03a: { wave: 1, needs: [F-06] }
V-03b: { wave: 2, needs: [V-03a, V-04] }
V-03c: { wave: 2, needs: [V-03a, V-04] }
V-04: { wave: 1, needs: [F-06] }
V-05: { wave: 5, needs: [V-03a, V-04, W-07, C-05] }
V-06: { wave: 5, needs: [V-03b, V-04, C-05, P-02] }
V-07: { wave: 6, needs: [V-03c, H-03, H-05] }
V-08: { wave: 2, needs: [V-02], soft: [V-01a] }
V-09: { wave: 2, needs: [V-01a] }
V-10: { wave: 5, needs: [V-02, V-03a, C-05] }
V-11: { wave: 2, needs: [V-03a] }           # deferred
```

**Findings from the graph**

- **Forward reference fixed:** the command registry (V-04) sat in V5, but C-02c and C-05 need it in V2. It is now a V2 story.
- **Schedule with V3:** C-10 (V2, Could) needs the player core P-01a, so build it after P-01a.
- **Soft dependency:** C-06 ducks music through P-07, but the briefing works without it until V3.

---

## Foundations (build alongside V1)

### F-01 · Mirror-optimised display

**Priority:** Must · **Size:** S (3) · **Release:** V1

As a mirror owner, I want the interface to show only light text on a pure black background in portrait layout, So that content reflects clearly through the two-way glass with no glowing panels.

**Actor:** Mirror owner · **Goal:** A legible, mirror-friendly UI · **Value:** Looks like a real smart mirror, not a monitor behind glass

**Scope:** #000 background, white/light-gray text, no filled cards, portrait 1080×1920 baseline, minimum font sizes, theme tokens.

**Interfaces:** provides theme tokens (CSS variables); uses none · **Modules:** `shared/styles`, `layout/mirror-shell`

**Acceptance criteria**

1. **Given** the app loads, **When** any screen renders, **Then** the background is #000 and no widget has a filled background.
2. **Given** a 1080×1920 display, **When** all V1 widgets render, **Then** nothing overflows or scrolls.
3. **Given** any text element, **When** measured, **Then** its contrast against black is at least 7:1.

**Edge cases:** Other resolutions (landscape, 4K) scale via relative units · bright images (V2 thumbnails) must be dimmed or outlined so they don’t wash out the glass · browser scrollbars hidden.

**INVEST:** I ✔ N ✔ (exact resolution negotiable) V ✔ E ✔ S ✔ T ✔

### F-02 · Kiosk start-up and self-recovery

**Priority:** Must · **Size:** M (5) · **Release:** V1

As a mirror owner, I want the mirror to launch the app automatically in fullscreen on power-on and recover from crashes, So that it behaves like an appliance I never have to touch.

**Actor:** Mirror owner · **Goal:** Zero-touch operation · **Value:** Reliability and a polished experience

**Scope:** Kiosk-mode Chromium auto-start, hidden cursor, auto-reload on fatal error, startup with no network.

**Interfaces:** provides the kiosk start script and crash-reload hook; uses none · **Modules:** `ops/kiosk`, `core/offline`

**Acceptance criteria**

1. **Given** the device is powered on, **When** the OS finishes booting, **Then** the app is fullscreen with no cursor within 60 seconds.
2. **Given** the app throws an unrecoverable error, **When** the error is detected, **Then** the page reloads within 30 seconds.
3. **Given** there is no network at boot, **When** the app starts, **Then** it shows an offline indicator and retries every 60 seconds.

**Edge cases:** Wi-Fi connects late · browser “restore session” prompt after power loss · memory leak after days of uptime (scheduled nightly reload).

**INVEST:** I ✔ N ✔ V ✔ E ✔ (hardware decided by spike S-01) S ✔ T ✔

### F-03 · Burn-in prevention and night dimming

**Priority:** Should · **Size:** M (5) · **Release:** V1

As a mirror owner, I want widgets to drift slowly and the screen to dim at night, So that the display isn’t damaged by static content and doesn’t light up the bedroom.

**Actor:** Mirror owner · **Goal:** Protect the screen and avoid night glare · **Value:** Longer screen life, comfortable use

**Scope:** Periodic pixel shift, configurable dim schedule, dim level, idle dimming.

**Interfaces:** provides `DimApi` (CT-2); uses `SettingsApi`, `AppSettings.dim` (CT-1) · **Modules:** `core/dim`, `layout/mirror-shell`

**Acceptance criteria**

1. **Given** the app is running, **When** the shift interval (default 5 min) elapses, **Then** widgets move by up to ±10 px with a smooth animation.
2. **Given** a night window of 22:00–06:00 is configured, **When** the clock enters the window, **Then** brightness drops to the configured level.
3. **Given** the window ends, **When** the clock leaves it, **Then** full brightness is restored.

**Edge cases:** Window crosses midnight · DST change during the window · timezone differs from device · shift must never push content off-screen.

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### F-04 · Backend proxy for third-party APIs

**Priority:** Must · **Size:** M (5) · **Release:** V1

As a developer, I want a small backend proxy for weather and news requests, So that API keys stay secret and CORS-blocked RSS feeds can be fetched.

**Actor:** Developer · **Goal:** Secure, reliable data access · **Value:** No exposed keys, fewer upstream calls, a single place to cache and normalise

**Scope:** /weather and /news endpoints, response normalisation to app models, TTL cache, structured errors, env-based secrets.

**Interfaces:** provides `/api/weather`, `/api/news` and the `ApiResult`/`ApiError` envelopes (CT-1, CT-3); uses OpenWeather and Google News RSS · **Modules:** `server/routes`, `server/cache`, `server/rss`

**Acceptance criteria**

1. **Given** the client calls /weather, **When** the proxy calls OpenWeather, **Then** it returns normalised JSON and no API key appears in any client-visible code or response.
2. **Given** the same request arrives within the cache TTL, **When** it is handled, **Then** it is served from cache with no upstream call.
3. **Given** the upstream returns 429 or 5xx, **When** a cached copy exists, **Then** the proxy returns it with a stale flag; otherwise a structured error.

**Edge cases:** Upstream schema change · malformed RSS XML · proxy down (client keeps showing last data) · burst of calls hitting free-tier limits.

**INVEST:** I ✔ N ✔ (Node/Nest/serverless all acceptable) V ✔ E ✔ S ✔ T ✔

### F-05 · Central settings

**Priority:** Must · **Size:** M (5) · **Release:** V1

As a mirror owner, I want to set location, units, clock format, language, news country and refresh intervals in one place, So that the mirror fits my preferences without code changes.

**Actor:** Mirror owner · **Goal:** Configure the mirror · **Value:** Personalisation without redeploying

**Scope:** AppSettings model, typed config with defaults, persistence, validation. V1 may use a config file; a UI arrives via the V2 companion page.

**Interfaces:** provides `SettingsApi` (CT-2) and `/api/settings` (CT-3); uses `AppSettings` (CT-1) · **Modules:** `core/config`, `core/storage`, `server/routes/settings`

**Acceptance criteria**

1. **Given** settings exist, **When** I change units to imperial and save, **Then** all widgets update without a page reload.
2. **Given** I enter an invalid value (e.g. refresh interval 0), **When** I save, **Then** it is rejected and the previous value kept with an error message.
3. **Given** the app restarts, **When** it loads, **Then** saved settings are restored.

**Edge cases:** Corrupted settings file falls back to defaults · new keys after an upgrade get default values · two edits at once (last write wins, noted).

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### F-06 · Angular application scaffold and architecture

**Priority:** Must · **Size:** M (5) · **Release:** V1

As a developer, I want an Angular project with strict settings, feature-based folders and lazy-loaded routes, So that every later feature can be added without reworking the structure.

**Actor:** Developer · **Goal:** A solid base for the web app · **Value:** Faster, consistent delivery of all later stories

**Scope:** Angular CLI workspace, standalone components, strict TypeScript, a Signals-based state pattern, routes for /mirror and /companion, core/shared/feature folders, environment config, linting and formatting, MirrorShell skeleton.

**Interfaces:** provides the project skeleton, route table (/mirror, /companion) and the shared `contracts/` package; uses none · **Modules:** workspace root, `app.routes`, `contracts/`, `layout/mirror-shell`

**Acceptance criteria**

1. **Given** a fresh clone, **When** I install and start the app, **Then** it builds and shows the empty mirror shell without errors.
2. **Given** a new feature route is added, **When** the app loads, **Then** the feature is fetched lazily and the initial bundle stays within the configured budget.
3. **Given** a production build, **When** the output is inspected, **Then** no API keys or secrets appear in the bundle.

**Edge cases:** Angular upgrades (pin the LTS version and plan upgrades) · third-party libraries without standalone support · bundle budget breaches fail the build.

**INVEST:** I ✔ N ✔ V ⚠ (enabler; ship with U-02 and W-01 so a working screen appears) E ✔ S ✔ T ✔

### F-07 · Progressive web app and offline caching

**Priority:** Should · **Size:** M (5) · **Release:** V1

As a mirror owner, I want the app to load and show the last known data even when the network is down at start-up, So that the mirror stays useful through Wi-Fi outages.

**Actor:** Mirror owner · **Goal:** Resilient start-up · **Value:** A mirror that is never blank

**Scope:** Angular service worker, app-shell caching, per-endpoint data caching (stale-while-revalidate for weather and news), web manifest, controlled update flow.

**Interfaces:** provides the service worker config and an offline status signal; uses `ApiResult.stale` (CT-1) · **Modules:** `core/offline`, `ngsw-config.json`

**Acceptance criteria**

1. **Given** the app was loaded once online, **When** the device boots with no network, **Then** the shell loads and the last cached weather and news show with a stale marker.
2. **Given** a new app version is deployed, **When** the service worker detects it, **Then** the mirror updates and reloads during the night dim window (F-03), not during the day.
3. **Given** cache storage is cleared, **When** the device is offline, **Then** an offline message shows and retries every 60 seconds.

**Edge cases:** Stale API responses cached too long (set max-age per endpoint) · storage quota · a stuck old version (force an update after 24 hours) · audio and video streams are not cached.

**INVEST:** I ⚠ (builds on F-06 and the caching in W-07 and N-04) N ✔ V ✔ E ✔ S ✔ T ✔

### F-08 · Automated testing and CI pipeline

**Priority:** Must · **Size:** M (5) · **Release:** V1

As a developer, I want unit and end-to-end tests to run automatically on every commit, So that acceptance criteria stay true as the app grows.

**Actor:** Developer · **Goal:** Safe, repeatable releases · **Value:** Fewer regressions across V1–V5

**Scope:** Unit test runner with mocked services, end-to-end tests at 1080×1920 (Playwright or Cypress), mock servers and fixtures for weather and news, CI pipeline (lint, test, build) and coverage report.

**Interfaces:** provides the test harness, mock API server, fixtures and CI config; uses CT-1 models and CT-3 routes (OpenAPI validation) · **Modules:** `tests/`, `e2e/`, CI config

**Acceptance criteria**

1. **Given** a pull request, **When** CI runs, **Then** lint, unit tests, end-to-end tests and the production build pass, or the merge is blocked.
2. **Given** the OpenWeather and RSS APIs are mocked, **When** end-to-end tests run, **Then** they pass offline and use no API quota.
3. **Given** a story’s acceptance criteria, **When** the story is reviewed, **Then** each criterion has an automated test or a documented manual test.

**Edge cases:** Flaky timers (use a fake clock) · time zone and DST test cases · font rendering differences between CI machines.

**INVEST:** I ✔ N ✔ V ⚠ (enabler that protects every later story) E ✔ S ✔ T ✔

---

## Technical spikes (time-boxed, run first)

Each spike ends in a written decision record that removes an estimation risk flagged in the stories named.

### S-01 · Kiosk hardware and DRM spike

**Priority:** Must · **Size:** S (3) · **Release:** Before V1 (decision needed by V3)

As a developer, I want to test candidate kiosk hardware for stability, Chromium kiosk mode and Widevine playback, So that the hardware and Spotify approach are decided before we build on them.

**Actor:** Developer · **Goal:** Pick hardware and a Spotify playback approach · **Value:** Avoids late rework in F-02, P-06b and V-01a

**Scope:** 2-day time-box. Compare a Raspberry Pi and a mini PC for kiosk boot, 24-hour memory and CPU, thermal behaviour in an enclosed frame, Widevine with the Spotify Web Playback SDK, and YouTube IFrame playback.

**Interfaces:** provides a decision record (hardware, Spotify approach); uses `MediaProvider` (CT-2) as the test target · **Modules:** `docs/decisions`, `spikes/`

**Acceptance criteria**

1. **Given** each candidate device, **When** a test page runs for 24 hours, **Then** CPU, memory, temperature and crashes are recorded.
2. **Given** the Spotify Web Playback SDK, **When** tested on each device, **Then** pass or fail is recorded, with a fallback (control a Spotify Connect device) if DRM fails.
3. **Given** the spike ends, **When** results are reviewed, **Then** a decision record names the hardware and Spotify approach and the affected estimates (F-02, P-06b) are updated.

**Edge cases:** Widevine missing on ARM · thermal throttling behind the glass · display output limits (1080p vs 4K) · microphone and speaker hardware for V5.

**INVEST:** I ✔ N ✔ V ✔ E ✔ (time-boxed) S ✔ T ✔ (decision record)

### S-02 · Speech engine spike

**Priority:** Must · **Size:** S (3) · **Release:** Before V2 (decision needed by V5)

As a developer, I want to confirm which text-to-speech voices and speech-recognition engine work on the kiosk browser, So that the voice stack is chosen before we build C-05 and V-02.

**Actor:** Developer · **Goal:** Choose a working TTS and STT stack · **Value:** Prevents discovering late that kiosk Chromium lacks speech services

**Scope:** Check speechSynthesis voices and long-utterance behaviour, test SpeechRecognition in kiosk Chromium, benchmark Vosk and Whisper locally on the chosen hardware (latency and accuracy).

**Interfaces:** provides a decision record (TTS voices, STT engine); uses `TtsApi` and `SpeechToText` (CT-2) · **Modules:** `docs/decisions`, `spikes/`

**Acceptance criteria**

1. **Given** the kiosk device, **When** speechSynthesis lists voices, **Then** at least one voice exists for the configured language, or an alternative is recorded.
2. **Given** SpeechRecognition in kiosk Chromium, **When** tested with 20 commands, **Then** it either works or a local engine is benchmarked at under 2 seconds for a 5-second command.
3. **Given** results, **When** reviewed, **Then** a decision record picks the TTS voice source and the STT engine.

**Edge cases:** Chromium builds without Google speech services · offline operation · echo from the mirror’s own speaker · privacy disclosure for cloud STT.

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### S-03 · Data source feasibility spike

**Priority:** Must · **Size:** S (3) · **Release:** Before V1

As a developer, I want to verify the Google News RSS, OpenWeather plan and YouTube quota assumptions, So that the data sources we depend on hold up in real use.

**Actor:** Developer · **Goal:** Validate data sources · **Value:** Stable V1 and V2 foundations

**Scope:** Poll Google News RSS for the target locale from the proxy for 7 days; compare OpenWeather free 5-day/3-hour vs One Call 3.0; calculate YouTube quota for planned refresh rates (uploads playlists vs search); review terms of use.

**Interfaces:** provides a decision record (data sources, quota budget); uses `/api/weather` and `/api/news` (CT-3) · **Modules:** `docs/decisions`, `spikes/`, `server/routes`

**Acceptance criteria**

1. **Given** 7 days of polling every 15 minutes, **When** results are analysed, **Then** RSS success rate, redirects and format changes are recorded.
2. **Given** both OpenWeather options, **When** compared, **Then** a decision is recorded for daily high/low (W-03) and alerts (W-08), with a call cap set on any paid plan.
3. **Given** the planned refresh rates, **When** quota is calculated, **Then** YouTube usage stays below 50% of the 10,000 daily units.

**Edge cases:** Consent redirects or blocking of server IPs · terms of use limits on RSS reuse · One Call billing needing a card on file.

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

---

## V1: Weather + News

### W-01 · Current conditions

**Priority:** Must · **Size:** S (3) · **Release:** V1

As a household member, I want to see the current temperature, feels-like, icon, description, humidity, wind and sunrise/sunset, So that I can decide what to wear before leaving.

**Actor:** Household member · **Goal:** Glance at current weather · **Value:** Fast dressing and planning decisions

**Scope:** CurrentWeather widget with the fields above. Excludes forecasts.

**Interfaces:** provides `<app-current-weather>`; uses `WeatherApi`, `IconMapper` (CT-2), `CurrentWeather` (CT-1) · **Modules:** `features/weather/components`

**Acceptance criteria**

1. **Given** weather data is loaded, **When** the mirror renders, **Then** all listed fields display in the configured units.
2. **Given** the units setting changes, **When** the widget re-renders, **Then** values are converted correctly (e.g. 20 °C shows as 68 °F).
3. **Given** data has not loaded yet, **When** the page first renders, **Then** a subtle placeholder shows, not zeros or “undefined”.

**Edge cases:** Missing optional fields (no wind gust) · polar day/night with no sunrise or sunset · extreme or negative temperatures fit the layout · rounding (−0.4 shows as 0, not −0).

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### W-02 · 3-hour-by-3-hour forecast

**Priority:** Must · **Size:** M (5) · **Release:** V1

As a household member, I want to see the next 24 hours in 3-hour steps with icon, temperature and rain chance, So that I can plan my day around the weather.

**Actor:** Household member · **Goal:** See how the day will unfold · **Value:** Plan outings, commute and clothing

**Scope:** HourlyForecast list of 8 slots (time, icon, temp, precipitation %). Uses OpenWeather 3-hour data directly.

**Interfaces:** provides `<app-hourly-forecast>`; uses `WeatherApi`, `IconMapper`, `HourlyForecast` · **Modules:** `features/weather/components`

**Acceptance criteria**

1. **Given** forecast data, **When** rendered, **Then** 8 slots show at 3-hour intervals, each with time, icon, temperature and precipitation %.
2. **Given** the 12h/24h setting, **When** labels render, **Then** times follow that format in the location’s timezone.
3. **Given** the first slot has passed, **When** the next refresh occurs, **Then** the list rolls forward so it always starts at the next upcoming slot.

**Edge cases:** DST transition days (23 or 25 hours) · API returns fewer than 8 slots · location timezone differs from the device · missing precipitation value shows 0%, not blank.

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### W-03 · Weekly forecast with high/low

**Priority:** Must · **Size:** M (5) · **Release:** V1

As a household member, I want a 5–7 day forecast with icon, high, low and rain chance, So that I can plan the week ahead.

**Actor:** Household member · **Goal:** See the week’s weather · **Value:** Plan trips, events, laundry, etc.

**Scope:** DailyForecast list. With the free 3-hour API, daily values are computed by grouping entries per local date; with One Call 3.0 they come straight from the API.

**Interfaces:** provides `<app-daily-forecast>` and daily aggregation in the server mapper; uses `WeatherApi`, `IconMapper`, `DailyForecast` · **Modules:** `features/weather/components`, `server/routes/weather`

**Acceptance criteria**

1. **Given** 3-hour entries, **When** grouped by local date, **Then** high = max temp, low = min temp, and the icon is the most frequent daytime condition.
2. **Given** the forecast renders, **When** I view it, **Then** each row shows the day name, icon, high, low and rain chance.
3. **Given** today is partly elapsed, **When** today’s row renders, **Then** it still shows a sensible high and low from the remaining data.

**Edge cases:** Partial first and last days · local-date boundary vs UTC · tied icon frequency (pick the worse weather) · only 5 days available on the free tier.

**INVEST:** I ✔ N ✔ (5 vs 7 days negotiable) V ✔ E ✔ S ✔ T ✔

### W-04 · Weather icon mapping

**Priority:** Must · **Size:** S (3) · **Release:** V1

As a household member, I want clean monochrome weather icons with day and night variants, So that I can recognise conditions instantly on a black mirror.

**Actor:** Household member · **Goal:** Instantly readable conditions · **Value:** Glanceability and a polished look

**Scope:** IconMapperService mapping OpenWeather condition IDs and day/night to Meteocons (monochrome), a fallback icon, a swappable icon set.

**Interfaces:** provides `IconMapper` (CT-2); uses `WeatherCondition` (CT-1) · **Modules:** `features/weather/services`, `assets/icons`

**Acceptance criteria**

1. **Given** condition ID 800 and night, **When** the icon is requested, **Then** the clear-night icon is returned.
2. **Given** every ID group (2xx, 3xx, 5xx, 6xx, 7xx, 800, 80x), **When** unit tests run, **Then** each maps to an icon.
3. **Given** an unknown ID, **When** requested, **Then** a fallback icon shows and no error is thrown.

**Edge cases:** Icon asset fails to load · new IDs added by OpenWeather · atmosphere codes (mist, dust, tornado) · night determined by sunrise/sunset, not only the “d/n” suffix.

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### W-05 · Units and clock format

**Priority:** Should · **Size:** S (2) · **Release:** V1

As a mirror owner, I want to choose °C/°F, km/h/mph and 12h/24h time, So that numbers match what I’m used to.

**Actor:** Mirror owner · **Goal:** Familiar units · **Value:** Comfortable reading

**Scope:** Unit preferences applied through pipes across all widgets.

**Interfaces:** provides unit and time pipes (temperature, speed, time); uses `SettingsApi` (CT-2) · **Modules:** `shared/pipes`

**Acceptance criteria**

1. **Given** imperial is selected, **When** any widget renders, **Then** temperature is °F and wind is mph.
2. **Given** 24h is selected, **When** times render, **Then** no AM/PM appears.
3. **Given** units are switched, **When** applied, **Then** no new API call is required (conversion only).

**Edge cases:** Mixed preferences (°C with mph) · rounding differences between conversions.

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### W-06 · Location setup

**Priority:** Must · **Size:** S (2) · **Release:** V1

As a mirror owner, I want to set my location by city name or coordinates, So that I see weather for where I live.

**Actor:** Mirror owner · **Goal:** Correct local weather · **Value:** Relevant data

**Scope:** Config by city (geocoded) or lat/lon. Browser geolocation is optional (Could).

**Interfaces:** provides `/api/geocode` (CT-3); uses `AppSettings.location` (CT-1) · **Modules:** `server/routes/geocode`, `core/config`

**Acceptance criteria**

1. **Given** I enter “Pflugerville, US”, **When** saved, **Then** it resolves to coordinates and the resolved name is shown.
2. **Given** an unknown city, **When** saved, **Then** an error shows and the previous location is kept.
3. **Given** a location change, **When** saved, **Then** weather refreshes immediately.

**Edge cases:** Ambiguous names (Springfield) need country/state · non-ASCII names · geolocation permission denied.

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### W-07 · Auto-refresh, freshness and cached fallback

**Priority:** Must · **Size:** M (5) · **Release:** V1

As a household member, I want weather to refresh automatically and keep showing the last good data if the connection drops, So that the mirror is never blank or misleading.

**Actor:** Household member · **Goal:** Always-current, always-visible weather · **Value:** Trust in the displayed data

**Scope:** RxJS polling timer, “last updated” indicator, local cache, stale-data styling, retry with backoff.

**Interfaces:** provides `WeatherApi` (CT-2); uses `/api/weather` (CT-3), `SettingsApi`, browser storage · **Modules:** `features/weather/services`, `core/storage`

**Acceptance criteria**

1. **Given** a 15-minute interval, **When** it elapses, **Then** weather is re-fetched without UI flicker.
2. **Given** the API call fails, **When** cached data exists, **Then** it stays visible with a “last updated” time and a stale marker.
3. **Given** the cache is older than 3 hours, **When** shown, **Then** it is visibly marked as outdated.

**Edge cases:** Failure at first launch (no cache) · system clock changes · rapid repeated failures (backoff, no hammering) · API key invalid (clear admin error).

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### W-08 · Weather alerts

**Priority:** Could · **Size:** M (5) · **Release:** V1 (stretch)

As a household member, I want to see severe weather alerts for my area, So that I can stay safe and prepared.

**Actor:** Household member · **Goal:** Be warned of severe weather · **Value:** Safety

**Scope:** Alert banner (event name, severity, end time). Requires One Call 3.0 or an alerts source.

**Interfaces:** provides `WeatherData.alerts` (CT-1) and `<app-weather-alert>`; uses `/api/weather` · **Modules:** `features/weather/components`, `server/routes/weather`

**Acceptance criteria**

1. **Given** an active alert, **When** weather loads, **Then** a banner shows the event, severity and end time.
2. **Given** the alert expires, **When** the next refresh occurs, **Then** the banner disappears.
3. **Given** several alerts, **When** displayed, **Then** the most severe is shown first and the others rotate.

**Edge cases:** Very long alert text truncated · alerts in another language · API unavailable (feature silently hidden).

**INVEST:** I ✔ (data source decided by spike S-03) N ✔ V ✔ E ✔ S ✔ T ✔

### N-01 · Top headlines from Google News

**Priority:** Must · **Size:** M (5) · **Release:** V1

As a household member, I want to see current top headlines for my country and language, So that I stay informed while getting ready.

**Actor:** Household member · **Goal:** Catch up on the news · **Value:** Informed without opening a phone

**Scope:** Proxy parses Google News RSS (country/language/topic) into NewsArticle (title, source, publishedAt, link).

**Interfaces:** provides `/api/news` (CT-3) and `NewsArticle` parsing; uses Google News RSS · **Modules:** `server/routes/news`, `server/rss`

**Acceptance criteria**

1. **Given** a country and language are configured, **When** news loads, **Then** at least 10 headlines return with title, source and time-ago.
2. **Given** an RSS title ends with “ - Source”, **When** parsed, **Then** the source is separated into its own field.
3. **Given** HTML appears in descriptions, **When** parsed, **Then** it is stripped.

**Edge cases:** Empty feed · unsupported locale · Google redirect links · Google blocks or rate-limits the proxy (RSS is unofficial and can change).

**INVEST:** I ✔ N ✔ (news source swappable) V ✔ E ✔ (feed risk covered by spike S-03) S ✔ T ✔

### N-02 · Headline ticker / carousel

**Priority:** Must · **Size:** S (3) · **Release:** V1

As a household member, I want headlines to rotate automatically at a readable pace, So that I can follow the news without touching anything.

**Actor:** Household member · **Goal:** Hands-free reading · **Value:** Passive news consumption

**Scope:** NewsTicker component with rotation interval, fade transition, source and time-ago.

**Interfaces:** provides `<app-news-ticker>`; uses `NewsApi.current` and `next` (CT-2) · **Modules:** `features/news/components`

**Acceptance criteria**

1. **Given** loaded headlines, **When** 10 seconds pass (configurable), **Then** the next headline fades in.
2. **Given** the last headline, **When** it finishes, **Then** rotation loops to the first.
3. **Given** a very long title, **When** rendered, **Then** it wraps or truncates without breaking the layout.

**Edge cases:** Only one headline (no rotation) · zero headlines (widget hides) · rotation timer must not leak after a refresh.

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### N-03 · Category rotation

**Priority:** Should · **Size:** S (3) · **Release:** V1

As a household member, I want headlines from several categories (World, Tech, Sports, etc.), So that I get a broader picture than top stories alone.

**Actor:** Household member · **Goal:** Varied news · **Value:** Breadth of coverage

**Scope:** Configurable category list, category label on each headline, round-robin or grouped rotation.

**Interfaces:** provides category support (`AppSettings.newsCategories`, `NewsArticle.topic`); uses `/api/news?category` · **Modules:** `features/news/services`, `server/routes/news`

**Acceptance criteria**

1. **Given** three categories are configured, **When** news loads, **Then** headlines from each are fetched.
2. **Given** rotation runs, **When** headlines cycle, **Then** each shows its category label.
3. **Given** a category fails to load, **When** others succeed, **Then** the rest still display.

**Edge cases:** Category with no stories · duplicates across categories · invalid category name in config.

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### N-04 · News refresh, de-duplication and fallback

**Priority:** Should · **Size:** S (3) · **Release:** V1

As a household member, I want news to refresh regularly without repeats and keep working when offline, So that the feed stays fresh and never goes blank.

**Actor:** Household member · **Goal:** Fresh, non-repetitive news · **Value:** Trust and usability

**Scope:** 15-minute refresh, title similarity de-dupe, cached fallback, stale marker.

**Interfaces:** provides `NewsApi` (CT-2) and a de-duplication utility; uses `/api/news`, browser storage · **Modules:** `features/news/services`, `shared/utils`

**Acceptance criteria**

1. **Given** two headlines with the same normalised title, **When** merged, **Then** only one is kept.
2. **Given** the fetch fails, **When** cached news exists, **Then** it continues to show.
3. **Given** a refresh, **When** the current headline is still in the list, **Then** rotation continues without jumping back to the start.

**Edge cases:** Same story from different outlets with different wording · cache older than 24 hours (hide) · refresh during a transition.

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### U-01 · Clock, date and greeting

**Priority:** Must · **Size:** S (2) · **Release:** V1

As a household member, I want a large clock, the date and a time-appropriate greeting, So that the mirror feels personal and I can check the time.

**Actor:** Household member · **Goal:** See time and date · **Value:** Everyday utility

**Scope:** Clock (12h/24h), localised date, greeting by time of day.

**Interfaces:** provides `<app-clock>`; uses `SettingsApi` · **Modules:** `features/clock`

**Acceptance criteria**

1. **Given** it is 08:05, **When** the clock renders, **Then** it shows the correct time in the chosen format and the greeting “Good morning”.
2. **Given** midnight passes, **When** the clock ticks, **Then** the date updates immediately.
3. **Given** a locale is configured, **When** the date renders, **Then** it uses that locale’s format.

**Edge cases:** DST shift · device clock drift (NTP) · greeting boundaries (11:59/12:00).

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### U-02 · Mirror layout shell

**Priority:** Must · **Size:** S (3) · **Release:** V1

As a mirror owner, I want weather at the top, clock and news in logical zones, and everything responsive to the screen, So that the layout is clean and information is easy to find.

**Actor:** Mirror owner · **Goal:** Organised screen · **Value:** Clear hierarchy, room for later widgets

**Scope:** MirrorShell grid with named zones, reserved zones for V2–V4 widgets, overlay layer for alerts.

**Interfaces:** provides MirrorShell zones and the overlay outlet; uses `DimApi` (CT-2) · **Modules:** `layout/mirror-shell`

**Acceptance criteria**

1. **Given** V1 widgets, **When** rendered at 1080×1920, **Then** each sits in its zone without overlap.
2. **Given** a widget is disabled in settings, **When** the page renders, **Then** its zone collapses cleanly.
3. **Given** a widget fails, **When** an error occurs, **Then** the others keep working (error isolation).

**Edge cases:** Unusual aspect ratios · very long content in one zone · adding future widgets must not require layout rewrites.

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

---

## V2: Catered Content (News, Videos, Podcasts)

### C-01 · Preference profile

**Priority:** Must · **Size:** M (5) · **Release:** V2

As a household member, I want to set my topics, blocked sources, keywords, favourite podcasts and YouTube channels, So that the mirror shows content I care about.

**Actor:** Household member · **Goal:** Define my interests · **Value:** Personalised content

**Scope:** UserProfile model, PreferenceService, localStorage persistence (backend DB later), sensible defaults. One profile in V2.

**Interfaces:** provides `ProfileApi` (CT-2) and `/api/profile` (CT-3); uses `UserProfile` (CT-1), browser storage · **Modules:** `features/profile`, `server/routes/profile`

**Acceptance criteria**

1. **Given** I add the topic “Formula 1”, **When** I save, **Then** it is still there after a restart.
2. **Given** a blocked source, **When** news loads, **Then** no article from it is shown.
3. **Given** a duplicate or empty entry, **When** I save, **Then** it is rejected with a message.

**Edge cases:** Empty profile behaves like V1 · very long lists · localStorage cleared (fall back to defaults) · multi-person households (deferred, one profile only).

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### C-02a · Companion pairing and PIN access (split from C-02)

**Priority:** Must · **Size:** M (5) · **Release:** V2

As a household member, I want to pair my phone with the mirror using a PIN, So that only people in my home can change settings or control the mirror.

**Actor:** Household member · **Goal:** Secure phone access · **Value:** Safe remote input for a mirror with no touch

**Scope:** Companion page served by the backend on the home network, PIN shown on the mirror on request, session token, lockout, revoke.

**Interfaces:** provides `/api/pair/*` (CT-3) and a session-token guard; uses none · **Modules:** `server/routes/pairing`, `features/companion`

**Acceptance criteria**

1. **Given** my phone is on the home network, **When** I open the page and enter the PIN shown on the mirror, **Then** I get an authenticated session.
2. **Given** 5 wrong PIN attempts, **When** I try again, **Then** access is locked for 5 minutes.
3. **Given** a session is revoked from the mirror host, **When** the phone next connects, **Then** it must pair again.

**Edge cases:** PIN visible only for 2 minutes after a request (never permanently on the glass) · phone leaves the network · several phones paired · forgotten PIN (reset from the mirror host).

**INVEST:** I ✔ (needs only F-04) N ✔ V ✔ E ✔ S ✔ T ✔

### C-02b · Settings editor on the phone (split from C-02)

**Priority:** Should · **Size:** M (5) · **Release:** V2

As a household member, I want to edit my profile and settings from my phone, So that I don’t need a keyboard at the mirror.

**Actor:** Household member · **Goal:** Easy configuration · **Value:** Convenience

**Scope:** Forms for the C-01 profile and F-05 settings, validation, live sync to the mirror.

**Interfaces:** provides the companion settings forms; uses `/api/settings`, `/api/profile` (CT-3), `settings.changed` (CT-4) · **Modules:** `features/companion/settings`

**Acceptance criteria**

1. **Given** I am paired, **When** I save a new topic, **Then** the mirror updates within 5 seconds.
2. **Given** I enter an invalid value, **When** I save, **Then** it is rejected using the same rules as F-05.
3. **Given** two phones edit the same field, **When** both save, **Then** the last write wins and the earlier editor is told.

**Edge cases:** Phone goes offline mid-edit (draft kept locally) · very long topic lists · settings changed on the mirror host at the same time.

**INVEST:** I ⚠ (needs C-02a and C-01; ordering is acceptable) N ✔ V ✔ E ✔ S ✔ T ✔

### C-02c · Minimal remote control channel (pulled forward from V3)

**Priority:** Must · **Size:** M (5) · **Release:** V2

As a household member, I want a few large buttons on my phone (read news, next, stop, briefing on/off), So that I can use the mirror’s features before voice control exists.

**Actor:** Household member · **Goal:** Operate the mirror without touching it · **Value:** Makes V2 to V4 usable before V5

**Scope:** Authenticated WebSocket channel between the companion page and the mirror, command envelope (command + args), state echo to the phone, buttons for TTS, ticker and briefing. Reused by P-09, H-03 and H-05.

**Interfaces:** provides `RemoteChannelApi` (CT-2), `/ws/remote` (CT-3), `CommandName` and `RemoteMessage` (CT-4); uses `CommandRegistry`, the pairing session · **Modules:** `core/remote`, `server/ws`, `features/companion/remote`

**Acceptance criteria**

1. **Given** a paired phone, **When** I press Next, **Then** the mirror skips to the next story within 1 second.
2. **Given** the mirror starts reading, **When** its state changes, **Then** the phone shows it within 1 second.
3. **Given** the connection drops, **When** the network returns, **Then** the phone reconnects automatically and commands sent while offline are discarded with a notice.

**Edge cases:** Unauthenticated socket attempts rejected · two phones sending conflicting commands (last command wins) · mirror restart while connected.

**INVEST:** I ⚠ (needs C-02a and V-04) N ✔ V ✔ E ✔ S ✔ T ✔

### C-03a · Topic queries and source filtering (split from C-03)

**Priority:** Must · **Size:** M (5) · **Release:** V2

As a household member, I want the mirror to fetch headlines for my topics and drop blocked sources, So that the feed only contains stories I could care about.

**Actor:** Household member · **Goal:** Topic-based news · **Value:** Less noise

**Scope:** Build RSS search queries from profile topics and keywords, merge with category feeds, apply blocked sources, reuse N-04 de-duplication.

**Interfaces:** provides a topic query builder; uses `/api/news?q`, `UserProfile` (CT-1) · **Modules:** `features/news/services`, `server/routes/news`

**Acceptance criteria**

1. **Given** the topics “Formula 1” and “AI”, **When** news loads, **Then** a query runs for each and results are merged.
2. **Given** a blocked source, **When** results are merged, **Then** no article from it appears.
3. **Given** one topic returns nothing, **When** others succeed, **Then** the rest still display.

**Edge cases:** Special characters in keywords · more than 10 topics (cap queries per refresh to protect rate limits) · source name variants (“BBC” vs “BBC News”).

**INVEST:** I ⚠ (needs C-01) N ✔ V ✔ E ✔ S ✔ T ✔

### C-03b · Relevance scoring and ranking (split from C-03)

**Priority:** Must · **Size:** M (5) · **Release:** V2

As a household member, I want articles ranked by topic match, keywords, recency and source trust, So that the most relevant stories appear first.

**Actor:** Household member · **Goal:** Relevant news first · **Value:** Signal over noise

**Scope:** RecommendationService.score with configurable weights, ranking, general-news fallback, optional reserve of about 20% of slots for general top stories.

**Interfaces:** provides `RecommendationApi` (CT-2); uses `UserProfile`, `NewsArticle` (CT-1) · **Modules:** `features/profile/services`

**Acceptance criteria**

1. **Given** two articles where only one matches my topic, **When** ranked, **Then** the matching one scores higher.
2. **Given** equal relevance, **When** ranked, **Then** the newer article comes first.
3. **Given** no article matches any topic, **When** ranked, **Then** general top headlines are shown instead of an empty list.

**Edge cases:** Case and language differences in keywords · ties · filter bubble (reserve is negotiable) · weights changed in config take effect on the next refresh.

**INVEST:** I ⚠ (needs C-03a output) N ✔ V ✔ E ✔ S ✔ T ✔

### C-04 · “Less like this” feedback

**Priority:** Should · **Size:** S (3) · **Release:** V2

As a household member, I want to mark a topic or source as “less like this”, So that future headlines improve.

**Actor:** Household member · **Goal:** Teach the mirror my taste · **Value:** Better curation over time

**Scope:** Feedback action via the C-02c remote (voice added in V5), weight adjustment stored in the profile, undo.

**Interfaces:** provides the `news.feedback` command (CT-4) and `UserProfile.topicWeights`; uses `ProfileApi`, `RemoteChannelApi` · **Modules:** `features/profile`, `features/companion`

**Acceptance criteria**

1. **Given** I down-rank a topic, **When** the feed re-ranks, **Then** articles with that topic score lower.
2. **Given** I block a source, **When** applied, **Then** its articles disappear immediately.
3. **Given** I undo, **When** applied, **Then** the previous weights are restored.

**Edge cases:** Accidental taps · conflict with a topic I explicitly follow (explicit follow wins, with a warning) · no touch on the mirror itself.

**INVEST:** I ⚠ (needs the C-02c remote channel, now in V2) N ✔ V ✔ E ✔ S ✔ T ✔

### C-05 · Read news aloud (text-to-speech)

**Priority:** Must · **Size:** M (5) · **Release:** V2

As a household member, I want the mirror to read headlines and summaries aloud with play, pause and skip, So that I can get the news while my hands and eyes are busy.

**Actor:** Household member · **Goal:** Hands-free news · **Value:** Stay informed while getting ready

**Scope:** TtsService on the Web Speech API, queue of articles, play/pause/resume/skip/stop, highlight of the story being read.

**Interfaces:** provides `TtsApi` (CT-2) and handlers for `news.read`, `news.next`, `news.stop`; uses `NewsApi`, `CommandRegistry` · **Modules:** `features/news/services`, `core/commands`

**Acceptance criteria**

1. **Given** headlines are loaded, **When** reading starts, **Then** the current headline and summary are spoken and highlighted.
2. **Given** reading is in progress, **When** I pause and resume, **Then** speech continues from the interrupted point.
3. **Given** I trigger skip, **When** processed, **Then** the current speech stops and the next story begins within 1 second.

**Edge cases:** No voices installed on the kiosk OS · browser autoplay policy needs a prior user gesture · Chrome stops long utterances (split text into chunks) · URLs and abbreviations read badly · trigger channel before V5 is the C-02c remote, keyboard or briefing mode (C-06).

**INVEST:** I ✔ N ✔ V ✔ E ✔ (voice availability checked in spike S-02) S ✔ T ✔

### C-06 · Morning briefing mode

**Priority:** Should · **Size:** M (5) · **Release:** V2

As a household member, I want an automatic spoken briefing at my wake-up time, So that I get weather and top stories without asking.

**Actor:** Household member · **Goal:** Automatic daily summary · **Value:** Zero-effort start to the day

**Scope:** Scheduled trigger (time and days), spoken weather summary followed by top N stories, stop/skip.

**Interfaces:** provides the briefing scheduler and `briefing.toggle`; uses `TtsApi`, `WeatherApi`, `NewsApi`, `DuckingApi`, `UserProfile.ttsSettings` · **Modules:** `features/news/briefing`

**Acceptance criteria**

1. **Given** a weekday 07:00 briefing is set, **When** 07:00 arrives, **Then** the mirror speaks a weather summary then the top 5 stories.
2. **Given** a briefing is running, **When** I stop it, **Then** speech ends immediately.
3. **Given** it is a weekend and briefings are weekdays-only, **When** 07:00 arrives, **Then** nothing is spoken.

**Edge cases:** Runs at most once a day, even after a restart · stale data at briefing time (say so, or skip) · nobody present (no presence detection in scope) · overlap with music (ducking in P-07).

**INVEST:** I ⚠ (depends on C-05) N ✔ V ✔ E ✔ S ✔ T ✔

### C-07 · Voice and speed settings for TTS

**Priority:** Could · **Size:** S (2) · **Release:** V2

As a household member, I want to choose the reading voice and speed, So that listening is comfortable.

**Actor:** Household member · **Goal:** Pleasant voice · **Value:** Better listening experience

**Scope:** Voice list, rate (0.5–2.0), preview button, stored in profile.

**Interfaces:** provides TTS voice and rate settings (`UserProfile.ttsSettings`); uses `TtsApi`, `ProfileApi` · **Modules:** `features/news/services`, `features/companion/settings`

**Acceptance criteria**

1. **Given** voices are available, **When** I pick one, **Then** subsequent speech uses it.
2. **Given** I set a rate outside 0.5–2.0, **When** I save, **Then** it is rejected.
3. **Given** I press preview, **When** triggered, **Then** a sample sentence is spoken.

**Edge cases:** Saved voice disappears after an OS update (fall back to default) · voice language differs from the news language.

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### C-08a · Video suggestion list (split from C-08)

**Priority:** Should · **Size:** M (5) · **Release:** V2

As a household member, I want a list of the latest videos from my favourite channels, So that I can see what’s new at a glance.

**Actor:** Household member · **Goal:** See new videos · **Value:** Entertainment and information

**Scope:** YouTube Data API through the proxy using channel uploads playlists (cheaper in quota than search), list with thumbnail, title, channel and duration, quota-aware caching.

**Interfaces:** provides `/api/videos` (CT-3); uses `UserProfile.youtubeChannels`, `VideoItem` (CT-1) · **Modules:** `server/routes/videos`, `features/media/video`

**Acceptance criteria**

1. **Given** channels are configured, **When** videos load, **Then** the latest uploads are listed with thumbnail, title and channel.
2. **Given** the daily quota is exhausted, **When** a refresh occurs, **Then** cached suggestions remain and no error shows on screen.
3. **Given** a video has embedding disabled, **When** the list builds, **Then** it is excluded.

**Edge cases:** Deleted channels · live streams and premieres · age-restricted videos · quota budget confirmed by spike S-03.

**INVEST:** I ⚠ (needs C-01 and S-03) N ✔ V ✔ E ✔ S ✔ T ✔

### C-08b · Video playback in the media zone (split from C-08)

**Priority:** Should · **Size:** S (3) · **Release:** V2

As a household member, I want to play a suggested video on the mirror, So that I can watch while getting ready.

**Actor:** Household member · **Goal:** Watch a video · **Value:** Entertainment and information

**Scope:** YouTube IFrame Player in the media zone, size-limited and dimmed for the mirror, selection and play/pause via the C-02c remote. Adapted to the common player in P-01b.

**Interfaces:** provides `<app-video-player>`; uses `VideoItem`, `RemoteChannelApi` · **Modules:** `features/media/video`

**Acceptance criteria**

1. **Given** I select a video from the phone, **When** playback starts, **Then** it plays in the media zone with controls available on the phone.
2. **Given** the video ends, **When** playback stops, **Then** the media zone collapses and the layout returns to normal.
3. **Given** an embed error, **When** it occurs, **Then** a short message shows and the next suggestion is offered.

**Edge cases:** Browser autoplay policy · bright video must be size-limited so it does not wash out the glass · network drop mid-play.

**INVEST:** I ⚠ (needs C-08a and C-02c) N ✔ V ✔ E ✔ S ✔ T ✔

### C-09a · Podcast search and follow (split from C-09)

**Priority:** Should · **Size:** M (5) · **Release:** V2

As a household member, I want to search for podcast shows and follow them, So that the mirror knows which shows I care about.

**Actor:** Household member · **Goal:** Follow shows · **Value:** Personalised audio content

**Scope:** iTunes Search API or Podcast Index through the proxy, results with artwork, follow and unfollow stored in the profile (C-01), operated from the companion page.

**Interfaces:** provides `/api/podcasts/search` (CT-3); uses `ProfileApi`, `PodcastShow` (CT-1) · **Modules:** `server/routes/podcasts`, `features/media/podcasts`

**Acceptance criteria**

1. **Given** I search for “history”, **When** results load, **Then** up to 10 shows list with title, publisher and artwork.
2. **Given** I follow a show, **When** I save, **Then** it appears in my profile.
3. **Given** the search service is down, **When** I search, **Then** a message shows and existing follows are unaffected.

**Edge cases:** Duplicate shows with different feed URLs · non-English shows · shows without a public RSS feed.

**INVEST:** I ⚠ (needs C-01 and C-02b) N ✔ V ✔ E ✔ S ✔ T ✔

### C-09b · Episode feed with new badges (split from C-09)

**Priority:** Should · **Size:** M (5) · **Release:** V2

As a household member, I want to see the latest episodes of the shows I follow with a “new” badge, So that I can listen at the right moment.

**Actor:** Household member · **Goal:** Keep up with shows · **Value:** Never miss an episode

**Scope:** RSS episode parsing in the proxy, latest 10 episodes per show (title, duration, date, artwork), new-episode badge based on last check, cached fallback.

**Interfaces:** provides `/api/podcasts/{showId}/episodes` (CT-3); uses `ProfileApi`, `PodcastEpisode` (CT-1) · **Modules:** `server/routes/podcasts`, `features/media/podcasts`

**Acceptance criteria**

1. **Given** a followed show, **When** its feed loads, **Then** the latest 10 episodes list title, duration, date and artwork.
2. **Given** an episode newer than my last check, **When** listed, **Then** it shows a “new” badge.
3. **Given** a feed is unreachable, **When** refreshed, **Then** the last cached list stays visible.

**Edge cases:** Malformed feeds · redirects · missing durations · http audio URLs blocked on https pages · geo-blocked audio.

**INVEST:** I ⚠ (needs C-09a) N ✔ V ✔ E ✔ S ✔ T ✔

### C-10 · Watch and listen history

**Priority:** Could · **Size:** M (5) · **Release:** V2 (stretch)

As a household member, I want the mirror to remember what I’ve played, So that suggestions improve and I don’t see repeats.

**Actor:** Household member · **Goal:** Smarter suggestions · **Value:** Less repetition, better relevance

**Scope:** Local history store, played/finished flags, scoring input, clear history.

**Interfaces:** provides a history store (played flags); uses `ProviderEvent` “ended” (CT-2), browser storage · **Modules:** `features/profile/history`

**Acceptance criteria**

1. **Given** I finish an episode (over 90% played), **When** the list refreshes, **Then** it is marked played and removed from “new”.
2. **Given** history exists, **When** videos are ranked, **Then** recently watched items rank lower.
3. **Given** I clear history, **When** confirmed, **Then** all entries are deleted.

**Edge cases:** Storage growth (cap at 500 entries) · privacy in shared households · partial plays.

**INVEST:** I ⚠ (needs playback events from V3 to be complete) N ✔ V ✔ E ✔ S ✔ T ✔

### C-11 · Full-article reading (scraping)

**Priority:** Won’t (this release) · **Size:** L (8) · **Release:** Future

As a household member, I want entire articles read aloud, So that I get depth beyond headlines.

**Actor:** Household member · **Goal:** Hear full stories · **Value:** Depth

**Scope:** Backend article extraction, boilerplate removal, long-form TTS. Deferred because of publisher terms of use, paywalls and extraction quality; revisit with a licensed news API.

**Interfaces:** (deferred) would provide `/api/articles/{id}/text`; uses `TtsApi` · **Modules:** `server/routes/articles` (future)

**Acceptance criteria**

1. **Given** an article URL permitted for extraction, **When** processed, **Then** only the main text is returned.
2. **Given** a paywalled page, **When** processed, **Then** it falls back to headline and summary.
3. **Given** a 5,000-word article, **When** read, **Then** it can be paused and resumed.

**Edge cases:** Legal restrictions per publisher · pages with embedded ads or tables · non-article pages.

**INVEST:** I ✔ N ✔ V ✔ E ⚠ S ⚠ T ✔

---

## V3: Player Control

### P-01a · Player service core and audio provider (split from P-01)

**Priority:** Must · **Size:** M (5) · **Release:** V3

As a developer, I want one MediaPlayerService with a MediaProvider interface and an audio provider for podcasts, So that controls, UI and voice work the same across sources.

**Actor:** Developer · **Goal:** A single, extensible playback layer · **Value:** No per-source duplication in later stories

**Scope:** MediaTrack model, MediaProvider interface, signals for current/queue/isPlaying/progress/volume, provider registry, HTML5 audio provider, error handling. Enabler story: deliver it in the same sprint as P-02 and P-05 so users see a working player.

**Interfaces:** provides `PlayerApi`, `MediaProvider` and `ProviderEvent` (CT-2) plus an HTML5 audio provider; uses `MediaTrack` (CT-1) · **Modules:** `features/media/services`

**Acceptance criteria**

1. **Given** a podcast track, **When** it plays, **Then** audio starts and the state signals update.
2. **Given** a provider raises an error, **When** it occurs, **Then** the service sets an error state and moves on or stops.
3. **Given** a fake provider is registered in a test, **When** its track plays, **Then** it works without changing the service.

**Edge cases:** Two sources starting at once · provider fails to load · progress event flood (throttle) · unexpected end of stream.

**INVEST:** I ✔ N ✔ V ⚠ (enabler; paired with P-02/P-05 in one sprint) E ✔ S ✔ T ✔

### P-01b · Video provider adapter (split from P-01)

**Priority:** Should · **Size:** S (3) · **Release:** V3

As a developer, I want the YouTube player wrapped as a MediaProvider, So that video joins the same queue, controls and audio ducking as other media.

**Actor:** Developer · **Goal:** Video through the common player · **Value:** Consistent controls

**Scope:** Adapt the C-08b IFrame player to MediaProvider (play, pause, seek, volume, events).

**Interfaces:** provides `YouTubeProvider` implementing `MediaProvider`; uses `PlayerApi.registerProvider` and the C-08b player · **Modules:** `features/media/providers/youtube`

**Acceptance criteria**

1. **Given** a video track in the queue, **When** it plays, **Then** it is driven through MediaProvider and the state signals update.
2. **Given** the IFrame API fails to load, **When** a video is requested, **Then** an error state is set and the next item plays.
3. **Given** ducking is active, **When** TTS speaks, **Then** the video volume lowers and restores.

**Edge cases:** Embedding blocked for a video · advertisements changing duration · live streams cannot be seeked.

**INVEST:** I ⚠ (needs P-01a and C-08b) N ✔ V ✔ E ✔ S ✔ T ✔

### P-02 · Core playback controls

**Priority:** Must · **Size:** S (3) · **Release:** V3

As a household member, I want to play, pause, skip and go back, So that I control what plays without picking up a device.

**Actor:** Household member · **Goal:** Basic control · **Value:** Convenience

**Scope:** play/pause/next/previous methods plus keyboard and media-key bindings. Phone control comes from C-02c and P-09; voice arrives in V5.

**Interfaces:** provides handlers for `media.play`, `media.pause`, `media.next`, `media.previous` (CT-4); uses `PlayerApi`, `CommandRegistry` · **Modules:** `features/media/services`, `core/commands`

**Acceptance criteria**

1. **Given** media is playing, **When** pause is triggered, **Then** audio stops and isPlaying is false within 300 ms.
2. **Given** I press previous after 3 seconds, **When** processed, **Then** the current track restarts; within 3 seconds it goes to the previous track.
3. **Given** the last track ends and the queue is empty, **When** next is triggered, **Then** playback stops without error.

**Edge cases:** Rapid repeated presses · play with nothing selected (start the queue or do nothing) · media keys unsupported by the kiosk OS.

**INVEST:** I ⚠ (depends on P-01a) N ✔ V ✔ E ✔ S ✔ T ✔

### P-03 · Seek, volume and speed

**Priority:** Should · **Size:** S (3) · **Release:** V3

As a household member, I want to jump within a track, change volume and set podcast speed, So that I can listen the way I like.

**Actor:** Household member · **Goal:** Fine control · **Value:** Comfort and flexibility

**Scope:** seek(s), setVolume(0–1), playback rate (0.5×–3×, podcasts only).

**Interfaces:** provides handlers for `media.seek`, `media.volume` and `PlayerApi.setRate`; uses `PlayerApi` · **Modules:** `features/media/services`

**Acceptance criteria**

1. **Given** a podcast is playing, **When** I seek to 30 s, **Then** playback continues from 30 s and progress updates.
2. **Given** a volume of 1.4 is requested, **When** applied, **Then** it is clamped to 1.0.
3. **Given** a live stream, **When** I try to seek, **Then** the action is ignored.

**Edge cases:** Seeking beyond the end · speed on music (hidden) · providers without volume control (iframe video).

**INVEST:** I ⚠ (depends on P-01a) N ✔ V ✔ E ✔ S ✔ T ✔

### P-04 · Queue management

**Priority:** Should · **Size:** M (5) · **Release:** V3

As a household member, I want to add, remove, reorder and clear the queue, So that I decide what plays next.

**Actor:** Household member · **Goal:** Control the playlist · **Value:** Personalised listening

**Scope:** add, play next, remove, reorder, clear, shuffle, repeat.

**Interfaces:** provides handlers for `media.enqueue`, `queue.remove`, `queue.clear`; uses `PlayerApi` · **Modules:** `features/media/services`

**Acceptance criteria**

1. **Given** a queue of 3 tracks, **When** I choose “play next” on another, **Then** it is inserted after the current track.
2. **Given** I remove the track that is playing, **When** confirmed, **Then** the next track starts.
3. **Given** I clear the queue, **When** applied, **Then** the current track finishes and nothing follows.

**Edge cases:** Duplicates · very large queues · mixed media types in one queue.

**INVEST:** I ⚠ (depends on P-01a) N ✔ V ✔ E ✔ S ✔ T ✔

### P-05 · Now-playing widget

**Priority:** Must · **Size:** S (3) · **Release:** V3

As a household member, I want to see cover art, title, artist and progress, So that I know what is playing at a glance.

**Actor:** Household member · **Goal:** Know what’s playing · **Value:** Awareness and control feedback

**Scope:** Widget with artwork, title, artist, progress bar, auto-hide after inactivity.

**Interfaces:** provides `<app-now-playing>`; uses `PlayerApi.current`, `progress`, `isPlaying` · **Modules:** `features/media/components`

**Acceptance criteria**

1. **Given** a track plays, **When** the widget renders, **Then** artwork, title, artist and progress are shown and update live.
2. **Given** media is paused for 30 seconds, **When** the timer elapses, **Then** the widget fades out.
3. **Given** artwork is missing, **When** rendered, **Then** a placeholder icon appears.

**Edge cases:** Very long titles (marquee or truncate) · bright artwork dimmed for the mirror · track changes mid-fade.

**INVEST:** I ⚠ (depends on P-01a) N ✔ V ✔ E ✔ S ✔ T ✔

### P-06a · Spotify account linking (split from P-06)

**Priority:** Must · **Size:** M (5) · **Release:** V3

As a mirror owner, I want to link my Spotify account securely, So that the mirror can play my music.

**Actor:** Mirror owner · **Goal:** Connect Spotify · **Value:** Access to my own music

**Scope:** OAuth with PKCE through the backend, tokens stored server-side, silent refresh, scopes, unlink option, started from the companion page.

**Interfaces:** provides `/api/spotify/login`, `/callback`, `/token` (CT-3); uses the pairing session · **Modules:** `server/routes/spotify`, `features/companion`

**Acceptance criteria**

1. **Given** I start linking from the companion page, **When** I approve in Spotify, **Then** the backend stores the tokens and the mirror shows Spotify as linked.
2. **Given** the access token expires, **When** playback or browsing continues, **Then** it is refreshed without interruption.
3. **Given** access is revoked in Spotify, **When** the mirror next calls the API, **Then** it shows “reconnect Spotify” and nothing crashes.

**Edge cases:** Redirect URI setup on a home network · free vs Premium account detection · tokens must never appear in browser code or logs.

**INVEST:** I ⚠ (needs C-02a to start the flow) N ✔ V ✔ E ✔ S ✔ T ✔

### P-06b · Spotify playback provider (split from P-06)

**Priority:** Must · **Size:** M (5) · **Release:** V3

As a household member, I want my chosen Spotify playlist or album to play on the mirror, So that I have music while getting ready.

**Actor:** Household member · **Goal:** Play my music · **Value:** Atmosphere and enjoyment

**Scope:** Spotify as a MediaProvider using the Web Playback SDK (Premium), or control of an existing Spotify Connect device if S-01 finds DRM unsupported. Play, pause, next, seek, volume.

**Interfaces:** provides `SpotifyProvider` implementing `MediaProvider`; uses `/api/spotify/token`, `PlayerApi.registerProvider` · **Modules:** `features/media/providers/spotify`

**Acceptance criteria**

1. **Given** a linked Premium account, **When** I start a playlist from the phone, **Then** music plays through the mirror.
2. **Given** a free account, **When** I try to play, **Then** a clear “Premium required” message shows and nothing crashes.
3. **Given** another device takes over playback, **When** that happens, **Then** the mirror shows “playing elsewhere” and its state updates.

**Edge cases:** Widevine unavailable (fall back to the Connect approach chosen in S-01) · region-restricted tracks · SDK ready-event delays.

**INVEST:** I ⚠ (needs P-01a, P-06a and the S-01 decision) N ✔ V ✔ E ✔ (after S-01) S ✔ T ✔

### P-06c · Spotify playlist browsing (split from P-06)

**Priority:** Should · **Size:** S (3) · **Release:** V3

As a household member, I want to browse and pick my Spotify playlists, So that I can choose what plays.

**Actor:** Household member · **Goal:** Choose music · **Value:** Control over what I hear

**Scope:** List playlists with artwork on the companion page, select to queue and play through P-06b.

**Interfaces:** provides `/api/spotify/playlists` (CT-3) and a playlist picker; uses `media.enqueue` (CT-4), `RemoteChannelApi` · **Modules:** `server/routes/spotify`, `features/companion`

**Acceptance criteria**

1. **Given** a linked account, **When** I open playlists, **Then** mine list with artwork.
2. **Given** more than 50 playlists, **When** I scroll, **Then** further pages load.
3. **Given** I select one, **When** confirmed, **Then** it is queued and playback starts.

**Edge cases:** Empty playlists · local-file tracks unsupported · very long names.

**INVEST:** I ⚠ (needs P-06a and P-06b) N ✔ V ✔ E ✔ S ✔ T ✔

### P-07 · Audio ducking during speech

**Priority:** Should · **Size:** S (3) · **Release:** V3

As a household member, I want music to get quieter while the mirror speaks, So that I can hear news and answers clearly.

**Actor:** Household member · **Goal:** Intelligible speech · **Value:** Better listening experience

**Scope:** Fade volume down when TtsService starts, restore when it ends.

**Interfaces:** provides `DuckingApi` (CT-2); uses `TtsApi.state`, `PlayerApi.setVolume` · **Modules:** `features/media/services`

**Acceptance criteria**

1. **Given** music plays at 0.7, **When** TTS starts, **Then** volume fades to 0.2 within 300 ms.
2. **Given** TTS ends, **When** the last utterance completes, **Then** volume returns to the pre-duck level.
3. **Given** TTS is cancelled or errors, **When** it stops, **Then** volume is still restored.

**Edge cases:** Back-to-back utterances (no volume flicker) · user changes volume while ducked · media paused (do nothing) · providers without volume control.

**INVEST:** I ⚠ (depends on C-05 and P-01a) N ✔ V ✔ E ✔ S ✔ T ✔

### P-08 · Resume position and saved queue

**Priority:** Could · **Size:** S (3) · **Release:** V3

As a household member, I want podcasts to resume where I left off and my queue to survive restarts, So that I never lose my place.

**Actor:** Household member · **Goal:** Continuity · **Value:** Convenience

**Scope:** Save position every 10 seconds, persist queue and current item, restore on start.

**Interfaces:** provides a playback store (position, queue); uses `PlayerApi`, browser storage · **Modules:** `features/media/services`

**Acceptance criteria**

1. **Given** I stop an episode at 12:40, **When** I play it again, **Then** it resumes within 5 seconds of 12:40.
2. **Given** the mirror restarts, **When** the app loads, **Then** the queue is restored but not auto-played.
3. **Given** an episode is over 95% played, **When** saved, **Then** it is marked finished and resets.

**Edge cases:** Episode removed from the feed · storage cleared · saved position beyond the new duration.

**INVEST:** I ⚠ (depends on P-01a) N ✔ V ✔ E ✔ S ✔ T ✔

### P-09 · Media remote panel on the phone (transport moved to C-02c)

**Priority:** Should · **Size:** S (3) · **Release:** V3

As a household member, I want to control playback from my phone, So that I can use the mirror when I’m out of reach or don’t want to talk.

**Actor:** Household member · **Goal:** Remote playback control · **Value:** Convenience before voice exists

**Scope:** Media panel on the companion page using the C-02c channel: now playing, play/pause, next, seek, volume, queue view.

**Interfaces:** provides the `media.state` topic (CT-4) and the media panel; uses `RemoteChannelApi`, `PlayerApi` · **Modules:** `features/companion/media`, `core/remote`

**Acceptance criteria**

1. **Given** a paired phone, **When** I press pause, **Then** the mirror pauses within 1 second.
2. **Given** the track changes on the mirror, **When** the state updates, **Then** the phone shows it within 1 second.
3. **Given** nothing is playing, **When** I open the panel, **Then** it shows “Nothing playing” with shortcuts to podcasts and music.

**Edge cases:** Seek on live streams disabled · very large queues · control while audio is ducked.

**INVEST:** I ⚠ (needs C-02c and P-01a) N ✔ V ✔ E ✔ S ✔ T ✔

---

## V4: Smart Home Control

### H-01 · Secure Home Assistant connection

**Priority:** Must · **Size:** M (5) · **Release:** V4

As a mirror owner, I want the mirror to connect securely to my Home Assistant, So that I can control devices from many brands through one integration.

**Actor:** Mirror owner · **Goal:** Link the mirror to my smart home · **Value:** One integration instead of per-vendor code

**Scope:** Backend stores the long-lived token, REST proxy (/home), WebSocket relay, connection status signal.

**Interfaces:** provides `/api/home/entities`, `/ws/home` (CT-3) and a connected status; uses the Home Assistant token (server environment only) · **Modules:** `server/routes/home`, `server/ws`

**Acceptance criteria**

1. **Given** a valid URL and token, **When** the app starts, **Then** connected is true and entity states load.
2. **Given** an invalid token, **When** connecting, **Then** a clear admin error is logged and the token never reaches the browser.
3. **Given** Home Assistant is unreachable, **When** a request fails, **Then** the widget shows “offline” and retries with backoff.

**Edge cases:** Home Assistant restarts · self-signed HTTPS certificate · token rotation · local vs remote URL.

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### H-02 · Device dashboard

**Priority:** Must · **Size:** M (5) · **Release:** V4

As a household member, I want to see my lights, plugs, thermostat, locks and sensors in a configurable dashboard, So that I know the state of my home at a glance.

**Actor:** Household member · **Goal:** Home status overview · **Value:** Awareness without opening an app

**Scope:** SmartDevice model, entity fetch, allow-list of visible entities, device cards.

**Interfaces:** provides `SmartHomeApi.devices` (CT-2) and `<app-device-grid>`; uses `/api/home/entities`, `SmartDevice` (CT-1) · **Modules:** `features/smart-home`

**Acceptance criteria**

1. **Given** Home Assistant has 50 entities, **When** I select 8 to show, **Then** only those 8 appear.
2. **Given** a device is unavailable, **When** rendered, **Then** it is shown greyed out as unavailable.
3. **Given** a new entity is added in Home Assistant, **When** I open configuration, **Then** it is selectable without restarting the mirror.

**Edge cases:** Unsupported domains hidden · very long device names · renamed entities (entityId stays stable).

**INVEST:** I ⚠ (needs H-01) N ✔ V ✔ E ✔ S ✔ T ✔

### H-03 · Control lights and switches

**Priority:** Must · **Size:** M (5) · **Release:** V4

As a household member, I want to turn lights and plugs on or off and set brightness and colour, So that I can control a room without leaving the mirror.

**Actor:** Household member · **Goal:** Control lighting and plugs · **Value:** Comfort and convenience

**Scope:** toggle, brightness, colour, optimistic UI with rollback. Input comes through the companion page (C-02c channel) or voice (V5), since the mirror has no touch.

**Interfaces:** provides `toggle`, `setAttributes` and handlers for `home.toggle`, `home.set`; uses `/api/home/service`, `CommandRegistry` · **Modules:** `features/smart-home/services`

**Acceptance criteria**

1. **Given** a light is off, **When** I toggle it, **Then** the UI shows on immediately and is confirmed by the real state.
2. **Given** the command fails, **When** Home Assistant returns an error, **Then** the UI reverts and a brief error shows.
3. **Given** I set brightness to 40%, **When** sent, **Then** the service call uses brightness\_pct 40.

**Edge cases:** Lights without colour support (hide colour control) · light groups · rapid slider changes (debounce) · command during an outage.

**INVEST:** I ⚠ (needs H-01, plus an input channel) N ✔ V ✔ E ✔ S ✔ T ✔

### H-04 · Thermostat control

**Priority:** Should · **Size:** S (3) · **Release:** V4

As a household member, I want to see and change the target temperature, So that I can keep the house comfortable.

**Actor:** Household member · **Goal:** Control heating/cooling · **Value:** Comfort and energy savings

**Scope:** Current and target temperature, ± adjustment, mode (heat/cool/off), unit conversion.

**Interfaces:** provides thermostat controls through `setAttributes`; uses `SmartHomeApi`, unit pipes · **Modules:** `features/smart-home/components`

**Acceptance criteria**

1. **Given** a thermostat entity, **When** the card renders, **Then** current and target temperature show in my units.
2. **Given** I raise the target by 1 degree, **When** sent, **Then** Home Assistant receives the new target.
3. **Given** a target outside the device range, **When** requested, **Then** it is clamped and the user is told.

**Edge cases:** Unit mismatch between Home Assistant and the mirror · device in away/eco mode · rapid changes.

**INVEST:** I ⚠ (needs H-01/H-02) N ✔ V ✔ E ✔ S ✔ T ✔

### H-05 · Lock control with confirmation

**Priority:** Should · **Size:** M (5) · **Release:** V4

As a mirror owner, I want lock and unlock actions to need confirmation, So that doors are never opened by accident or by a stranger.

**Actor:** Mirror owner · **Goal:** Safe lock control · **Value:** Security

**Scope:** Lock state, lock action, unlock requiring PIN or second confirmation within 15 seconds, audit log.

**Interfaces:** provides `lock`, `requestUnlock`, `confirmUnlock` and handlers for `home.lock`, `home.unlock.request`, `home.unlock.confirm`; uses `RemoteChannelApi`, the pairing session · **Modules:** `features/smart-home/services`, `server/routes/home`

**Acceptance criteria**

1. **Given** an unlock request, **When** issued, **Then** it waits for confirmation and expires after 15 seconds.
2. **Given** a lock request, **When** issued, **Then** it executes without confirmation (configurable).
3. **Given** an unlock was confirmed, **When** it completes, **Then** an audit entry records the time and source.

**Edge cases:** Jammed lock · confirmation arrives after timeout · unlock must never be possible by voice alone.

**INVEST:** I ⚠ (needs H-01 and the C-02c channel for confirmation) N ✔ V ✔ E ✔ S ✔ T ✔

### H-06 · Real-time device updates

**Priority:** Must · **Size:** M (5) · **Release:** V4

As a household member, I want device states to update live, So that the mirror always matches reality, even if someone uses a wall switch.

**Actor:** Household member · **Goal:** Accurate state · **Value:** Trust in the dashboard

**Scope:** WebSocket subscription to state\_changed events, throttled rendering, reconnect with full resync.

**Interfaces:** provides live updates inside `SmartHomeApi` and the `home.state` topic (CT-4); uses `/ws/home` · **Modules:** `features/smart-home/services`, `server/ws`

**Acceptance criteria**

1. **Given** a light is switched at the wall, **When** Home Assistant emits the event, **Then** the mirror updates within 2 seconds.
2. **Given** the socket drops, **When** it reconnects, **Then** a full state resync occurs.
3. **Given** many events arrive at once, **When** rendering, **Then** updates are batched to at most one render per 200 ms.

**Edge cases:** Events missed during an outage · auth expiry mid-session · out-of-order events.

**INVEST:** I ⚠ (needs H-01) N ✔ V ✔ E ✔ S ✔ T ✔

### H-07 · Scenes and routines

**Priority:** Should · **Size:** S (3) · **Release:** V4

As a household member, I want to trigger scenes like “Good morning” or “Leaving”, So that many devices change with one action.

**Actor:** Household member · **Goal:** One-step routines · **Value:** Time saved

**Scope:** Scene bar with configured scenes, activateScene(id), success/failure feedback.

**Interfaces:** provides `SmartHomeApi.scenes`, `activateScene` and the `home.scene` handler; uses `/api/home/service` · **Modules:** `features/smart-home`

**Acceptance criteria**

1. **Given** scenes are configured, **When** the scene bar renders, **Then** each scene shows its icon and name.
2. **Given** I activate a scene, **When** sent, **Then** Home Assistant runs it and the mirror confirms.
3. **Given** the scene fails, **When** Home Assistant returns an error, **Then** a failure message shows.

**Edge cases:** Scene with some offline devices (partial success) · long-running scripts · double activation.

**INVEST:** I ⚠ (needs H-01) N ✔ V ✔ E ✔ S ✔ T ✔

### H-08 · Room grouping and favourites

**Priority:** Could · **Size:** S (3) · **Release:** V4

As a household member, I want devices grouped by room with favourites pinned, So that I can find what I use most.

**Actor:** Household member · **Goal:** Organised dashboard · **Value:** Faster access

**Scope:** Room field, grouped layout, favourites list.

**Interfaces:** provides room and favourites fields (`AppSettings.home`, CT-1); uses `SmartHomeApi`, `SettingsApi` · **Modules:** `features/smart-home`, `features/companion/settings`

**Acceptance criteria**

1. **Given** devices have rooms, **When** the dashboard renders, **Then** they are grouped by room.
2. **Given** I mark a device as favourite, **When** saved, **Then** it appears in a pinned section.
3. **Given** a device has no room, **When** rendered, **Then** it appears under “Other”.

**Edge cases:** Renamed rooms · empty rooms hidden · more favourites than fit the screen.

**INVEST:** I ⚠ (needs H-02) N ✔ V ✔ E ✔ S ✔ T ✔

### H-09 · Alert overlays (doorbell, sensors)

**Priority:** Could · **Size:** M (5) · **Release:** V4

As a household member, I want important events like the doorbell shown as a temporary overlay, So that I notice them even when I’m not looking at my phone.

**Actor:** Household member · **Goal:** Be alerted to home events · **Value:** Awareness and safety

**Scope:** Subscribe to chosen events, overlay with message and icon, auto-dismiss, queue.

**Interfaces:** provides `<app-alert-overlay>` and alert event topics; uses `/ws/home` events and the overlay outlet from U-02 · **Modules:** `features/smart-home/alerts`, `layout/mirror-shell`

**Acceptance criteria**

1. **Given** a doorbell event, **When** received, **Then** an overlay shows for 15 seconds.
2. **Given** several events arrive, **When** displayed, **Then** they queue and show one at a time.
3. **Given** the night dim window is active, **When** an overlay shows, **Then** it respects the dim level.

**Edge cases:** Event flood (rate limit) · overlay during TTS or music · camera snapshots are a privacy risk on a mirror others can see (off by default).

**INVEST:** I ⚠ (needs H-06) N ✔ V ✔ E ✔ S ✔ T ✔

### H-10 · Camera feeds

**Priority:** Won’t (this release) · **Size:** L (8) · **Release:** Future

As a household member, I want to view camera feeds on the mirror, So that I can check the front door.

**Actor:** Household member · **Goal:** See cameras · **Value:** Security awareness

**Scope:** Snapshot or stream view. Deferred for privacy, bandwidth and stream-format complexity.

**Interfaces:** (deferred) would provide a camera snapshot endpoint; uses `SmartHomeApi` · **Modules:** `features/smart-home` (future)

**Acceptance criteria**

1. **Given** a camera entity, **When** opened, **Then** a live snapshot shows within 3 seconds.
2. **Given** the stream fails, **When** it errors, **Then** a placeholder shows.
3. **Given** privacy mode is on, **When** active, **Then** no feed is displayed.

**Edge cases:** Unauthorised viewers in the room · high bandwidth on Wi-Fi · authentication on camera URLs.

**INVEST:** I ⚠ N ✔ V ✔ E ⚠ S ⚠ T ✔

---

## V5: Voice Control

### V-01a · Wake word engine integration (split from V-01)

**Priority:** Must · **Size:** M (5) · **Release:** V5

As a household member, I want to say “Hey Mirror” to get its attention, So that it only listens when I address it.

**Actor:** Household member · **Goal:** Hands-free activation · **Value:** Convenience with privacy

**Scope:** On-device wake word engine (e.g. Porcupine), custom keyword, microphone permission handling, state change to listening.

**Interfaces:** provides `WakeWordApi` (CT-2); uses `VoiceApi` · **Modules:** `features/voice/services/wake-word`

**Acceptance criteria**

1. **Given** the mirror is idle, **When** I say the wake word, **Then** the state changes to listening within 500 ms with a chime or indicator.
2. **Given** no wake word is heard, **When** people talk nearby, **Then** no audio leaves the device.
3. **Given** microphone permission is denied, **When** the app starts, **Then** an admin message shows, voice features are disabled and the rest of the app works.

**Edge cases:** Engine licence key management · CPU load on the chosen hardware (S-01) · detection paused while the mirror itself is speaking.

**INVEST:** I ✔ N ✔ V ✔ E ✔ (after S-01) S ✔ T ✔

### V-01b · Wake word tuning and false-activation testing (split from V-01)

**Priority:** Should · **Size:** S (3) · **Release:** V5

As a mirror owner, I want to adjust wake word sensitivity and verify how often it misfires, So that it neither ignores me nor wakes at random.

**Actor:** Mirror owner · **Goal:** Reliable wake word · **Value:** Trust in the voice feature

**Scope:** Sensitivity setting, replay harness for ambient audio, activation log.

**Interfaces:** provides a sensitivity setting and a replay harness; uses `WakeWordApi`, `SettingsApi` · **Modules:** `features/voice`, `tools/wake-replay`

**Acceptance criteria**

1. **Given** 8 hours of recorded ambient audio, **When** replayed at the default sensitivity, **Then** false activations stay at or below the agreed target.
2. **Given** 20 wake utterances from 3 speakers, **When** replayed, **Then** at least 90% are detected.
3. **Given** sensitivity is changed in settings, **When** saved, **Then** it applies without a restart.

**Edge cases:** Noisy kitchens · children’s voices · accents · TV or music playing nearby.

**INVEST:** I ⚠ (needs V-01a) N ✔ V ✔ E ✔ S ✔ T ✔

### V-02 · Speech-to-text

**Priority:** Must · **Size:** M (5) · **Release:** V5

As a household member, I want my spoken command turned into text, So that the mirror can understand what I asked.

**Actor:** Household member · **Goal:** Be understood · **Value:** Natural interaction

**Scope:** Web Speech API SpeechRecognition or backend Whisper/Vosk behind one interface, live transcript signal, silence timeout.

**Interfaces:** provides `SpeechToText` (CT-2); uses `WakeWordApi`, or a push-to-talk command from C-02c · **Modules:** `features/voice/services/stt`

**Acceptance criteria**

1. **Given** the mirror is listening, **When** I speak a 5-second command, **Then** a transcript is available within 2 seconds of the end of speech.
2. **Given** 6 seconds of silence, **When** the timeout elapses, **Then** listening stops and the state returns to idle.
3. **Given** recognition fails or the network is down, **When** it errors, **Then** the user is told and the state returns to idle.

**Edge cases:** Plain Chromium may lack the Google speech service that Chrome has (verify early) · accents and noise · cloud STT sends audio to a third party (disclose, or use a local engine).

**INVEST:** I ⚠ (needs V-01a, or a push trigger from C-02c) N ✔ V ✔ E ✔ (after spike S-02) S ✔ T ✔

### V-03a · Intent parser core and weather intents (split from V-03)

**Priority:** Must · **Size:** M (5) · **Release:** V5

As a household member, I want the mirror to work out what I mean, So that I can speak naturally instead of memorising phrases.

**Actor:** Household member · **Goal:** Natural phrasing · **Value:** Usability

**Scope:** IntentParserService.parse returning VoiceIntent (name, slots, confidence), UNKNOWN handling, confidence threshold, GET\_WEATHER patterns with day and time slots. Testable with text input, no microphone needed.

**Interfaces:** provides `IntentParser` (CT-2) and `VoiceIntent` (CT-1), a pure function testable with text; uses none · **Modules:** `features/voice/services/intent-parser`

**Acceptance criteria**

1. **Given** “what’s the weather tomorrow”, **When** parsed, **Then** the result is GET\_WEATHER with day = tomorrow and confidence of at least 0.8.
2. **Given** an unrecognised phrase, **When** parsed, **Then** the intent is UNKNOWN.
3. **Given** a test set of 25 weather phrasings, **When** evaluated, **Then** at least 90% map to the correct intent and slots.

**Edge cases:** Synonyms and filler words (“uh, could you…”) · low confidence (ask to confirm) · non-English phrasing (out of scope).

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### V-03b · News and media intents (split from V-03)

**Priority:** Should · **Size:** S (3) · **Release:** V5

As a household member, I want to say things like “read the news”, “skip” or “play my podcast”, So that I can control content in my own words.

**Actor:** Household member · **Goal:** Voice content control · **Value:** Convenience

**Scope:** Patterns for READ\_NEWS and MEDIA\_CONTROL (play, pause, stop, next, volume) with show-name slots, context-aware “stop”.

**Interfaces:** provides news and media intent patterns that map to `news.*` and `media.*` commands (CT-4); uses `IntentParser` · **Modules:** `features/voice/services/intent-parser`

**Acceptance criteria**

1. **Given** “read the news”, **When** parsed, **Then** the intent is READ\_NEWS.
2. **Given** “play my podcast”, **When** parsed, **Then** the intent is MEDIA\_CONTROL with action = play and target = podcast.
3. **Given** a test set of 25 phrasings, **When** evaluated, **Then** at least 90% are correct.

**Edge cases:** “Stop” while news is read vs music is playing (use what is active) · show names as slots · similar-sounding show names.

**INVEST:** I ⚠ (needs V-03a framework) N ✔ V ✔ E ✔ S ✔ T ✔

### V-03c · Smart home intents (split from V-03)

**Priority:** Should · **Size:** S (3) · **Release:** V5

As a household member, I want to say things like “turn off the living room lights”, So that I can control my home in my own words.

**Actor:** Household member · **Goal:** Voice home control · **Value:** Convenience and accessibility

**Scope:** Patterns for HOME\_CONTROL (on, off, brightness, scene) with device and room slots; lock commands flagged as needing confirmation.

**Interfaces:** provides home intent patterns that map to `home.*` commands (CT-4); uses `IntentParser` · **Modules:** `features/voice/services/intent-parser`

**Acceptance criteria**

1. **Given** “turn off the living room lights”, **When** parsed, **Then** the intent is HOME\_CONTROL with action = off and device = living room lights.
2. **Given** “dim the bedroom lamp to 30 percent”, **When** parsed, **Then** brightness = 30 is extracted.
3. **Given** a test set of 25 phrasings, **When** evaluated, **Then** at least 90% are correct.

**Edge cases:** Room aliases and plurals · pronouns such as “turn it off” (ask which device) · unlock requests (always flagged).

**INVEST:** I ⚠ (needs V-03a framework) N ✔ V ✔ E ✔ S ✔ T ✔

### V-04 · Command registry

**Priority:** Must · **Size:** S (3) · **Release:** V2 (pulled forward from V5; C-02c and C-05 need it)

As a developer, I want features to register handlers for intents, So that voice control can drive existing services without rewrites.

**Actor:** Developer · **Goal:** Decoupled voice commands · **Value:** Easy to add new commands

**Scope:** CommandRegistryService.register and dispatch, async handlers, error isolation.

**Interfaces:** provides `CommandRegistry` (CT-2); uses `CommandName`, `CommandResult` (CT-4) · **Modules:** `core/commands`

**Acceptance criteria**

1. **Given** a handler is registered for GET\_WEATHER, **When** that intent is dispatched, **Then** it is called with the slots.
2. **Given** no handler exists, **When** dispatched, **Then** a “not supported” result is returned.
3. **Given** a handler throws, **When** dispatched, **Then** the error is caught and spoken as a friendly message.

**Edge cases:** Duplicate registration (explicit replace or error) · slow handlers (timeout) · handler unregistered on component destroy.

**INVEST:** I ✔ N ✔ V ⚠ (enabler) E ✔ S ✔ T ✔

### V-05 · Voice weather queries

**Priority:** Must · **Size:** S (3) · **Release:** V5

As a household member, I want to ask about the weather by voice, So that I get an answer without looking at the screen.

**Actor:** Household member · **Goal:** Spoken forecasts · **Value:** Hands-free information

**Scope:** Intents for today, tomorrow, this afternoon, this week, “will it rain”; spoken answer plus widget highlight.

**Interfaces:** provides the `weather.show` handler and spoken summary; uses `WeatherApi`, `TtsApi`, `CommandRegistry` · **Modules:** `features/voice/handlers`

**Acceptance criteria**

1. **Given** “weather tomorrow”, **When** handled, **Then** the mirror speaks the high, low and conditions in my units and highlights tomorrow’s row.
2. **Given** “will it rain today”, **When** handled, **Then** it answers using the 3-hour rain chances and names the likely time.
3. **Given** a day beyond the forecast range, **When** asked, **Then** it says how many days are available.

**Edge cases:** “Tonight” vs “this evening” · another city (decline, only the configured location is supported) · stale data (mention it).

**INVEST:** I ⚠ (needs V-03a and V-04) N ✔ V ✔ E ✔ S ✔ T ✔

### V-06 · Voice control of news and media

**Priority:** Should · **Size:** M (5) · **Release:** V5

As a household member, I want to say “read the news”, “skip”, “play my podcast” or “volume up”, So that I control content hands-free.

**Actor:** Household member · **Goal:** Voice media control · **Value:** Convenience

**Scope:** Intents mapped to TtsService and MediaPlayerService (read, skip, stop, play, pause, next, volume).

**Interfaces:** provides no new handlers; reuses the `news.*` and `media.*` handlers that the phone remote already uses; uses `CommandRegistry`, `TtsApi`, `PlayerApi` · **Modules:** `features/voice/handlers`

**Acceptance criteria**

1. **Given** “read the news”, **When** handled, **Then** reading starts from the top-ranked story.
2. **Given** “play my podcast” with a followed show, **When** handled, **Then** the newest unplayed episode starts.
3. **Given** “volume up”, **When** handled, **Then** volume rises by 10%.

**Edge cases:** Nothing to play · ambiguous show names · speaking while TTS or music is playing (stop TTS, lower music before listening) · echo of the mirror’s own voice.

**INVEST:** I ⚠ (needs C-05, P-01a, V-03b and V-04) N ✔ V ✔ E ✔ S ✔ T ✔

### V-07 · Voice control of smart home

**Priority:** Should · **Size:** M (5) · **Release:** V5

As a household member, I want to say “turn off the living room lights”, So that I can control my home without a phone.

**Actor:** Household member · **Goal:** Voice home control · **Value:** Convenience and accessibility

**Scope:** Device and room name matching, on/off/brightness/scene intents, spoken confirmation.

**Interfaces:** provides spoken confirmations for `home.*` commands; uses `SmartHomeApi`, `CommandRegistry`, `TtsApi` · **Modules:** `features/voice/handlers`

**Acceptance criteria**

1. **Given** a light named “living room”, **When** I say “turn off the living room lights”, **Then** it turns off and the mirror confirms.
2. **Given** “turn on the light” with several lights, **When** handled, **Then** the mirror asks which one.
3. **Given** “unlock the front door”, **When** handled, **Then** confirmation through H-05 is required; voice alone never unlocks.

**Edge cases:** Fuzzy name matching and aliases · unknown device (“I couldn’t find that”) · Home Assistant offline · guests triggering commands.

**INVEST:** I ⚠ (needs H-03, H-05, V-03c and V-04) N ✔ V ✔ E ✔ S ✔ T ✔

### V-08 · Listening indicator and spoken feedback

**Priority:** Must · **Size:** S (3) · **Release:** V5

As a household member, I want to see when the mirror is listening and hear or read its response, So that I know it heard me.

**Actor:** Household member · **Goal:** Clear interaction feedback · **Value:** Trust and usability

**Scope:** Visual states (idle, listening, processing, speaking), live transcript, TTS confirmations, auto-hide.

**Interfaces:** provides `<app-listening-indicator>`; uses `VoiceApi.state` and `transcript` · **Modules:** `features/voice/components`

**Acceptance criteria**

1. **Given** the wake word is heard, **When** listening starts, **Then** the indicator appears within 200 ms.
2. **Given** I am speaking, **When** speech is recognised, **Then** the transcript updates live.
3. **Given** the response finishes, **When** 5 seconds pass, **Then** the indicator and transcript fade out.

**Edge cases:** Very long transcripts · indicator brightness on a mirror (subtle, white on black) · overlap with news TTS.

**INVEST:** I ⚠ (needs V-01a and V-02) N ✔ V ✔ E ✔ S ✔ T ✔

### V-09 · Microphone mute and privacy

**Priority:** Must · **Size:** S (2) · **Release:** V5

As a mirror owner, I want to mute the microphone completely and see that it is muted, So that I can be sure the mirror is not listening.

**Actor:** Mirror owner · **Goal:** Control over listening · **Value:** Privacy

**Scope:** Software mute that stops the audio stream, persistent muted indicator, setting survives restarts. A physical switch is optional.

**Interfaces:** provides `VoiceApi.muted` and the `voice.mute`, `voice.unmute` commands (CT-4); uses `WakeWordApi`, `SettingsApi` · **Modules:** `features/voice`

**Acceptance criteria**

1. **Given** mute is on, **When** I speak, **Then** no audio is captured and the muted indicator is visible.
2. **Given** I unmute, **When** applied, **Then** wake word detection resumes within 2 seconds.
3. **Given** a restart, **When** the app loads, **Then** the previous mute state is kept.

**Edge cases:** Mute toggled during active listening · OS-level microphone permission revoked · mute must be reachable without voice (companion page or key).

**INVEST:** I ✔ N ✔ V ✔ E ✔ S ✔ T ✔

### V-10 · Recognition errors and reprompts

**Priority:** Should · **Size:** S (2) · **Release:** V5

As a household member, I want a helpful reply when the mirror doesn’t understand, So that I know what to do next.

**Actor:** Household member · **Goal:** Recover from misunderstandings · **Value:** Less frustration

**Scope:** Spoken and visual fallback messages, one retry, example commands.

**Interfaces:** provides fallback prompts and a retry policy; uses `IntentParser`, `TtsApi`, `VoiceApi` · **Modules:** `features/voice`

**Acceptance criteria**

1. **Given** an empty or unclear transcript, **When** processed, **Then** the mirror says “Sorry, I didn’t catch that” and listens once more.
2. **Given** two failures in a row, **When** the second occurs, **Then** the state returns to idle.
3. **Given** an unsupported command, **When** parsed as UNKNOWN, **Then** the mirror suggests two example commands.

**Edge cases:** Endless retry loops · background speech mistaken for commands · retry prompt overlapping with other audio.

**INVEST:** I ⚠ (needs V-02 and V-03a) N ✔ V ✔ E ✔ S ✔ T ✔

### V-11 · LLM-based intent understanding

**Priority:** Won’t (this release) · **Size:** L (8) · **Release:** Future

As a household member, I want to speak in free-form sentences, So that I don’t have to use specific phrases.

**Actor:** Household member · **Goal:** Natural conversation · **Value:** Flexibility

**Scope:** Replace or augment the rule-based parser with an LLM behind the same IntentParserService interface. Deferred for latency, cost and privacy.

**Interfaces:** (deferred) would provide `LlmIntentParser` implementing `IntentParser`; uses `IntentParser` · **Modules:** `features/voice/services` (future)

**Acceptance criteria**

1. **Given** an unusual phrasing, **When** parsed, **Then** the correct intent and slots are returned.
2. **Given** the LLM is unavailable, **When** parsing, **Then** the rule-based parser is used.
3. **Given** the response takes over 3 seconds, **When** timing out, **Then** the mirror falls back and says so.

**Edge cases:** Hallucinated device names · sending household speech to a third party · cost spikes.

**INVEST:** I ✔ N ✔ V ✔ E ⚠ S ⚠ T ⚠ (non-deterministic output needs test sets)

---

## Backlog summary

| Release | Stories | Must | Should | Could | Won’t | Points (excl. Won’t) |
| --- | --- | --- | --- | --- | --- | --- |
| Foundations | 8 | 6 | 2 | 0 | 0 | 38 |
| Spikes | 3 | 3 | 0 | 0 | 0 | 9 |
| V1 | 14 | 10 | 3 | 1 | 0 | 49 |
| V2 | 17 | 7 | 7 | 2 | 1 | 71 |
| V3 | 12 | 5 | 6 | 1 | 0 | 44 |
| V4 | 10 | 4 | 3 | 2 | 1 | 39 |
| V5 | 13 | 6 | 6 | 0 | 1 | 44 |
| **Total** | **77** | **41** | **27** | **6** | **3** | **294** |

The first version of this backlog had 60 stories and 256 points. Splitting oversized stories and adding spikes and the V2 remote added 14 stories and 23 points. Making the Angular web-app assumptions explicit added 3 foundation stories and 15 points.

## INVEST findings and changes applied

Every INVEST finding is now applied: nine oversized stories are split, the input gap is closed in V2, and three spikes cover the estimation risks.

| Finding | Change made | Stories |
| --- | --- | --- |
| **Small ⚠**: stories too large for one sprint | Split into smaller stories that each deliver value | C-02 → C-02a/b/c · C-03 → C-03a/b · C-08 → C-08a/b · C-09 → C-09a/b · P-01 → P-01a/b · P-06 → P-06a/b/c · V-01 → V-01a/b · V-03 → V-03a/b/c |
| **Input-channel gap**: no touch on the mirror, so V2–V4 had no way to be operated before voice | Pairing (C-02a) and a minimal remote channel (C-02c) are now Must stories in V2. P-09 shrank to the media panel; C-04, C-05, P-02, H-03 and H-05 now point to the C-02c channel | C-02a, C-02c, P-09 |
| **Independent ⚠**: chains of dependencies | Enablers are paired with a user-facing story in the same sprint (P-01a with P-02 and P-05). Dependency notes updated to the split IDs | P-01a, V-04, V-03a |
| **Estimable ⚠**: unknowns in hardware, speech and data sources | Three time-boxed spikes with decision records. Dependent stories now read “E ✔ (after spike)” | S-01, S-02, S-03 |

**Remaining dependencies (acceptable ordering, not defects):** P-01a underpins P-02 to P-08. V-04 (pulled forward to V2) underpins C-02c, C-05, P-02, H-03 and V-05 to V-07. V-03a underpins V-05 to V-10. H-01 underpins all other H stories. C-02a underpins C-02b, C-02c and P-06a.

**Suggested story order:** S-03 → S-01 → F-06 → F-08 → F-01 → F-04 → F-05 → U-02 → W-04/W-01 → W-02/W-03 → W-07 → N-01/N-02 → F-02/F-03/F-07 (V1 done). S-02 before V2. V2: V-04 → C-01 → C-02a → C-02c → C-03a → C-03b → C-05 → C-02b. V3: P-01a with P-02 and P-05 → P-06a → P-06b. V4: H-01 first. V5: V-02 → V-03a → V-05 before V-01a, so voice can be tested with push-to-talk from the C-02c remote.
