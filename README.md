# Smart Mirror: backlog repo

Starter layout for building the Angular smart mirror with small, self-contained stories.

- `AGENTS.md`: project guide, loaded with every story (about 700 tokens).
- `contracts/`: shared models, service interfaces, proxy API skeleton and command protocol (CT-1 to CT-4). Type-checks under `tsc --strict`.
- `docs/backlog/stories/`: one file per story (77), each with front matter (`needs`, `wave`, `status`, `contracts`, `modules`).
- `docs/backlog/deps.yaml`: dependency graph. `docs/backlog/index.md`: generated status table.
- `docs/backlog/full-backlog.md`: the full document, including the INVEST evaluations that story files leave out.

## Tools (Python 3, no dependencies)

    python3 tools/next_story.py .           # what is ready now (add --all for every ready story)
    python3 tools/build_index.py .          # regenerate docs/backlog/index.md after changing a status
    python3 tools/split_backlog.py docs/backlog/full-backlog.md .   # re-split after the backlog doc changes (keeps statuses)

Work a story: run `next_story.py`, load `AGENTS.md`, that story file, the contracts it names and the folders in its `modules`, set `status: in-progress`, then `done`, then rebuild the index.
