import { Component, OnInit, AfterViewInit, ElementRef, NgZone, ViewChild } from '@angular/core';
import { DfamAPIService } from '../shared/dfam-api/dfam-api.service';
import { FamilyBrowserView } from './family-browser-view';
import { FamilyDataService } from './family-data-service';

@Component({
    selector: 'dfam-family-browser',
    templateUrl: './family-browser.component.html',
    styleUrl: './family-browser.component.scss',
    standalone: false
})
export class FamilyBrowserComponent implements OnInit, AfterViewInit {

  help = {
      tebrowser: 'A comprehensive view of annotations relative to the family consensus',
  };


  @ViewChild('browserDiv')
  private browserDiv: ElementRef<HTMLElement>;
  view: FamilyBrowserView;
  payload: string;
  private isNew = false;

  constructor(
    private dfamapi: DfamAPIService,
    private familyDataService: FamilyDataService,
    private zone: NgZone
  ) { }

  ngOnInit() {
    // Kept from the last time this tab was open, if it was
    this.view = this.familyDataService.browserView;
    if (!this.view) {
      this.isNew = true;
      this.view = new FamilyBrowserView(this.familyDataService.getFamily(), this.dfamapi, this.zone);
      this.familyDataService.browserView = this.view;
    }
  }

  ngAfterViewInit() {
    this.browserDiv.nativeElement.append(this.view.element);
    if (this.isNew) {
      this.view.load();
    }
  }

  onChildNotify(payload: string) {
    this.payload = payload;
  }
}
