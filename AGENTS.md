# Smart Mirror: project guide

## What this is
Angular single-page web app (run full-screen in kiosk Chromium) plus a small Node proxy. Weather, news, media, smart home, voice. Backlog: docs/backlog/.

## Claude Code
Work one story at a time. Plan first for any story of 5 points or more.
After finishing: run the full checks (below), set `status: done` in the story file, run `python3 tools/build_index.py .`, then stop and summarise.
Never read docs/backlog/full-backlog.md unless a story file says to.

## Autonomous mode
Applies when the prompt says "autonomous mode" (e.g. from tools/auto_backlog.ps1). It overrides "plan first" and "stop and summarise" above.
- Pick the story with `python tools/next_story.py .` (first line). Don't touch stories that are in-progress or blocked.
- Stories of 5+ points: write the plan into the story file under `## Plan`, then go on. No plan mode, no waiting for approval.
- Make design decisions yourself. Record each non-obvious one in docs/decisions/NNNN-<slug>.md (same format as 0001), and always for a new dependency.
- When done (full checks, `status: done`, build_index): `git add` only the files this story touched (never `git add -A`) and commit as `<ID>: <title>` with a short body of what changed. Never push, never rewrite history.
- If you can't finish, set `status: blocked`, add a `## Blocked` section saying why and what a human must do, run build_index, and commit that as `<ID>: blocked`. Block when: any of the full checks still fails after 3 fix attempts; the story needs hardware, a real secret, an account, or a human check on a device; or a contract would change non-additively.
- Do exactly one story per run, then exit with a two-line summary.

## How to pick work
1. Open docs/backlog/index.md. Take the lowest-wave story with status todo whose `needs` are all done (see deps.yaml).
2. Load only: this file, the story file, the contracts it names, the folders listed in its `modules`.
3. Set status to in-progress. When finished, set it to done.

## Commands
npm ci | npm start (app :4200, proxy :3000) | npm test | npm run e2e | npm run lint | npm run build | npm run contracts:check

Full checks (the same steps CI runs; run all of them before marking a story done, whatever the story touched):
`npm run lint`, `npm run contracts:check`, `npm run tests:check`, `npm test`, `npm run test:server`, `npm run test:kiosk`, `npm run build`, `npm run e2e`.
For e2e on Windows without Playwright's own browser, set `$env:PW_CHANNEL='chrome'` first. If a change breaks an existing test that encodes an outdated assumption, update that test in the same commit and say so in the commit body.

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
