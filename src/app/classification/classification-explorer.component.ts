import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Subscription } from 'rxjs';

/**
 * The Classification page: the Dfam classification explorer (every ontology release,
 * compared), served from the portal's own assets; tools/update_classification_explorer.py
 * copies it in from the dfam-classification repository.
 *
 * A link to a class by its ontology id (/classification#DFC:0000114, as family pages and the
 * browse table make from the API's classification_id) opens the explorer at that class
 * (the explorer selects #DFC-<number>).
 * The frame is sized to the explorer's content, so the page has one scroll bar (the
 * explorer comes from our own origin, so its size can be read).
 */
@Component({
    selector: 'dfam-classification-explorer',
    templateUrl: './classification-explorer.component.html',
    styleUrls: ['./classification-explorer.component.scss'],
    standalone: false
})
export class ClassificationExplorerComponent implements OnInit, OnDestroy {
  base = 'assets/classification-explorer/';
  frameSrc: SafeResourceUrl | null = null;
  @ViewChild('frame') frame: ElementRef<HTMLIFrameElement>;
  private observer: ResizeObserver | null = null;
  private sub: Subscription | null = null;

  constructor(private sanitizer: DomSanitizer, private route: ActivatedRoute) { }

  ngOnInit() {
    this.sub = this.route.fragment.subscribe(fragment => this.show(this.hashFor(fragment)));
  }

  /** "DFC:0000114" (or "DFC-0000114") -> "#DFC-0000114"; anything else -> '' */
  hashFor(fragment: string | null): string {
    const m = /^DFC[:-](\d+)$/.exec(fragment || '');
    return m ? '#DFC-' + m[1] : '';
  }

  /** Load the explorer at a class, or move the loaded one there (the explorer follows its hash). */
  show(hash: string) {
    const win = this.frame?.nativeElement?.contentWindow;
    if (this.frameSrc && win && hash) {
      win.location.hash = hash;
    } else if (!this.frameSrc) {
      // our own file, a fixed path: safe to frame
      this.frameSrc = this.sanitizer.bypassSecurityTrustResourceUrl(this.base + 'index.html' + hash);
    }
  }

  onLoad() {
    const iframe = this.frame?.nativeElement;
    const doc = iframe?.contentDocument;
    if (!doc) {
      return;  // not readable: keep the fixed height (and the frame's own scroll bar)
    }
    const fit = () => {
      // the body's own height: the document's is never less than the frame, so it could not shrink
      iframe.style.height = Math.ceil(doc.body.getBoundingClientRect().height) + 'px';
    };
    this.observer?.disconnect();
    this.observer = new ResizeObserver(fit);
    this.observer.observe(doc.body);
    fit();
  }

  ngOnDestroy() {
    this.observer?.disconnect();
    this.sub?.unsubscribe();
  }
}
