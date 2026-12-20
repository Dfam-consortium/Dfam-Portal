import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { DfamAPIService } from '../shared/dfam-api/dfam-api.service';
import { CodingSequence, Family, FamilyFeature } from '../shared/dfam-api/types';
import {
  cdsExonCount, cdsLength, cleanTranslation, emblLocation, otherFeatures,
  ProteinMatchRow, proteinLength, proteinMatchRows,
} from './family-features-format';

// One coding sequence as the template shows it.
export interface CdsView {
  product: string;
  proteinType: string | null;
  description: string | null;
  location: string;
  // The location split after each comma, so long joins wrap between exons.
  locationParts: string[];
  strand: string;
  exons: number;
  lengthNt: number;
  lengthAa: number;
  translation: string;
  // Older (Dfam 2/3) protein-pipeline details, only those present.
  details: { label: string; value: string }[];
}

const DETAIL_FIELDS: [keyof CodingSequence, string, string?][] = [
  ['percent_identity', 'Identity', '%'],
  ['stop_codons', 'Stop codons'],
  ['frameshifts', 'Frameshifts'],
  ['gaps', 'Gaps'],
  ['left_unaligned', 'Left unaligned'],
  ['right_unaligned', 'Right unaligned'],
  ['external_reference', 'External reference'],
];

export function cdsView(cds: CodingSequence): CdsView {
  const details = [];
  for (const [field, label, unit] of DETAIL_FIELDS) {
    const v = cds[field];
    if (v !== null && v !== undefined && v !== '') {
      details.push({ label, value: String(v) + (unit || '') });
    }
  }
  const translation = cleanTranslation(cds.translation);
  const location = emblLocation(cds);
  return {
    product: cds.product,
    proteinType: cds.protein_type || null,
    description: cds.description || null,
    location,
    locationParts: location.split(/(?<=,)/),
    strand: cds.reverse ? '-' : '+',
    exons: cdsExonCount(cds),
    lengthNt: cdsLength(cds),
    lengthAa: proteinLength(translation),
    translation,
    details,
  };
}

@Component({
    selector: 'dfam-family-features',
    templateUrl: './family-features.component.html',
    styleUrls: ['./family-features.component.scss'],
    standalone: false
})
export class FamilyFeaturesComponent implements OnInit {

  help = {
    coding_seqs: 'Curated coding sequences (CDS) annotated on the consensus sequence',
    protein_matches: 'Computed BlastX matches of the consensus to the Dfam TE protein database ' +
      '(not curated annotations)',
    other: 'Other annotated features of the consensus sequence',
  };

  matchColumns = ['protein', 'proteinClass', 'region', 'strand', 'protein_range', 'evalue'];
  otherColumns = ['type', 'label', 'region', 'description', 'attributes'];

  family: Family;
  codingSeqs: CdsView[] = [];
  proteinMatches: ProteinMatchRow[] = [];
  others: FamilyFeature[] = [];

  // Index of the CDS whose translation was just copied (shows a check mark).
  copied: number | null = null;
  private copiedTimer: ReturnType<typeof setTimeout>;

  constructor(
    private dfamapi: DfamAPIService,
    private route: ActivatedRoute
  ) { }

  ngOnInit() {
    this.getFamily();
  }

  get hasAny(): boolean {
    return !!(this.codingSeqs.length || this.proteinMatches.length || this.others.length);
  }

  getFamily() {
    const accession = this.route.parent.snapshot.params['id'];
    this.dfamapi.getFamily(accession).subscribe(data => this.setFamily(data));
  }

  setFamily(data: Family) {
    this.family = data;
    this.codingSeqs = (data?.coding_seqs || []).map(cdsView);
    this.proteinMatches = proteinMatchRows(data?.features);
    this.others = otherFeatures(data?.features);
  }

  attributeText(f: FamilyFeature): string {
    return (f.attributes || []).map(a => `${a.attribute}=${a.value}`).join('; ');
  }

  onCopied(i: number, ok: boolean) {
    if (!ok) {
      return;
    }
    this.copied = i;
    clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => { this.copied = null; }, 1500);
  }
}
