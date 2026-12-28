#!/usr/bin/env python3
"""Static checks for the built feedback page (aozora-feedback.html) and its links.

Usage (from the repository root):
    python tests/check_feedback.py
    python tests/check_feedback.py --file dist/aozora-feedback.html --tool-href aozora.html \
        --tool-file dist/index.html --guide-file dist/aozora-guide.html
"""

import argparse
import pathlib
import re
import sys
from html.parser import HTMLParser

ROOT = pathlib.Path(".")
FEEDBACK = ROOT / "aozora-feedback.html"
TOOL = ROOT / "index.html"
GUIDE = ROOT / "aozora-guide.html"

FORM_ENDPOINT = (
    "https://docs.google.com/forms/d/e/"
    "1FAIpQLSe8zv5uODhKTxpyRteBKi7bNkwnWNuVLFmiRJd7lMj4uBKiig/formResponse"
)
NOTICE = "※このページからの送信時のみ外部へ通信します（チェッカー本体は通信しません）"
SUCCESS = "送信が完了しました。ご協力ありがとうございます"


class FeedbackCollector(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids = []
        self.anchors = []
        self.links = []
        self.scripts = []
        self.styles = 0
        self.inputs = []
        self.textareas = []
        self.meta = []
        self.title = ""
        self.in_title = False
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
        if tag == "meta":
            self.meta.append(d)
        if tag == "input":
            self.inputs.append(d)
        if tag == "textarea":
            self.textareas.append(d)
        if tag == "title":
            self.in_title = True

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data


class SectionCollector(HTMLParser):
    """Collect anchors per g-section and per footer on the tool / guide pages."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.current_section = None
        self.section_links = {}
        self.in_footer = False
        self.footer_links = []

    def handle_starttag(self, tag, attrs):
        d = dict(attrs)
        if tag == "section":
            classes = d.get("class", "").split()
            if "g-section" in classes and d.get("id"):
                self.current_section = d["id"]
                self.section_links.setdefault(self.current_section, [])
        if tag == "footer" and "site-footer" in d.get("class", "").split():
            self.in_footer = True
        if tag == "a":
            href = d.get("href", "")
            if self.current_section:
                self.section_links[self.current_section].append((href, d))
            if self.in_footer:
                self.footer_links.append((href, d))

    def handle_endtag(self, tag):
        if tag == "section" and self.current_section:
            self.current_section = None
        if tag == "footer" and self.in_footer:
            self.in_footer = False


class GuideCollector(HTMLParser):
    """Collect anchors in the guide's footer and in its content sections."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.current_section = None
        self.section_links = {}
        self.in_footer = False
        self.footer_links = []

    def handle_starttag(self, tag, attrs):
        d = dict(attrs)
        if tag == "section":
            classes = d.get("class", "").split()
            if "g-section" in classes and d.get("id"):
                self.current_section = d["id"]
                self.section_links.setdefault(self.current_section, [])
        if tag == "footer" and "guide-footer" in d.get("class", "").split():
            self.in_footer = True
        if tag == "a":
            href = d.get("href", "")
            if self.current_section:
                self.section_links[self.current_section].append((href, d))
            if self.in_footer:
                self.footer_links.append((href, d))

    def handle_endtag(self, tag):
        if tag == "section" and self.current_section:
            self.current_section = None
        if tag == "footer" and self.in_footer:
            self.in_footer = False


def main() -> int:
    parser_args = argparse.ArgumentParser(description="Static checks for the built feedback page.")
    parser_args.add_argument("--file", default=str(FEEDBACK), help="feedback HTML file to check")
    parser_args.add_argument("--tool-href", default="index.html", help="expected href of the tool links")
    parser_args.add_argument("--tool-file", default=str(TOOL), help="built tool HTML file to check")
    parser_args.add_argument("--guide-file", default=str(GUIDE), help="built guide HTML file to check")
    args = parser_args.parse_args()

    feedback_path = pathlib.Path(args.file)
    tool_path = pathlib.Path(args.tool_file)
    guide_path = pathlib.Path(args.guide_file)
    results = []

    def check(name, ok, detail=""):
        results.append((name, bool(ok), detail))

    if not feedback_path.is_file():
        print("error: feedback file not found. Run: python tools/build.py", file=sys.stderr)
        return 1
    if not tool_path.is_file() or not guide_path.is_file():
        print("error: built tool / guide file not found. Run: python tools/build.py", file=sys.stderr)
        return 1

    html = feedback_path.read_text(encoding="utf-8")
    p = FeedbackCollector()
    p.feed(html)
    ids = set(p.ids)

    csp_meta = next((m.get("content", "") for m in p.meta
                     if m.get("http-equiv", "").lower() == "content-security-policy"), "")
    connect = re.search(r"connect-src\s+([^;]+)", csp_meta)
    connect_src = connect.group(1).strip() if connect else ""

    check("feedback page is a standalone Japanese HTML document",
          html.startswith("<!DOCTYPE html>") and p.html_lang == "ja" and 'charset="UTF-8"' in html)
    check("feedback page has a viewport meta and a descriptive title",
          'name="viewport"' in html and "フィードバック" in p.title, p.title)
    check("feedback CSP keeps default-src 'none' and only allows Google Forms in connect-src",
          "default-src 'none'" in csp_meta
          and "script-src 'unsafe-inline'" in csp_meta
          and "style-src 'unsafe-inline'" in csp_meta
          and "form-action 'none'" in csp_meta
          and connect_src == "https://docs.google.com", connect_src)
    check("no unresolved build placeholders remain", not re.search(r"__[A-Z0-9_]+__", html),
          ", ".join(sorted(set(re.findall(r"__[A-Z0-9_]+__", html)))))
    check("fonts are embedded (no external font files)",
          html.count("url(data:font/woff2;base64,") == 3 and not re.search(r"fonts/[A-Za-z0-9_.-]+\.woff2", html))
    check("no external network references are present in href/src attributes",
          not re.search(r'(?:src|href)\s*=\s*"(?:https?:)?//', html)
          and "@import" not in html and "url(http" not in html)
    check("all scripts and styles are inline",
          p.styles == 1 and len(p.scripts) == 2 and all("src" not in s for s in p.scripts), p.scripts)

    for required_id in ("form", "about", "feedbackForm", "kindField", "feedbackContext",
                        "feedbackMessage", "feedbackSubmit", "feedbackClear",
                        "feedbackSuccess", "feedbackError", "themeToggle", "toast"):
        check(f"required element #{required_id} exists", required_id in ids)

    check("header title is FEEDBACK with the requested subtitle",
          re.search(r"<h1[^>]*>\s*FEEDBACK\s*</h1>", html) is not None
          and "青空文庫テキストチェッカー フィードバック窓口" in html)

    check("section headings are numbered (01 — FORM)",
          "01 — FORM" in html and "02 — SEND &amp; DATA" in html)

    tool_links = [a for a in p.anchors if a.get("href") == args.tool_href]
    check(f"every 'open tool' link targets {args.tool_href} in a new tab",
          len(tool_links) == 3
          and all(a.get("target") == "_blank" and "noopener" in (a.get("rel") or "").split() for a in tool_links),
          tool_links)
    guide_links = [a for a in p.anchors if a.get("href") == "aozora-guide.html"]
    check("header/footer guide links open aozora-guide.html in a new tab",
          len(guide_links) == 2
          and all(a.get("target") == "_blank" and "noopener" in (a.get("rel") or "").split() for a in guide_links),
          guide_links)
    check("the tools list link is present", any(href == "tools.html" for href in p.links))

    radios = [i for i in p.inputs if i.get("type") == "radio" and i.get("name") == "kind"]
    check("three type radio chips in the requested order, first selected by default",
          [r.get("value") for r in radios] == ["誤検知・バグ報告", "機能要望", "感想・その他"]
          and "checked" in radios[0]
          and "checked" not in radios[1] and "checked" not in radios[2]
          and "required" in radios[0], radios)
    check("radio chip inputs are native radio buttons so the group is exclusive",
          all(r.get("type") == "radio" for r in radios) and len(radios) == 3)

    context = next((t for t in p.textareas if t.get("id") == "feedbackContext"), {})
    message = next((t for t in p.textareas if t.get("id") == "feedbackMessage"), {})
    check("context textarea is optional and monospace",
          bool(context) and "is-mono" in context.get("class", "").split() and "required" not in context, context)
    check("message textarea is required", bool(message) and "required" in message, message)

    check("the external-communication notice is shown inside the form and the notes",
          NOTICE in html and html.count(NOTICE) >= 2, html.count(NOTICE))
    check("success message text is present in the page", SUCCESS in html)

    check("Google Forms CONFIG holds the /formResponse endpoint from the prefill URL",
          f"ENDPOINT: '{FORM_ENDPOINT}'" in html and "/viewform" not in html, FORM_ENDPOINT)
    check("CONFIG maps the three entry IDs to type / context / message",
          "TYPE: 'entry.2133046221'" in html
          and "CONTEXT: 'entry.1478838505'" in html
          and "MESSAGE: 'entry.1939564449'" in html)
    check("form submits in the background with fetch (mode: 'no-cors') and POST",
          "mode: 'no-cors'" in html and "method: 'POST'" in html and "URLSearchParams" in html)

    tool_html = tool_path.read_text(encoding="utf-8")
    check("tool CSP is unchanged (connect-src 'none')",
          "connect-src 'none'" in tool_html and "default-src 'none'" in tool_html)
    tc = SectionCollector()
    tc.feed(tool_html)
    tool_feedback = [a for href, a in tc.footer_links if href == "aozora-feedback.html"]
    check("tool footer links to aozora-feedback.html in a new tab",
          len(tool_feedback) == 1
          and tool_feedback[0].get("target") == "_blank"
          and "noopener" in (tool_feedback[0].get("rel") or "").split(), tool_feedback)

    guide_html = guide_path.read_text(encoding="utf-8")
    gc = GuideCollector()
    gc.feed(guide_html)
    guide_footer = [a for href, a in gc.footer_links if href == "aozora-feedback.html"]
    guide_faq = [a for href, a in gc.section_links.get("faq", []) if href == "aozora-feedback.html"]
    guide_privacy = [a for href, a in gc.section_links.get("privacy", []) if href == "aozora-feedback.html"]
    check("guide footer links to aozora-feedback.html", len(guide_footer) == 1, guide_footer)
    check("guide FAQ and 08 DATA & THEME link to aozora-feedback.html",
          len(guide_faq) >= 1 and len(guide_privacy) >= 1, [guide_faq, guide_privacy])
    check("guide keeps the no-network CSP", "connect-src 'none'" in guide_html)
    check("guide tool links still match the selected build variant",
          bool(args.tool_href) and f'href="{args.tool_href}"' in guide_html)

    failed = [r for r in results if not r[1]]
    for name, ok, detail in results:
        print(("PASS " if ok else "FAIL ") + name + (f" | {detail}" if (detail and not ok) else ""))
    print(f"{len(results) - len(failed)} passed, {len(failed)} failed")
    return 0 if not failed else 1


if __name__ == "__main__":
    raise SystemExit(main())
