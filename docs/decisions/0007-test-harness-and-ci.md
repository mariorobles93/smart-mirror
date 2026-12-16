# 0007: Test harness, end-to-end runner and CI

- Status: accepted
- Date: 2026-12-06
- Story: F-08

## Decision
New dev dependencies, pinned exactly:

| Dependency | Version | Why |
| --- | --- | --- |
| @playwright/test | 1.65.2 | End-to-end runner. Chosen over Cypress: built-in fake clock (`page.clock`), per-context time zone and locale, request interception, runs headless Chromium in CI without a paid service, and can drive an installed Chrome/Edge locally (`PW_CHANNEL`), so developers need not download a browser. |
| @vitest/coverage-v8 | 5.1.2 | Coverage provider for the existing Vitest runner (`ng test --coverage`); same version as vitest. |

- **e2e runs the production build** behind `tests/mock-api/server.mjs` (static files + fixture `/api` + the real F-05 settings route), not `ng serve`: closer to the kiosk, no dev server port clashes, no :3000 proxy needed. One port (4300).
- **Offline by construction**: the shared e2e fixture aborts and fails on any request leaving the mock host, and on console errors. A self-test (`test.fail()`) proves the guard trips.
- **No visual snapshots** for now: font rendering differs between machines; layout is checked through sizes and computed styles. Revisit if a story needs pixel checks (then pin a Docker image for snapshots).
- **Time**: fixed `Europe/London` (has DST) and `en-GB` in e2e; CI also sets `TZ=Europe/London` for unit tests. Fake clocks only.
- **OpenAPI check** is structural for now: every mocked route must be declared in `contracts/openapi.yaml`. Schema-level validation follows when F-04 fills in response schemas.
- **No `@types/node`**: e2e config reads `process.env` through a one-line ambient declaration, as `src/testing/node-fs.d.ts` does.
- **CI**: GitHub Actions, single `ci` job on Ubuntu, Node 24, `npm ci`, artifacts for coverage and (on failure) the Playwright report and traces.

## Consequences
- Merge blocking needs the repository on GitHub with a branch rule requiring the `ci` check (a human step; there is no remote yet).
- Upgrading Playwright changes the browser build; run `npx playwright install chromium` again locally if not using `PW_CHANNEL`.
