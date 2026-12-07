# Tests

| What | Command | Where |
| --- | --- | --- |
| Unit tests (Vitest, jsdom) | `npm test`, `npm run test:coverage` | `src/**/*.spec.ts` |
| Proxy routes and mock API (node:test) | `npm run test:server` | `server/**/*.test.mjs`, `tests/**/*.test.mjs` |
| Kiosk launcher | `npm run test:kiosk` | `ops/kiosk/` |
| End-to-end (Playwright) | `npm run e2e` | `e2e/` |
| Fixture and e2e type-check | `npm run tests:check` | `tests/fixtures/`, `e2e/` |

CI (`.github/workflows/ci.yml`) runs all of them, plus lint and the production build, on every pull request and push to `main`.

## End-to-end tests
- They run against the **production build** served by `tests/mock-api/server.mjs` on port 4300, which also answers `/api` from `tests/fixtures/` and runs the real `/api/settings` route on a temp file. `npm run e2e` builds first; to rerun without building, `npx playwright test -c e2e/playwright.config.ts`.
- Browser: CI installs Playwright's Chromium. Locally either run `npx playwright install chromium` once, or use an installed browser: `$env:PW_CHANNEL='chrome'` (PowerShell) or `PW_CHANNEL=chrome` (bash), also `msedge`.
- Import `test` and `expect` from `e2e/fixtures.ts`, not from `@playwright/test`. It fails a test on any console error and on any request to a host other than the mock server (those are aborted), so e2e always runs offline and never spends API quota.
- Viewport 1080x1920, time zone Europe/London, locale en-GB. For time, use `page.clock` (`install`, then `pauseAt` / `fastForward`); never wait on real timers. DST dates for Europe/London: last Sunday of March 01:00 UTC, last Sunday of October 01:00 UTC.
- No pixel screenshots: assert on roles, text, sizes and computed styles, so font rendering differences between machines cannot fail a run.
- New mocked routes go in `MOCK_ROUTES` with a fixture; `mock-api.test.mjs` fails if the route is not declared in `contracts/openapi.yaml` (CT-3).

## Unit tests
- Browser APIs sit behind injectable services; replace them in `TestBed` (`MemoryStore` for `LocalStore`, fakes in `core/offline/testing.ts`). HTTP goes through `provideHttpClientTesting()`.
- Timers: `vi.useFakeTimers()` and `vi.setSystemTime(...)`; restore with `vi.useRealTimers()` in `afterEach`.

## Acceptance criteria traceability (F-08 AC3)
- Every acceptance criterion gets an automated test whose name starts with `ACn:` (unit, node or e2e), e.g. `it('AC2: an invalid value is rejected ...')`.
- A criterion that needs a person or a device (timing on the kiosk, audio, a real account) is written up in the story file under `## Manual tests`: steps, expected result, and who checked it on which date.
- Reviewers check that each criterion has one or the other before setting `status: done`.

## Making CI block merges
The workflow reports a check named `ci`. In GitHub: Settings > Branches > add a rule for `main` > require a pull request and require the status check `ci` to pass.
