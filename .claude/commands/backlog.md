---
description: Work the backlog in autonomous mode, one story after another (optional: max stories, default 5)
---
Work the Smart Mirror backlog in autonomous mode, following the "Autonomous mode" section of `AGENTS.md` exactly.
Stop after $ARGUMENTS stories (if that is empty, stop after 5) or when nothing is ready, whichever comes first.

Before starting: make sure you're on branch `auto/backlog` (create it from the current branch if it doesn't exist; never work on `main`) and that `tools/auto_backlog.ps1` isn't also running. Leave S-01 alone; it's the user's.

Loop:
1. Run `python tools/next_story.py .` and take the first ready story. Skip stories that are in-progress or blocked.
2. Load only `AGENTS.md`, that story file, the contracts it names and the folders in its `modules`. Don't read `docs/backlog/full-backlog.md`.
3. Set its status to in-progress. For a story of 5+ points, write the plan into the story file under `## Plan` and carry on; don't wait for approval.
4. Implement it. Make design decisions yourself and record each one in `docs/decisions/` (same format as 0001). Always record a new dependency there.
5. Finish it: tests, lint, `status: done`, `python tools/build_index.py .`. Then `git add` only that story's files and commit as `<ID>: <title>`. Never push, never rewrite history.
6. If it can't be finished, mark it `status: blocked` with a `## Blocked` section saying why and what a human must do, run build_index, and commit as `<ID>: blocked`. Reasons to block: tests still failing after 3 fix attempts; it needs hardware, a real account or secret, or a person checking a device; or a contract would change non-additively.
7. Write a two-line note on that story, then go back to step 1.

Finish with a short table: each story, done or blocked, and its commit hash.
