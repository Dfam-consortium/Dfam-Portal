import { Component, OnInit, AfterViewInit, OnDestroy, ElementRef, NgZone, ViewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { createBrowser, dfamTracks, TEBrowser } from 'te-browser/core';
import { DfamAPIService } from '../shared/dfam-api/dfam-api.service';
import { FamilyDataService } from './family-data-service';

@Component({
    selector: 'dfam-family-browser',
    templateUrl: './family-browser.component.html',
    styleUrl: './family-browser.component.scss',
    standalone: false
})
export class FamilyBrowserComponent implements OnInit, AfterViewInit, OnDestroy {

  help = {
      tebrowser: 'A comprehensive view of annotations relative to the family consensus',
  };


  @ViewChild('browserDiv')
  private browserDiv: ElementRef<HTMLElement>;
  loading = true;
  viewer: TEBrowser;
  accession: string;
  allTracks = false;
  payload: string;
  private destroyed = false;

  constructor(
    private dfamapi: DfamAPIService,
    private familyDataService: FamilyDataService,
    private zone: NgZone
  ) { }

  ngOnInit() {
    this.accession = this.familyDataService.getFamily()?.accession;
  }

  async ngAfterViewInit() {
    try {
      const viewer = await this.buildBrowser();
      if (this.destroyed) {
        viewer.destroy();
      } else {
        this.viewer = viewer;
      }
    } finally {
      this.loading = false;
    }
  }

  // Outside Angular's zone: the viewer's mouse and drawing events need no change detection
  private buildBrowser(): Promise<TEBrowser> {
    const container = this.browserDiv.nativeElement;
    const url = `/api/families/${this.accession}/seed?format=stockholm`;
    const family = this.familyDataService.getFamily();
    // Part of the family's record, so shown at once; the other tracks are searches
    const tracks = dfamTracks({ codingSequences: family?.coding_seqs });
    return this.zone.runOutsideAngular(async () => {
      try {
        return await createBrowser(container, { alignment: { url, format: 'stockholm' }, tracks, openFiles: false });
      } catch (error) {
        if (!family?.consensus_sequence) {
          throw error;
        }
        // No usable seed alignment: the other tracks need only the consensus
        console.warn('Seed alignment not shown:', error);
        container.replaceChildren();
        return createBrowser(container, {
          consensus: family.consensus_sequence, name: `${family.accession}.${family.version}`, tracks, openFiles: false,
        });
      }
    });
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.viewer?.destroy();
  }

  async getAllTracks() {
    if (this.allTracks || this.loading || !this.viewer) {
      return;
    }
    if (!this.payload) {
      console.log('No Altcha Payload');
      return;
    }
    this.loading = true;
    try {
      // One at a time: each is a search run on the server
      const tandemRepeats = await firstValueFrom(this.dfamapi.getULTRAData(this.accession, this.payload));
      const selfAlignments = await firstValueFrom(this.dfamapi.getSelfAlignData(this.accession, this.payload));
      const relationships = await firstValueFrom(this.dfamapi.getHomologyData(this.accession, this.payload));
      const proteins = await firstValueFrom(this.dfamapi.getProteinData(this.accession, this.payload));
      if (this.destroyed) {
        return;
      }
      await this.zone.runOutsideAngular(async () => {
        for (const track of dfamTracks({ tandemRepeats, selfAlignments, relationships, proteins })) {
          await this.viewer.addTrack(track);
        }
      });
      this.allTracks = true;
    } finally {
      this.loading = false;
    }
  }

  onChildNotify(payload: string) {
    this.payload = payload;
  }
}
