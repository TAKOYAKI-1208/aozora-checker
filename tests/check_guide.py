#!/usr/bin/env python3
"""Static checks for the built usage guide (aozora-guide.html).

Usage (from the repository root):
    python tests/check_guide.py
    python tests/check_guide.py --file dist/aozora-guide.html --tool-href aozora.html
"""

import argparse
import pathlib
import re
import sys
from html.parser import HTMLParser

ROOT = pathlib.Path(".")
GUIDE = ROOT / "aozora-guide.html"

SECTIONS = ["start", "screen", "input", "result", "categories", "workflow", "faq", "privacy"]
CATEGORIES = ["cat-ruby", "cat-note", "cat-kana", "cat-half", "cat-jis"]


class Collector(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids = []
        self.anchors = []
        self.links = []
        self.scripts = []
        self.styles = 0
        self.in_title = False
        self.title = ""
        self.html_lang = None

    def handle_starttag(self, tag, attrs):
        d = dict(attrs)
        if tag == "html":
            self.html_lang = d.get("lang")
        if "id" in d:
            self.ids.append(d["id"])
        if tag == "a":
            self.anchors.append(d)
            self.links.append(d.get("href", ""))
        if tag == "script":
            self.scripts.append(d)
        if tag == "style":
            self.styles += 1
        if tag == "link":
            self.links.append(d.get("href", ""))
        if tag == "title":
            self.in_title = True

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data


def main() -> int:
    parser_args = argparse.ArgumentParser(description="Static checks for the built usage guide.")
    parser_args.add_argument("--file", default=str(GUIDE), help="guide HTML file to check (default: aozora-guide.html)")
    parser_args.add_argument("--tool-href", default="index.html", help="expected href of the guide's tool links")
    args = parser_args.parse_args()

    guide_path = pathlib.Path(args.file)
    results = []

    def check(name, ok, detail=""):
        results.append((name, bool(ok), detail))

    if not guide_path.is_file():
        print("error: guide file not found. Run: python tools/build.py", file=sys.stderr)
        return 1

    html = guide_path.read_text(encoding="utf-8")
    parser = Collector()
    parser.feed(html)
    ids = set(parser.ids)

    check("guide is a standalone Japanese HTML document",
          html.startswith("<!DOCTYPE html>") and parser.html_lang == "ja" and 'charset="UTF-8"' in html)
    check("guide has a viewport meta and a descriptive title",
          'name="viewport"' in html and "使い方ガイド" in parser.title, parser.title)
    check("guide keeps the no-network CSP",
          "default-src 'none'" in html and "connect-src 'none'" in html and "script-src 'unsafe-inline'" in html)
    check("no unresolved build placeholders remain", not re.search(r"__[A-Z0-9_]+__", html),
          ", ".join(sorted(set(re.findall(r"__[A-Z0-9_]+__", html)))))
    check("fonts are embedded (no external font files)",
          html.count("url(data:font/woff2;base64,") == 3 and not re.search(r"fonts/[A-Za-z0-9_.-]+\.woff2", html))
    check("no external network references are present",
          not re.search(r'(?:src|href)\s*=\s*"(?:https?:)?//', html) and "@import" not in html
          and "url(http" not in html)
    check("all scripts and styles are inline",
          parser.styles == 1 and len(parser.scripts) == 2
          and all("src" not in s for s in parser.scripts), parser.scripts)

    missing_sections = [s for s in SECTIONS if s not in ids]
    check("all eight sections exist", not missing_sections, missing_sections)
    toc = [a.get("href", "")[1:] for a in parser.anchors if a.get("class", "").startswith("toc-link") and a.get("href", "").startswith("#")]
    check("the table of contents links to all eight sections", toc == SECTIONS, toc)

    missing_targets = sorted({href[1:] for href in parser.links
                              if href.startswith("#") and href[1:] not in ids})
    check("every in-page anchor resolves to an element", not missing_targets, missing_targets)

    missing_cats = [c for c in CATEGORIES if c not in ids]
    check("all five check categories are documented", not missing_cats, missing_cats)

    tool_links = [a for a in parser.anchors if a.get("href") == args.tool_href]
    check(f"every 'open tool' link targets {args.tool_href} in a new tab",
          len(tool_links) == 3
          and all(a.get("target") == "_blank" and "noopener" in (a.get("rel") or "").split() for a in tool_links),
          tool_links)
    check("the tools list link is present", any(href == "tools.html" for href in parser.links))
    check("feedback links sit in the footer, FAQ and 08 DATA & THEME",
          'href="aozora-feedback.html"' in html
          and re.search(r'<div class="guide-footer-actions">.*?href="aozora-feedback\.html"', html, re.S) is not None
          and re.search(r'<section class="g-section" id="faq">.*?href="aozora-feedback\.html"', html, re.S) is not None
          and re.search(r'<section class="g-section" id="privacy">.*?href="aozora-feedback\.html"', html, re.S) is not None)

    required_text = [
        "凡例・奥付を除外する", "問題の種類", "警告レベル", "本文ハイライト", "問題一覧",
        "STALE", "NO ISSUES", "NO MATCH", "自動判別", "TextDecoder",
        "ルビ", "注記", "かな混在", "半角文字", "JIS X 0208外", "CP932", "darkModeEnabled",
        "connect-src 'none'", "見分け",
    ]
    missing_text = [t for t in required_text if t not in html]
    check("guide covers the UI items and check categories", not missing_text, missing_text)

    failed = [r for r in results if not r[1]]
    for name, ok, detail in results:
        print(("PASS " if ok else "FAIL ") + name + (f" | {detail}" if (detail and not ok) else ""))
    print(f"{len(results) - len(failed)} passed, {len(failed)} failed")
    return 0 if not failed else 1


if __name__ == "__main__":
    raise SystemExit(main())
