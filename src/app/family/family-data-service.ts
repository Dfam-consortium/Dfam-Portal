// this utility allows family data to be shared between the family component and its routed children components
// used between family and family-browser 
import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { FamilyBrowserView } from './family-browser-view';

@Injectable({
  providedIn: 'root',
})
export class FamilyDataService {
  private familySubject = new BehaviorSubject<any>(null);
  family$ = this.familySubject.asObservable();

  /** The Browser tab's viewer, kept while the family page is open */
  browserView: FamilyBrowserView | null = null;

  setFamily(family: any) {
    this.closeBrowserView();
    this.familySubject.next(family);
  }

  getFamily(): any {
    return this.familySubject.value;
  }

  closeBrowserView() {
    this.browserView?.destroy();
    this.browserView = null;
  }
}
