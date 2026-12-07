#!/usr/bin/env python3
"""Print stories that are ready: status todo, every `needs` story done, not Won't.
Usage: python3 tools/next_story.py [repo_root] [--all]   (default shows the first 5)"""
import sys
from backlog_lib import load_stories, sort_key

args = [a for a in sys.argv[1:] if not a.startswith("--")]
root = args[0] if args else "."
stories = load_stories(root)
ready = [s for s in stories.values()
         if s["status"] == "todo" and s["priority"] != "Won't"
         and all(stories[n]["status"] == "done" for n in s["needs"])]
ready.sort(key=sort_key)
for s in (ready if "--all" in sys.argv else ready[:5]):
    print("%-6s wave %d  %-6s %2d pts  %s" % (s["id"], s["wave"], s["priority"], s["size"], s["title"]))
if not ready:
    print("nothing ready (all done, or blocked)")
