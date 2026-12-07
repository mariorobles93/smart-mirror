"""Tiny helpers shared by build_index.py and next_story.py (no third-party deps)."""
import re
from pathlib import Path

PRIORITY_RANK = {"Must": 0, "Should": 1, "Could": 2, "Won't": 3}


def read_front_matter(path):
    text = Path(path).read_text(encoding="utf-8")
    m = re.match(r"---\n(.*?)\n---\n", text, re.S)
    fm = {}
    for line in m.group(1).splitlines():
        k, _, v = line.partition(":")
        v = v.strip().strip('"')
        if v.startswith("[") and v.endswith("]"):
            fm[k.strip()] = [x.strip() for x in v[1:-1].split(",") if x.strip()]
        else:
            fm[k.strip()] = v
    fm["size"] = int(fm["size"])
    fm["wave"] = int(fm["wave"])
    return fm


def load_stories(root="."):
    sdir = Path(root) / "docs/backlog/stories"
    return {p.stem: read_front_matter(p) for p in sorted(sdir.glob("*.md"))}


def sort_key(s):
    return (s["wave"], PRIORITY_RANK[s["priority"]], s["id"])
