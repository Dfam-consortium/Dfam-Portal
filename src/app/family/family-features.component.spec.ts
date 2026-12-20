import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute } from '@angular/router';
import { ClipboardModule } from '@angular/cdk/clipboard';
import { of } from 'rxjs';

import { FamilyFeaturesComponent, cdsView } from './family-features.component';
import { DfamAPIService } from '../shared/dfam-api/dfam-api.service';
import { LoaderComponent } from '../shared/loader/loader.component';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CodingSequence, Family, FamilyFeature } from '../shared/dfam-api/types';

const PROTEIN_MATCH: FamilyFeature = {
  type: 'protein_match', description: 'BlastX match to TE protein DB',
  model_start_pos: 1058, model_end_pos: 3742, label: 'Arnold2_tp#DNA/MULE-MuDR',
  attributes: [
    { attribute: 'evalue', value: '0.0' }, { attribute: 'orientation', value: '+' },
    { attribute: 'prot_end', value: '721' }, { attribute: 'prot_segments', value: '1058,1534,1855,3742' },
    { attribute: 'prot_start', value: '1' },
  ],
};

// A Repbase-era CDS (DF007630580 ARNOLD2_2p, shortened) and a Dfam 2 one (DF000000328 L1PA10_gag).
const REPBASE_CDS = {
  product: 'ARNOLD2_2p', translation: 'MDSE\nSEIL*', description: null, start: 14953, end: 4619,
  exon_count: 2, exon_starts: [14953, 4666], exon_ends: [14611, 4619], reverse: true,
  protein_type: null, stop_codons: null, frameshifts: null, gaps: null, percent_identity: null,
  left_unaligned: null, right_unaligned: null,
} as CodingSequence;
const DFAM2_CDS = {
  product: 'L1PA10_gag', translation: 'MRKNQRK', description: '[Primates]', start: 1206, end: 2246,
  exon_count: 1, exon_starts: [1206], exon_ends: [2246], reverse: false,
  protein_type: 'gag', stop_codons: 1, frameshifts: 0, gaps: 0, percent_identity: 97.41,
  left_unaligned: 0, right_unaligned: 0, classification_id: 127,
} as CodingSequence;

function family(accession: string, coding_seqs: CodingSequence[], features: FamilyFeature[]): Family {
  return { accession, coding_seqs, features, is_raw: accession.startsWith('DR') } as Family;
}

describe('FamilyFeaturesComponent', () => {
  let fixture: ComponentFixture<FamilyFeaturesComponent>;
  let current: Family;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      // The modules SharedModule and AppModule give it (SharedModule itself pulls in
      // code that does not compile in the test build).
      declarations: [FamilyFeaturesComponent, LoaderComponent],
      imports: [MatButtonModule, MatCardModule, MatExpansionModule, MatIconModule, MatTableModule,
        MatTooltipModule, ClipboardModule, NoopAnimationsModule],
      providers: [
        { provide: DfamAPIService, useValue: { getFamily: () => of(current) } },
        { provide: ActivatedRoute, useValue: { parent: { snapshot: { params: { id: 'DF0' } } } } },
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],   // dfam-help-icon
    }).compileComponents();
  });

  function render(f: Family): HTMLElement {
    current = f;
    fixture = TestBed.createComponent(FamilyFeaturesComponent);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  const headings = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('h3')).map(h => h.textContent.trim());

  it('shows coding sequences and computed protein matches', () => {
    const el = render(family('DF007630580', [REPBASE_CDS], [PROTEIN_MATCH]));
    expect(headings(el)).toEqual(['Coding Sequences', 'Protein Matches (computed)']);
    expect(el.querySelector('.location').textContent)
      .toBe('complement(join(4619..4666,14611..14953))');
    const fields = el.querySelector('.cds-fields').textContent.replace(/\s+/g, ' ');
    expect(fields).toContain('Strand -');
    expect(fields).toContain('Exons 2');
    expect(fields).toContain('391 nt, 8 aa');
    expect(el.querySelector('.tag')).toBeNull();
    expect(el.querySelector('mat-panel-title').textContent).toContain('Translation (8 aa)');
    const cells = Array.from(el.querySelectorAll('td')).map(td => td.textContent.trim().replace(/\s+/g, ' '));
    expect(cells).toEqual(['Arnold2_tp', 'DNA/MULE-MuDR', '1058..3742 blocks 1058..1534, 1855..3742',
      '+', '1..721', '0.0']);
    expect(el.textContent).not.toContain('No features');
  });

  it('shows the protein-pipeline details of older families only when present', () => {
    const el = render(family('DF000000328', [DFAM2_CDS], []));
    expect(el.querySelector('.tag').textContent.trim()).toBe('gag');
    expect(el.querySelector('.cds-description').textContent.trim()).toBe('[Primates]');
    const fields = el.querySelector('.cds-fields').textContent.replace(/\s+/g, ' ');
    expect(fields).toContain('Identity 97.41%');
    expect(fields).toContain('Stop codons 1');
    expect(fields).toContain('Frameshifts 0');
    expect(fields).not.toContain('External reference');
    expect(headings(el)).toEqual(['Coding Sequences']);

    expect(cdsView(REPBASE_CDS).details).toEqual([]);
  });

  it('shows protein matches alone for an uncurated family', () => {
    const el = render(family('DR000010029', [], [PROTEIN_MATCH]));
    expect(headings(el)).toEqual(['Protein Matches (computed)']);
  });

  it('lists other feature types in a generic table', () => {
    const other: FamilyFeature = {
      type: 'tfbs', description: 'binding site', model_start_pos: 5, model_end_pos: 9, label: 'X',
      attributes: [{ attribute: 'factor', value: 'Y' }],
    };
    const el = render(family('DF1', [], [other]));
    expect(headings(el)).toEqual(['Other Features']);
    const cells = Array.from(el.querySelectorAll('td')).map(td => td.textContent.trim());
    expect(cells).toEqual(['tfbs', 'X', '5..9', 'binding site', 'factor=Y']);
  });

  it('says so when a family has no features', () => {
    const el = render(family('DF000000001', [], []));
    expect(headings(el)).toEqual([]);
    expect(el.textContent).toContain('No features are recorded for this family.');
  });
});
