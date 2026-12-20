// Formatting helpers for the family Features tab. Pure functions, so they can
// be unit tested without a component.
import { CodingSequence, FamilyFeature } from '../shared/dfam-api/types';

export type Range = [number, number];

// The exons of a coding sequence as ascending, low..high ranges in consensus
// order. The API gives minus-strand exons as start > end, in translation
// (descending) order; both are normalised here. Falls back to start/end when
// the exon lists are missing or do not pair up.
export function cdsExons(cds: CodingSequence): Range[] {
  const starts = cds.exon_starts || [];
  const ends = cds.exon_ends || [];
  let exons: Range[];
  if (starts.length && starts.length === ends.length) {
    exons = starts.map((s, i) => orderRange(s, ends[i]));
  } else if (cds.start != null && cds.end != null) {
    exons = [orderRange(cds.start, cds.end)];
  } else {
    return [];
  }
  return exons.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

function orderRange(a: number, b: number): Range {
  return a <= b ? [a, b] : [b, a];
}

function rangeText([lo, hi]: Range): string {
  return lo === hi ? String(lo) : `${lo}..${hi}`;
}

// The location in EMBL/INSDC feature-table notation: 'a..b',
// 'join(a..b,c..d)' (ascending), and 'complement(...)' around either for the
// minus strand.
export function emblLocation(cds: CodingSequence): string {
  const exons = cdsExons(cds);
  if (!exons.length) {
    return '';
  }
  let loc = exons.map(rangeText).join(',');
  if (exons.length > 1) {
    loc = `join(${loc})`;
  }
  return cds.reverse ? `complement(${loc})` : loc;
}

// Number of nucleotides in the coding exons.
export function cdsLength(cds: CodingSequence): number {
  return cdsExons(cds).reduce((n, [lo, hi]) => n + hi - lo + 1, 0);
}

// Number of exons: the exon lists when present, else exon_count, else 1.
export function cdsExonCount(cds: CodingSequence): number {
  const n = cdsExons(cds).length;
  if (cds.exon_starts && cds.exon_starts.length) {
    return n;
  }
  return cds.exon_count || n || 0;
}

// Protein length in residues: the translation without whitespace and without
// a terminal stop ('*').
export function proteinLength(translation: string | null | undefined): number {
  if (!translation) {
    return 0;
  }
  return translation.replace(/\s+/g, '').replace(/\*$/, '').length;
}

// Attributes of a feature as a name -> value map.
export function featureAttributes(f: FamilyFeature): Record<string, string> {
  const attrs: Record<string, string> = {};
  (f.attributes || []).forEach(a => { attrs[a.attribute] = a.value; });
  return attrs;
}

// 'a,b,c,d' -> [[a,b],[c,d]] (ascending ranges). Malformed input gives [].
export function parseSegments(value: string | null | undefined): Range[] {
  if (!value) {
    return [];
  }
  const nums = value.split(',').map(x => x.trim()).filter(x => x !== '').map(Number);
  if (nums.length % 2 !== 0 || nums.some(n => !Number.isFinite(n))) {
    return [];
  }
  const segs: Range[] = [];
  for (let i = 0; i < nums.length; i += 2) {
    segs.push(orderRange(nums[i], nums[i + 1]));
  }
  return segs.sort((a, b) => a[0] - b[0]);
}

export interface ProteinMatchRow {
  protein: string;          // TE protein database entry, e.g. 'L1-1_Cja_gag'
  proteinClass: string;     // its classification, e.g. 'LINE/L1' ('' if none)
  start: number;            // region on the consensus (1-based, closed)
  end: number;
  strand: string;           // '+', '-' or '' if unknown
  segments: string;         // aligned blocks, e.g. '2..1157, 1183..1812' ('' when one block)
  protStart: number | null; // aligned range on the protein
  protEnd: number | null;
  evalue: string;
}

// 'Name#Class/Subclass' -> ['Name', 'Class/Subclass'].
export function splitProteinLabel(label: string | null | undefined): [string, string] {
  if (!label) {
    return ['', ''];
  }
  const i = label.indexOf('#');
  return i < 0 ? [label, ''] : [label.slice(0, i), label.slice(i + 1)];
}

function intOrNull(v: string | undefined): number | null {
  if (v === undefined || v === null || v === '') {
    return null;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function proteinMatchRow(f: FamilyFeature): ProteinMatchRow {
  const attrs = featureAttributes(f);
  const [protein, proteinClass] = splitProteinLabel(f.label);
  const segs = parseSegments(attrs['prot_segments']);
  return {
    protein,
    proteinClass,
    start: f.model_start_pos,
    end: f.model_end_pos,
    strand: attrs['orientation'] || '',
    segments: segs.length > 1 ? segs.map(rangeText).join(', ') : '',
    protStart: intOrNull(attrs['prot_start']),
    protEnd: intOrNull(attrs['prot_end']),
    evalue: attrs['evalue'] || '',
  };
}

// Protein-match rows in consensus order.
export function proteinMatchRows(features: FamilyFeature[] | null | undefined): ProteinMatchRow[] {
  return (features || [])
    .filter(f => f.type === 'protein_match')
    .map(proteinMatchRow)
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

// Features other than protein matches, in consensus order.
export function otherFeatures(features: FamilyFeature[] | null | undefined): FamilyFeature[] {
  return (features || [])
    .filter(f => f.type !== 'protein_match')
    .sort((a, b) => a.model_start_pos - b.model_start_pos || a.model_end_pos - b.model_end_pos);
}

// Translation for copying: no whitespace.
export function cleanTranslation(translation: string | null | undefined): string {
  return (translation || '').replace(/\s+/g, '');
}
