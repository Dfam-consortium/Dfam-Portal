#!/usr/bin/env python3
"""Copy the Dfam classification explorer into the portal, so the Classification page's
Explorer tab serves it from Dfam itself (no github.io, no CDN).

    python3 tools/update_classification_explorer.py /path/to/dfam-classification [D3_JS]

Builds the explorer with the classification repository's scripts/build_site.py (it
reads every release from git; fetch the repository's tags and branches first) into
src/assets/classification-explorer/index.html. Two changes to the built page:
  - it loads D3 7.8.5 from the copy kept beside it (d3.min.js, D3's own BSD licence),
    not from cdnjs; this script checks that copy, or installs it from D3_JS;
  - "Propose changes" goes to the repository's GitHub issues, not to the curators'
    page for proposing changes (edit/), which is left out.
Rerun after each classification release.
"""
import hashlib
import os
import shutil
import subprocess
import sys

D3_CDN = "https://cdnjs.cloudflare.com/ajax/libs/d3/7.8.5/d3.min.js"
ISSUES = "https://github.com/Dfam-consortium/dfam-classification/issues"
EDIT_LINK = '<a href="edit/">Propose changes</a>'
D3_SHA256 = "d6b03aefc9f6c44c7bc78713679c78c295028fa914319119e5cc4b4954855b1c"  # d3 7.8.5 d3.min.js


def main():
    repo = sys.argv[1]
    here = os.path.dirname(os.path.abspath(__file__))
    dest = os.path.normpath(os.path.join(here, "..", "src", "assets", "classification-explorer"))
    os.makedirs(dest, exist_ok=True)
    d3 = os.path.join(dest, "d3.min.js")
    if len(sys.argv) > 2:
        shutil.copyfile(sys.argv[2], d3)
    with open(d3, "rb") as f:
        if hashlib.sha256(f.read()).hexdigest() != D3_SHA256:
            sys.exit(f"{d3} is not d3 7.8.5 (sha256 differs); pass the right file as D3_JS")
    subprocess.run([sys.executable, os.path.join(repo, "scripts", "build_site.py"), "--out", dest], check=True)
    shutil.rmtree(os.path.join(dest, "edit"))
    p = os.path.join(dest, "index.html")
    with open(p, encoding="utf-8") as f:
        s = f.read()
    for old, new in ((D3_CDN, "d3.min.js"),
                     (EDIT_LINK, f'<a href="{ISSUES}" target="_blank" rel="noopener">Propose changes ↗</a>')):
        if s.count(old) != 1:
            sys.exit(f"the built explorer no longer has exactly one {old!r}: update this script")
        s = s.replace(old, new)
    with open(p, "w", encoding="utf-8") as f:
        f.write(s)
    commit = subprocess.run(["git", "-C", repo, "log", "-1", "--format=%h %cs"],
                            capture_output=True, text=True).stdout.strip()
    print(f"explorer built from {repo} ({commit}) into {dest}")


if __name__ == "__main__":
    main()
