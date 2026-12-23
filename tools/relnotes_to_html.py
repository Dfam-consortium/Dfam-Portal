#!/usr/bin/env python3
"""Convert a Dfam release notes text file (relnotes.txt) into an HTML fragment for the
portal's release page (/release/<version>), and copy the text beside it.

    python3 tools/relnotes_to_html.py RELNOTES.txt 5.1
writes src/assets/release-notes/dfam-5.1.html and dfam-5.1-relnotes.txt.

The text layout it reads (the layout Dfam release notes have always had):
  - "N. TITLE" or "Na. TITLE" at column 0 starts a section (<h2>, listed in the contents);
  - a one-line block indented 2, followed by a more deeply indented block, is a
    subsection heading (<h3>);
  - blocks of "- " or "o " items are lists; blocks with aligned columns (runs of 3+
    spaces) are kept preformatted; in the sections named in LINE_SECTIONS line breaks
    are kept; everything else is a paragraph;
  - [[...]] is a note for the editors: shown highlighted, so a draft can be reviewed
    on the page; the published notes have none.
The ASCII-art banner before the first section is left out (the page has its own title).
"""
import html
import os
import re
import shutil
import sys

LINE_SECTIONS = ("REFERENCES", "THE DFAM CONSORTIUM")  # keep line breaks
PRE_SECTIONS = ("DESCRIPTION OF RELEASE FILES",)        # keep the whole layout
SECTION = re.compile(r"^(\d+[a-z]?)\.\s+(\S.*)$")
URL = re.compile(r"(https?://[^\s<>()\]]+[^\s<>()\].,;:])")
NOTE = re.compile(r"\[\[(.*?)\]\]", re.S)


def inline(text):
    """Escape, then mark editor notes and links; protect braces and @ from Angular."""
    out = html.escape(text, quote=False)
    out = NOTE.sub(lambda m: f'<span class="editor-note">{m.group(1)}</span>', out)
    out = URL.sub(r'<a href="\1" target="_blank" rel="noopener">\1</a>', out)
    out = re.sub(r"\b(help@dfam\.org)\b", r'<a href="mailto:\1">\1</a>', out)
    return out


def indent(line):
    return len(line) - len(line.lstrip(" "))


def blocks(lines):
    cur = []
    for ln in lines:
        if ln.strip():
            cur.append(ln.rstrip())
        elif cur:
            yield cur
            cur = []
    if cur:
        yield cur


def is_list(b):
    base = indent(b[0])
    return re.match(r"\s*[-o] ", b[0]) and all(
        re.match(r"\s*[-o] ", ln) or indent(ln) > base for ln in b)


def render_list(b):
    """Nested <ul> from "- " / "o " items and their continuation lines."""
    items = []  # (level indent, text)
    for ln in b:
        m = re.match(r"(\s*)[-o] (.*)", ln)
        if m:
            items.append([len(m.group(1)), m.group(2).strip()])
        else:
            items[-1][1] += " " + ln.strip()
    out, stack = [], []
    for lvl, text in items:
        if not stack or lvl > stack[-1]:
            out.append("<ul>")
            stack.append(lvl)
        else:
            while stack and lvl < stack[-1]:
                out.append("</li></ul>")
                stack.pop()
            out.append("</li>")
        out.append("<li>" + lead_in(inline(text)))
    while stack:
        out.append("</li></ul>")
        stack.pop()
    return "".join(out)


def is_pre(b):
    return any(re.search(r"\S {3,}\S", ln) or re.match(r"\s*-{3,}\s*$", ln) for ln in b)


def render_pre(b):
    base = min(indent(ln) for ln in b)
    return "<pre>" + "\n".join(inline(ln[base:]) for ln in b) + "</pre>"


def lead_in(text):
    """Bold a short opening label ("Classification. ...", "Mammals (38 species). ...")."""
    m = re.match(r"([A-Z][\w ,()'-]{1,48}?[.:])(\s)", text)
    if m and len(m.group(1).split()) <= 5 and not re.search(r"\d,\d", m.group(1)):
        return f"<b>{m.group(1)}</b>{m.group(2)}{text[m.end():]}"
    return text


SMALL = {"of", "from", "to", "and", "the", "for", "in", "on", "a", "an"}


def title_case(t):
    words = t.lower().split()
    out = [w if (i and w in SMALL) else w[:1].upper() + w[1:] for i, w in enumerate(words)]
    return re.sub(r"\bDfam\b", "Dfam", " ".join(out), flags=re.I)


def parse_table(b):
    """Rows of a curated-families table: {label: [retro, dna, other]} (numbers may be signed)."""
    rows = {}
    for ln in b:
        m = re.match(r"\s*(\S.*?)\s{2,}([+-]?\d+)\s+([+-]?\d+)\s+([+-]?\d+)\s*$", ln)
        if m:
            rows[m.group(1)] = [int(m.group(i)) for i in (2, 3, 4)]
    return rows


def growth(now, prev):
    if not prev:
        return "new"
    x = now / prev
    if x >= 100:
        return "&times;100+"
    if x >= 1.95:
        return "&times;" + (f"{x:.1f}" if x < 10 else f"{x:.0f}")
    return f"+{round(100 * (x - 1))}%"


def group_chart(now_b, change_b):
    """Bars per group, previous release (grey) inside this one (green), from the curated
    table and its "Change since" table; the tables themselves follow, folded."""
    now, change = parse_table(now_b), parse_table(change_b)
    prev_rel = re.sub(r"^Change since\s*", "", change_b[0].strip()) or "the previous release"
    groups = [(g, sum(v), sum(v) - sum(change.get(g, [0, 0, 0]))) for g, v in now.items() if g != "Total"]
    groups.sort(key=lambda g: -g[1])
    top = max(n for _, n, _ in groups)
    rows = []
    for g, n, p in groups:
        rows.append(
            f'<div class="gc-row"><div class="gc-name">{html.escape(g)}</div>'
            f'<div class="gc-bars"><div class="gc-bar gc-now" style="width:{100 * n / top:.2f}%"></div>'
            f'<div class="gc-bar gc-prev" style="width:{100 * p / top:.2f}%"></div></div>'
            f'<div class="gc-figs"><b>{n:,}</b>&nbsp; <span class="gc-was">from {p:,}</span>&nbsp; '
            f'<span class="gc-x">{growth(n, p)}</span></div></div>')
    return (f'<div class="group-chart"><div class="gc-caption">Curated families by group: '
            f'{html.escape(prev_rel)} (grey) and this release (green). A family whose clades span '
            f'two groups counts in both.</div>' + "".join(rows) + "</div>"
            '<details class="gc-tables"><summary>Show the curated families as tables, by type</summary>'
            + render_pre(now_b) + render_pre(change_b) + "</details>")


def slug(num):
    return "sec-" + num


def convert(text):
    lines = text.splitlines()
    first = next(i for i, ln in enumerate(lines) if SECTION.match(ln))
    body = lines[first:]
    bl = list(blocks(body))
    toc, out, section, skip = [], [], "", set()
    # draft notes before the first section ("[[DRAFT ... [[double brackets]] ...]]"): each
    # block that opens with [[ is one note, whatever brackets it quotes inside
    for b in blocks(lines[:first]):
        joined = " ".join(ln.strip() for ln in b)
        if joined.startswith("[[") and joined.endswith("]]"):
            note = URL.sub(r'<a href="\1" target="_blank" rel="noopener">\1</a>',
                           html.escape(joined[2:-2], quote=False))
            out.append(f'<div class="editor-note block">{note}</div>')
    for i, b in enumerate(bl):
        m = SECTION.match(b[0])
        if m and len(b) == 1:
            section = m.group(2).strip()
            title = title_case(section) if section.isupper() else section
            toc.append((m.group(1), title))
            out.append(f'<h2 id="{slug(m.group(1))}">{m.group(1)}. {html.escape(title)}</h2>')
            continue
        if b[0].strip().startswith("Curated Families") and i + 1 < len(bl) \
                and bl[i + 1][0].strip().startswith("Change since"):
            out.append(group_chart(b, bl[i + 1]))
            skip.add(i + 1)
            continue
        if i in skip:
            continue
        joined = " ".join(ln.strip() for ln in b)
        if joined.startswith("[[") and joined.endswith("]]") and joined.count("[[") == 1:
            out.append(f'<div class="editor-note block">{inline(joined[2:-2])}</div>')
        elif section in PRE_SECTIONS:
            out.append(render_pre(b))
        elif (len(b) == 1 and indent(b[0]) == 2 and i + 1 < len(bl)
              and not SECTION.match(bl[i + 1][0]) and indent(bl[i + 1][0]) > 2
              and not b[0].rstrip().endswith((":", ".")) and len(b[0].strip()) < 70):
            out.append(f"<h3>{inline(b[0].strip())}</h3>")
        elif is_list(b):
            out.append(render_list(b))
        elif is_pre(b):
            out.append(render_pre(b))
        elif section in LINE_SECTIONS:
            kept = []  # a line indented past the block's first line continues the one before
            for ln in b:
                if kept and indent(ln) > indent(b[0]):
                    kept[-1] += " " + ln.strip()
                else:
                    kept.append(ln.strip())
            out.append("<p>" + "<br>".join(inline(ln) for ln in kept) + "</p>")
        else:
            out.append("<p>" + lead_in(inline(joined)) + "</p>")
    contents = "".join(f'<li><a href="#{slug(n)}">{n}. {html.escape(t)}</a></li>' for n, t in toc)
    page = (f'<nav class="relnotes-toc"><div class="toc-title">Contents</div><ul>{contents}</ul></nav>\n'
            + "\n".join(out) + "\n")
    # Angular reads {{ }} and @ in templates; this is inserted as innerHTML, but be safe anyway
    return page.replace("{", "&#123;").replace("}", "&#125;")


def main():
    src, version = sys.argv[1], sys.argv[2]
    here = os.path.dirname(os.path.abspath(__file__))
    dest = os.path.join(here, "..", "src", "assets", "release-notes")
    os.makedirs(dest, exist_ok=True)
    with open(src) as f:
        text = f.read()
    with open(os.path.join(dest, f"dfam-{version}.html"), "w") as f:
        f.write(convert(text))
    shutil.copyfile(src, os.path.join(dest, f"dfam-{version}-relnotes.txt"))


if __name__ == "__main__":
    main()
