import { CodingSequence, FamilyFeature } from '../shared/dfam-api/types';
import {
  cdsExonCount, cdsExons, cdsLength, cleanTranslation, emblLocation, featureAttributes,
  otherFeatures, parseSegments, proteinLength, proteinMatchRow, proteinMatchRows, splitProteinLabel,
} from './family-features-format';

function cds(fields: Partial<CodingSequence>): CodingSequence {
  return {
    product: 'P', translation: null, description: null, start: null, end: null,
    exon_count: null, exon_starts: null, exon_ends: null, reverse: false, ...fields,
  } as CodingSequence;
}

function match(start: number, end: number, label: string, attrs: Record<string, string>): FamilyFeature {
  return {
    type: 'protein_match', description: 'BlastX match to TE protein DB',
    model_start_pos: start, model_end_pos: end, label,
    attributes: Object.keys(attrs).map(k => ({ attribute: k, value: attrs[k] })),
  };
}

describe('family features formatting', () => {

  // As the API returns them (DF007630580, ARNOLD2; minus strand shortened to 3 exons):
  // minus-strand exons come as start > end, in translation (descending) order.
  const fwd = cds({
    start: 1106, end: 3796, exon_count: 5, reverse: false,
    exon_starts: [1106, 1484, 1686, 1858, 3550], exon_ends: [1402, 1534, 1736, 3431, 3796],
  });
  const rev = cds({
    start: 14953, end: 4619, exon_count: 3, reverse: true,
    exon_starts: [14953, 4936, 4666], exon_ends: [14611, 4805, 4619],
  });

  it('writes a forward multi-exon CDS as an ascending join', () => {
    expect(emblLocation(fwd)).toBe('join(1106..1402,1484..1534,1686..1736,1858..3431,3550..3796)');
  });

  it('writes a minus-strand CDS as complement(join(...)), ascending', () => {
    expect(emblLocation(rev)).toBe('complement(join(4619..4666,4805..4936,14611..14953))');
    expect(cdsExons(rev)).toEqual([[4619, 4666], [4805, 4936], [14611, 14953]]);
  });

  it('writes single-exon CDSs without join', () => {
    expect(emblLocation(cds({ start: 117, end: 3746, exon_starts: [117], exon_ends: [3746] })))
      .toBe('117..3746');
    // DF007630963 ATLANTYS-I_LC_3p
    expect(emblLocation(cds({ start: 9752, end: 8397, reverse: true, exon_starts: [9752], exon_ends: [8397] })))
      .toBe('complement(8397..9752)');
  });

  it('falls back to start/end without usable exon lists', () => {
    expect(emblLocation(cds({ start: 200, end: 100, reverse: true }))).toBe('complement(100..200)');
    expect(emblLocation(cds({ start: 5, end: 10, exon_starts: [5, 8], exon_ends: [10] }))).toBe('5..10');
    expect(emblLocation(cds({}))).toBe('');
  });

  it('writes a one-base exon as a single position', () => {
    expect(emblLocation(cds({ exon_starts: [1, 7], exon_ends: [3, 7] }))).toBe('join(1..3,7)');
  });

  it('counts exons and coding nucleotides', () => {
    expect(cdsExonCount(fwd)).toBe(5);
    expect(cdsLength(fwd)).toBe(2220);   // 739 aa + stop
    expect(cdsExonCount(rev)).toBe(3);
    expect(cdsLength(rev)).toBe(343 + 132 + 48);
    expect(cdsExonCount(cds({ start: 1, end: 9, exon_count: 2 }))).toBe(2);
    expect(cdsExonCount(cds({ start: 1, end: 9 }))).toBe(1);
  });

  it('measures proteins without whitespace or the final stop', () => {
    expect(proteinLength('MKV*')).toBe(3);
    expect(proteinLength('MK\nV')).toBe(3);
    expect(proteinLength('MK*V')).toBe(4);   // internal stops count
    expect(proteinLength(null)).toBe(0);
    expect(cleanTranslation(' MK\nV* ')).toBe('MKV*');
  });

  it('parses prot_segments into ascending ranges', () => {
    expect(parseSegments('2,1157,1183,1812')).toEqual([[2, 1157], [1183, 1812]]);
    expect(parseSegments('8551,7607')).toEqual([[7607, 8551]]);
    expect(parseSegments('1,2,3')).toEqual([]);
    expect(parseSegments('a,b')).toEqual([]);
    expect(parseSegments(undefined)).toEqual([]);
  });

  it('splits protein labels at #', () => {
    expect(splitProteinLabel('Arnold2_tp#DNA/MULE-MuDR')).toEqual(['Arnold2_tp', 'DNA/MULE-MuDR']);
    expect(splitProteinLabel('Gret1')).toEqual(['Gret1', '']);
    expect(splitProteinLabel(null)).toEqual(['', '']);
  });

  it('turns a protein_match feature into a table row', () => {
    const f = match(1058, 3742, 'Arnold2_tp#DNA/MULE-MuDR', {
      evalue: '0.0', orientation: '+', prot_end: '721',
      prot_segments: '1058,1534,1855,3435,3545,3742', prot_start: '1',
    });
    expect(featureAttributes(f)['evalue']).toBe('0.0');
    expect(proteinMatchRow(f)).toEqual({
      protein: 'Arnold2_tp', proteinClass: 'DNA/MULE-MuDR', start: 1058, end: 3742, strand: '+',
      segments: '1058..1534, 1855..3435, 3545..3742', protStart: 1, protEnd: 721, evalue: '0.0',
    });
    const one = proteinMatchRow(match(7607, 8551, 'Arnold2_pt1#DNA/MULE-MuDR',
      { orientation: '-', prot_segments: '7607,8551' }));
    expect(one.segments).toBe('');
    expect(one.strand).toBe('-');
    expect(one.protStart).toBeNull();
  });

  it('separates protein matches from other features, in consensus order', () => {
    const other: FamilyFeature = {
      type: 'tfbs', description: null, model_start_pos: 5, model_end_pos: 9, label: 'X', attributes: [],
    };
    const feats = [match(300, 400, 'B#x', {}), other, match(10, 20, 'A#x', {})];
    expect(proteinMatchRows(feats).map(r => r.protein)).toEqual(['A', 'B']);
    expect(otherFeatures(feats)).toEqual([other]);
    expect(proteinMatchRows(null)).toEqual([]);
    expect(otherFeatures(undefined)).toEqual([]);
  });
});
