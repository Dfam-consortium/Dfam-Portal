import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { map, tap, catchError, shareReplay } from 'rxjs/operators';

import { ErrorsService } from '../services/errors.service';
import { FamilyCriteria, FamilyRepository, FamilyResults, ClassesRepository, TaxaResults, TaxaRepository } from './common';
import { Family, Classification, Taxon } from './types';
import { environment } from '../../../environments/environment';

//const endpoint = '/api/';
const endpoint = environment.apiEndpoint; 

@Injectable({
  providedIn: 'root'
})
export class DfamAPIService implements FamilyRepository, ClassesRepository, TaxaRepository {

  constructor(private http: HttpClient, private errorsService: ErrorsService) { }

  versionData$ = this.http.get<any>(endpoint + 'version').pipe(
    catchError(this.handleError('getVersionData', {})),                                            
    shareReplay(1),                                                                                
  );                

  private extractData(res: Response) {
    const body = res;
    return body || { };
  }

  // Adds additional computed properties not returned by the API,
  // such as is_raw, for easier use in templates.
  private extendFamilyProperties(family: Family) {
    family.is_raw = family.accession.startsWith('DR');
  }

  private familyPath(accession: string): string {
    return endpoint + 'families/' + encodeURIComponent(accession);
  }

  private familyAssemblyPath(accession: string, id: string): string {
    return this.familyPath(accession) + '/assemblies/' + encodeURIComponent(id);
  }

  getAssemblies(): Observable<any> {
    const url = endpoint + 'assemblies';
    return this.http.get(url).pipe(
      map(this.extractData),
      catchError(this.handleError('getAssemblies', [])),
    );
  }

  getFamily(accession: string): Observable<Family> {
    const url = this.familyPath(accession);
    return this.http.get<Family>(url)
      .pipe(
        catchError(this.handleError('getFamily', null)),
        tap(this.extendFamilyProperties),
      );
  }

  // NB: If download is true, criteria.start and criteria.limit are ignored.
  // This corresponds most closely to the usual usage within Dfam-Portal.
  private getFamiliesUrlOptions(criteria: FamilyCriteria, format?: string, download?: boolean): [string, {params: HttpParams}] {
    const url = endpoint + 'families';
    const options = {
      params: new HttpParams().set('format', format || 'summary')
    };

    if ( criteria.name_accession ) {
      options.params = options.params.set('name_accession', criteria.name_accession);
    }

    if ( criteria.classification ) {
      options.params = options.params.set('classification', criteria.classification);
    }

    if ( criteria.clade ) {
      options.params = options.params.set('clade', criteria.clade);
    }

    if ( criteria.clade_ancestors && criteria.clade_descendants ) {
      options.params = options.params.set('clade_relatives', 'both');
    } else if ( criteria.clade_ancestors ) {
      options.params = options.params.set('clade_relatives', 'ancestors');
    } else if ( criteria.clade_descendants ) {
      options.params = options.params.set('clade_relatives', 'descendants');
    }

    if ( criteria.keywords ) {
      options.params = options.params.set('keywords', criteria.keywords);
    }

    if ( criteria.include_raw ) {
      options.params = options.params.set('include_raw', 'true');
    }

    if (download) {
      options.params = options.params.set('download', 'true');
    } else {
      options.params = options.params.set('start', (criteria.start || 0).toString());
      options.params = options.params.set('limit', (criteria.limit !== undefined ? criteria.limit : 20).toString());
    }

    if (criteria.sort) {
      options.params = options.params.set('sort', criteria.sort);
    }

    return [url, options];
  }

  getFamiliesDownloadUrl(criteria: FamilyCriteria, format: string): string {
    const [url, options] = this.getFamiliesUrlOptions(criteria, format, true);
    return url + '?' + options.params.toString();
  }

  getFamilies(criteria: FamilyCriteria): Observable<FamilyResults> {
    const [url, options] = this.getFamiliesUrlOptions(criteria);
    return this.http.get<FamilyResults>(url, options)
      .pipe(
        catchError(this.handleError('getFamilies', { results: [], total_count: 0 })),
        tap((res) => res.results.forEach(this.extendFamilyProperties)),
      );
  }

  getFamilyHmm(accession: string): Observable<string> {
    const url = this.familyPath(accession) + '/hmm';

    const options = {
      params: new HttpParams().set('format', 'hmm'),
      responseType: 'text' as const,
    };
    return this.http.get(url, options)
      .pipe(catchError(this.handleError('getFamilyHmm', '')));
  }

  getFamilyHmmDownloadUrl(accession: string): string {
    return this.familyPath(accession) + '/hmm?format=hmm&download=true';
  }

  getFamilyHmmLogo(accession: string): Observable<any> {
    const url = this.familyPath(accession) + '/hmm';

    const options = {
      params: new HttpParams().set('format', 'logo'),
    };
    return this.http.get(url, options).pipe(
      map(this.extractData),
      catchError(this.handleError('getFamilyHmmLogo', null))
    );
  }

  getFamilyHmmLogoImage(accession: string): Observable<Blob> {
    const url = this.familyPath(accession) + '/hmm';

    const options = {
      params: new HttpParams().set('format', 'image'),
      responseType: 'blob' as const,
    };
    return this.http.get(url, options).pipe(
      catchError(this.handleError('getFamilyHmmLogoImage', null))
    );
  }

  getFamilyHmmLogoImageDownloadUrl(accession: string): string {
    return this.familyPath(accession) + '/hmm?format=image&download=true';
  }

  getFamilySeed(accession: string): Observable<string> {
    const url = this.familyPath(accession) + '/seed';
    const options = {
      params: new HttpParams().set('format', 'stockholm'),
      responseType: 'text' as const,
    };
    return this.http.get(url, options)
      .pipe(catchError(this.handleError('getFamilySeed', '')));
  }

  getFamilySeedDownloadUrl(accession: string): string {
    return this.familyPath(accession) + '/seed?format=stockholm&download=true';
  }

  getFamilySAMData(accession: string): Observable<any> {
    const url = this.familyPath(accession) + '/seed';
    const options = {
      params: new HttpParams().set('format', 'sam'),
      responseType: 'text' as 'json',
    };
    return this.http.get(url, options)
      .pipe(catchError(this.handleError('getFamilySAMData', null)));
  }

  getFamilyConsensus(accession: string): Observable<any> {
    const url = this.familyPath(accession) + '/sequence';
    const options = {
      params: new HttpParams().set('format', 'fasta'),
      responseType: 'text' as 'json',
    };
    return this.http.get(url, options)
      .pipe(catchError(this.handleError('getFamilyConsensus', null)));
  }

  getFamilyEmblDownloadUrl(accession: string): string {
    return this.familyPath(accession) + '/sequence?format=embl&download=true';
  }

  getFamilyFastaDownloadUrl(accession: string): string {
    return this.familyPath(accession) + '/sequence?format=fasta&download=true';
  }

  getFamilyRelationships(accession: string, include: string, include_raw: boolean): Observable<any> {
    const url = this.familyPath(accession) + '/relationships';
    let params = new HttpParams();
    params = params.set('include', include);
    params = params.set('include_raw', include_raw.toString());

    return this.http.get(url, { params }).pipe(
      map(this.extractData),
      catchError(this.handleError('getFamilyRelationships', [])),
    );
  }

  getFamilyAssemblies(accession: string): Observable<any> {
    const url = this.familyPath(accession) + '/assemblies';
    return this.http.get(url).pipe(
      map(this.extractData),
      catchError(this.handleError('getFamilyAssemblies', [])),
    );
  }

  getFamilyAnnotationStats(accession: string): Observable<any> {
    const url = this.familyPath(accession) + '/annotation_stats';
    return this.http.get(url).pipe(
      map(this.extractData),
      catchError(this.handleError('getFamilyAnnotationStats', [])),
    );
  }

  getFamilyAssemblyModelCoverage(accession: string, assembly: string): Observable<any> {
    const url = this.familyAssemblyPath(accession, assembly) + '/model_coverage';
    const options = {
      params: new HttpParams().set('model', 'hmm'),
    };
    return this.http.get(url, options)
      .pipe(catchError(this.handleError('getFamilyAssemblyModelCoverage', null)));
  }

  getFamilyAssemblyModelConservation(accession: string, assembly: string): Observable<any> {
    const url = this.familyAssemblyPath(accession, assembly) + '/model_conservation';
    const options = {
      params: new HttpParams().set('model', 'hmm'),
    };
    return this.http.get(url, options)
      .pipe(catchError(this.handleError('getFamilyAssemblyModelConservation', null)));
  }

  getFamilyAssemblyAnnotations(accession: string, assembly: string, nrph: boolean): Observable<string> {
    const url = this.familyAssemblyPath(accession, assembly) + '/annotations';
    const options = {
      params: new HttpParams().set('nrph', nrph.toString()),
      responseType: 'text' as const,
    };
    return this.http.get(url, options)
      .pipe(catchError(this.handleError('getFamilyAssemblyAnnotations', '')));
  }

  getFamilyAssemblyAnnotationsDownloadUrl(accession: string, assembly: string, nrph: boolean): string {
    return this.familyAssemblyPath(accession, assembly) +
      '/annotations?nrph=' + nrph.toString() + '&download=true';
  }

  getFamilyAssemblyAnnotationStats(accession: string, assembly: string): Observable<any> {
    const url = this.familyAssemblyPath(accession, assembly) + '/annotation_stats';
    return this.http.get(url)
      .pipe(catchError(this.handleError('getFamilyAssemblyAnnotationStats', null)));
  }

  getFamilyAssemblyKaryotype(accession: string, assembly: string): Observable<Blob> {
    const url = this.familyAssemblyPath(accession, assembly) + '/karyotype';
    return this.http.get(url).pipe(
      map(this.extractData),
      catchError(this.handleError('getFamilyAssemblyKaryotype', null))
    );
  }

  getClasses(name?: string): Observable<Classification | Classification[]> {
    const url = endpoint + 'classes';
    const options = {
      params: new HttpParams(),
      responseType: 'json' as const,
    };
    if (name) {
      options.params = options.params.set('name', name);
    }
    return this.http.get<Classification | Classification[]>(url, options).pipe(
      catchError(this.handleError('getClasses', [])),
    );
  }

  // TODO: handling of name, limit
  getTaxa(name: string): Observable<TaxaResults> {
    const url = endpoint + 'taxa';
    const options = {
      params: new HttpParams(),
    };

    if (name) {
      options.params = options.params.set('name', name);
    }

    return this.http.get<TaxaResults>(url, options).pipe(
      catchError(this.handleError('getTaxa', { taxa: [] })),
    );
  }

  getVersionData(): Observable<any> {
    const url = endpoint + 'version'

    return this.http.get(url).pipe(
      catchError(this.handleError('getVersionData', { count: undefined })),
    );
  }

  getTaxaCoverage(): Observable<any> {
    const url = endpoint + 'taxa/coverage';

    return this.http.get<TaxaResults>(url).pipe(
      catchError(this.handleError('getTaxaCoverage', { count: undefined })),
    );
  }


  getTaxonById(id: number): Observable<Taxon> {
    const url = endpoint + 'taxa/' + encodeURIComponent(id.toString());

    return this.http.get<Taxon>(url).pipe(
      catchError(this.handleError('getTaxonById', {} as Taxon)),
    );
  }

  getAnnotations(assembly: string, chrom: string, start: number, end: number, family?: string, nrph?: boolean): Observable<any> {
    const url = endpoint + 'annotations';
    const options = {
      params: new HttpParams()
        .set('assembly', assembly)
        .set('chrom', chrom)
        .set('start', start.toString())
        .set('end', end.toString())
    };

    if (family) {
      options.params = options.params.set('family', family);
    }

    if (nrph) {
      options.params = options.params.set('nrph', nrph.toString());
    }

    return this.http.get(url, options).pipe(
      map(this.extractData),
      catchError(this.handleError('getAnnotations', null)),
    );
  }

  getAlignment(assembly: string, chrom: string, start: number, end: number, family: string): Observable<any> {
    const url = endpoint + 'alignment';
    const options = {
      params: new HttpParams()
        .set('assembly', assembly)
        .set('chrom', chrom)
        .set('start', start.toString())
        .set('end', end.toString())
        .set('family', family)
    };

    return this.http.get(url, options).pipe(
      map(this.extractData),
      catchError(this.handleError('getAlignment', null)),
    );
  }

  postSearch(sequence, organism, cutoff, evalue) {
    const url = endpoint + 'searches';
    const body = new HttpParams()
      .set('sequence', sequence)
      .set('organism', organism)
      .set('cutoff', cutoff)
      .set('evalue', evalue);

    const options = {
      headers: new HttpHeaders().set('Content-Type', 'application/x-www-form-urlencoded'),
    };
    return this.http.post(url, body.toString(), options).pipe(
      map(this.extractData),
      catchError(this.handleError('postSearch', null)),
    );
  }

  getSearchResults(id: string) {
    const url = endpoint + 'searches/' + id;

    return this.http.get(url).pipe(
      map(this.extractData),
      catchError(this.handleError('getSearchResults', null)),
    );
  }

  getSearchResultAlignment(id: string, sequence: string, start: number, end: number, family: string): Observable<any> {
    const url = endpoint + 'searches/' + id + '/alignment';

    const options = {
      params: new HttpParams()
        .set('sequence', sequence)
        .set('start', start.toString())
        .set('end', end.toString())
        .set('family', family)
    };

    return this.http.get(url, options).pipe(
      map(this.extractData),
      catchError(this.handleError('getSearchResultAlignment', null)),
    );
  }

  getBlogPosts(): Observable<any> {
    const url = endpoint + 'blogposts';

    return this.http.get(url).pipe(
      map(this.extractData),
      catchError(this.handleError('getBlogPosts', [])),
    );
  }

  // Altcha Protected Endpoints
  getULTRAData(accession: string, payload: string): Observable<any> {
    const url = this.familyPath(accession) + '/tandem_repeats';
    const body = {'altcha_payload': payload};
    const headers = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
      }),};
    return this.http.post(url, body, headers)
      .pipe(catchError(this.handleError('getULTRAData', null)));
  }

  // Every self alignment, not the API's collapsed tandem arrays: the TE browser groups them itself
  getSelfAlignData(accession: string, payload: string): Observable<any> {
    const url = this.familyPath(accession) + '/self_alignments?collapse=false';
    const body = {'altcha_payload': payload};
    const headers = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
      }),};
    return this.http.post(url, body, headers)
      .pipe(catchError(this.handleError('getSelfAlignData', null)));
  }

  getHomologyData(accession: string, payload: string): Observable<any> {
    const url = this.familyPath(accession) + '/dfam_relationships';
    const body = {'altcha_payload': payload};
    const headers = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
      }),};
    return this.http.post(url, body, headers)
      .pipe(catchError(this.handleError('getHomologyData', null)));
  }

  getProteinData(accession: string, payload: string): Observable<any> {
    const url = this.familyPath(accession) + '/protein_alignments';
    const body = {'altcha_payload': payload};
    const headers = {
      headers: new HttpHeaders({
        'Content-Type': 'application/json',
      }),};
    return this.http.post(url, body, headers)
      .pipe(catchError(this.handleError('v', null)));
  }

  private handleError<T>(operation = 'operation', result: T) {
    return (error: any): Observable<T> => {
      // Short-circuit 404 without any error logging
      if (error.status === 404) {
        return of(result);
      }

      let message = `${operation} failed`;

      // API responses that are JSON objects are
      // available as the helpfully named 'error.error'
      if (error.error && error.error.message) {
        message += ': ' + error.error.message;
      } else if (error.statusText) {
        message += ': ' + error.statusText;
      }

      this.errorsService.logError({ message , error });

      // Let the app keep running by returning an empty result.
      return of(result);
    };
  }

}
