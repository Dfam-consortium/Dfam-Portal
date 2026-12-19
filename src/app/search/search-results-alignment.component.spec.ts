import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { SearchResultsAlignmentComponent } from './search-results-alignment.component';

// An alignment as the Dfam API's /alignment endpoint returns it (DF000000974, MIR3,
// on GCF_000001405.40 NC_000003.12; shortened). The four strings have the same length.
const ALIGNMENT = {
  hmm: { start: '67', end: '86', id: 'MIR3#SINE/MIR', string: 'TCTGCCACTAACTNGCTGTG' },
  match: { string: 'TCTG C CT AC + CT T T' },
  seq: { start: '147734409', end: '147734428', id: 'NC_000003.12', string: 'TCTGTCGCTCACAAACTATA' },
  pp: { string: '5899999*************' },
};

describe('SearchResultsAlignmentComponent', () => {
  let fixture: ComponentFixture<SearchResultsAlignmentComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [SearchResultsAlignmentComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(SearchResultsAlignmentComponent);
    fixture.componentInstance.hit = {};
    fixture.componentInstance.getAlignCallback = () => of(ALIGNMENT);
    fixture.detectChanges();
  });

  // The rows are laid out by spaces inside a <pre>: the match string must sit
  // directly under the model and over the query (a reformatted template once
  // moved it to the left margin).
  it('lines up the model, match, query and PP rows', () => {
    const text: string = fixture.nativeElement.querySelector('pre').textContent;
    const lines = text.split('\n');
    const col = (s: string) => {
      const line = lines.find(l => l.includes(s));
      expect(line).withContext(`no line containing ${s}`).toBeDefined();
      return line!.indexOf(s);
    };
    const model = col(ALIGNMENT.hmm.string);
    expect(lines.find(l => l.startsWith('Model'))).toBeDefined();
    expect(lines.find(l => l.startsWith('Query'))).toBeDefined();
    expect(lines.find(l => l.startsWith('PP'))).toBeDefined();
    expect(col(ALIGNMENT.match.string)).toBe(model);
    expect(col(ALIGNMENT.seq.string)).toBe(model);
    expect(col(ALIGNMENT.pp.string)).toBe(model);
    expect(col('.........*')).toBe(model);
  });
});
