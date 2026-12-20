import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { of } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

import { consensusTypeView } from './consensus-type';
import { FamilySummaryComponent } from './family-summary.component';
import { FamilyModelComponent } from './family-model.component';
import { DfamAPIService } from '../shared/dfam-api/dfam-api.service';
import { LoaderComponent } from '../shared/loader/loader.component';
import { Family } from '../shared/dfam-api/types';

// BEL-26_OL-I: a Repbase consensus kept as written; MIR (DF000000001): called from its seed.
function family(accession: string, name: string, consensus_type?: string | null): Family {
  const f = {
    accession, name, consensus_sequence: 'ACGTACGT', length: 8, classification: 'root;Interspersed_Repeat',
    clades: [], citations: [], aliases: [], author_list: [], curation_state_name: 'Released',
    is_raw: false,
  } as unknown as Family;   // curation_state_name is not in the Family type
  if (consensus_type !== undefined) {
    f.consensus_type = consensus_type;
  }
  return f;
}
const HANDBUILT = family('DF000000002', 'BEL-26_OL-I', 'handbuilt');
const CALLED = family('DF000000001', 'MIR', null);
const OLD_API = family('DF000000001', 'MIR');   // an API without consensus_type

describe('consensusTypeView', () => {
  it('names a handbuilt consensus and one called from the seed', () => {
    expect(consensusTypeView('handbuilt').label).toBe('Handbuilt');
    expect(consensusTypeView('handbuilt').description).toContain('not recalculated from the seed alignment');
    expect(consensusTypeView(null).label).toBe('Called from the seed alignment');
    expect(consensusTypeView(undefined)).toBeNull();
    expect(consensusTypeView('other').label).toBe('other');
  });
});

describe('consensus type on the family page', () => {
  let current: Family;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [FamilySummaryComponent, FamilyModelComponent, LoaderComponent],
      imports: [MatIconModule, MatTooltipModule, NoopAnimationsModule, RouterModule.forRoot([])],
      providers: [
        { provide: DfamAPIService, useValue: {
          getFamily: () => of(current),
          getFamilyAssemblies: () => of([]),
          getFamilyHmmLogo: () => of(null),
          getFamilyHmmLogoImageDownloadUrl: () => '',
        } },
        { provide: ActivatedRoute, useValue: { parent: { snapshot: { params: { id: 'DF0' } } } } },
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],   // dfam-help-icon, dfam-seq-view, ...
    }).compileComponents();
  });

  function render<T>(component: new (...args: any[]) => T, f: Family): HTMLElement {
    current = f;
    const fixture: ComponentFixture<T> = TestBed.createComponent(component);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  const text = (el: Element | null) => el ? el.textContent.replace(/\s+/g, ' ').trim() : null;

  it('Summary tab: Curation Details names the consensus type, with its explanation as a tooltip', () => {
    let el = render(FamilySummaryComponent, HANDBUILT);
    expect(text(el.querySelector('.consensus-type'))).toBe('Consensus: Handbuilt');
    expect(el.querySelector('.consensus-type dfam-help-icon')['tooltip'])
      .toBe(consensusTypeView('handbuilt').description);

    el = render(FamilySummaryComponent, CALLED);
    expect(text(el.querySelector('.consensus-type'))).toBe('Consensus: Called from the seed alignment');

    el = render(FamilySummaryComponent, OLD_API);
    expect(el.querySelector('.consensus-type')).toBeNull();
  });

  it('Model tab: the consensus type is shown beside the consensus sequence', () => {
    let el = render(FamilyModelComponent, HANDBUILT);
    const line = el.querySelector('.consensus-type');
    expect(text(line)).toBe('Handbuilt. Written by a curator and kept as written; it is not ' +
      'recalculated from the seed alignment.');
    // right after the Consensus heading, before the sequence
    expect(line.nextElementSibling.tagName).toBe('DFAM-SEQ-VIEW');
    expect(text(el.querySelector('h3'))).toBe('Consensus');

    el = render(FamilyModelComponent, CALLED);
    expect(text(el.querySelector('.consensus-type'))).toBe('Called from the seed alignment. ' +
      'Recalculated whenever the seed alignment is edited.');

    el = render(FamilyModelComponent, OLD_API);
    expect(el.querySelector('.consensus-type')).toBeNull();
  });

  it('Model tab: the Consensus help no longer says every consensus is called from the seed', () => {
    const el = render(FamilyModelComponent, HANDBUILT);
    expect(el.querySelector('h3 dfam-help-icon')['tooltip']).toContain('handbuilt');
  });
});
