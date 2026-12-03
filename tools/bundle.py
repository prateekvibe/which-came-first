#!/usr/bin/env python3
"""Inline style.css, data.js and game.js into one self-contained which-came-first.html."""
from pathlib import Path
root = Path(__file__).resolve().parent.parent
h = (root / "index.html").read_text(encoding="utf-8")
for tag, f in [('<link rel="stylesheet" href="style.css" />', "style.css"),
               ('<script src="data.js"></script>', "data.js"), ('<script src="game.js"></script>', "game.js")]:
    assert tag in h, tag
    body = (root / f).read_text(encoding="utf-8")
    h = h.replace(tag, f"<style>\n{body}\n</style>" if f.endswith(".css") else f"<script>\n{body}\n</script>")
out = root / "which-came-first.html"
out.write_text(h, encoding="utf-8")
print(f"wrote {out} ({out.stat().st_size // 1024} KB)")
