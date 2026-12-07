# Smart Mirror: project guide

## What this is
Angular single-page web app (run full-screen in kiosk Chromium) plus a small Node proxy. Weather, news, media, smart home, voice. Backlog: docs/backlog/.

## Claude Code
Work one story at a time. Plan first for any story of 5 points or more.
After finishing: run tests and lint, set `status: done` in the story file, run `python3 tools/build_index.py .`, then stop and summarise.
Never read docs/backlog/full-backlog.md unless a story file says to.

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
