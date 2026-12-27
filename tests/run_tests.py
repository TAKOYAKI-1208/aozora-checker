#!/usr/bin/env python3
"""Run the browser regression tests in headless Chrome / Chromium.

Usage (from the repository root):
    python tests/run_tests.py

Set the CHROME_PATH environment variable to use a specific browser binary.
"""

import html as htmlmod
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(".")
INDEX = ROOT / "index.html"
TESTS = ROOT / "tests" / "tests.js"

SAMPLE_TEXT = "青空文庫《せい》"
FIXTURES = {
    "sample_text": SAMPLE_TEXT,
    "utf8_ja": list(SAMPLE_TEXT.encode("utf-8")),
    "utf8_bom": [0xEF, 0xBB, 0xBF] + list(SAMPLE_TEXT.encode("utf-8")),
    "sjis_ja": list(SAMPLE_TEXT.encode("shift_jis")),
    "ascii": list("Hello, world!\r\n".encode("ascii")),
    "broken": [0x82, 0x81, 0x82, 0xA0, 0xFF, 0x41],
}


def find_chrome():
    env = os.environ.get("CHROME_PATH")
    if env and pathlib.Path(env).is_file():
        return env

    candidates = []
    if os.name == "nt":
        roots = [
            os.environ.get("PROGRAMFILES"),
            os.environ.get("PROGRAMFILES(X86)"),
            os.environ.get("LOCALAPPDATA"),
        ]
        rels = [
            r"Google\Chrome\Application\chrome.exe",
            r"Chromium\Application\chrome.exe",
            r"Microsoft\Edge\Application\msedge.exe",
        ]
        for root in roots:
            if root:
                for rel in rels:
                    candidates.append(os.path.join(root, rel))
    else:
        candidates += [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
        ]

    for name in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome", "msedge"):
        found = shutil.which(name)
        if found:
            candidates.append(found)

    for candidate in candidates:
        if os.path.isfile(candidate):
            return candidate
    return None


def main() -> int:
    if not INDEX.is_file() or not TESTS.is_file():
        print(
            "error: run this script from the repository root: python tests/run_tests.py",
            file=sys.stderr,
        )
        return 1

    chrome = find_chrome()
    if not chrome:
        print("error: Chrome/Chromium not found. Set CHROME_PATH.", file=sys.stderr)
        return 1

    src = INDEX.read_text(encoding="utf-8")
    tests = TESTS.read_text(encoding="utf-8")

    fixture_js = "window.__TEST_FIXTURES__ = " + json.dumps(FIXTURES, ensure_ascii=True) + ";\n"
    inject = "<script>\n" + fixture_js + tests + "\n</script>\n</body>"
    if src.count("</body>") != 1:
        print("error: index.html has no unique </body> tag", file=sys.stderr)
        return 1

    work = pathlib.Path(tempfile.mkdtemp(prefix="aozora-checker-test-"))
    try:
        test_path = work / "test.html"
        test_path.write_text(src.replace("</body>", inject), encoding="utf-8", newline="\n")
        profile = work / "chrome-profile"
        profile.mkdir()

        cmd = [
            chrome,
            "--headless=new",
            "--disable-gpu",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-background-networking",
            "--disable-component-update",
            "--disable-sync",
            "--metrics-recording-only",
            "--user-data-dir=" + str(profile),
            "--virtual-time-budget=8000",
            "--dump-dom",
            test_path.as_uri(),
        ]
        proc = subprocess.run(cmd, capture_output=True, timeout=90)
        out = proc.stdout.decode("utf-8", errors="replace")
        err = proc.stderr.decode("utf-8", errors="replace")

        m = re.search(r'<pre id="test-output">(.*?)</pre>', out, re.S)
        if not m:
            print("NO TEST OUTPUT. returncode=", proc.returncode)
            print("STDOUT tail:\n", out[-3000:])
            print("STDERR tail:\n", err[-3000:])
            return 1

        data = json.loads(htmlmod.unescape(m.group(1)))
        print("passed:", data["passed"], "failed:", data["failed"])
        for r in data["results"]:
            if not r["ok"]:
                print("FAIL:", r["name"])
                print("   ", r["detail"][:2000])
        if data["failed"] == 0:
            print("ALL OK")
        return 0 if data["failed"] == 0 else 2
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
