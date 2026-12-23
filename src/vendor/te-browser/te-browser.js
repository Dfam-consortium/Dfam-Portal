// TE browser (CC0-1.0), built from src/core.js by build.mjs. Do not edit.

// src/axis.js
var Axis = class {
  constructor(length, msa, minInsertion) {
    this.length = length;
    this.expanded = false;
    this.columns = length;
    if (!msa || minInsertion === void 0) return;
    const map = [], start = new Int32Array(length), min = Math.max(1, minInsertion * msa.rows.length);
    for (let p = 0; p < length; p++) {
      start[p] = map.length;
      map.push(msa.columns[p]);
      if (p + 1 < length) {
        for (let i = msa.columns[p] + 1; i < msa.columns[p + 1]; i++) if (msa.insertionCounts[i] >= min) map.push(-i - 1);
      }
    }
    this.expanded = map.length > length;
    this.columns = map.length;
    this.start = start;
    this.map = map;
  }
  /** Display column where a position starts / ends */
  x0(p) {
    return !this.expanded ? p : p >= this.length ? this.columns : this.start[Math.max(0, p)];
  }
  x1(p) {
    return !this.expanded ? p : p <= 0 ? 0 : this.start[Math.min(p, this.length) - 1] + 1;
  }
  /** Consensus position at a display column (the preceding position for insertion columns) */
  position(d) {
    d = Math.floor(d);
    if (d < 0 || d >= this.columns) return -1;
    if (!this.expanded) return d;
    let a = 0, b = this.length - 1;
    while (a < b) {
      const m = a + b + 1 >> 1;
      if (this.start[m] <= d) a = m;
      else b = m - 1;
    }
    return a;
  }
  /** Alignment column if this display column is an insertion, else -1 */
  insertion(d) {
    return this.expanded && this.map[Math.floor(d)] < 0 ? -this.map[Math.floor(d)] - 1 : -1;
  }
};
var View = class {
  constructor(axis, start, end, left, width) {
    Object.assign(this, { axis, start, end, left, width });
  }
  get scale() {
    return this.width / (this.end - this.start);
  }
  // pixels per column
  get right() {
    return this.left + this.width;
  }
  px(d) {
    return this.left + (d - this.start) * this.scale;
  }
  col(x) {
    return this.start + (x - this.left) / this.scale;
  }
  x0(p) {
    return this.px(this.axis.x0(p));
  }
  x1(p) {
    return this.px(this.axis.x1(p));
  }
  /** Whole-pixel left edge and width of a position, so that neighbouring bars meet without seams */
  bar(p) {
    const x = Math.round(this.x0(p));
    return [x, Math.max(1, Math.round(this.x0(p) + this.scale) - x)];
  }
  /** Consensus positions on screen, half-open */
  range() {
    return [
      Math.max(0, this.axis.position(Math.max(0, this.start))),
      Math.min(this.axis.length, this.axis.position(Math.min(this.axis.columns, Math.ceil(this.end)) - 1) + 1)
    ];
  }
  clip(ctx, height) {
    ctx.beginPath();
    ctx.rect(this.left, 0, this.width, height);
    ctx.clip();
  }
};

// src/msa.js
var ABSENT = 0;
var DELETION = 1;
var MATCH = 2;
var TRANSITION = 3;
var TRANSVERSION = 4;
var CPG = 5;
var AMBIGUOUS = 6;
var GAP = 45;
var BASE_INDEX = new Int8Array(128).fill(-1);
[..."ACGT"].forEach((c, i) => {
  BASE_INDEX[c.charCodeAt(0)] = i;
});
BASE_INDEX[85] = 3;
var isGap = (c) => c === 45 || c === 46 || c === 126 || c === 95;
var LUT = new Uint8Array(15 * 128).fill(AMBIGUOUS);
for (let cpg = 0; cpg < 3; cpg++) for (let r = 0; r < 5; r++) for (let c = 0; c < 128; c++) {
  const b = BASE_INDEX[c];
  let k = AMBIGUOUS;
  if (c === GAP) k = DELETION;
  else if (r < 4 && b >= 0) {
    if (b === r) k = MATCH;
    else if ((b ^ r) === 2) k = cpg === 1 && b === 3 || cpg === 2 && b === 0 ? CPG : TRANSITION;
    else k = TRANSVERSION;
  }
  LUT[(r + 5 * cpg) * 128 + c] = k;
}
var Msa = class {
  /** @param family {id, ac, description, meta, rf, rows: [{name, seq}]} */
  constructor(family) {
    Object.assign(this, { id: family.id, ac: family.ac, description: family.description, meta: family.meta || {} });
    const nCols = this.nColumns = family.rows[0].seq.length;
    this.rows = family.rows.map(({ name, seq }, index) => {
      const cells = new Uint8Array(nCols);
      for (let i = 0; i < nCols; i++) {
        let c = seq.charCodeAt(i);
        if (isGap(c)) c = GAP;
        else if (c > 96) c -= 32;
        cells[i] = c & 127;
      }
      return { name, index, cells, strand: strandOf(name) };
    });
    this.#setConsensus(family.rf);
    this.#measure();
  }
  #setConsensus(rf) {
    const n = this.nColumns, counts = new Uint32Array(n * 4), cols = [], bases = [];
    const spelled = rf && !/^[xX.\-~_]*$/.test(rf);
    this.consensusSource = spelled ? "RF line" : rf ? "majority base at RF columns" : "majority base";
    const spanning = new Int32Array(n + 1);
    if (!spelled) for (const { cells } of this.rows) {
      let a = 0, b = n - 1;
      while (a < n && cells[a] === GAP) a++;
      while (b >= a && cells[b] === GAP) b--;
      if (a > b) continue;
      spanning[a]++;
      spanning[b + 1]--;
      for (let i = a; i <= b; i++) {
        const k = BASE_INDEX[cells[i]];
        if (k >= 0) counts[i * 4 + k]++;
      }
    }
    for (let i = 0, span = 0; i < n; i++) {
      span += spanning[i];
      if (rf ? isGap(rf.charCodeAt(i)) : false) continue;
      if (spelled) bases.push(rf[i].toUpperCase());
      else {
        let best = 0, total = 0;
        for (let k = 0; k < 4; k++) {
          total += counts[i * 4 + k];
          if (counts[i * 4 + k] > counts[i * 4 + best]) best = k;
        }
        if (!rf && total * 2 < span || !total) continue;
        bases.push("ACGT"[best]);
      }
      cols.push(i);
    }
    this.columns = Int32Array.from(cols);
    this.consensus = bases.join("").replace(/U/g, "T");
    this.length = cols.length;
    if (!this.length) throw new Error("The alignment has no consensus columns");
    this.codes = consensusCodes(this.consensus);
  }
  #measure() {
    const L = this.length, { columns, codes } = this;
    this.counts = Array.from({ length: 9 }, () => new Uint32Array(L));
    const [, , , , del, other, ts, tv, cpg] = this.counts;
    this.insertionCounts = new Uint32Array(this.nColumns);
    for (const row of this.rows) {
      const { cells } = row;
      let s = 0, e = L;
      while (s < L && cells[columns[s]] === GAP) s++;
      while (e > s && cells[columns[e - 1]] === GAP) e--;
      row.start = s;
      row.end = e;
      row.insertions = [];
      let aligned = 0, mismatches = 0, cpgs = 0, deleted = 0, inserted = 0;
      for (let p = s; p < e; p++) {
        const c = cells[columns[p]], k = LUT[codes[p] * 128 + c];
        if (k === DELETION) {
          del[p]++;
          deleted++;
        } else {
          const b = BASE_INDEX[c];
          if (b >= 0) this.counts[b][p]++;
          else other[p]++;
          if (k !== AMBIGUOUS) aligned++;
          if (k === TRANSITION) {
            ts[p]++;
            mismatches++;
          } else if (k === TRANSVERSION) {
            tv[p]++;
            mismatches++;
          } else if (k === CPG) {
            cpg[p]++;
            cpgs++;
          }
        }
        if (p + 1 < e) {
          let len = 0;
          for (let i = columns[p] + 1; i < columns[p + 1]; i++) if (cells[i] !== GAP) {
            len++;
            this.insertionCounts[i]++;
          }
          if (len) {
            row.insertions.push({ pos: p + 1, len });
            inserted += len;
          }
        }
      }
      Object.assign(row, { aligned, mismatches, cpgs, deleted, inserted });
      row.divergence = aligned ? mismatches / aligned : 0;
    }
    const a = this.rows.reduce((t, r) => t + r.aligned, 0), m = this.rows.reduce((t, r) => t + r.mismatches, 0);
    this.divergence = a ? m / a : 0;
  }
  classAt(row, p) {
    return p < row.start || p >= row.end ? ABSENT : LUT[this.codes[p] * 128 + row.cells[this.columns[p]]];
  }
  baseAt(row, p) {
    return p < row.start || p >= row.end ? "" : String.fromCharCode(row.cells[this.columns[p]]);
  }
  /** Number of sequences spanning a position (including those with a deletion there). */
  depthAt(p) {
    const c = this.counts;
    return c[0][p] + c[1][p] + c[2][p] + c[3][p] + c[4][p] + c[5][p];
  }
  sequenceOf(row) {
    return String.fromCharCode(...row.cells.filter((c) => c !== GAP));
  }
};
function consensusCodes(consensus) {
  const codes = new Uint8Array(consensus.length);
  for (let p = 0; p < codes.length; p++) {
    const b = BASE_INDEX[consensus.charCodeAt(p) & 127];
    const cpg = consensus[p] === "C" && consensus[p + 1] === "G" ? 1 : consensus[p] === "G" && consensus[p - 1] === "C" ? 2 : 0;
    codes[p] = (b < 0 ? 4 : b) + 5 * cpg;
  }
  return codes;
}
var classify = (code, residue) => LUT[code * 128 + (residue & 127)];
function strandOf(name) {
  const m = /:(\d+)-(\d+)$/.exec(name);
  return m && Number(m[1]) > Number(m[2]) ? "-" : "+";
}

// src/svg-context.js
var f = (v) => String(Math.round(v * 100) / 100);
var esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
var DEFAULTS = {
  fillStyle: "#000",
  strokeStyle: "#000",
  lineWidth: 1,
  font: "10px sans-serif",
  textAlign: "left",
  textBaseline: "alphabetic",
  globalAlpha: 1,
  dash: "",
  clipId: "",
  tx: 0,
  ty: 0
};
var measurer;
var SvgContext = class {
  constructor(width, height) {
    Object.assign(this, DEFAULTS, { width, height, out: [], defs: [], stack: [], d: "", rects: "", rectKey: "", imageSmoothingEnabled: true });
  }
  save() {
    this.stack.push(Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, this[k]])));
  }
  restore() {
    Object.assign(this, this.stack.pop());
  }
  translate(x, y) {
    this.tx += x;
    this.ty += y;
  }
  setLineDash(a) {
    this.dash = a.join(" ");
  }
  #attrs() {
    return (this.globalAlpha < 1 ? ` opacity="${f(this.globalAlpha)}"` : "") + (this.clipId ? ` clip-path="url(#${this.clipId})"` : "");
  }
  #flush() {
    if (this.rects) this.out.push(`<path${this.rectKey} d="${this.rects}"/>`);
    this.rects = "";
  }
  #push(s) {
    this.#flush();
    this.out.push(s);
  }
  fillRect(x, y, w, h) {
    if (!(w > 0 && h > 0)) return;
    const key = ` fill="${this.fillStyle}"${this.#attrs()}`;
    if (key !== this.rectKey) {
      this.#flush();
      this.rectKey = key;
    }
    this.rects += `M${f(x + this.tx)} ${f(y + this.ty)}h${f(w)}v${f(h)}h${f(-w)}z`;
  }
  strokeRect(x, y, w, h) {
    this.beginPath();
    this.rect(x, y, w, h);
    this.stroke();
  }
  beginPath() {
    this.d = "";
  }
  moveTo(x, y) {
    this.d += `M${f(x + this.tx)} ${f(y + this.ty)}`;
  }
  lineTo(x, y) {
    this.d += `L${f(x + this.tx)} ${f(y + this.ty)}`;
  }
  quadraticCurveTo(a, b, x, y) {
    this.d += `Q${f(a + this.tx)} ${f(b + this.ty)} ${f(x + this.tx)} ${f(y + this.ty)}`;
  }
  rect(x, y, w, h) {
    this.d += `M${f(x + this.tx)} ${f(y + this.ty)}h${f(w)}v${f(h)}h${f(-w)}z`;
  }
  closePath() {
    this.d += "z";
  }
  fill() {
    if (this.d) this.#push(`<path fill="${this.fillStyle}"${this.#attrs()} d="${this.d}"/>`);
  }
  stroke() {
    if (this.d) this.#push(`<path fill="none" stroke="${this.strokeStyle}" stroke-width="${f(this.lineWidth)}"${this.dash ? ` stroke-dasharray="${this.dash}"` : ""}${this.#attrs()} d="${this.d}"/>`);
  }
  clip() {
    const id = `c${this.defs.length}`;
    this.defs.push(`<clipPath id="${id}"${this.clipId ? ` clip-path="url(#${this.clipId})"` : ""}><path d="${this.d}"/></clipPath>`);
    this.clipId = id;
  }
  measureText(s) {
    measurer ??= typeof document === "undefined" ? { measureText: (t) => ({ width: t.length * 6 }) } : document.createElement("canvas").getContext("2d");
    measurer.font = this.font;
    return measurer.measureText(s);
  }
  fillText(s, x, y) {
    const [, weight, size2, family] = /^(?:(bold|\d{3}) )?([\d.]+)px (.*)$/.exec(this.font) || [, "", "10", "sans-serif"];
    const dy = { middle: 0.35, top: 0.8, bottom: -0.2 }[this.textBaseline] || 0;
    const anchor = { center: "middle", right: "end", end: "end" }[this.textAlign];
    this.#push(`<text x="${f(x + this.tx)}" y="${f(y + this.ty + dy * size2)}" font-family="${esc(family)}" font-size="${size2}"${weight ? ` font-weight="${weight}"` : ""}${anchor ? ` text-anchor="${anchor}"` : ""} fill="${this.fillStyle}"${this.#attrs()}>${esc(s)}</text>`);
  }
  drawImage(canvas, x, y, w, h) {
    this.#push(`<image x="${f(x + this.tx)}" y="${f(y + this.ty)}" width="${f(w)}" height="${f(h)}" preserveAspectRatio="none" style="image-rendering:pixelated"${this.#attrs()} href="${canvas.toDataURL("image/png")}"/>`);
  }
  toString() {
    this.#flush();
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${f(this.width)}" height="${f(this.height)}" viewBox="0 0 ${f(this.width)} ${f(this.height)}"><defs>${this.defs.join("")}</defs>${this.out.join("\n")}</svg>`;
  }
};

// src/formats/text.js
function parseStockholm(text2) {
  const families = [];
  let f2, index;
  const begin = () => {
    f2 = { id: "", ac: "", description: "", meta: {}, rf: "", rows: [] };
    index = /* @__PURE__ */ new Map();
  };
  const finish = () => {
    if (f2 && f2.rows.length) {
      f2.rows = f2.rows.map((r) => ({ name: r.name, seq: r.parts.length === 1 ? r.parts[0] : r.parts.join("") }));
      const n = f2.rows[0].seq.length;
      const bad = f2.rows.find((r) => r.seq.length !== n);
      if (bad) throw new Error(`Stockholm: "${bad.name}" has ${bad.seq.length} columns, expected ${n}`);
      if (f2.rf && f2.rf.length !== n) throw new Error(`Stockholm: RF line has ${f2.rf.length} columns, expected ${n}`);
      families.push(f2);
    }
    f2 = void 0;
  };
  for (let line of text2.split(/\r?\n/)) {
    if (!line) continue;
    if (line.startsWith("//")) {
      finish();
      continue;
    }
    if (!f2) begin();
    if (line[0] === "#") {
      const m2 = /^#=(GF|GC)\s+(\S+)\s+(.*)$/.exec(line);
      if (!m2) continue;
      const [, kind, tag, value] = m2;
      if (kind === "GC") {
        if (tag === "RF") f2.rf += value.trim();
      } else {
        f2.meta[tag] = f2.meta[tag] ? f2.meta[tag] + "\n" + value : value;
        if (tag === "ID") f2.id = value.trim();
        else if (tag === "AC") f2.ac = value.trim();
        else if (tag === "DE") f2.description = value.trim();
      }
      continue;
    }
    const m = /^(\S+)\s+(\S+)\s*$/.exec(line);
    if (!m) continue;
    const known = index.get(m[1]);
    if (known) known.parts.push(m[2]);
    else {
      const row = { name: m[1], parts: [m[2]] };
      index.set(m[1], row);
      f2.rows.push(row);
    }
  }
  finish();
  if (!families.length) throw new Error("No alignment found in Stockholm input");
  return families;
}
function parseFastaRecords(text2) {
  const records = [];
  let r;
  for (const line of text2.split(/\r?\n/)) {
    if (line[0] === ">") records.push(r = { name: line.slice(1).trim().split(/\s+/)[0], parts: [] });
    else if (r && line) r.parts.push(line.trim());
  }
  return records.map(({ name, parts }) => ({ name, seq: parts.join("") }));
}
function parseAlignedFasta(text2, id = "") {
  const rows = parseFastaRecords(text2);
  if (!rows.length) throw new Error("No sequences found in FASTA input");
  const n = rows[0].seq.length;
  const bad = rows.find((r) => r.seq.length !== n);
  if (bad) throw new Error(`FASTA is not an alignment: "${bad.name}" has ${bad.seq.length} columns, expected ${n}`);
  const i = rows.findIndex((r) => /^(consensus|rf|ref)$/i.test(r.name));
  const rf = i >= 0 ? rows.splice(i, 1)[0].seq : "";
  return [{ id, ac: "", description: "", meta: {}, rf, rows }];
}
function parseBed(text2) {
  const features = [];
  for (const line of text2.split(/\r?\n/)) {
    if (!line || /^(#|track|browser)/.test(line)) continue;
    const t = line.includes("	") ? line.split("	") : line.trim().split(/\s+/);
    const start = parseInt(t[1]), end = parseInt(t[2]);
    if (!(end > start)) continue;
    const f2 = { chr: t[0], start, end };
    if (t[3] && t[3] !== ".") f2.name = t[3];
    if (t[4] && t[4] !== ".") f2.score = Number(t[4]);
    if (t[5] === "+" || t[5] === "-") f2.strand = t[5];
    if (t[8] && t[8].includes(",")) f2.color = `rgb(${t[8]})`;
    if (t.length >= 12) {
      const size2 = t[10].split(",").map(Number), off = t[11].split(",").map(Number);
      f2.exons = Array.from({ length: Number(t[9]) }, (_, i) => ({ start: start + off[i], end: start + off[i] + size2[i] }));
    }
    features.push(f2);
  }
  return features;
}

// src/formats/load.js
var alignmentFormats = [];
function registerAlignmentFormat(format) {
  alignmentFormats.unshift(format);
}
var text = (parse) => async (bytes, name) => {
  const families = parse(new TextDecoder().decode(bytes), name.replace(/\.[^.]*$/, ""));
  return { families, load: (i) => families[i] };
};
registerAlignmentFormat({ name: "fasta", test: ({ head }) => head.trimStart()[0] === ">", open: text(parseAlignedFasta) });
registerAlignmentFormat({ name: "stockholm", test: ({ head }) => head.startsWith("# STOCKHOLM"), open: text(parseStockholm) });
async function readBytes(source) {
  let bytes;
  if (source.text !== void 0) bytes = new TextEncoder().encode(source.text);
  else if (source.bytes) bytes = new Uint8Array(source.bytes);
  else if (source.file) bytes = new Uint8Array(await source.file.arrayBuffer());
  else {
    const r = await fetch(source.url);
    if (!r.ok) throw new Error(`${source.url}: HTTP ${r.status}`);
    bytes = new Uint8Array(await r.arrayBuffer());
  }
  if (bytes[0] === 31 && bytes[1] === 139) {
    const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    bytes = new Uint8Array(await new Response(s).arrayBuffer());
  }
  return bytes;
}
function sourceName(source) {
  const n = source.name || source.file?.name || (source.url || "").split(/[?#]/)[0].split("/").pop() || "";
  return n.replace(/\.gz$/i, "");
}
async function openAlignment(source) {
  const bytes = await readBytes(source), name = sourceName(source);
  const head = new TextDecoder().decode(bytes.subarray(0, 200));
  const format = source.format ? alignmentFormats.find((f2) => f2.name === source.format) : alignmentFormats.find((f2) => f2.test({ name, bytes, head }));
  if (!format) throw new Error(`Unrecognised alignment format${name ? ": " + name : ""}`);
  return format.open(bytes, name);
}

// src/tracks/track.js
var MAX_HEIGHT = 8e3;
var Track = class {
  constructor(config, browser) {
    this.config = config;
    this.browser = browser;
    this.name = config.name || "";
    this.hidden = !!config.hidden;
    this.maxHeight = config.height;
    this.plotHeight = config.height || 300;
  }
  /** True while the track draws a plot that stretches to `plotHeight`, instead of rows that may scroll. */
  get scaled() {
    return false;
  }
  /** Content taller than this starts in a window of `plotHeight`. */
  get fitLimit() {
    return Infinity;
  }
  /** Height on the page, and in images, of content that is `full` pixels tall. */
  shownHeight(full) {
    if (this.scaled) return full;
    return Math.min(full, MAX_HEIGHT, this.maxHeight ?? (full > this.fitLimit ? this.plotHeight : full));
  }
  contentHeight() {
    return 40;
  }
  draw() {
  }
  hit() {
  }
  hover(...at) {
    return this.hit(...at);
  }
  controls() {
    return [];
  }
  legend() {
    return [];
  }
  summary() {
    return "";
  }
};

// src/theme.js
var FONT = 'system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif';
var MONO = 'ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", monospace';
var INK = "#1f2933";
var INK2 = "#5b6773";
var FAINT = "#c3cad2";
var GRID = "#e6eaee";
var BAR = "#dce2e9";
var DEL = "#7c8894";
var TS = "#2a78d6";
var TV = "#eb6834";
var INS = "#4a3aa7";
var CPG_COLOR = "#a3afbc";
var OTHER = "#8a7f72";
var BASES = { A: "#1baf7a", C: "#2a78d6", G: "#eda100", T: "#e34948" };
var CLASSES = { DNA: "#2a78d6", LTR: "#eb6834", LINE: "#1b9e77", SINE: "#c98a00", RC: "#c2558f", Satellite: "#6a4ce2" };
var classOf = (name) => (/#([^/\s]+)/.exec(name || "")?.[1] || "").replace("?", "");
var classColor = (name) => CLASSES[classOf(name)] || "#7b8794";
var mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
var STOPS = [[214, 222, 231], [122, 160, 205], [42, 98, 168], [12, 41, 84]];
function ramp(t) {
  const x = Math.max(0, Math.min(1, t)) * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(x));
  return mix(STOPS[i], STOPS[i + 1], x - i);
}
var rgb = (c) => `rgb(${c.join(",")})`;
function fit(ctx, text2, width) {
  if (ctx.measureText(text2).width <= width) return text2;
  let a = 0, b = text2.length;
  while (a < b) {
    const m = a + b + 1 >> 1;
    if (ctx.measureText(text2.slice(0, m) + "\u2026").width <= width) a = m;
    else b = m - 1;
  }
  return a ? text2.slice(0, a) + "\u2026" : "";
}
var pct = (v, d = 1) => `${(100 * v).toFixed(d)}%`;

// src/tracks/ruler.js
var MIN_LETTER = 7;
var RulerTrack = class extends Track {
  contentHeight() {
    return 42;
  }
  draw(ctx, view, { height }) {
    const seq = this.browser.consensus, L = seq.length, letters = view.scale >= MIN_LETTER;
    ctx.font = `10px ${FONT}`;
    ctx.fillStyle = INK2;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText("Consensus position", view.left - 8, 9);
    ctx.fillText(letters ? "Consensus" : "CpG sites", view.left - 8, 34);
    ctx.save();
    view.clip(ctx, height);
    const [a, b] = view.range();
    const raw = 75 * (b - a) / view.width, mag = 10 ** Math.floor(Math.log10(Math.max(1, raw)));
    const step = Math.max(1, [1, 2, 5, 10].find((m) => m * mag >= raw) * mag);
    ctx.fillStyle = FAINT;
    ctx.fillRect(view.left, 22, Math.min(view.right, view.px(view.axis.columns)) - view.left, 1);
    const ticks = [1];
    for (let t = step; t <= L; t += step) if (t > 1) ticks.push(t);
    for (const t of ticks) {
      if (t < a || t > b + 1) continue;
      const x = (view.x0(t - 1) + view.x1(t)) / 2;
      ctx.fillStyle = FAINT;
      ctx.fillRect(x - 0.5, 18, 1, 5);
      ctx.fillStyle = INK2;
      const label = t.toLocaleString("en-US"), w = ctx.measureText(label).width / 2;
      ctx.textAlign = "center";
      if (t === 1 && ticks[1] && view.x0(ticks[1] - 1) - x < 45) continue;
      ctx.fillText(label, Math.min(view.right - w, Math.max(view.left + w, x)), 9);
    }
    if (letters) {
      ctx.font = `bold 11px ${MONO}`;
      ctx.textAlign = "center";
      for (let p = a; p < b; p++) {
        const x = view.x0(p);
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = BASES[seq[p]] || FAINT;
        ctx.fillRect(x, 27, view.scale - (view.scale > 9 ? 1 : 0), 14);
        ctx.globalAlpha = 1;
        ctx.fillStyle = INK;
        ctx.fillText(seq[p], x + view.scale / 2, 34.5);
      }
    } else {
      ctx.fillStyle = CPG_COLOR;
      for (let p = a; p < b; p++) if (seq[p] === "C" && seq[p + 1] === "G") ctx.fillRect(view.x0(p), 29, Math.max(1, 2 * view.scale), 10);
    }
    ctx.restore();
  }
};

// src/tracks/conservation.js
var TOP = 6;
var COVER = 38;
var GAP2 = 14;
var CHANGE = 46;
var ConservationTrack = class extends Track {
  constructor(config, browser) {
    super({ name: "Depth and change", ...config }, browser);
    this.msa = browser.msa;
    this.maxDepth = 0;
    for (let p = 0; p < this.msa.length; p++) this.maxDepth = Math.max(this.maxDepth, this.msa.depthAt(p));
  }
  contentHeight() {
    return TOP + COVER + GAP2 + CHANGE + 4;
  }
  legend() {
    return [{ label: "Transition", color: TS }, { label: "Transversion", color: TV }, { label: "CpG change", color: CPG_COLOR }];
  }
  draw(ctx, view, { height }) {
    const m = this.msa, [a, b] = view.range(), base = TOP + COVER, floor = base + GAP2 + CHANGE;
    ctx.font = `10px ${FONT}`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (const [text2, y] of [[this.maxDepth.toLocaleString("en-US"), TOP], ["0", base], ["100%", base + GAP2], ["0", floor]]) {
      ctx.fillStyle = INK2;
      ctx.fillText(text2, view.left - 8, y);
      ctx.fillStyle = GRID;
      ctx.fillRect(view.left, y - 0.5, view.width, 1);
    }
    ctx.fillStyle = INK2;
    ctx.textAlign = "left";
    ctx.fillText("Sequences", 10, TOP + COVER / 2);
    ctx.fillText("Differ from", 10, base + GAP2 + CHANGE / 2 - 6);
    ctx.fillText("consensus", 10, base + GAP2 + CHANGE / 2 + 6);
    ctx.save();
    view.clip(ctx, height);
    const bins = /* @__PURE__ */ new Map();
    for (let p = a; p < b; p++) {
      const [x, w] = view.bar(p);
      const depth = m.depthAt(p), [ts, tv, cpg] = [6, 7, 8].map((k) => depth ? m.counts[k][p] / depth : 0);
      const q = bins.get(x);
      if (!q) bins.set(x, { w, depth, ts, tv, cpg });
      else {
        q.depth = Math.max(q.depth, depth);
        if (ts + tv + cpg > q.ts + q.tv + q.cpg) Object.assign(q, { ts, tv, cpg });
      }
    }
    const gap = view.scale >= 4 ? 1 : 0;
    ctx.fillStyle = "#b8c4d1";
    for (const [x, q] of bins) ctx.fillRect(x, base - COVER * q.depth / this.maxDepth, q.w, COVER * q.depth / this.maxDepth);
    for (const [key, below, color] of [["ts", [], TS], ["tv", ["ts"], TV], ["cpg", ["ts", "tv"], CPG_COLOR]]) {
      ctx.fillStyle = color;
      for (const [x, q] of bins) {
        const y = floor - CHANGE * (q[key] + below.reduce((t, k) => t + q[k], 0));
        ctx.fillRect(x, y, q.w - gap, CHANGE * q[key]);
      }
    }
    ctx.restore();
  }
  hit(x, y, view) {
    const p = view.axis.position(view.col(x));
    if (x < view.left || p < 0) return;
    const m = this.msa, depth = m.depthAt(p), share = (k) => depth ? `${m.counts[k][p]} (${pct(m.counts[k][p] / depth)})` : "0";
    return {
      title: `Position ${p + 1}: consensus ${m.consensus[p]}`,
      fields: [["Sequences", depth], ...["A", "C", "G", "T"].map((c, k) => [c, share(k)]), ["Deleted", share(4)]]
    };
  }
};

// src/cluster.js
function clusterRows(msa, { maxGroups = 12, minFraction = 0.02, maxSites = 60 } = {}) {
  const minSize = Math.max(5, Math.ceil(msa.rows.length * minFraction));
  let groups = [msa.rows.map((r) => r.index)];
  const settled = /* @__PURE__ */ new Set();
  while (groups.length < maxGroups) {
    const g = groups.filter((x) => !settled.has(x)).sort((a, b) => b.length - a.length)[0];
    if (!g) break;
    const parts = split(msa, g, minSize, maxSites);
    if (parts) groups.splice(groups.indexOf(g), 1, ...parts);
    else settled.add(g);
  }
  return groups.map((rows) => ({
    rows: rows.sort((a, b) => msa.rows[a].start - msa.rows[b].start || msa.rows[a].divergence - msa.rows[b].divergence),
    variants: groups.length > 1 ? diagnostic(msa, rows) : []
  }));
}
function tally(msa, rows, p) {
  const c = msa.columns[p], n = { 65: 0, 67: 0, 71: 0, 84: 0 };
  let total = 0;
  for (const i of rows) {
    const r = msa.rows[i];
    if (p < r.start || p >= r.end) continue;
    const b = r.cells[c];
    if (n[b] !== void 0) {
      n[b]++;
      total++;
    }
  }
  return { n, total };
}
function split(msa, rows, minSize, maxSites) {
  if (rows.length < 2 * minSize) return;
  const sites = [];
  for (let p = 0; p < msa.length; p++) {
    if (msa.codes[p] >= 5) continue;
    const { n, total } = tally(msa, rows, p);
    if (total < Math.max(minSize * 2, rows.length * 0.2)) continue;
    const [major, minor] = Object.keys(n).map(Number).sort((a, b) => n[b] - n[a]);
    const f2 = n[minor] / total;
    if (n[minor] >= minSize && f2 >= 0.08) sites.push({ p, col: msa.columns[p], major, minor, f: f2 });
  }
  if (sites.length < 2) return;
  sites.sort((a, b) => b.f - a.f);
  sites.length = Math.min(sites.length, maxSites);
  const state = sites.map((s) => Int8Array.from(rows, (i) => {
    const r = msa.rows[i];
    if (s.p < r.start || s.p >= r.end) return -1;
    return r.cells[s.col] === s.minor ? 1 : r.cells[s.col] === s.major ? 0 : -1;
  }));
  let best = -1, bestScore = 0;
  for (let a = 0; a < sites.length; a++) {
    let score = 0;
    for (let b = 0; b < sites.length; b++) {
      if (Math.abs(sites[a].p - sites[b].p) < 3) continue;
      const r2 = correlation(state[a], state[b]);
      if (r2 > 0.1) score += r2;
    }
    if (score > bestScore) {
      bestScore = score;
      best = a;
    }
  }
  if (best < 0 || bestScore < 0.25) return;
  let side = Int8Array.from(state[best]);
  for (let pass = 0; pass < 4; pass++) {
    const sum = [new Float64Array(sites.length), new Float64Array(sites.length)];
    const cnt = [new Float64Array(sites.length), new Float64Array(sites.length)];
    for (let j = 0; j < sites.length; j++) for (let i = 0; i < rows.length; i++) {
      if (side[i] < 0 || state[j][i] < 0) continue;
      sum[side[i]][j] += state[j][i];
      cnt[side[i]][j]++;
    }
    const freq = (k, j) => (sum[k][j] + 0.5) / (cnt[k][j] + 1);
    const w1 = sites.map((_, j) => Math.log(freq(1, j) / freq(0, j)));
    const w0 = sites.map((_, j) => Math.log((1 - freq(1, j)) / (1 - freq(0, j))));
    side = side.map((_, i) => {
      let s = 0;
      for (let j = 0; j < sites.length; j++) if (state[j][i] >= 0) s += state[j][i] ? w1[j] : w0[j];
      return s > 0 ? 1 : 0;
    });
  }
  const parts = [rows.filter((_, i) => side[i] === 0), rows.filter((_, i) => side[i] === 1)];
  return parts.every((x) => x.length >= minSize) ? parts : void 0;
}
function correlation(a, b) {
  let n = 0, x = 0, y = 0, xy = 0;
  for (let i = 0; i < a.length; i++) if (a[i] >= 0 && b[i] >= 0) {
    n++;
    x += a[i];
    y += b[i];
    xy += a[i] & b[i];
  }
  const d = x * (n - x) * y * (n - y);
  return n < 10 || !d ? 0 : (n * xy - x * y) ** 2 / d;
}
function diagnostic(msa, rows) {
  const inside = new Set(rows), rest = msa.rows.map((r) => r.index).filter((i) => !inside.has(i)), found = [];
  for (let p = 0; p < msa.length; p++) {
    if (msa.codes[p] >= 5) continue;
    const a = tally(msa, rows, p), b = tally(msa, rest, p);
    if (a.total < 5 || b.total < 5) continue;
    for (const k of [65, 67, 71, 84]) {
      const base = String.fromCharCode(k);
      if (base === msa.consensus[p]) continue;
      const d = a.n[k] / a.total - b.n[k] / b.total;
      if (d > 0.4) found.push({ d, p, text: `${msa.consensus[p]}${p + 1}${base}` });
    }
  }
  return found.sort((x, y) => y.d - x.d).slice(0, 5).sort((x, y) => x.p - y.p).map((x) => x.text);
}

// src/tracks/msa.js
var CLASS_COLORS = { [TRANSITION]: TS, [TRANSVERSION]: TV, [CPG]: CPG_COLOR, [AMBIGUOUS]: OTHER };
var CHANGE2 = { [TRANSITION]: "transition", [TRANSVERSION]: "transversion", [CPG]: "CpG change", [AMBIGUOUS]: "ambiguous" };
var GROUP_H = 58;
var LETTER = 7;
var FULL_RAMP = 0.5;
var MsaTrack = class _MsaTrack extends Track {
  static modes = [["overview", "Overview"], ["groups", "Groups"], ["differences", "Differences"], ["residues", "Residues"], ["fragments", "Fragments"]];
  constructor(config, browser) {
    super({ name: "Seed alignment", ...config }, browser);
    this.plotHeight = config.height || 420;
    this.msa = browser.msa;
    const big = this.msa.rows.length > 100;
    this.mode = config.mode || (big ? "overview" : "differences");
    this.groupBy = config.groupBy || (big ? "variants" : "none");
    this.sortBy = config.sortBy || "start";
    this.colorBy = config.colorBy || "change";
    this.rowHeight = config.rowHeight || (big ? 5 : 11);
    this.pack = !!config.pack;
    this.inView = !!config.inView;
    this.smooth = config.smooth ?? (this.msa.divergence > 0.1 ? 9 : 1);
    const prefix = /^[^:]+:/.exec(this.msa.rows[0].name)?.[0];
    this.prefix = prefix && this.msa.rows.length > 1 && this.msa.rows.every((r) => r.name.startsWith(prefix)) ? prefix.length : 0;
    this.version = 0;
    this.groupCache = {};
  }
  get scaled() {
    return this.mode === "overview" || this.mode === "fragments";
  }
  get fitLimit() {
    return 1200;
  }
  // thousands of rows would push the other tracks off the page
  summary() {
    const m = this.msa;
    return `${m.rows.length.toLocaleString("en-US")} sequences \xB7 ${pct(m.divergence)} mean divergence, excluding CpG`;
  }
  controls() {
    const change = (key, f2) => (v) => {
      this[key] = v;
      this.version++;
      f2?.(v);
    };
    const list = [{ type: "segment", label: "View", primary: true, value: this.mode, options: _MsaTrack.modes, set: (v) => this.setMode(v) }];
    if (this.mode === "fragments") return list;
    list.push({
      type: "select",
      label: "Group",
      value: this.mode === "groups" && this.groupBy === "none" ? "variants" : this.groupBy,
      options: [...this.mode === "groups" ? [] : [["none", "None"]], ["variants", "Linked variants"], ["divergence", "Divergence"], ["start", "5\u2032 start"]],
      set: change("groupBy")
    });
    if (this.mode === "groups") return list;
    const base = /^base:(\d+)$/.exec(this.sortBy);
    list.push({
      type: "select",
      label: "Sort",
      value: this.sortBy,
      set: change("sortBy"),
      options: [
        ["start", "Start"],
        ["divergence", "Divergence"],
        ["length", "Length"],
        ["strand", "Strand"],
        ["name", "Name"],
        ["file", "File order"],
        ...base ? [[this.sortBy, `Base at ${Number(base[1]) + 1}`]] : []
      ]
    });
    if (this.mode === "overview") {
      const options = [1, 5, 9, 21, 51].filter((n) => n === 1 || n < this.msa.length / 4).map((n) => [String(n), n === 1 ? "None" : `${n} bp`]);
      list.push({ type: "select", label: "Smoothing", value: String(this.smooth), options, set: (v) => {
        this.smooth = Number(v);
        this.version++;
      } });
      return list;
    }
    list.push({ type: "select", label: "Colour", value: this.colorBy, options: [["change", "Change type"], ["base", "Base"]], set: change("colorBy") });
    list.push({ type: "toggle", label: "Share rows", title: "Put fragments that do not overlap on the same row", value: this.pack, set: change("pack") });
    list.push({ type: "toggle", label: "Only rows in view", title: "Hide sequences that do not cover the visible range", value: this.inView, set: change("inView") });
    if (this.mode === "differences") list.push({ type: "range", label: "Row height", value: this.rowHeight, min: 1, max: 16, set: change("rowHeight") });
    return list;
  }
  setMode(mode) {
    this.mode = mode;
    this.version++;
    if (mode === "residues" && this.browser.view.scale < 9) this.browser.zoomToScale(10);
  }
  legend() {
    if (this.mode === "overview") return [{ label: "Identical to consensus", color: rgb(ramp(0)) }, { label: `${FULL_RAMP * 100}% different`, color: rgb(ramp(1)) }, { label: "White: no sequence" }];
    if (this.mode === "fragments") return [{ label: "1 copy", color: rgb(ramp(0.25)) }, { label: "Most copies", color: rgb(ramp(1)) }];
    const change = [{ label: "Transition", color: TS }, { label: "Transversion", color: TV }, { label: "CpG change", color: CPG_COLOR }];
    if (this.mode === "groups") return change;
    return [
      ...this.colorBy === "base" ? Object.entries(BASES).map(([label, color]) => ({ label, color })) : change,
      { label: "Insertion", color: INS },
      { label: "Deletion", color: DEL, shape: "line" }
    ];
  }
  // ---- Row order ------------------------------------------------------------------------------
  groups() {
    const by = this.mode === "groups" && this.groupBy === "none" ? "variants" : this.groupBy;
    return this.groupCache[by] ??= this.#makeGroups(by).filter((g) => g.rows.length);
  }
  #makeGroups(by) {
    const rows = this.msa.rows;
    if (by === "variants") {
      return clusterRows(this.msa).map((g) => ({ rows: g.rows, label: g.variants.length ? g.variants.join(" ") : "No linked variants found" }));
    }
    if (by === "divergence") {
      const order = [...rows].sort((a, b) => a.divergence - b.divergence), n = Math.min(4, order.length);
      return Array.from({ length: n }, (_, i) => {
        const part = order.slice(Math.floor(i * order.length / n), Math.floor((i + 1) * order.length / n));
        return { rows: part.map((r) => r.index), label: `Divergence ${pct(part[0].divergence)} to ${pct(part.at(-1).divergence)}` };
      });
    }
    if (by === "start") {
      const edges = [0, 0.05, 0.25, 0.5, 0.75, 1.01], L = this.msa.length;
      return edges.slice(1).map((hi, i) => ({
        rows: rows.filter((r) => r.start / L >= edges[i] && r.start / L < hi).map((r) => r.index),
        label: i ? `Starts at ${Math.floor(edges[i] * L) + 1} to ${Math.min(L, Math.floor(hi * L))}` : "5\u2032 end present"
      }));
    }
    return [{ rows: rows.map((r) => r.index), label: "" }];
  }
  /** Lines of row indices, in display order, with the extent of each group. */
  layout() {
    const detail = this.mode === "differences" || this.mode === "residues";
    const [a, b] = this.inView && detail ? this.browser.view.range() : [0, Infinity];
    const key = [this.version, a, b].join();
    if (this.cached?.key === key) return this.cached;
    const { rows } = this.msa, lines = [], spans = [], shown = (i) => b === Infinity || rows[i].start < b && rows[i].end > a;
    const cmp = this.#comparator();
    const pack = this.pack && detail;
    for (const g of this.groups()) {
      const from = lines.length, members = g.rows.filter(shown);
      if (!members.length) continue;
      if (pack) {
        const ends = [];
        for (const i of members.sort((a2, b2) => rows[a2].start - rows[b2].start)) {
          let k = ends.findIndex((e) => e + 10 <= rows[i].start);
          if (k < 0) {
            k = ends.length;
            lines.push([]);
          }
          ends[k] = rows[i].end;
          lines[from + k].push(i);
        }
      } else for (const i of members.sort((a2, b2) => cmp(rows[a2], rows[b2]) || a2 - b2)) lines.push([i]);
      spans.push({ from, to: lines.length, label: g.label, count: members.length });
    }
    return this.cached = { key, lines, spans, pack };
  }
  #comparator() {
    const at = /^base:(\d+)$/.exec(this.sortBy);
    if (at) {
      const p = Number(at[1]), rank = (r) => {
        const i = "ACGT-".indexOf(this.msa.baseAt(r, p) || "?");
        return i < 0 ? 9 : i;
      };
      return (a, b) => rank(a) - rank(b);
    }
    return {
      start: (a, b) => a.start - b.start || b.end - a.end,
      divergence: (a, b) => a.divergence - b.divergence,
      length: (a, b) => b.end - b.start - (a.end - a.start),
      strand: (a, b) => (a.strand === "-") - (b.strand === "-") || a.start - b.start,
      name: (a, b) => a.name.localeCompare(b.name, void 0, { numeric: true }),
      file: () => 0
    }[this.sortBy] || (() => 0);
  }
  get rowH() {
    return this.mode === "residues" ? 15 : this.rowHeight;
  }
  contentHeight() {
    if (this.mode === "groups") return this.groups().length * GROUP_H + 4;
    if (this.mode === "fragments") return Math.max(200, this.plotHeight);
    if (this.mode === "overview") return Math.min(this.plotHeight, this.layout().lines.length * 5);
    return this.layout().lines.length * this.rowH;
  }
  // ---- Drawing --------------------------------------------------------------------------------
  draw(ctx, view, port) {
    this[{ overview: "drawOverview", groups: "drawGroups", fragments: "drawFragments" }[this.mode] || "drawRows"](ctx, view, port);
  }
  /** Bands beside the rows of each group; names when rows are tall enough. */
  #gutter(ctx, view, { top, height }, rowH) {
    const { lines, spans, pack } = this.layout();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, view.left, height);
    ctx.clip();
    const names = rowH >= 9 && !pack;
    ctx.textBaseline = "middle";
    if (names) {
      ctx.font = `${Math.min(10, rowH - 1)}px ${FONT}`;
      ctx.fillStyle = INK2;
      ctx.textAlign = "right";
      for (let l = Math.floor(top / rowH); l < Math.min(lines.length, (top + height) / rowH); l++) {
        ctx.fillText(fit(ctx, this.msa.rows[lines[l][0]].name.slice(this.prefix), view.left - 20), view.left - 8, (l + 0.5) * rowH - top);
      }
    }
    if (spans.length > 1 || !names && spans.length) spans.forEach((s, k) => {
      const y0 = Math.max(0, s.from * rowH - top), y1 = Math.min(height, s.to * rowH - top);
      if (y1 <= y0) return;
      ctx.fillStyle = k % 2 ? "#aab5c0" : "#6f7d8b";
      if (spans.length > 1) ctx.fillRect(view.left - 5, y0, 3, Math.max(1, y1 - y0 - 1));
      if (names) return;
      ctx.font = `10px ${FONT}`;
      ctx.textAlign = "left";
      ctx.fillStyle = INK2;
      const text2 = s.label ? s.label.split(" ") : [], out = [`${s.count.toLocaleString("en-US")} sequences`];
      for (const w of text2) {
        const last = out.length > 1 ? `${out.at(-1)} ${w}` : "";
        if (last && ctx.measureText(last).width < view.left - 26) out[out.length - 1] = last;
        else out.push(w);
      }
      out.slice(0, Math.floor((y1 - y0) / 12)).forEach((t, i) => ctx.fillText(t, 10, y0 + 8 + i * 12));
    });
    ctx.restore();
  }
  #separators(ctx, view, { top, height }, rowH) {
    ctx.fillStyle = "#6f7d8b";
    for (const s of this.layout().spans.slice(1)) {
      const y = s.from * rowH - top;
      if (y > 0 && y < height) ctx.fillRect(view.left, y - 0.5, view.width, 1);
    }
  }
  drawOverview(ctx, view, port) {
    const { lines } = this.layout(), { msa } = this, axis = view.axis;
    const c0 = Math.max(0, Math.floor(view.start)), c1 = Math.min(axis.columns, Math.ceil(view.end)), n = c1 - c0;
    const W = Math.max(1, Math.min(n, Math.round(view.width))), H = Math.max(1, Math.min(lines.length, Math.round(port.height)));
    const key = [this.version, c0, c1, W, H, axis.columns].join();
    if (this.image?.key !== key) {
      const present = new Float32Array(W * H), different = new Float32Array(W * H), xCells = new Uint32Array(W), yCells = new Uint32Array(H);
      const xOf = Int32Array.from({ length: n }, (_, i) => Math.floor(i * W / n));
      for (let i = 0; i < n; i++) xCells[xOf[i]]++;
      lines.forEach((line, l) => {
        const y = Math.floor(l * H / lines.length), row = msa.rows[line[0]];
        yCells[y]++;
        const from = Math.max(0, axis.x0(row.start) - c0), to = Math.min(n, axis.x1(row.end) - c0);
        for (let i = from; i < to; i++) {
          const ins = axis.insertion(c0 + i), o = y * W + xOf[i];
          if (ins >= 0) {
            if (row.cells[ins] !== 45) present[o]++;
            continue;
          }
          const k = msa.classAt(row, axis.expanded ? axis.position(c0 + i) : c0 + i);
          if (k === ABSENT || k === DELETION) continue;
          present[o]++;
          if (k === TRANSITION || k === TRANSVERSION) different[o]++;
          else if (k === CPG) different[o] += 0.35;
        }
      });
      const half = Math.floor(this.smooth * W / n / 2);
      const share = (o, x) => {
        let p = 0, d = 0;
        for (let i = Math.max(0, x - half); i <= Math.min(W - 1, x + half); i++) {
          p += present[o + i];
          d += different[o + i];
        }
        return d / p;
      };
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const g = canvas.getContext("2d"), image = g.createImageData(W, H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const o = y * W + x, cells = xCells[x] * yCells[y];
        if (!present[o]) continue;
        const [r, gg, b] = ramp(share(y * W, x) / FULL_RAMP);
        image.data.set([r, gg, b, Math.round(255 * present[o] / cells)], o * 4);
      }
      g.putImageData(image, 0, 0);
      this.image = { key, canvas };
    }
    const rowH = port.height / lines.length;
    this.#gutter(ctx, view, port, rowH);
    ctx.save();
    view.clip(ctx, port.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.image.canvas, view.px(c0), 0, view.px(c1) - view.px(c0), port.height);
    this.#separators(ctx, view, port, rowH);
    ctx.restore();
  }
  drawRows(ctx, view, port) {
    const { lines } = this.layout(), { msa } = this, { axis } = view, h = this.rowH, { top, height } = port;
    this.#gutter(ctx, view, port, h);
    ctx.save();
    view.clip(ctx, height);
    const residues = this.mode === "residues", letters = view.scale >= LETTER && h >= 10;
    const [a, b] = view.range(), gap = h >= 4 ? 1 : 0, barH = h - gap, w = Math.max(1, view.scale);
    const color = (k, c) => this.colorBy === "base" && k !== AMBIGUOUS ? BASES[c] || OTHER : CLASS_COLORS[k];
    const bars = [], dels = [], marks = /* @__PURE__ */ new Map(), ticks = [], text2 = [], inserted = [];
    for (let l = Math.floor(top / h); l < Math.min(lines.length, Math.ceil((top + height) / h)); l++) {
      const y = l * h - top;
      for (const i of lines[l]) {
        const row = msa.rows[i], s = Math.max(a, row.start), e = Math.min(b, row.end);
        if (s >= e) continue;
        let from = s, k = msa.classAt(row, s);
        for (let p = s; p < e; p++) {
          const next = p + 1 < e ? msa.classAt(row, p + 1) : -1;
          if (k !== MATCH && k !== DELETION) {
            const c = msa.baseAt(row, p), key = color(k, c);
            if (!marks.has(key)) marks.set(key, []);
            marks.get(key).push(view.x0(p), y);
            if (letters) text2.push(c, view.x0(p), y, "#fff");
          } else if (letters && residues && k === MATCH) text2.push(msa.baseAt(row, p), view.x0(p), y, INK2);
          if (next === -1 || next === DELETION !== (k === DELETION)) {
            (k === DELETION ? dels : bars).push(view.x0(from), y, view.x1(p + 1) - view.x0(from));
            from = p + 1;
          }
          k = next;
        }
        if (axis.expanded) for (let d = axis.x0(s); d < axis.x1(e); d++) {
          const ins = axis.insertion(d);
          if (ins < 0) continue;
          if (row.cells[ins] !== 45) {
            inserted.push(view.px(d), y);
            if (letters) text2.push(String.fromCharCode(row.cells[ins]), view.px(d), y, "#fff");
          }
        }
        else for (const { pos, len } of row.insertions) if (pos > a && pos < b) ticks.push(view.x0(pos), y, len);
      }
    }
    ctx.fillStyle = BAR;
    for (let i = 0; i < bars.length; i += 3) ctx.fillRect(bars[i], bars[i + 1], bars[i + 2], barH);
    if (axis.expanded) {
      ctx.fillStyle = "#fff";
      for (let d = Math.max(0, Math.floor(view.start)); d < Math.min(axis.columns, view.end); d++) {
        if (axis.insertion(d) >= 0) ctx.fillRect(view.px(d), 0, view.scale + 0.3, height);
      }
    }
    ctx.fillStyle = DEL;
    for (let i = 0; i < dels.length; i += 3) ctx.fillRect(dels[i], dels[i + 1] + barH / 2 - 0.5, dels[i + 2], Math.min(1, barH));
    for (const [c, list] of marks) {
      ctx.fillStyle = c;
      for (let i = 0; i < list.length; i += 2) ctx.fillRect(list[i], list[i + 1], w, barH);
    }
    ctx.fillStyle = INS;
    for (let i = 0; i < inserted.length; i += 2) ctx.fillRect(inserted[i], inserted[i + 1], w, barH);
    for (let i = 0; i < ticks.length; i += 3) {
      const x = ticks[i], y = ticks[i + 1];
      ctx.fillRect(x - 0.75, y, 1.5, barH);
      if (barH >= 8) {
        ctx.fillRect(x - 2.5, y, 5, 1.5);
        ctx.fillRect(x - 2.5, y + barH - 1.5, 5, 1.5);
      }
    }
    if (letters) {
      ctx.font = `${Math.min(11, h - 2)}px ${MONO}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < text2.length; i += 4) {
        ctx.fillStyle = text2[i + 3];
        ctx.fillText(text2[i], text2[i + 1] + view.scale / 2, text2[i + 2] + barH / 2 + 0.5);
      }
    }
    this.#separators(ctx, view, port, h);
    ctx.restore();
  }
  #profile(group) {
    if (group.profile) return group.profile;
    const { msa } = this, L = msa.length;
    const d = { depth: new Uint32Array(L), present: new Uint32Array(L), ts: new Uint32Array(L), tv: new Uint32Array(L), cpg: new Uint32Array(L) };
    let aligned = 0, mismatches = 0;
    for (const i of group.rows) {
      const r = msa.rows[i];
      aligned += r.aligned;
      mismatches += r.mismatches;
      for (let p = r.start; p < r.end; p++) {
        const k = msa.classAt(r, p);
        d.depth[p]++;
        if (k !== DELETION) d.present[p]++;
        if (k === TRANSITION) d.ts[p]++;
        else if (k === TRANSVERSION) d.tv[p]++;
        else if (k === CPG) d.cpg[p]++;
      }
    }
    d.divergence = aligned ? mismatches / aligned : 0;
    return group.profile = d;
  }
  /** One profile per group: grey height = share of the group present, colour = share that differs. */
  drawGroups(ctx, view, { top, height }) {
    const [a, b] = view.range(), H = GROUP_H - 22;
    this.groups().forEach((g, k) => {
      const y = k * GROUP_H - top + 18;
      if (y > height || y + GROUP_H < 0) return;
      const f2 = this.#profile(g), n = g.rows.length;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillStyle = INK;
      ctx.font = `bold 11px ${FONT}`;
      ctx.fillText(`${n.toLocaleString("en-US")} sequences`, 10, y + 8);
      ctx.fillStyle = INK2;
      ctx.font = `10px ${FONT}`;
      ctx.fillText(`${pct(f2.divergence)} divergence`, 10, y + 23);
      ctx.fillText(fit(ctx, g.label, view.width), view.left, y - 9);
      ctx.save();
      view.clip(ctx, height);
      const bins = /* @__PURE__ */ new Map();
      for (let p = a; p < b; p++) {
        const [x, w] = view.bar(p), dp = f2.depth[p] || 1;
        const v = [f2.present[p] / n, f2.ts[p] / dp, f2.tv[p] / dp, f2.cpg[p] / dp, w], q = bins.get(x);
        if (!q) bins.set(x, v);
        else {
          q[0] = Math.max(q[0], v[0]);
          if (v[1] + v[2] + v[3] > q[1] + q[2] + q[3]) q.splice(1, 3, v[1], v[2], v[3]);
        }
      }
      const gap = view.scale >= 4 ? 1 : 0;
      ctx.fillStyle = BAR;
      for (const [x, q] of bins) ctx.fillRect(x, y + H * (1 - q[0]), q[4], H * q[0]);
      [[TS, 1], [TV, 2], [CPG_COLOR, 3]].forEach(([c, i]) => {
        ctx.fillStyle = c;
        for (const [x, q] of bins) {
          let y0 = 0;
          for (let j = 1; j <= i; j++) y0 += q[j];
          ctx.fillRect(x, y + H - H * q[0] * y0, q[4] - gap, H * q[0] * q[i]);
        }
      });
      ctx.fillStyle = FAINT;
      ctx.fillRect(view.left, y + H, view.width, 1);
      ctx.restore();
    });
  }
  #fragmentBins(view, height) {
    const size2 = 4, L = this.msa.length, H = height - 30, bins = /* @__PURE__ */ new Map();
    const yOf = (end) => 10 + H * (1 - end / L);
    for (const r of this.msa.rows) {
      if (r.end <= r.start) continue;
      const x = Math.floor((view.x0(r.start) - view.left) / size2), y = Math.floor(yOf(r.end) / size2), key = `${x},${y}`;
      if (!bins.has(key)) bins.set(key, { x: view.left + x * size2, y: y * size2, rows: [] });
      bins.get(key).rows.push(r);
    }
    return { bins, size: size2, yOf, H, L };
  }
  /** Each copy placed by where it starts (across) and ends (up). */
  drawFragments(ctx, view, { height }) {
    const { bins, size: size2, yOf, L } = this.#fragmentBins(view, height);
    ctx.font = `10px ${FONT}`;
    ctx.textBaseline = "middle";
    const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1e3, 2e3, 5e3, 1e4].find((s) => L / s <= 6) || 2e4;
    for (let t = 0; t <= L; t += step) {
      const y = yOf(t);
      ctx.fillStyle = GRID;
      ctx.fillRect(view.left, y - 0.5, view.width, 1);
      ctx.fillStyle = INK2;
      ctx.textAlign = "right";
      ctx.fillText(t.toLocaleString("en-US"), view.left - 8, y);
    }
    ctx.textAlign = "left";
    ctx.fillText("Copy ends at", 10, height / 2 - 6);
    ctx.fillText("(up = 3\u2032)", 10, height / 2 + 6);
    ctx.textAlign = "right";
    ctx.fillText("Copy starts at \u2192", view.right, height - 7);
    ctx.save();
    view.clip(ctx, height);
    ctx.strokeStyle = FAINT;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(view.x0(0), yOf(0));
    ctx.lineTo(view.x1(L), yOf(L));
    ctx.stroke();
    const max = Math.max(1, ...[...bins.values()].map((b) => b.rows.length));
    for (const b of bins.values()) {
      ctx.fillStyle = rgb(ramp(0.25 + 0.75 * Math.log(b.rows.length) / Math.log(Math.max(2, max))));
      ctx.fillRect(b.x, b.y, size2, size2);
    }
    ctx.restore();
  }
  // ---- Interaction ----------------------------------------------------------------------------
  /** Overview rows can be thinner than a pixel, so details there are shown only on a click. */
  hover(...at) {
    return this.mode === "overview" ? void 0 : this.hit(...at);
  }
  hit(x, y, view, height) {
    const { msa } = this, p = view.axis.position(view.col(x));
    if (this.mode === "fragments") {
      const { bins } = this.#fragmentBins(view, height);
      let best, bd = 100;
      for (const b of bins.values()) {
        const d = (b.x + 2 - x) ** 2 + (b.y + 2 - y) ** 2;
        if (d < bd) {
          bd = d;
          best = b;
        }
      }
      if (!best) return;
      const r = best.rows[0];
      return best.rows.length === 1 ? this.#rowInfo(r, -1) : {
        title: `${best.rows.length} copies`,
        fields: [["Near", `${r.start + 1} to ${r.end}`], ...best.rows.slice(0, 6).map((q) => ["", q.name]), ...best.rows.length > 6 ? [["", `and ${best.rows.length - 6} more`]] : []],
        copy: [["Copy names", () => best.rows.map((q) => q.name).join("\n")]]
      };
    }
    if (this.mode === "groups") {
      const g = this.groups()[Math.floor(y / GROUP_H)];
      if (!g) return;
      const f2 = this.#profile(g), fields = [["Sequences", g.rows.length], ["Divergence", pct(f2.divergence)]];
      if (x >= view.left && p >= 0) {
        const n = {};
        for (const i2 of g.rows) {
          const c = msa.baseAt(msa.rows[i2], p);
          if (c) n[c] = (n[c] || 0) + 1;
        }
        fields.push([`Position ${p + 1} (${msa.consensus[p]})`, Object.entries(n).sort((q, r) => r[1] - q[1]).map(([c, v]) => `${c} ${pct(v / f2.depth[p], 0)}`).join("  ") || "not covered"]);
      }
      return { title: g.label || "All sequences", fields, copy: [["Copy names", () => g.rows.map((i2) => msa.rows[i2].name).join("\n")]] };
    }
    const { lines } = this.layout(), h = this.mode === "overview" ? height / lines.length : this.rowH, line = lines[Math.floor(y / h)];
    if (!line) return;
    const i = line.length === 1 ? line[0] : line.find((q) => p >= msa.rows[q].start && p < msa.rows[q].end);
    return i === void 0 ? void 0 : this.#rowInfo(msa.rows[i], x >= view.left ? p : -1, view.axis.insertion(view.col(x)));
  }
  #rowInfo(r, p, insertion = -1) {
    const { msa } = this, fields = [];
    if (insertion >= 0) fields.push([`After ${p + 1}`, r.cells[insertion] === 45 ? "no insertion" : `inserted ${String.fromCharCode(r.cells[insertion])}`]);
    else if (p >= 0) {
      const k = msa.classAt(r, p), c = msa.baseAt(r, p);
      fields.push([`Position ${p + 1}`, k === ABSENT ? "not covered" : k === DELETION ? `${msa.consensus[p]} deleted` : k === MATCH ? c : `${msa.consensus[p]} to ${c}, ${CHANGE2[k]}`]);
      const near = r.insertions.filter((q) => Math.abs(q.pos - p - 0.5) <= Math.max(1, 3 / this.browser.view.scale))[0];
      if (near) fields.push(["Insertion", `${near.len} bp after ${near.pos}`]);
    }
    fields.push(["Covers", `${r.start + 1} to ${r.end}`], ["Divergence", `${pct(r.divergence)} (${r.mismatches} of ${r.aligned}), plus ${r.cpgs} CpG`], ["Indels", `${r.deleted} bp deleted, ${r.inserted} bp inserted`]);
    return {
      title: r.name,
      fields,
      copy: [["Copy sequence", () => `>${r.name}
${msa.sequenceOf(r)}
`], ["Copy aligned", () => `>${r.name}
${String.fromCharCode(...r.cells)}
`], ["Copy name", () => r.name]]
    };
  }
  menu(x, y, view) {
    const p = view.axis.position(view.col(x));
    if (x < view.left || p < 0 || this.mode === "groups" || this.mode === "fragments") return [];
    return [[`Sort by base at ${p + 1}`, () => {
      this.sortBy = `base:${p}`;
      this.version++;
    }]];
  }
};

// src/repeats.js
var size = ([s, e]) => e - s;
var overlap = (a, b) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]);
var reciprocal = (a, b) => overlap(a, b) / Math.max(size(a), size(b));
var within = (a, b) => overlap(a, b) / size(a);
var median = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];
function findStructures(pairs, consensus) {
  const sequence = typeof consensus === "string" ? consensus : "", length = sequence.length || consensus;
  const same = (p) => !p.inverted && p.a[0] === p.b[0] && p.a[1] === p.b[1];
  pairs = pairs.filter((p) => size(p.a) > 0 && size(p.b) > 0 && !(same(p) && p.a[0] === 0 && p.a[1] === length));
  const out = [], rest = [];
  let arrays = [];
  for (const p of pairs) {
    const gap = p.b[0] - p.a[1], isTandem = !p.inverted && gap <= Math.max(5, 0.1 * Math.min(size(p.a), size(p.b)));
    if (isTandem) arrays.push({ span: [p.a[0], Math.max(p.a[1], p.b[1])], pairs: [p] });
    else rest.push(p);
  }
  for (let merged = true; merged; ) {
    merged = false;
    search: for (let i = 0; i < arrays.length; i++) for (let j = i + 1; j < arrays.length; j++) {
      const x = arrays[i], y = arrays[j];
      if (overlap(x.span, y.span) < 0.5 * Math.min(size(x.span), size(y.span))) continue;
      const [p, q] = [shortest(x), shortest(y)].sort((a, b) => a - b), ratio = q / p || 0;
      if (Math.abs(ratio - Math.round(ratio)) > 0.15 && Math.max(within(x.span, y.span), within(y.span, x.span)) < 0.9) continue;
      arrays[i] = { span: [Math.min(x.span[0], y.span[0]), Math.max(x.span[1], y.span[1])], pairs: [...x.pairs, ...y.pairs] };
      arrays.splice(j, 1);
      merged = true;
      break search;
    }
  }
  const shiftsOf = (t) => t.pairs.filter((p) => !p.inverted && !same(p)).map(shift);
  const measure2 = (t) => {
    const shifts = shiftsOf(t);
    t.period = unitFromSequence(sequence.slice(...t.span)) || (shifts.length ? unit(shifts) : void 0);
    return t;
  };
  const extend = (t, [s, e], more) => {
    t.span = [Math.min(t.span[0], s), Math.max(t.span[1], e)];
    t.pairs.push(...more);
  };
  arrays.forEach(measure2);
  for (let grown = true; grown; ) {
    grown = false;
    for (const t of arrays) {
      if (!t.period) continue;
      const meets = (q) => overlap(q, t.span) > -t.period;
      const twin = arrays.findIndex((o) => o !== t && o.period && Math.abs(o.period / t.period - 1) < 0.06 && meets(o.span));
      if (twin >= 0) {
        extend(t, arrays[twin].span, arrays[twin].pairs);
        arrays.splice(twin, 1);
        grown = true;
        break;
      }
      for (let i = rest.length - 1; i >= 0; i--) {
        const p = rest[i], units = shift(p) / t.period;
        if (p.inverted || Math.abs(units - Math.round(units)) > 0.15 || !meets(p.a) || !meets(p.b)) continue;
        if (Math.max(within(p.a, t.span), within(p.b, t.span)) < 0.8) continue;
        const before = size(t.span);
        extend(t, [p.a[0], p.b[1]], [p]);
        rest.splice(i, 1);
        grown ||= size(t.span) > before;
      }
    }
  }
  const separate = [], links = /* @__PURE__ */ new Map();
  for (const p of rest) {
    const home = (q) => arrays.findIndex((t) => within(q, t.span) > 0.8), i = home(p.a), j = home(p.b);
    if (i < 0 || j < 0) separate.push(p);
    else if (i === j) {
      arrays[i].pairs.push(p);
      arrays[i].mixed ||= p.inverted;
    } else {
      const key = [Math.min(i, j), Math.max(i, j), p.inverted].join(), [a, b] = [arrays[i].span, arrays[j].span].sort((x, y) => x[0] - y[0]);
      if (!links.has(key)) links.set(key, { a, b, inverted: p.inverted, members: [] });
      links.get(key).members.push(p);
    }
  }
  separate.push(...links.values());
  for (const t of arrays) {
    const shifts = shiftsOf(t);
    let [start, end] = t.span;
    const { period } = measure2(t);
    if (period && !shifts.length && end + period <= length + 2 && similarity(sequence, end - period, end, period) >= 0.6) end = Math.min(length, end + period);
    out.push({ kind: "tandem", start, end, period, copies: period && (end - start) / period, mixed: !!t.mixed, pairs: t.pairs });
  }
  const palindromes = [], apart = [];
  for (const p of separate) {
    if (!p.inverted || reciprocal(p.a, p.b) < 0.5) {
      apart.push(p);
      continue;
    }
    const span = [p.a[0], Math.max(p.a[1], p.b[1])], known = palindromes.find((q) => reciprocal(q.span, span) > 0.7);
    if (known) {
      known.span = [Math.min(known.span[0], span[0]), Math.max(known.span[1], span[1])];
      known.pairs.push(p);
    } else palindromes.push({ span, pairs: [p] });
  }
  for (const { span, pairs: pairs2 } of palindromes) out.push({ kind: "palindrome", start: span[0], end: span[1], pairs: pairs2 });
  const copies = [];
  const copyFor = (interval) => {
    let c = copies.find((q) => reciprocal(q.span, interval) >= 0.7);
    if (!c) copies.push(c = { span: interval, links: [] });
    return c;
  };
  for (const p of [...apart].sort((x, y) => size(y.a) - size(x.a))) {
    const a = copyFor(p.a), b = copyFor(p.b);
    a.links.push({ to: b, inverted: p.inverted, pair: p });
    b.links.push({ to: a, inverted: p.inverted, pair: p });
  }
  copies.sort((x, y) => x.span[0] - y.span[0]);
  const seen = /* @__PURE__ */ new Set();
  for (const first of copies) {
    if (seen.has(first)) continue;
    const members = [], used = /* @__PURE__ */ new Set(), queue = [[first, false]];
    seen.add(first);
    while (queue.length) {
      const [c, reversed] = queue.shift();
      members.push({ start: c.span[0], end: c.span[1], reversed });
      for (const l of c.links) {
        used.add(l.pair);
        if (!seen.has(l.to)) {
          seen.add(l.to);
          queue.push([l.to, reversed !== l.inverted]);
        }
      }
    }
    members.sort((x, y) => x.start - y.start);
    const start = members[0].start, end = Math.max(...members.map((m) => m.end)), edge = Math.max(10, 0.05 * length);
    out.push({ kind: "repeat", start, end, copies: members, terminal: members.length === 2 && start <= edge && end >= length - edge, pairs: [...used].flatMap((p) => p.members || p) });
  }
  return out.sort((x, y) => x.start - y.start || y.end - x.end);
}
var shift = (p) => (p.b[0] - p.a[0] + (p.b[1] - p.a[1])) / 2;
var shortest = (t) => Math.min(...t.pairs.map(shift).filter((s) => s > 0));
function similarity(s, from, to, lag) {
  let same = 0;
  for (let i = from; i < to; i++) if (s[i] === s[i + lag]) same++;
  return same / (to - from);
}
function unitFromSequence(s) {
  const n = s.length, counts = {}, step = Math.max(1, Math.floor(n * Math.min(n / 1.8, 5e3) / 5e6));
  for (const c of s) counts[c] = (counts[c] || 0) + 1;
  const chance = Object.values(counts).reduce((t, v) => t + (v / n) ** 2, 0), above = [];
  let best = 0;
  for (let k = 1; k <= n / 1.8 && k <= 5e3; k++) {
    let m = 0, of = 0;
    for (let i = k; i < n; i += step, of++) if (s[i] === s[i - k]) m++;
    above[k] = m / of - chance;
    best = Math.max(best, above[k]);
  }
  if (best < 0.2) return;
  for (let k = 1; k < above.length; k++) if (above[k] >= 0.8 * best) {
    while (above[k + 1] > above[k]) k++;
    return k;
  }
}
function unit(shifts) {
  const min = Math.min(...shifts);
  const distinct = [...shifts].sort((a, b) => a - b).filter((s, i, all) => !i || s - all[i - 1] > 0.05 * min);
  const fits = (p, s) => Math.abs(s / p - Math.round(s / p)) <= 0.1;
  for (let k = 1; k <= 6 && distinct.length >= 3; k++) {
    let p = min / k;
    const close = distinct.filter((s) => fits(p, s));
    if (close.length < 2) continue;
    p = median(close.map((s) => s / Math.round(s / p)));
    if (p >= 2 && distinct.filter((s) => fits(p, s)).length >= 0.75 * distinct.length) return p;
  }
  return min;
}
function describeStructure(s) {
  const bp = (n) => `${Math.round(n).toLocaleString("en-US")} bp`;
  if (s.kind === "tandem") return `Tandem, ${s.period ? `~${bp(s.period)} unit \xD7 ${s.copies.toFixed(s.copies < 5 ? 1 : 0)}` : `${bp(s.end - s.start)}, unit unclear`}${s.mixed ? ", both directions" : ""}`;
  if (s.kind === "palindrome") return `Palindrome, ${bp(s.end - s.start)}`;
  const sizes = s.copies.map((c) => c.end - c.start), lo = Math.min(...sizes), hi = Math.max(...sizes);
  const len = hi - lo > 0.05 * hi ? `${lo}\u2013${bp(hi)}` : bp(hi), mixed = s.copies.some((c) => c.reversed);
  if (s.copies.length > 2) return `${s.copies.length} copies, ${len}${mixed ? ", both directions" : ""}`;
  return `${s.terminal ? "Terminal " : ""}${mixed ? "inverted" : "direct"} repeat, ${len}`.replace(/^./, (c) => c.toUpperCase());
}

// src/tracks/features.js
var BOX = 11;
var UNLIKE = "#d9e0e8";
var UNLIKE_ALT = "#e6ebf0";
var FeatureTrack = class extends Track {
  constructor(config, browser) {
    super(config, browser);
    this.display = (config.displayMode || "expanded").toLowerCase() === "expanded" ? "expanded" : "compact";
    this.colorBy = config.colorBy || "class";
    this.sortBy = config.sortBy || "position";
    this.version = 0;
    this.setFeatures(config.features || []);
  }
  setFeatures(features) {
    const chr = this.config.chr;
    this.features = features.filter((f2) => !chr || !f2.chr || f2.chr === chr).map((f2) => ({ ...f2, source: f2 }));
    this.version++;
  }
  /** The features to show, in packing order. */
  visible() {
    return this.features;
  }
  summary() {
    return this.features.length === 1 ? "1 feature" : `${this.features.length} features`;
  }
  controls() {
    if (this.features.length < 2) return [];
    const set = (key) => (v) => {
      this[key] = v;
      this.version++;
    };
    return [
      { type: "select", label: "Display", value: this.display, options: [["expanded", "Expanded"], ["compact", "Compact"]], set: set("display") },
      { type: "select", label: "Colour", value: this.colorBy, options: [["class", "Repeat class"], ["supplied", "As supplied"]], set: set("colorBy") }
    ];
  }
  color(f2) {
    return this.colorBy === "supplied" && f2.color ? f2.color : classColor(f2.name);
  }
  get rowH() {
    return this.display === "compact" ? BOX + 2 : BOX + 17;
  }
  label(f2) {
    return f2.name || "";
  }
  /** Pixels needed left and right of the box, given its extent and the width of the whole consensus */
  margins() {
    return [0, 0];
  }
  /** Packing and drawing share these extents, so they cannot disagree. Pixels are relative to column 0. */
  layout(view) {
    const key = [this.version, view.scale.toFixed(6), view.axis.columns].join();
    if (this.cached?.key === key) return this.cached;
    const order = {
      position: (a, b) => a.start - b.start || b.end - a.end,
      score: (a, b) => (b.score || 0) - (a.score || 0),
      length: (a, b) => b.end - b.start - (a.end - a.start),
      name: (a, b) => (a.name || "").localeCompare(b.name || "")
    }[this.sortBy];
    const rows = [], items = [], total = view.axis.columns * view.scale;
    measure.font = `10px ${FONT}`;
    for (const f2 of [...this.visible()].sort(order)) {
      const x0 = view.axis.x0(f2.start) * view.scale, x1 = Math.max(x0 + 2, view.axis.x1(f2.end) * view.scale);
      const [l, r] = this.display === "compact" ? [0, 0] : this.margins(f2, x0, x1, total);
      const text2 = this.label(f2, x0, x1, total), width = this.display === "compact" ? 0 : measure.measureText(text2).width;
      const lx = Math.max(0, Math.min(x0, total - width));
      const a = Math.min(x0 - l, width ? lx : x0), b = Math.max(x1 + r, lx + width) + 6;
      let row = rows.findIndex((used) => used.every(([s, e]) => b <= s || a >= e));
      if (row < 0) row = rows.push([]) - 1;
      rows[row].push([a, b]);
      items.push({ f: f2, row, x0, x1, a, b, lx, width, text: text2, l, r });
    }
    return this.cached = { key, items, rows: rows.length };
  }
  contentHeight(view) {
    return Math.max(1, this.layout(view).rows) * this.rowH + 4;
  }
  draw(ctx, view, { top, height }) {
    const origin = view.px(0), expanded = this.display === "expanded";
    ctx.save();
    view.clip(ctx, height);
    for (const it of this.layout(view).items) {
      const y = it.row * this.rowH - top + 2;
      if (y > height || y + this.rowH < 0 || origin + it.b < view.left || origin + it.a > view.right) continue;
      const boxY = expanded ? y + 13 : y, x0 = origin + it.x0, x1 = origin + it.x1;
      ctx.fillStyle = this.color(it.f);
      this.drawBody(ctx, it.f, x0, x1, boxY, view);
      if (!expanded) continue;
      this.drawMargins(ctx, it.f, x0, x1, boxY + BOX / 2, it);
      if (it.width) {
        ctx.font = `10px ${FONT}`;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = INK;
        const x = Math.max(origin + it.lx, Math.min(view.left + 2, x1 - it.width));
        ctx.fillText(it.text, x, y + 6);
      }
    }
    ctx.restore();
  }
  drawBody(ctx, f2, x0, x1, y, view) {
    if (f2.exons?.length > 1) {
      ctx.fillRect(x0, y + BOX / 2 - 0.5, x1 - x0, 1);
      for (const e of f2.exons) ctx.fillRect(view.x0(e.start), y, Math.max(1, view.x1(e.end) - view.x0(e.start)), BOX);
    } else ctx.fillRect(x0, y, x1 - x0, BOX);
    this.chevrons(ctx, f2.strand, x0, x1, y, view);
  }
  drawMargins() {
  }
  chevrons(ctx, strand, x0, x1, y, view) {
    if (strand !== "+" && strand !== "-" || x1 - x0 < 12) return;
    const d = strand === "+" ? 2 : -2, m = y + BOX / 2;
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    const n = Math.max(1, Math.floor((x1 - x0) / 28));
    for (let i = 0; i < n; i++) {
      const x = x0 + (i + 0.5) * (x1 - x0) / n;
      if (x < view.left - 5 || x > view.right + 5) continue;
      ctx.moveTo(x - d, m - 2.5);
      ctx.lineTo(x + d / 2, m);
      ctx.lineTo(x - d, m + 2.5);
    }
    ctx.stroke();
  }
  hit(x, y, view) {
    const u = x - view.px(0), row = Math.floor((y - 2) / this.rowH);
    const it = this.layout(view).items.filter((i) => i.row === row).find((i) => u >= i.a && u <= i.b - 4);
    return it && x >= view.left ? this.describe(it.f, view.axis.position(view.col(x))) : void 0;
  }
  describe(f2) {
    const fields = [["Consensus", `${f2.start + 1} to ${f2.end}${f2.strand ? ` (${f2.strand})` : ""}`]];
    if (f2.score !== void 0) fields.push(["Score", f2.score]);
    return { title: f2.name || this.name, fields, copy: [["Copy name", () => f2.name || ""]] };
  }
};
var measure = typeof document === "undefined" ? { measureText: (t) => ({ width: t.length * 6 }) } : document.createElement("canvas").getContext("2d");
var ChainTrack = class _ChainTrack extends FeatureTrack {
  constructor(config, browser) {
    super({ sortBy: "score", ...config }, browser);
    this.filter = config.filterMode === "SHOWALL" ? "all" : "top";
    this.overlap = config.filterOverlapThreshold ?? 0.8;
    this.codes = consensusCodes(browser.consensus);
  }
  controls() {
    const set = (key) => (v) => {
      this[key] = v;
      this.version++;
    };
    return [
      { type: "select", label: "Show", value: this.filter, options: [["top", "Top hits"], ["all", "All hits"]], set: set("filter") },
      { type: "select", label: "Sort", value: this.sortBy, options: [["score", "Score"], ["length", "Length"], ["position", "Position"], ["name", "Name"]], set: set("sortBy") },
      ...super.controls()
    ];
  }
  summary() {
    const n = this.visible().length;
    return this.filter === "top" ? `${n} top hits of ${this.features.length}` : `${n} hits`;
  }
  /** Top hits: drop a hit when a better one covers most of it. */
  visible() {
    if (this.filter === "all") return this.features;
    if (this.top?.of === this.features) return this.top.list;
    const list = [];
    for (const f2 of [...this.features].sort((a, b) => (b.score || 0) - (a.score || 0))) {
      if (!list.some((g) => Math.min(f2.end, g.end) - Math.max(f2.start, g.start) >= this.overlap * (f2.end - f2.start))) list.push(f2);
    }
    this.top = { of: this.features, list };
    return list;
  }
  /** Unaligned bases of the other family beyond the left and right ends, as drawn. */
  static unaligned(f2) {
    const before = f2.ostart - 1, after = f2.osize - f2.oend;
    return f2.strand === "-" ? [after, before] : [before, after];
  }
  margins(f2, x0, x1, total) {
    return _ChainTrack.unaligned(f2).map((n, i) => {
      const w = 26 + 6 * String(n).length;
      return n > 0 && (i ? x1 + w <= total : x0 >= w) ? w : 0;
    });
  }
  /** At the ends of the consensus there is no room for an arm, so the number joins the label */
  label(f2, x0, x1, total) {
    const [l, r] = _ChainTrack.unaligned(f2), [ml, mr] = this.margins(f2, x0, x1, total);
    return `${l > 0 && !ml ? `\u2190 ${l}\xA0 ` : ""}${f2.name || ""}${r > 0 && !mr ? `\xA0 ${r} \u2192` : ""}`;
  }
  drawMargins(ctx, f2, x0, x1, y, it) {
    const [left, right] = _ChainTrack.unaligned(f2);
    ctx.font = `9px ${FONT}`;
    ctx.textBaseline = "middle";
    for (const [n, x, d, align] of [[left, x0, -1, "right"], [right, x1, 1, "left"]]) {
      if (!(n > 0 && (d < 0 ? it.l : it.r))) continue;
      ctx.strokeStyle = DEL;
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(x + d, y);
      ctx.lineTo(x + d * 16, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = INK2;
      ctx.textAlign = align;
      ctx.fillText(String(n), x + d * 19, y);
    }
  }
  static operations(c) {
    return c.ops ??= [...(c.cigar || "").matchAll(/(\d+)([MIDNSHP=X])/g)].map((m) => [Number(m[1]), m[2]]);
  }
  drawBody(ctx, f2, x0, x1, y, view) {
    const color = ctx.fillStyle, parts = f2.components?.length ? f2.components : [f2];
    for (let i = 1; i < parts.length; i++) {
      const p = parts[i - 1], q = parts[i], contiguous = f2.strand === "-" ? q.oend === p.ostart : q.ostart === p.oend;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.setLineDash(contiguous ? [] : [3, 3]);
      ctx.beginPath();
      ctx.moveTo(view.x1(p.end), y + BOX / 2);
      ctx.lineTo(view.x0(q.start), y + BOX / 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const detail = view.scale >= 1.5;
    for (const c of parts) {
      const a = view.x0(c.start), b = Math.max(a + 2, view.x1(c.end)), ops = detail && c.seq ? _ChainTrack.operations(c) : [];
      ctx.fillStyle = color;
      if (!ops.length) {
        ctx.fillRect(a, y, b - a, BOX);
        this.chevrons(ctx, f2.strand, a, b, y, view);
        continue;
      }
      const ins = [], letters = [];
      let p = c.start, s = 0;
      for (const [n, op] of ops) {
        if (op === "M" || op === "=" || op === "X") {
          ctx.fillRect(view.x0(p), y, view.x1(p + n) - view.x0(p), BOX);
          if (view.scale >= 7) for (let i = 0; i < n; i++) {
            const base = (c.seq[s + i] || "").toUpperCase(), k = classify(this.codes[p + i], base.charCodeAt(0));
            if (k !== MATCH && k !== AMBIGUOUS) letters.push([base, view.x0(p + i)]);
          }
          p += n;
          s += n;
        } else if (op === "D" || op === "N") {
          ctx.fillRect(view.x0(p), y + BOX / 2 - 0.5, view.x1(p + n) - view.x0(p), 1);
          p += n;
        } else if (op === "I") {
          ins.push(p);
          s += n;
        } else if (op === "S") s += n;
      }
      if (view.scale < 7) this.chevrons(ctx, f2.strand, a, b, y, view);
      ctx.fillStyle = INS;
      for (const q of ins) ctx.fillRect(view.x0(q) - 1, y - 1, 2, BOX + 2);
      ctx.font = `bold 10px ${MONO}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fff";
      for (const [t, x] of letters) if (x > view.left - 20 && x < view.right) ctx.fillText(t, x + view.scale / 2, y + BOX / 2 + 0.5);
    }
  }
  describe(f2) {
    const d = super.describe(f2), [l, r] = _ChainTrack.unaligned(f2);
    d.fields.push(["Class", classOf(f2.name) || "none"], ["Other family", `${f2.ostart} to ${f2.oend} of ${f2.osize}`], ["Unaligned", `${l} bp left, ${r} bp right`]);
    const seq = f2.components?.map((c) => c.seq || "").join("");
    if (seq) d.copy.push(["Copy sequence", () => `>${f2.name}
${seq}
`]);
    return d;
  }
};
var CODE = {};
[..."TCAG"].forEach((a, i) => [..."TCAG"].forEach((b, j) => [..."TCAG"].forEach((c, k) => {
  CODE[a + b + c] = "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG"[i * 16 + j * 4 + k];
})));
var COMPLEMENT = { A: "T", C: "G", G: "C", T: "A" };
var ProteinTrack = class extends FeatureTrack {
  codons(f2) {
    if (f2.codons) return f2.codons;
    const bases = [];
    for (const e of [...f2.exons || [f2]].sort((a, b) => a.start - b.start)) for (let p = e.start; p < e.end; p++) bases.push(p);
    if (f2.strand === "-") bases.reverse();
    const seq = this.browser.consensus;
    return f2.codons = Array.from({ length: Math.min(f2.oSequence.length, Math.floor(bases.length / 3)) }, (_, i) => {
      const at = bases.slice(i * 3, i * 3 + 3);
      const own = CODE[at.map((p) => f2.strand === "-" ? COMPLEMENT[seq[p]] : seq[p]).join("")], aa = f2.oSequence[i].toUpperCase();
      return { at, aa, same: own === aa };
    });
  }
  drawBody(ctx, f2, x0, x1, y, view) {
    super.drawBody(ctx, f2, x0, x1, y, view.scale * 3 >= 8 && f2.oSequence ? { ...view, left: 0, right: -1, x0: (p) => view.x0(p), x1: (p) => view.x1(p) } : view);
    if (view.scale * 3 < 8 || !f2.oSequence) return;
    ctx.font = `bold 10px ${MONO}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    this.codons(f2).forEach(({ at, aa, same }, i) => {
      const joined = Math.abs(at[2] - at[0]) === 2, a = view.x0(joined ? Math.min(...at) : at[1]), b = view.x1((joined ? Math.max(...at) : at[1]) + 1);
      if (b < view.left || a > view.right) return;
      if (!same || i % 2) {
        ctx.fillStyle = same ? "rgba(255,255,255,0.14)" : i % 2 ? UNLIKE : UNLIKE_ALT;
        ctx.fillRect(a, y, b - a, BOX);
      }
      ctx.fillStyle = same ? "#fff" : INK2;
      ctx.fillText(aa, (a + b) / 2, y + BOX / 2 + 0.5);
    });
  }
  legend() {
    return this.browser.view.scale * 3 >= 8 ? [{ label: "Differs from translated consensus", color: UNLIKE }] : [];
  }
  describe(f2, p) {
    const d = super.describe(f2);
    d.fields[1] && (d.fields[1][0] = "E-value");
    if (f2.oSequence) {
      const c = this.codons(f2), i = c.findIndex((q) => q.at.includes(p));
      if (i >= 0) d.fields.unshift([`Residue ${i + 1}`, c[i].aa]);
      d.copy.push(["Copy protein", () => `>${f2.name}
${f2.oSequence}
`]);
    }
    return d;
  }
};
var FORWARD = "#2b7f8c";
var REVERSED = "#7a4fb5";
var SelfPairTrack = class extends FeatureTrack {
  constructor(config, browser) {
    super(config, browser);
    this.mode = config.mode || "cartoon";
  }
  setFeatures(features) {
    this.pairs = features.map((f2) => {
      const [ps, pe] = [f2.pstart, f2.pend].sort((a2, b2) => a2 - b2), [ss, se] = [f2.sstart, f2.send].sort((a2, b2) => a2 - b2);
      const [a, b] = ps < ss || ps === ss && pe <= se ? [[ps, pe], [ss, se]] : [[ss, se], [ps, pe]];
      return { a, b, inverted: f2.strand === "-", source: f2 };
    });
    super.setFeatures(findStructures(this.pairs, this.browser.consensus).map((s) => ({ ...s, name: describeStructure(s) })));
  }
  summary() {
    const n = this.features.length, p = this.pairs.length;
    return `${n} structure${n === 1 ? "" : "s"} from ${p} alignment${p === 1 ? "" : "s"}`;
  }
  controls() {
    return [{ type: "segment", label: "View", primary: true, value: this.mode, options: [["cartoon", "Cartoon"], ["dotplot", "Dot plot"]], set: (v) => {
      this.mode = v;
    } }];
  }
  legend() {
    return [{ label: "Forward", color: FORWARD }, { label: "Reverse complement", color: REVERSED }];
  }
  get scaled() {
    return this.mode === "dotplot";
  }
  contentHeight(view) {
    return this.mode === "dotplot" ? Math.max(120, this.plotHeight) : super.contentHeight(view);
  }
  draw(ctx, view, port) {
    this.mode === "dotplot" ? this.drawDotPlot(ctx, view, port.height) : super.draw(ctx, view, port);
  }
  drawBody(ctx, s, x0, x1, y, view) {
    const m = y + BOX / 2;
    const arrow = (start, end, reversed, shade = 1) => {
      const a = view.x0(start), b = Math.max(a + 2, view.x1(end)), t = Math.min(6, (b - a) / 2);
      if (b < view.left || a > view.right) return;
      ctx.fillStyle = reversed ? REVERSED : FORWARD;
      ctx.globalAlpha = shade;
      ctx.beginPath();
      if (reversed) {
        ctx.moveTo(b, y);
        ctx.lineTo(a + t, y);
        ctx.lineTo(a, m);
        ctx.lineTo(a + t, y + BOX);
        ctx.lineTo(b, y + BOX);
      } else {
        ctx.moveTo(a, y);
        ctx.lineTo(b - t, y);
        ctx.lineTo(b, m);
        ctx.lineTo(b - t, y + BOX);
        ctx.lineTo(a, y + BOX);
      }
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    };
    if (s.kind === "tandem") {
      if (!s.period || s.period * view.scale < 5) {
        ctx.fillStyle = FORWARD;
        ctx.fillRect(x0, y, x1 - x0, BOX);
        this.chevrons(ctx, "+", x0, x1, y, view);
      } else for (let i = 0; i < s.copies - 0.05; i++) {
        arrow(Math.round(s.start + i * s.period), Math.min(s.end, Math.round(s.start + (i + 1) * s.period)), false, i % 2 ? 0.6 : 1);
      }
    } else if (s.kind === "palindrome") {
      const mid = Math.round((s.start + s.end) / 2);
      arrow(s.start, mid, false);
      arrow(mid, s.end, true);
    } else {
      ctx.strokeStyle = DEL;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      for (let i = 1, reach = s.copies[0].end; i < s.copies.length; i++) {
        if (s.copies[i].start > reach) {
          ctx.moveTo(view.x1(reach), m);
          ctx.lineTo(view.x0(s.copies[i].start), m);
        }
        reach = Math.max(reach, s.copies[i].end);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      for (const c of s.copies) arrow(c.start, c.end, c.reversed);
    }
  }
  /** Line ends of every alignment in both halves of the plot: [x, y] to [x, y] in consensus positions */
  #segments() {
    return this.pairs.flatMap((p) => {
      const { a, b } = p;
      if (!p.inverted && a[0] === b[0] && a[1] === b[1]) return [];
      const line = p.inverted ? [a[0], b[1], a[1], b[0]] : [a[0], b[0], a[1], b[1]];
      return [[line, p], [[line[1], line[0], line[3], line[2]], p]];
    });
  }
  #plotY(height) {
    const L = this.browser.consensus.length;
    return (p) => height - 8 - (height - 16) * p / L;
  }
  drawDotPlot(ctx, view, height) {
    const L = this.browser.consensus.length, yOf = this.#plotY(height);
    const step = [10, 20, 50, 100, 200, 500, 1e3, 2e3, 5e3, 1e4].find((s) => L / s <= Math.max(2, height / 40)) || 2e4;
    ctx.font = `10px ${FONT}`;
    ctx.textBaseline = "middle";
    for (let t = 0; t <= L; t += step) {
      ctx.fillStyle = GRID;
      ctx.fillRect(view.left, yOf(t) - 0.5, view.width, 1);
      ctx.fillStyle = INK2;
      ctx.textAlign = "right";
      ctx.fillText(t.toLocaleString("en-US"), view.left - 8, yOf(t));
    }
    ctx.textAlign = "left";
    ctx.fillText("Consensus", 10, height / 2 - 6);
    ctx.fillText("against itself", 10, height / 2 + 6);
    ctx.save();
    view.clip(ctx, height);
    const line = ([x0, y0, x1, y1], color, width) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(view.x0(x0), yOf(y0));
      ctx.lineTo(view.x0(x1), yOf(y1));
      ctx.stroke();
    };
    line([0, 0, L, L], "#aab3bd", 1);
    for (const p of this.pairs) if (!p.inverted && p.a[0] === p.b[0] && p.a[1] === p.b[1] && p.a[1] - p.a[0] < L) {
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = FORWARD;
      ctx.fillRect(view.x0(p.a[0]), yOf(p.a[1]), view.x1(p.a[1]) - view.x0(p.a[0]), yOf(p.a[0]) - yOf(p.a[1]));
      ctx.globalAlpha = 1;
    }
    for (const [s, p] of this.#segments()) line(s, p.inverted ? REVERSED : FORWARD, 2);
    ctx.restore();
  }
  hit(x, y, view, height) {
    if (this.mode !== "dotplot") return super.hit(x, y, view);
    if (x < view.left) return;
    const yOf = this.#plotY(height);
    let best, near = 6;
    for (const [[x0, y0, x1, y1], p] of this.#segments()) {
      const ax = view.x0(x0), ay = yOf(y0), dx = view.x0(x1) - ax, dy = yOf(y1) - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
      if (d < near) {
        near = d;
        best = p;
      }
    }
    return best && {
      title: best.inverted ? "Reverse-complement alignment" : "Forward alignment",
      copy: [],
      fields: [["First", `${best.a[0] + 1} to ${best.a[1]}`], ["Second", `${best.b[0] + 1} to ${best.b[1]}`], ...identity([best])]
    };
  }
  describe(s) {
    const fields = [["Consensus", `${s.start + 1} to ${s.end}`]];
    if (s.kind === "repeat") s.copies.forEach((c, i) => fields.push([`Copy ${i + 1}`, `${c.start + 1} to ${c.end}${c.reversed ? ", reversed" : ""}`]));
    fields.push(["Alignments", s.pairs.length], ...identity(s.pairs));
    return { title: s.name, fields, copy: [["Copy sequence", () => (s.kind === "repeat" ? s.copies : [s]).map((c) => `>${this.browser.name}:${c.start + 1}-${c.end}
${this.browser.consensus.slice(c.start, c.end)}
`).join("")]] };
  }
};
function identity(pairs) {
  const v = pairs.map((p) => p.source.identity).filter(Number.isFinite);
  if (!v.length) return [];
  const lo = Math.min(...v), hi = Math.max(...v);
  return [["Identity", hi - lo < 1 ? `${hi.toFixed(0)}%` : `${lo.toFixed(0)} to ${hi.toFixed(0)}%`]];
}

// src/style.js
var CSS = `
.teb{position:relative;font:13px/1.4 ${FONT};color:#1f2933;background:#fff;border:1px solid #dde2e7;border-radius:6px;outline:none;color-scheme:light}
.teb *{box-sizing:border-box}
.teb:focus-visible{border-color:#2a78d6}
.teb-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid #dde2e7}
.teb-title{font-weight:600;font-size:14px}
.teb-sub{color:#5b6773}
.teb-space{flex:1}
.teb button,.teb select,.teb input{font:inherit;color:inherit;background:#fff;border:1px solid #c3cad2;border-radius:4px;height:26px;padding:0 8px}
.teb button{cursor:pointer}
.teb button:hover{background:#f1f4f7}
.teb :is(button,select,input):focus-visible{outline:2px solid #2a78d6;outline-offset:1px}
.teb button[aria-pressed=true]{background:#1f2933;border-color:#1f2933;color:#fff}
.teb-locus{width:120px}
.teb-seg{display:inline-flex}
.teb-seg button{border-radius:0;margin-left:-1px}
.teb-seg button:first-child{border-radius:4px 0 0 4px;margin-left:0}
.teb-seg button:last-child{border-radius:0 4px 4px 0}
.teb-head{position:relative;display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;padding:7px 62px 5px 12px;border-top:1px solid #e9edf0;font-size:12px}
.teb-head b{font-weight:600}
.teb-head label{display:inline-flex;align-items:center;gap:5px;color:#5b6773}
.teb-head :is(button,select){height:22px;padding:0 6px;font-size:12px}
.teb-head input[type=range]{width:80px;padding:0;height:16px}
.teb-head input[type=checkbox]{height:auto;margin:0}
.teb-more::after{content:'';display:inline-block;margin-left:6px;border:4px solid transparent;border-top-color:currentColor;border-bottom:0;vertical-align:2px}
.teb-more[aria-expanded=true]::after{border:4px solid transparent;border-bottom-color:currentColor;border-top:0}
.teb-options{flex-basis:100%;display:flex;flex-wrap:wrap;gap:4px 14px;background:#f6f7f9;border-radius:4px;padding:5px 8px}
.teb .teb-head .teb-handle{width:14px;height:18px;padding:0;margin-right:-4px;border:0;cursor:grab;touch-action:none;background:radial-gradient(circle,#8a96a3 1.1px,transparent 1.5px) center/5px 5px}
.teb .teb-head .teb-handle:hover{background-color:#e9edf0}
.teb .teb-head .teb-handle:active{cursor:grabbing}
.teb .teb-head .teb-hide{position:absolute;top:7px;right:10px;border-color:transparent;color:#5b6773;padding:0 5px;font-size:15px;line-height:1}
.teb .teb-head .teb-size{position:absolute;top:7px;right:34px;border-color:transparent;color:#5b6773;padding:0 5px;display:inline-flex;align-items:center}
.teb .teb-head :is(.teb-size,.teb-hide):hover{border-color:#c3cad2}
.teb-moving{opacity:.45}
.teb-dropline{position:absolute;left:0;right:0;height:3px;background:#2a78d6;display:none;z-index:7;pointer-events:none}
.teb-legend{display:flex;flex-wrap:wrap;gap:2px 10px;color:#5b6773}
.teb-legend i{display:inline-block;width:10px;height:10px;margin-right:4px;vertical-align:-1px}
.teb-legend i.line{height:2px;vertical-align:3px}
.teb-body{position:relative;overflow-x:hidden;scrollbar-width:thin}
.teb-body canvas{position:sticky;top:0;display:block;cursor:crosshair}
.teb-grip{height:6px;cursor:ns-resize;background:linear-gradient(#c3cad2,#c3cad2) center/28px 2px no-repeat}
.teb-grip:hover{background-color:#f1f4f7}
.teb-tracks{position:relative;user-select:none}
.teb-v,.teb-h{position:absolute;pointer-events:none;background:#1f2933;opacity:.45;display:none;z-index:3}
.teb-v{width:1px;top:0;bottom:0}
.teb-h{height:1px}
.teb-pos{position:absolute;pointer-events:none;display:none;z-index:4;background:#1f2933;color:#fff;font-size:11px;line-height:16px;padding:0 5px;border-radius:3px;white-space:nowrap;font-variant-numeric:tabular-nums}
.teb-sel{position:absolute;pointer-events:none;display:none;z-index:2;top:0;bottom:0;background:#2a78d6;opacity:.15}
.teb-tip{position:absolute;z-index:6;display:none;max-width:420px;background:#fff;border:1px solid #c3cad2;border-radius:5px;box-shadow:0 3px 12px rgba(20,30,40,.16);padding:7px 10px;font-size:12px;pointer-events:none;user-select:text}
.teb-tip.pinned{pointer-events:auto}
.teb-tip h4{margin:0 0 3px;font-size:12px;font-weight:600;overflow-wrap:anywhere}
.teb-tip table{border-collapse:collapse}
.teb-tip td{padding:0 10px 0 0;vertical-align:top;overflow-wrap:anywhere}
.teb-tip td:first-child{color:#5b6773;white-space:nowrap}
.teb-tip div{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
.teb-tip button{height:22px;padding:0 6px;font-size:12px}
.teb-msg{padding:8px 12px;color:#a02622;background:#fdf1f0;border-bottom:1px solid #f2d3d0;display:none}
.teb-pop{position:relative;display:inline-block}
.teb-pop>div{display:none;position:absolute;right:0;top:30px;z-index:8;background:#fff;border:1px solid #c3cad2;border-radius:5px;box-shadow:0 3px 12px rgba(20,30,40,.16);padding:8px;width:220px}
.teb-pop.open>div{display:grid;gap:6px}
.teb-pop label{display:flex;align-items:center;gap:6px}
.teb-pop input{height:auto;margin:0;flex:none}
.teb-drop{outline:2px dashed #2a78d6;outline-offset:-4px}
`;

// src/browser.js
var GUTTER = 156;
var MIN_HEIGHT = 40;
var RIGHT = 18;
var MAX_SCALE = 24;
var trackTypes = /* @__PURE__ */ new Map([
  ["msa", MsaTrack],
  ["conservation", ConservationTrack],
  ["annotation", FeatureTrack],
  ["chain", ChainTrack],
  ["protein", ProteinTrack],
  ["selfpair", SelfPairTrack]
]);
var registerTrack = (type, constructor) => trackTypes.set(type, constructor);
var el = (tag, props = {}, ...children) => {
  const { style, ...rest } = props, e = Object.assign(document.createElement(tag), rest);
  if (style) Object.assign(e.style, style);
  e.append(...children);
  return e;
};
var TEBrowser = class {
  constructor(container, config = {}) {
    this.config = config;
    this.tracks = [];
    this.crosshair = config.crosshair !== false;
    this.minInsertion = config.insertions;
    if (!document.getElementById("teb-style")) document.head.append(el("style", { id: "teb-style", textContent: CSS }));
    this.#buildShell(container);
    this.resizer = new ResizeObserver(() => {
      if (this.consensus) this.#resized();
    });
    this.resizer.observe(this.root);
  }
  destroy() {
    this.resizer.disconnect();
    this.root.remove();
  }
  // ---- Loading --------------------------------------------------------------------------------
  /** config.alignment: {url|file|text|bytes, format?, family?}, or config.consensus: a sequence */
  async load(config = this.config) {
    this.config = config;
    try {
      this.message("");
      if (config.alignment) {
        this.archive = await openAlignment(config.alignment);
        const { families } = this.archive, want = config.alignment.family;
        const i = want === void 0 ? 0 : families.findIndex((f2) => f2.id === want || f2.ac === want || f2.ac.split(".")[0] === want);
        if (i < 0) throw new Error(`Family ${want} is not in this file`);
        await this.showFamily(i);
      } else {
        const c = config.consensus || "";
        const [r] = c.trimStart()[0] === ">" ? parseFastaRecords(c) : [{ name: config.name || "", seq: c.replace(/\s/g, "") }];
        if (!r?.seq) throw new Error("Nothing to show: give an alignment or a consensus");
        this.archive = void 0;
        await this.#start(void 0, r.seq.toUpperCase().replace(/U/g, "T"), r.name);
      }
    } catch (e) {
      this.message(e.message);
      throw e;
    }
    return this;
  }
  async showFamily(i) {
    const msa = new Msa(await this.archive.load(i));
    this.familyIndex = i;
    await this.#start(msa, msa.consensus, msa.ac || msa.id);
  }
  async #start(msa, consensus, name) {
    Object.assign(this, { msa, consensus, name });
    this.axis = new Axis(consensus.length, msa, msa ? this.minInsertion : void 0);
    this.tracks.forEach((t) => t.dom.remove());
    this.tracks = [];
    this.#measure();
    this.view = new View(this.axis, 0, this.axis.columns, GUTTER, this.plotWidth);
    this.#add(new RulerTrack({}, this));
    if (msa) {
      this.#add(new ConservationTrack({}, this));
      this.#add(new MsaTrack(this.config.msa || {}, this));
    }
    this.#buildBar();
    for (const t of this.config.tracks || []) await this.addTrack(t);
    this.render();
  }
  /** {type, name, features | url | file | text, ...}; urls and files are read as BED. */
  async addTrack(config) {
    config = { ...config };
    let { type = "annotation" } = config;
    if (type === "annotation" && config.features?.some((f2) => f2.oSequence)) type = "protein";
    const Type = trackTypes.get(type.toLowerCase());
    if (!Type) throw new Error(`Unknown track type "${type}"`);
    if (!config.features && (config.url || config.file || config.text)) {
      config.name ||= sourceName(config);
      const all = parseBed(new TextDecoder().decode(await readBytes(config)));
      const own = all.filter((f2) => [this.name, this.msa?.id, this.msa?.ac?.split(".")[0]].includes(f2.chr));
      config.features = own.length || new Set(all.map((f2) => f2.chr)).size > 1 ? own : all;
      if (!config.features.length) throw new Error(`${config.name}: no features for ${this.name}`);
    }
    const track = new Type(config, this);
    this.#add(track);
    this.render();
    return track;
  }
  removeTrack(track) {
    track.dom.remove();
    this.tracks = this.tracks.filter((t) => t !== track);
    this.#trackButton();
  }
  /** Hide a track, here and in saved images, or show it again. */
  setHidden(track, hidden = true) {
    track.hidden = hidden;
    this.#unpin();
    this.#leave();
    this.#trackButton();
    this.render();
  }
  /** Move a track in front of another, or to the end. Nothing goes above the ruler. */
  moveTrack(track, before) {
    if (track instanceof RulerTrack || track === before) return;
    const rest = this.tracks.filter((t) => t !== track);
    let i = before ? rest.indexOf(before) : rest.length;
    while (rest[i] instanceof RulerTrack) i++;
    const next = rest[i]?.dom ?? null, top = track.body.scrollTop;
    rest.splice(i, 0, track);
    this.tracks = rest;
    this.#unpin();
    this.list.insertBefore(track.dom, next);
    track.body.scrollTop = top;
    this.render();
  }
  /** Tracks on screen that can be reordered, from the top. */
  #movable() {
    return this.tracks.filter((t) => !t.hidden && !(t instanceof RulerTrack));
  }
  /** Open files chosen or dropped by the user: an alignment replaces the family, BED adds a track. */
  async openFiles(files) {
    for (const file of files) try {
      if (/\.bed(\.gz)?$/i.test(file.name)) await this.addTrack({ file });
      else await this.load({ ...this.config, alignment: { file }, tracks: [] });
    } catch (e) {
      this.message(`${file.name}: ${e.message}`);
    }
  }
  // ---- View -----------------------------------------------------------------------------------
  #measure() {
    this.width = Math.max(420, this.root.clientWidth);
    this.plotWidth = this.width - GUTTER - RIGHT;
  }
  #resized() {
    const w = this.width;
    this.#measure();
    if (w === this.width) return;
    this.view.width = this.plotWidth;
    this.setColumns(this.view.start, this.view.end);
  }
  /** Show a range of consensus positions, 1-based inclusive. */
  setRange(from, to) {
    this.setColumns(this.axis.x0(from - 1), this.axis.x1(to));
  }
  get range() {
    const [a, b] = this.view.range();
    return [a + 1, b];
  }
  setColumns(start, end) {
    const n = this.axis.columns, span = Math.min(n, Math.max(this.plotWidth / MAX_SCALE, end - start));
    start = Math.max(0, Math.min(n - span, start + (end - start - span) / 2));
    if (this.msg.textContent) this.message("");
    Object.assign(this.view, { start, end: start + span });
    this.render();
  }
  zoom(factor, at = (this.view.start + this.view.end) / 2) {
    const { start, end } = this.view, n = this.axis.columns;
    const span = Math.min(n, Math.max(this.plotWidth / MAX_SCALE, (end - start) / factor)), s = at - (at - start) * span / (end - start);
    const from = Math.max(0, Math.min(n - span, s));
    this.setColumns(from, from + span);
  }
  zoomToScale(scale) {
    this.zoom(scale / this.view.scale);
  }
  pan(columns) {
    const { start, end } = this.view, d = Math.max(-start, Math.min(this.axis.columns - end, columns));
    this.setColumns(start + d, end + d);
  }
  /** Show columns inserted relative to the consensus when at least this share of sequences has them. */
  setInsertions(min) {
    const [a, b] = this.range;
    this.minInsertion = min;
    this.axis = new Axis(this.consensus.length, this.msa, min);
    this.view.axis = this.axis;
    this.setRange(a, b);
  }
  render() {
    if (this.pending) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = void 0;
      this.#draw();
    });
  }
  #draw() {
    if (!this.view) return;
    const ratio = window.devicePixelRatio || 1;
    for (const t of this.tracks) {
      t.dom.style.display = t.hidden ? "none" : "";
      if (t.hidden) continue;
      this.#header(t);
      const full = t.contentHeight(this.view), h = Math.max(1, Math.round(t.shownHeight(full)));
      t.body.style.height = `${h}px`;
      t.spacer.style.height = `${Math.max(0, full - h)}px`;
      t.body.style.overflowY = full > h + 1 ? "auto" : "hidden";
      t.grip.style.display = t.name && (t.scaled || full > 2 * MIN_HEIGHT) ? "" : "none";
      t.grip.title = t.scaled ? "Drag to change the height" : "Drag up to show less, or double-click to switch between everything and a short view";
      const c = t.canvas;
      if (c.width !== Math.round(this.width * ratio) || c.height !== Math.round(h * ratio)) {
        c.width = Math.round(this.width * ratio);
        c.height = Math.round(h * ratio);
        c.style.width = `${this.width}px`;
        c.style.height = `${h}px`;
      }
      const ctx = c.getContext("2d");
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, this.width, h);
      t.draw(ctx, this.view, { top: Math.min(t.body.scrollTop, Math.max(0, full - h)), height: h });
    }
    const [a, b] = this.range;
    if (document.activeElement !== this.locus) this.locus.value = `${a}-${b}`;
  }
  // ---- Export ---------------------------------------------------------------------------------
  /** Draw the tracks that are not hidden into one context. `full` includes rows that are scrolled out of view. */
  #compose(make, full) {
    const parts = this.tracks.filter((t) => !t.hidden).map((t) => {
      const content = t.contentHeight(this.view), height = full ? content : t.shownHeight(content);
      return { t, height, top: full ? 0 : Math.min(t.body.scrollTop, content - height), head: t.name ? 22 : 6 };
    });
    const total = Math.ceil(parts.reduce((s, p) => s + p.height + p.head, 34) + 10), ctx = make(this.width, total);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, this.width, total);
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = INK;
    ctx.font = `bold 14px ${FONT}`;
    const [a, b] = this.range;
    ctx.fillText(this.#title(), 10, 17);
    const w = ctx.measureText(this.#title()).width;
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = INK2;
    ctx.fillText(`Consensus ${a.toLocaleString("en-US")} to ${b.toLocaleString("en-US")} of ${this.consensus.length.toLocaleString("en-US")} bp`, 22 + w, 17);
    let y = 34;
    for (const { t, height, top, head } of parts) {
      if (t.name) {
        ctx.textBaseline = "middle";
        ctx.textAlign = "left";
        ctx.fillStyle = INK;
        ctx.font = `bold 11px ${FONT}`;
        ctx.fillText(t.name, 10, y + 11);
        let x = 22 + ctx.measureText(t.name).width;
        ctx.font = `11px ${FONT}`;
        for (const { label, color, shape } of [{ label: t.summary() }, ...t.legend()]) {
          if (!label) continue;
          if (color) {
            ctx.fillStyle = color;
            ctx.fillRect(x, y + (shape === "line" ? 10 : 6), 10, shape === "line" ? 2 : 10);
            x += 14;
          }
          ctx.fillStyle = INK2;
          ctx.fillText(label, x, y + 11);
          x += ctx.measureText(label).width + 12;
        }
      }
      y += head;
      ctx.save();
      ctx.translate(0, y);
      ctx.beginPath();
      ctx.rect(0, 0, this.width, height);
      ctx.clip();
      t.draw(ctx, this.view, { top, height });
      ctx.restore();
      y += height;
    }
    return ctx;
  }
  toSVG({ full = false } = {}) {
    return this.#compose((w, h) => new SvgContext(w, h), full).toString();
  }
  async toPNG({ full = false, scale = 2 } = {}) {
    let canvas;
    this.#compose((w, h) => {
      const s = Math.min(scale, 32e3 / h, 32e3 / w);
      if (s < 1) throw new Error("This image is too tall for PNG. Use SVG, or a smaller row height.");
      canvas = el("canvas", { width: Math.round(w * s), height: Math.round(h * s) });
      const ctx = canvas.getContext("2d");
      ctx.scale(s, s);
      return ctx;
    }, full);
    const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
    if (!blob) throw new Error("The browser could not create this PNG. Use SVG instead.");
    return blob;
  }
  async #save(kind) {
    try {
      const full = this.fullBox.checked;
      const blob = kind === "png" ? await this.toPNG({ full }) : new Blob([this.toSVG({ full })], { type: "image/svg+xml" });
      const a = el("a", { href: URL.createObjectURL(blob), download: `${(this.name || "te-browser").replace(/[^\w.-]+/g, "_")}.${kind}` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
    } catch (e) {
      this.message(e.message);
    }
  }
  // ---- Page elements --------------------------------------------------------------------------
  message(text2) {
    this.msg.textContent = text2;
    this.msg.style.display = text2 ? "block" : "none";
  }
  #title() {
    return [this.msa?.id && this.msa.id !== this.name ? this.msa.id : "", this.name].filter(Boolean).join(" \xB7 ") || "Consensus";
  }
  #buildShell(container) {
    this.bar = el("div", { className: "teb-bar" });
    this.msg = el("div", { className: "teb-msg" });
    this.msg.setAttribute("role", "alert");
    this.list = el("div", { className: "teb-tracks" });
    this.root = el("div", { className: "teb", tabIndex: 0 }, this.bar, this.msg, this.list);
    this.root.setAttribute("aria-label", "Transposable element family browser");
    this.vLine = el("div", { className: "teb-v" });
    this.hLine = el("div", { className: "teb-h" });
    this.posLabel = el("div", { className: "teb-pos" });
    this.selection = el("div", { className: "teb-sel" });
    this.tip = el("div", { className: "teb-tip" });
    this.dropLine = el("div", { className: "teb-dropline" });
    this.list.append(this.vLine, this.hLine, this.posLabel, this.selection, this.tip, this.dropLine);
    container.append(this.root);
    this.root.addEventListener("keydown", (e) => this.#key(e));
    this.root.addEventListener("pointerdown", (e) => {
      for (const p of this.root.querySelectorAll(".teb-pop.open")) if (!p.contains(e.target)) p.classList.remove("open");
    });
    this.list.addEventListener("pointerleave", () => this.#leave());
    if (this.config.openFiles !== false) this.root.addEventListener("dragover", (e) => {
      e.preventDefault();
      this.root.classList.add("teb-drop");
    });
    this.root.addEventListener("dragleave", () => this.root.classList.remove("teb-drop"));
    if (this.config.openFiles !== false) this.root.addEventListener("drop", (e) => {
      e.preventDefault();
      this.root.classList.remove("teb-drop");
      this.openFiles(e.dataTransfer.files);
    });
    this.locus = el("input", { className: "teb-locus", title: "Consensus range, for example 100-250" });
    this.locus.setAttribute("aria-label", "Consensus range");
    this.locus.addEventListener("change", () => {
      const m = /^\s*([\d,]+)\s*(?:(?:-|\.\.|:|\s)\s*([\d,]+))?\s*$/.exec(this.locus.value);
      if (!m) return this.message("Type a consensus range such as 100-250");
      const [a, b] = [m[1], m[2] || m[1]].map((s) => Number(s.replace(/,/g, ""))), [lo, hi] = a < b ? [a, b] : [b, a];
      if (lo < 1 || lo > this.consensus.length) return this.message(`Positions run from 1 to ${this.consensus.length}`);
      this.message("");
      this.locus.blur();
      m[2] ? this.setRange(lo, Math.min(hi, this.consensus.length)) : this.setRange(Math.max(1, lo - 40), Math.min(lo + 40, this.consensus.length));
    });
    this.fullBox = el("input", { type: "checkbox" });
    this.fileInput = el("input", { type: "file", multiple: true, style: { display: "none" } });
    this.fileInput.addEventListener("change", () => {
      this.openFiles([...this.fileInput.files]);
      this.fileInput.value = "";
    });
  }
  #buildBar() {
    const button = (text2, title, onclick) => el("button", { type: "button", textContent: text2, title, onclick });
    const cross = button("Crosshair", "Show lines through the pointer", () => {
      this.crosshair = !this.crosshair;
      cross.setAttribute("aria-pressed", this.crosshair);
      this.#leave();
    });
    cross.setAttribute("aria-pressed", this.crosshair);
    const popup = (text2, title, panel, opening) => {
      const menu2 = el("span", { className: "teb-pop" }), b = button(text2, title, () => {
        const open2 = menu2.classList.toggle("open");
        b.setAttribute("aria-expanded", open2);
        if (!open2) return;
        opening?.();
        panel.style.right = "0px";
        const over = this.root.getBoundingClientRect().left + 4 - panel.getBoundingClientRect().left;
        if (over > 0) panel.style.right = `${-over}px`;
      });
      menu2.append(b, panel);
      return menu2;
    };
    const save = (kind) => {
      menu.classList.remove("open");
      this.#save(kind);
    };
    const fullLabel = el("label", {}, this.fullBox, " Include rows scrolled out of view");
    const menu = popup("Save image", "Save as PNG or SVG", el(
      "div",
      {},
      fullLabel,
      button("PNG", "", () => save("png")),
      button("SVG", "", () => save("svg"))
    ), () => {
      const cut = this.tracks.some((t) => {
        const full = t.contentHeight(this.view);
        return !t.hidden && t.shownHeight(full) < full;
      });
      fullLabel.style.display = cut ? "" : "none";
      if (!cut) this.fullBox.checked = false;
    });
    const list = el("div", {});
    const tracks = popup("Tracks", "Choose which tracks to show, here and in saved images", list, () => list.replaceChildren(
      ...this.tracks.filter((t) => !(t instanceof RulerTrack)).map((t) => el(
        "label",
        {},
        el("input", { type: "checkbox", checked: !t.hidden, onchange: (e) => this.setHidden(t, !e.target.checked) }),
        ` ${t.name || "Unnamed track"}`
      ))
    ));
    this.tracksButton = tracks.firstChild;
    this.#trackButton();
    const items = [
      el("span", { className: "teb-title", textContent: this.#title() }),
      el("span", { className: "teb-sub", textContent: `${this.consensus.length.toLocaleString("en-US")} bp`, title: this.msa?.description || "" })
    ];
    if (this.archive?.families.length > 1) {
      const s = el("select", { title: "Family" }, ...this.archive.families.map((f2, i) => el("option", { value: i, textContent: [f2.id, f2.ac].filter(Boolean).join(" \xB7 ") || `Family ${i + 1}` })));
      s.value = this.familyIndex;
      s.onchange = () => this.showFamily(Number(s.value)).catch((e) => this.message(e.message));
      items.push(s);
    }
    items.push(
      el("span", { className: "teb-space" }),
      this.locus,
      button("\u2212", "Zoom out", () => this.zoom(0.5)),
      button("+", "Zoom in", () => this.zoom(2)),
      button("Fit", "Show the whole consensus", () => this.setColumns(0, this.axis.columns))
    );
    if (this.msa) {
      const s = el("select", { title: "Show columns inserted relative to the consensus" }, ...[["", "Insertions as ticks"], ["0.05", "Insertion columns in 5% or more"], ["0.01", "Insertion columns in 1% or more"], ["0", "All insertion columns"]].map(([value, textContent]) => el("option", { value, textContent })));
      s.value = this.minInsertion ?? "";
      s.onchange = () => this.setInsertions(s.value === "" ? void 0 : Number(s.value));
      items.push(s);
    }
    const open = this.config.openFiles === false ? [] : [button("Open\u2026", "Open an alignment (Stockholm, aligned FASTA, CoMSA) or a BED file", () => this.fileInput.click())];
    items.push(cross, ...open, tracks, menu, this.fileInput);
    this.bar.replaceChildren(...items);
  }
  #add(t) {
    t.head = el("div", { className: "teb-head" });
    t.canvas = el("canvas");
    t.spacer = el("div");
    t.body = el("div", { className: "teb-body" }, t.canvas, t.spacer);
    t.grip = el("div", { className: "teb-grip" });
    t.handle = el("button", { type: "button", className: "teb-handle", title: "Drag to reorder (or press the up and down arrow keys)" });
    t.handle.setAttribute("aria-label", `Move ${t.name}`);
    t.handle.dataset.key = "handle";
    t.handle.addEventListener("pointerdown", (e) => this.#reorder(e, t));
    t.handle.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      e.stopPropagation();
      const tracks = this.#movable(), i = tracks.indexOf(t);
      if (e.key === "ArrowUp" ? i === 0 : i === tracks.length - 1) return;
      this.moveTrack(t, tracks[e.key === "ArrowUp" ? i - 1 : i + 2]);
      t.handle.focus();
    });
    t.dom = el("section", {}, t.head, t.body, t.grip);
    t.head.style.display = t.name ? "" : "none";
    this.tracks.push(t);
    this.list.append(t.dom);
    t.body.addEventListener("scroll", () => {
      this.#unpin();
      this.render();
    });
    t.body.addEventListener("wheel", (e) => this.#wheel(e), { passive: false });
    t.canvas.addEventListener("pointerdown", (e) => this.#down(e, t));
    t.canvas.addEventListener("pointermove", (e) => this.#move(e, t));
    t.canvas.addEventListener("pointerleave", () => this.#leave());
    t.canvas.addEventListener("dblclick", (e) => {
      if (!(t instanceof RulerTrack)) this.#unpin();
      this.zoom(e.shiftKey ? 0.5 : 2, this.view.col(e.offsetX));
    });
    t.canvas.addEventListener("contextmenu", (e) => this.#menu(e, t));
    t.grip.addEventListener("pointerdown", (e) => {
      const y = e.clientY, h = t.body.clientHeight;
      t.grip.setPointerCapture(e.pointerId);
      t.grip.onpointermove = (m) => {
        if (!m.buttons) {
          t.grip.onpointermove = null;
          return;
        }
        const to = Math.max(MIN_HEIGHT, h + m.clientY - y);
        if (t.scaled) t.plotHeight = to;
        else t.maxHeight = to >= t.contentHeight(this.view) ? Infinity : to;
        this.render();
      };
      t.grip.onpointerup = () => {
        t.grip.onpointermove = null;
      };
    });
    t.grip.addEventListener("dblclick", () => this.#toggleHeight(t));
  }
  /** 'fit', 'window', or undefined for a track that has no use for a window. */
  #heightState(t) {
    const full = t.contentHeight(this.view);
    if (t.scaled || !t.name) return;
    if (t.shownHeight(full) < full && t.maxHeight !== Infinity) return "window";
    return full > t.plotHeight ? "fit" : void 0;
  }
  #toggleHeight(t) {
    const state = this.#heightState(t);
    if (!state) return;
    t.maxHeight = state === "fit" ? t.plotHeight : Infinity;
    this.#unpin();
    this.#draw();
    if (state === "fit") t.dom.scrollIntoView({ block: "nearest" });
  }
  #trackButton() {
    if (!this.tracksButton) return;
    const n = this.tracks.filter((t) => t.hidden).length;
    this.tracksButton.textContent = n ? `Tracks (${n} hidden)` : "Tracks";
  }
  /** Drag a track by its handle: a line shows where it will go. */
  #reorder(e, t) {
    if (e.button) return;
    e.preventDefault();
    t.handle.focus({ preventScroll: true });
    this.#unpin();
    this.#leave();
    const tracks = this.#movable(), from = tracks.indexOf(t), scroller = scrollParent(this.root);
    let y = e.clientY, moved = false, to = from, frame;
    t.handle.setPointerCapture(e.pointerId);
    const place = () => {
      const boxes = tracks.map((t2) => t2.dom.getBoundingClientRect());
      to = boxes.findIndex((b) => y < (b.top + b.bottom) / 2);
      if (to < 0) to = tracks.length;
      const edge = to < tracks.length ? boxes[to].top : boxes.at(-1).bottom, same = to === from || to === from + 1;
      Object.assign(this.dropLine.style, { display: same ? "none" : "block", top: `${edge - this.list.getBoundingClientRect().top - 1}px` });
    };
    const step = () => {
      const box = scroller === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
      const d = y < box.top + 40 ? y - box.top - 40 : y > box.bottom - 40 ? y - box.bottom + 40 : 0;
      if (d) {
        scroller.scrollTop += Math.max(-20, Math.min(20, d / 2));
        place();
      }
      frame = requestAnimationFrame(step);
    };
    const move = (m) => {
      if (m.pointerId !== e.pointerId) return;
      if (!m.buttons) return end(true);
      y = m.clientY;
      if (!moved && Math.abs(y - e.clientY) < 4) return;
      if (!moved) {
        moved = true;
        t.dom.classList.add("teb-moving");
        step();
      }
      place();
    };
    const events = { pointermove: move, pointerup: (u) => {
      if (u.pointerId === e.pointerId) end(true);
    }, pointercancel: () => end(false), keydown: (k) => {
      if (k.key === "Escape") end(false);
    } };
    const end = (drop) => {
      for (const [name, f2] of Object.entries(events)) window.removeEventListener(name, f2, true);
      cancelAnimationFrame(frame);
      this.dropLine.style.display = "none";
      t.dom.classList.remove("teb-moving");
      if (drop && moved && to !== from && to !== from + 1) {
        this.moveTrack(t, tracks[to]);
        t.handle.focus({ preventScroll: true });
      }
    };
    for (const [name, f2] of Object.entries(events)) window.addEventListener(name, f2, true);
  }
  /** Header controls are rebuilt only when what they show has changed. */
  #header(t) {
    const controls = t.controls(), legend = t.legend(), state = this.#heightState(t), key = JSON.stringify([state, t.name, t.summary(), controls, legend, t.optionsOpen]);
    if (key === t.headKey) return;
    t.headKey = key;
    const focus = t.head.contains(document.activeElement) ? document.activeElement.dataset.key : void 0;
    const apply = (c, v) => {
      this.#unpin();
      c.set(v);
      this.render();
    };
    const node = (c) => {
      if (c.type === "segment") {
        return el("span", { className: "teb-seg" }, ...c.options.map(([v, text2]) => {
          const b = el("button", { type: "button", textContent: text2, onclick: () => apply(c, v) });
          b.setAttribute("aria-pressed", v === c.value);
          b.dataset.key = c.label + v;
          return b;
        }));
      }
      let input;
      if (c.type === "select") {
        input = el("select", {}, ...c.options.map(([value, textContent]) => el("option", { value, textContent })));
        input.value = c.value;
        input.onchange = () => apply(c, input.value);
      } else if (c.type === "toggle") input = el("input", { type: "checkbox", checked: c.value, onchange: () => apply(c, input.checked) });
      else input = el("input", { type: "range", min: c.min, max: c.max, value: c.value, oninput: () => apply(c, Number(input.value)) });
      input.dataset.key = c.label;
      return el("label", { title: c.title || "" }, ...c.type === "toggle" ? [input, c.label] : [c.label, input]);
    };
    const main = controls.filter((c) => c.primary), more = controls.filter((c) => !c.primary), extra = [];
    if (more.length) {
      const text2 = (c) => c.options?.find(([v]) => v === c.value)?.[1] ?? (typeof c.value === "boolean" ? c.value ? "on" : "off" : c.value);
      const b = el("button", {
        type: "button",
        className: "teb-more",
        textContent: "Options",
        onclick: () => {
          t.optionsOpen = !t.optionsOpen;
          this.render();
        },
        title: more.map((c) => `${c.label}: ${text2(c)}`).join("\n")
      });
      b.setAttribute("aria-expanded", !!t.optionsOpen);
      b.dataset.key = "options";
      extra.push(b);
    }
    const size2 = [];
    if (state) {
      const text2 = state === "fit" ? "Shrink to a scrolling window" : "Expand to show everything";
      const b = el("button", { type: "button", className: "teb-size", title: text2, onclick: () => this.#toggleHeight(t) });
      b.innerHTML = `<svg width="12" height="14" viewBox="0 0 12 14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="${state === "fit" ? "M6 0V5M3 2.5L6 5.5L9 2.5M6 14V9M3 11.5L6 8.5L9 11.5" : "M6 6V1M3 3.5L6 .8L9 3.5M6 8V13M3 10.5L6 13.2L9 10.5"}"/></svg>`;
      b.setAttribute("aria-label", `${text2}: ${t.name}`);
      b.dataset.key = "size";
      size2.push(b);
    }
    const hide = el("button", { type: "button", className: "teb-hide", textContent: "\xD7", title: "Hide this track (use Tracks, at the top, to show it again)", onclick: () => this.setHidden(t) });
    hide.setAttribute("aria-label", `Hide ${t.name}`);
    t.head.replaceChildren(
      t.handle,
      el("b", { textContent: t.name }),
      el("span", { className: "teb-sub", textContent: t.summary() }),
      ...main.map(node),
      ...extra,
      el("span", { className: "teb-space" }),
      el("span", { className: "teb-legend" }, ...legend.map((l) => el("span", {}, ...l.color ? [el("i", { className: l.shape || "", style: { background: l.color } })] : [], l.label))),
      ...size2,
      hide,
      ...more.length && t.optionsOpen ? [el("div", { className: "teb-options" }, ...more.map(node))] : []
    );
    if (focus) t.head.querySelector(`[data-key="${quoted(focus)}"]`)?.focus();
  }
  // ---- Pointer and keyboard -------------------------------------------------------------------
  #key(e) {
    if (/INPUT|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) {
      if (e.key === "Escape") e.target.blur();
      return;
    }
    const w = this.view ? (this.view.end - this.view.start) / 5 : 0;
    const act = {
      ArrowLeft: () => this.pan(-w),
      ArrowRight: () => this.pan(w),
      "+": () => this.zoom(1.5),
      "=": () => this.zoom(1.5),
      "-": () => this.zoom(1 / 1.5),
      0: () => this.setColumns(0, this.axis.columns),
      Escape: () => this.#unpin()
    }[e.key];
    if (!act || !this.view) return;
    e.preventDefault();
    act();
  }
  #wheel(e) {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      this.zoom(Math.exp(-e.deltaY * 4e-3), this.view.col(e.offsetX));
    } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      e.preventDefault();
      this.pan((e.deltaX || e.deltaY) / this.view.scale);
    }
  }
  #down(e, t) {
    if (e.button) return;
    this.root.focus({ preventScroll: true });
    const x = e.offsetX, { start, end, scale } = this.view, select = t instanceof RulerTrack;
    let moved = false;
    t.canvas.setPointerCapture(e.pointerId);
    const move = (m) => {
      const d = m.clientX - e.clientX;
      if (!moved && Math.abs(d) < 4) return;
      if (!moved) this.#unpin();
      moved = true;
      if (select) {
        const [a, b] = [x, x + d].sort((p, q) => p - q).map((v) => Math.max(this.view.left, Math.min(this.view.right, v)));
        Object.assign(this.selection.style, { display: "block", left: `${a}px`, width: `${b - a}px` });
        this.selected = [this.view.col(a), this.view.col(b)];
      } else {
        const n = this.axis.columns, s = Math.max(0, Math.min(n - (end - start), start - d / scale));
        this.setColumns(s, s + end - start);
      }
    };
    const up = (u) => {
      t.canvas.removeEventListener("pointermove", move);
      t.canvas.removeEventListener("pointerup", up);
      t.canvas.removeEventListener("pointercancel", up);
      this.selection.style.display = "none";
      if (select && moved && this.selected && u.type === "pointerup") this.setColumns(...this.selected);
      this.selected = void 0;
      if (!moved && u.type === "pointerup") this.#pin(u, t);
    };
    t.canvas.addEventListener("pointermove", move);
    t.canvas.addEventListener("pointerup", up);
    t.canvas.addEventListener("pointercancel", up);
  }
  #hit(e, t, kind = "hit") {
    return t[kind](e.offsetX, e.offsetY + t.body.scrollTop, this.view, t.canvas.clientHeight);
  }
  #move(e, t) {
    const box = this.list.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
    const inside = e.offsetX >= this.view.left && e.offsetX <= this.view.right, p = this.axis.position(this.view.col(e.offsetX));
    const show = this.crosshair && inside && p >= 0;
    this.vLine.style.display = this.hLine.style.display = this.posLabel.style.display = show ? "block" : "none";
    if (show) {
      this.vLine.style.left = `${x}px`;
      Object.assign(this.hLine.style, { top: `${y}px`, left: `${this.view.left}px`, width: `${this.view.width}px` });
      const ins = this.axis.insertion(this.view.col(e.offsetX));
      this.posLabel.textContent = ins >= 0 ? `after ${(p + 1).toLocaleString("en-US")}` : `${(p + 1).toLocaleString("en-US")} ${this.consensus[p]}`;
      const w = this.posLabel.offsetWidth;
      this.posLabel.style.left = `${x + 6 + w > this.view.right ? x - w - 6 : x + 6}px`;
      this.posLabel.style.top = `${Math.max(0, y - 21)}px`;
    }
    if (this.pinned) return;
    const info = e.buttons ? void 0 : this.#hit(e, t, "hover");
    info ? this.#tip(info, x, y) : this.tip.style.display = "none";
  }
  #leave() {
    this.vLine.style.display = this.hLine.style.display = this.posLabel.style.display = "none";
    if (!this.pinned) this.tip.style.display = "none";
  }
  #tip(info, x, y, buttons = []) {
    this.tip.replaceChildren(el("h4", { textContent: info.title }), el("table", {}, el("tbody", {}, ...(info.fields || []).map(([k, v]) => el("tr", {}, el("td", { textContent: k }), el("td", { textContent: v }))))), ...buttons.length ? [el("div", {}, ...buttons)] : []);
    this.tip.style.display = "block";
    const w = this.tip.offsetWidth, h = this.tip.offsetHeight;
    this.tip.style.left = `${Math.max(4, x + 14 + w > this.width ? x - w - 14 : x + 14)}px`;
    this.tip.style.top = `${Math.max(0, y + 14 + h > this.list.clientHeight ? y - h - 14 : y + 14)}px`;
  }
  #pin(e, t) {
    this.#unpin();
    const info = this.#hit(e, t);
    if (!info || t instanceof RulerTrack) return;
    const box = this.list.getBoundingClientRect();
    const buttons = (info.copy || []).map(([label, get]) => {
      const b = el("button", { type: "button", textContent: label });
      b.onclick = async () => {
        try {
          await copyText(get());
          b.textContent = "Copied";
        } catch {
          b.textContent = "Copy failed";
        }
      };
      return b;
    });
    buttons.push(el("button", { type: "button", textContent: "Close", onclick: () => this.#unpin() }));
    this.#tip(info, e.clientX - box.left, e.clientY - box.top, buttons);
    this.pinned = true;
    this.tip.classList.add("pinned");
  }
  #unpin() {
    this.pinned = false;
    this.tip.classList.remove("pinned");
    this.tip.style.display = "none";
  }
  #menu(e, t) {
    const items = t.menu?.(e.offsetX, e.offsetY + t.body.scrollTop, this.view);
    if (!items?.length) return;
    e.preventDefault();
    this.#unpin();
    const box = this.list.getBoundingClientRect();
    this.#tip({ title: t.name }, e.clientX - box.left, e.clientY - box.top, items.map(([label, run]) => el("button", { type: "button", textContent: label, onclick: () => {
      this.#unpin();
      run();
      this.render();
    } })));
    this.pinned = true;
    this.tip.classList.add("pinned");
  }
};
function scrollParent(e) {
  for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement;
}
var quoted = (s) => s.replace(/["\\]/g, "\\$&");
async function copyText(text2) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text2);
  const t = el("textarea", { value: text2, style: { position: "fixed", opacity: 0 } });
  document.body.append(t);
  t.select();
  const ok = document.execCommand("copy");
  t.remove();
  if (!ok) throw new Error("copy failed");
}

// src/dfam.js
function dfamTracks({ tandemRepeats, selfAlignments, relationships, proteins } = {}) {
  const zero = (f2, ...keys) => ({ ...f2, ...Object.fromEntries(["start", ...keys].map((k) => [k, f2[k] - 1])) });
  return [
    // ULTRA calls every repeat '+', which says nothing, so the strand is left out
    { type: "annotation", name: "Tandem Repeats (ULTRA)", features: tandemRepeats?.map(({ strand, ...f2 }) => zero(f2)) },
    { type: "selfpair", name: "Self Alignments", features: selfAlignments?.map((f2) => zero(f2, "pstart", "sstart")) },
    {
      type: "chain",
      name: "Dfam Relationships",
      // A chain's own ostart is 1-based; its components' are 0-based
      features: relationships?.map(({ seq, oseq, cigar, ...f2 }) => ({
        ...zero(f2),
        components: [{ start: f2.start - 1, end: f2.end, ostart: f2.ostart - 1, oend: f2.oend, seq, oseq, cigar }]
      }))
    },
    {
      type: "protein",
      name: "TE Protein Homology",
      features: proteins?.map((f2) => ({ ...zero(f2, "oChromStart"), strand: f2.oStrand, exons: [{ start: f2.start - 1, end: f2.end, cdStart: f2.start - 1, cdEnd: f2.end }] }))
    }
  ].filter((t) => t.features?.length);
}

// src/core.js
var createBrowser = (container, config) => new TEBrowser(container, config).load();
export {
  FeatureTrack,
  Msa,
  TEBrowser,
  Track,
  createBrowser,
  dfamTracks,
  parseAlignedFasta,
  parseBed,
  parseStockholm,
  registerAlignmentFormat,
  registerTrack
};
