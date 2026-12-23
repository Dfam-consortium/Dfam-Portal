import { Component, ElementRef, HostListener, OnInit, ViewEncapsulation } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

/**
 * Release notes page (/release/<version>): the release's relnotes.txt as HTML.
 * The HTML is made from the text by tools/relnotes_to_html.py and kept in
 * assets/release-notes/ with the text itself (dfam-<version>.html, dfam-<version>-relnotes.txt).
 */
@Component({
    selector: 'dfam-release',
    templateUrl: './release.component.html',
    styleUrls: ['./release.component.scss'],
    // the notes are inserted as HTML, so their styles cannot be scoped to the component
    encapsulation: ViewEncapsulation.None,
    standalone: false
})
export class ReleaseComponent implements OnInit {
  version = '';
  notes: SafeHtml | null = null;
  missing = false;

  constructor(private route: ActivatedRoute, private http: HttpClient,
              private sanitizer: DomSanitizer, private el: ElementRef) { }

  ngOnInit() {
    this.route.paramMap.subscribe(params => {
      this.version = params.get('version') || '';
      this.notes = null;
      this.missing = !/^\d+\.\d+$/.test(this.version);
      if (this.missing) {
        return;
      }
      this.http.get(this.base() + '.html', { responseType: 'text' }).subscribe({
        // our own file, made by tools/relnotes_to_html.py (bars need their style widths)
        next: h => this.notes = this.sanitizer.bypassSecurityTrustHtml(h),
        error: () => this.missing = true,
      });
    });
  }

  base(): string {
    return 'assets/release-notes/dfam-' + this.version;
  }

  textUrl(): string {
    return this.base() + '-relnotes.txt';
  }

  /** Contents links (#sec-3) scroll within the page instead of going to /#sec-3. */
  @HostListener('click', ['$event'])
  onClick(ev: MouseEvent) {
    const a = (ev.target as HTMLElement).closest('a');
    const href = a?.getAttribute('href');
    if (href && href.startsWith('#')) {
      ev.preventDefault();
      this.el.nativeElement.querySelector(href)?.scrollIntoView({ behavior: 'smooth' });
    }
  }
}
