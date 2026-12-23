import { NgZone } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { createBrowser, dfamTracks, TEBrowser } from 'te-browser/core';
import { DfamAPIService } from '../shared/dfam-api/dfam-api.service';

/**
 * The TE browser of one family, with its additional tracks.  FamilyDataService keeps it while the family
 * page is open, so that changing tabs loses neither the tracks, which can take minutes to compute, nor the
 * user's zoom and track order.  A search goes on while another tab is shown.
 */
export class FamilyBrowserView {
  /** Holds the viewer; the Browser tab puts it on the page */
  readonly element = document.createElement('div');
  viewer: TEBrowser;
  loading = true;
  searching = false;
  /** What the additional tracks search gave, once it has finished */
  searchResult = '';
  private destroyed = false;

  constructor(readonly family: any, private dfamapi: DfamAPIService, private zone: NgZone) { }

  /** Call once `element` is on the page: the viewer measures it */
  async load() {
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
    const family = this.family;
    const url = `/api/families/${family.accession}/seed?format=stockholm`;
    // Part of the family's record, so shown at once; the other tracks are searches
    const tracks = dfamTracks({ codingSequences: family.coding_seqs });
    return this.zone.runOutsideAngular(async () => {
      try {
        return await createBrowser(this.element, { alignment: { url, format: 'stockholm' }, tracks, openFiles: false });
      } catch (error) {
        if (!family.consensus_sequence) {
          throw error;
        }
        // No usable seed alignment: the other tracks need only the consensus
        console.warn('Seed alignment not shown:', error);
        this.element.replaceChildren();
        return createBrowser(this.element, {
          consensus: family.consensus_sequence, name: `${family.accession}.${family.version}`, tracks, openFiles: false,
        });
      }
    });
  }

  /** `payload`: the solved human check */
  async addSearchTracks(payload: string) {
    if (this.searchResult || this.searching || !this.viewer || !payload) {
      return;
    }
    this.searching = true;
    try {
      const { accession } = this.family;
      // One at a time: each is a search run on the server.  None is started once the family page is closed.
      const run = (search: () => Observable<any>) => this.destroyed ? null : firstValueFrom(search());
      const tandemRepeats = await run(() => this.dfamapi.getULTRAData(accession, payload));
      const selfAlignments = await run(() => this.dfamapi.getSelfAlignData(accession, payload));
      const relationships = await run(() => this.dfamapi.getHomologyData(accession, payload));
      const proteins = await run(() => this.dfamapi.getProteinData(accession, payload));
      if (this.destroyed) {
        return;
      }
      const tracks = dfamTracks({ tandemRepeats, selfAlignments, relationships, proteins });
      await this.zone.runOutsideAngular(async () => {
        for (const track of tracks) {
          await this.viewer.addTrack(track);
        }
      });
      // A search that fails gives null
      const failed = [tandemRepeats, selfAlignments, relationships, proteins].some(result => !result);
      const added = tracks.length ? `Added below: ${tracks.map(track => track.name).join(', ')}.` : '';
      this.searchResult = failed ? `${added} Some searches failed; reload the page to try again.`.trim()
        : added || 'Nothing was found for the additional tracks.';
    } finally {
      this.searching = false;
    }
  }

  destroy() {
    this.destroyed = true;
    this.viewer?.destroy();
    this.element.remove();
  }
}
