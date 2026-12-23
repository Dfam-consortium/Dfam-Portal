import { NO_ERRORS_SCHEMA, provideZoneChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { DfamAPIService } from '../shared/dfam-api/dfam-api.service';
import { FamilyBrowserComponent } from './family-browser.component';
import { FamilyDataService } from './family-data-service';

// The seed alignment is not there, so the viewer is made from the consensus
const family = { accession: 'DF000000001', version: 1, consensus_sequence: 'ACGTACGTAC'.repeat(20) };
const repeats = [{ start: 11, end: 40, name: 'AC', color: 'blue', strand: '+' }];

describe('FamilyBrowserComponent', () => {
  let api: jasmine.SpyObj<DfamAPIService>;
  let data: FamilyDataService;
  let fixture: ComponentFixture<FamilyBrowserComponent>;

  // Opens the tab, as the router does
  async function open() {
    fixture = TestBed.createComponent(FamilyBrowserComponent);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    while (fixture.componentInstance.view.loading) {
      await new Promise(done => setTimeout(done, 20));
    }
    fixture.detectChanges();
    return fixture.componentInstance.view;
  }

  function note(): string {
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.additional-tracks').textContent;
  }

  beforeEach(() => {
    spyOn(console, 'warn');
    api = jasmine.createSpyObj('DfamAPIService', ['getULTRAData', 'getSelfAlignData', 'getHomologyData', 'getProteinData']);
    api.getULTRAData.and.returnValue(of(repeats));
    api.getSelfAlignData.and.returnValue(of([]));
    api.getHomologyData.and.returnValue(of([]));
    api.getProteinData.and.returnValue(of([]));
    TestBed.configureTestingModule({
      declarations: [FamilyBrowserComponent],
      // Zones as in main.ts
      providers: [provideZoneChangeDetection(), { provide: DfamAPIService, useValue: api }],
      schemas: [NO_ERRORS_SCHEMA],
    });
    data = TestBed.inject(FamilyDataService);
    data.setFamily(family);
  });

  afterEach(() => data.closeBrowserView());

  it('keeps the viewer, its tracks and range when the tab is left and opened again', async () => {
    const view = await open();
    await view.addSearchTracks('solved');
    view.viewer.setRange(20, 60);
    fixture.destroy();

    expect(await open()).toBe(view);
    expect(fixture.nativeElement.contains(view.element)).toBeTrue();
    expect(view.viewer.range).toEqual([20, 60]);
    expect(note()).toContain('Added below: Tandem Repeats (ULTRA).');
    await view.addSearchTracks('solved');
    expect(api.getULTRAData).toHaveBeenCalledTimes(1);
  });

  it('goes on with a search while another tab is open', async () => {
    const pending = new Subject<object[]>();
    api.getULTRAData.and.returnValue(pending);
    const view = await open();
    const search = view.addSearchTracks('solved');
    fixture.destroy();
    await open();
    expect(note()).toContain('Generating data for additional tracks');
    pending.next(repeats);
    await search;
    expect(note()).toContain('Added below: Tandem Repeats (ULTRA).');
  });

  it('starts no more searches once the family page is closed', async () => {
    const pending = new Subject<object[]>();
    api.getULTRAData.and.returnValue(pending);
    const view = await open();
    const search = view.addSearchTracks('solved');
    data.closeBrowserView();
    pending.next(repeats);
    await search;
    expect(api.getSelfAlignData).not.toHaveBeenCalled();
    fixture.destroy();
    expect(await open()).not.toBe(view);
  });

  it('makes a new viewer for another family', async () => {
    const view = await open();
    fixture.destroy();
    data.setFamily({ ...family, accession: 'DF000000002' });
    expect(await open()).not.toBe(view);
  });

  it('says when a search failed', async () => {
    api.getProteinData.and.returnValue(of(null));
    const view = await open();
    await view.addSearchTracks('solved');
    expect(note()).toContain('Added below: Tandem Repeats (ULTRA). Some searches failed');
  });
});
