#!/usr/bin/env python3
"""Build the single-file Aozora Checker (index.html), its usage guide (aozora-guide.html)
and the feedback page (aozora-feedback.html).

Usage (from the repository root):
    python tools/build.py
    python tools/build.py --tool-href aozora.html --out-dir dist   # public-site variant
"""

import argparse
import base64
import json
import sys
from pathlib import Path

ROOT = Path(".")
SRC = ROOT / "src"
FONTS = ROOT / "fonts"

FONT_FILES = {
    "__FONT_INTER__": "Inter-Variable.woff2",
    "__FONT_PLEX_400__": "IBMPlexMono-400.woff2",
    "__FONT_PLEX_600__": "IBMPlexMono-600.woff2",
}

TOOL_PLACEHOLDERS = (
    *FONT_FILES.keys(),
    "__JIS_B64__",
    "__CP932_B64__",
    "/*__STYLE__*/",
    "/*__SCRIPT__*/",
)

GUIDE_PLACEHOLDERS = (
    *FONT_FILES.keys(),
    "/*__STYLE__*/",
    "/*__SCRIPT__*/",
    "__TOOL_HREF__",
)

# The feedback page combines its own form script with the guide's theme/cursor/TOC script.
# feedback.js comes first so the Google Forms CONFIG object sits at the top of the built script.
FEEDBACK_PLACEHOLDERS = GUIDE_PLACEHOLDERS


def embed_fonts(css: str) -> str:
    for placeholder, filename in FONT_FILES.items():
        encoded = base64.b64encode((FONTS / filename).read_bytes()).decode("ascii")
        css = css.replace(placeholder, encoded)
    return css


def build_tool() -> str:
    tpl = (SRC / "template.html").read_text(encoding="utf-8")
    style = embed_fonts((SRC / "style.css").read_text(encoding="utf-8"))
    core = (SRC / "core.js").read_text(encoding="utf-8")
    ui = (SRC / "ui.js").read_text(encoding="utf-8")
    tables = json.loads((SRC / "tables.json").read_text(encoding="utf-8"))

    core = core.replace("__JIS_B64__", tables["jis"]).replace("__CP932_B64__", tables["cp932"])

    script = core + "\n" + ui
    if "</script" in script.lower():
        raise SystemExit("error: script contains a closing </script tag")

    for ph in TOOL_PLACEHOLDERS:
        if ph in style or ph in script:
            raise SystemExit(f"error: unresolved placeholder {ph}")

    html = tpl.replace("/*__STYLE__*/", style.strip()).replace("/*__SCRIPT__*/", script.strip())

    for ph in TOOL_PLACEHOLDERS:
        if ph in html:
            raise SystemExit(f"error: unresolved placeholder {ph}")
    return html


def build_guide(tool_href: str) -> str:
    tpl = (SRC / "guide.html").read_text(encoding="utf-8")
    style = embed_fonts((SRC / "guide.css").read_text(encoding="utf-8"))
    script = (SRC / "guide.js").read_text(encoding="utf-8")

    if "</script" in script.lower():
        raise SystemExit("error: guide script contains a closing </script tag")
    if "</style" in style.lower():
        raise SystemExit("error: guide style contains a closing </style tag")

    for ph in (*FONT_FILES.keys(), "/*__STYLE__*/", "/*__SCRIPT__*/"):
        if ph in style or ph in script:
            raise SystemExit(f"error: unresolved placeholder {ph}")

    html = (
        tpl.replace("/*__STYLE__*/", style.strip())
        .replace("/*__SCRIPT__*/", script.strip())
        .replace("__TOOL_HREF__", tool_href)
    )

    for ph in GUIDE_PLACEHOLDERS:
        if ph in html:
            raise SystemExit(f"error: unresolved placeholder {ph}")
    return html


def build_feedback(tool_href: str) -> str:
    tpl = (SRC / "feedback.html").read_text(encoding="utf-8")
    guide_css = (SRC / "guide.css").read_text(encoding="utf-8")
    feedback_css = (SRC / "feedback.css").read_text(encoding="utf-8")
    style = embed_fonts(guide_css.rstrip() + "\n\n" + feedback_css.lstrip())

    feedback_js = (SRC / "feedback.js").read_text(encoding="utf-8").strip()
    guide_js = (SRC / "guide.js").read_text(encoding="utf-8").strip()
    script = feedback_js + "\n\n" + guide_js

    if "</script" in script.lower():
        raise SystemExit("error: feedback script contains a closing </script tag")
    if "</style" in style.lower():
        raise SystemExit("error: feedback style contains a closing </style tag")

    for ph in (*FONT_FILES.keys(), "/*__STYLE__*/", "/*__SCRIPT__*/"):
        if ph in style or ph in script:
            raise SystemExit(f"error: unresolved placeholder {ph}")

    html = (
        tpl.replace("/*__STYLE__*/", style.strip())
        .replace("/*__SCRIPT__*/", script.strip())
        .replace("__TOOL_HREF__", tool_href)
    )

    for ph in FEEDBACK_PLACEHOLDERS:
        if ph in html:
            raise SystemExit(f"error: unresolved placeholder {ph}")
    return html


def main() -> int:
    parser = argparse.ArgumentParser(description="Build the Aozora Checker, its usage guide and feedback page.")
    parser.add_argument(
        "--tool-href",
        default="index.html",
        help="Link target used by the guide's tool buttons (default: index.html; use aozora.html for the public site).",
    )
    parser.add_argument(
        "--out-dir",
        default=".",
        help="Directory to write index.html and aozora-guide.html into (default: repository root).",
    )
    args = parser.parse_args()

    if (
        not (SRC / "template.html").is_file()
        or not (SRC / "guide.html").is_file()
        or not (SRC / "feedback.html").is_file()
    ):
        print(
            "error: run this script from the repository root: python tools/build.py",
            file=sys.stderr,
        )
        return 1

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    tool_html = build_tool()
    tool_path = out_dir / "index.html"
    tool_path.write_text(tool_html, encoding="utf-8", newline="\n")
    print(f"written {tool_path.resolve()} ({len(tool_html)} chars)")

    guide_html = build_guide(args.tool_href)
    guide_path = out_dir / "aozora-guide.html"
    guide_path.write_text(guide_html, encoding="utf-8", newline="\n")
    print(f"written {guide_path.resolve()} ({len(guide_html)} chars)")

    feedback_html = build_feedback(args.tool_href)
    feedback_path = out_dir / "aozora-feedback.html"
    feedback_path.write_text(feedback_html, encoding="utf-8", newline="\n")
    print(f"written {feedback_path.resolve()} ({len(feedback_html)} chars)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
