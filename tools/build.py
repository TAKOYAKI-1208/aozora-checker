#!/usr/bin/env python3
"""Build the single-file Aozora Checker (index.html).

Usage (from the repository root):
    python tools/build.py
"""

import base64
import json
import sys
from pathlib import Path

ROOT = Path(".")
SRC = ROOT / "src"
FONTS = ROOT / "fonts"
OUT = ROOT / "index.html"

FONT_FILES = {
    "__FONT_INTER__": "Inter-Variable.woff2",
    "__FONT_PLEX_400__": "IBMPlexMono-400.woff2",
    "__FONT_PLEX_600__": "IBMPlexMono-600.woff2",
}

PLACEHOLDERS = (
    *FONT_FILES.keys(),
    "__JIS_B64__",
    "__CP932_B64__",
    "/*__STYLE__*/",
    "/*__SCRIPT__*/",
)


def main() -> int:
    if not (SRC / "template.html").is_file():
        print(
            "error: run this script from the repository root: python tools/build.py",
            file=sys.stderr,
        )
        return 1

    tpl = (SRC / "template.html").read_text(encoding="utf-8")
    style = (SRC / "style.css").read_text(encoding="utf-8")
    core = (SRC / "core.js").read_text(encoding="utf-8")
    ui = (SRC / "ui.js").read_text(encoding="utf-8")
    tables = json.loads((SRC / "tables.json").read_text(encoding="utf-8"))

    for placeholder, filename in FONT_FILES.items():
        encoded = base64.b64encode((FONTS / filename).read_bytes()).decode("ascii")
        style = style.replace(placeholder, encoded)

    core = core.replace("__JIS_B64__", tables["jis"]).replace("__CP932_B64__", tables["cp932"])

    script = core + "\n" + ui
    if "</script" in script.lower():
        raise SystemExit("error: script contains a closing </script tag")

    for ph in PLACEHOLDERS:
        if ph in style or ph in script:
            raise SystemExit(f"error: unresolved placeholder {ph}")

    html = tpl.replace("/*__STYLE__*/", style.strip()).replace("/*__SCRIPT__*/", script.strip())

    for ph in PLACEHOLDERS:
        if ph in html:
            raise SystemExit(f"error: unresolved placeholder {ph}")

    OUT.write_text(html, encoding="utf-8", newline="\n")
    print(f"written {OUT.resolve()} ({len(html)} chars)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
