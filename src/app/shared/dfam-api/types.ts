export class Family {
  accession: string;
  name: string;
  title: string;
  version: number;
  description: string;
  length: number;
  classification: string;
  repeat_type_name?: string;
  repeat_subtype_name?: string;
  consensus_sequence: string;
  // How the consensus was produced: null = called from the seed alignment;
  // 'handbuilt' = written by a curator, not recalculated from the seed.
  // Absent from APIs older than Dfam 5.1. See family/consensus-type.ts.
  consensus_type?: string | null;
  author: string;
  author_list?: {name: string; orcid: string | null}[];
  date_created: string;
  date_modified: string;
  target_site_cons: string;
  refineable: boolean;
  disabled: boolean;
  model_mask: string;
  hmm_general_threshold: number;

  aliases: {database: string; alias: string}[];
  search_stages: {name: string}[];
  buffer_stages: {name: string; start: number; end: number}[];
  citations: {
    doi: string; pmid: number | null; is_preprint: boolean;
    title: string; authors: string; journal: string; pubdate: string;
    comment?: string;
  }[];
  clades: string[];
  features: FamilyFeature[];
  coding_seqs: CodingSequence[];

  is_raw: boolean;
}

// One attribute of a family feature, e.g. {attribute: 'evalue', value: '1e-30'}.
// Values are always strings.
export interface FamilyFeatureAttribute {
  attribute: string;
  value: string;
}

// A feature on the family consensus (1-based, closed, model_start_pos <= model_end_pos).
// 'protein_match' features are computed BlastX hits against the TE protein
// database; their attributes are evalue, orientation ('+'/'-'), prot_start,
// prot_end and prot_segments (comma-separated start,end pairs on the consensus).
export interface FamilyFeature {
  type: string;
  description: string | null;
  model_start_pos: number;
  model_end_pos: number;
  label: string | null;
  attributes: FamilyFeatureAttribute[];
}

// A curated coding sequence on the family consensus. Coordinates are 1-based
// and closed. On the minus strand (reverse) the API gives each exon as
// start > end and lists exons in translation order (descending); start/end
// are then the first and last translated bases (start > end).
export interface CodingSequence {
  product: string;
  translation: string | null;
  description: string | null;
  start: number;
  end: number;
  exon_count: number | null;
  exon_starts: number[] | null;
  exon_ends: number[] | null;
  reverse: boolean;
  external_reference?: string | null;
  // Present for families from Dfam 2/3 (computed by the protein pipeline).
  protein_type?: string | null;
  stop_codons?: number | null;
  frameshifts?: number | null;
  gaps?: number | null;
  percent_identity?: number | null;
  left_unaligned?: number | null;
  right_unaligned?: number | null;
  classification_id?: number | null;
  align_data?: string | null;
}

export class FamilySummary {
  accession: string;
  name: string;
  description: string;
  length: number;
  repeat_type_name?: string;
  repeat_subtype_name?: string;

  clades: string[];
}

export class Classification {
  id: number;
  name: string;
  full_name: string;
  children: Classification[];

  tooltip?: string;
  description?: string;
  hyperlink?: string;
  repeatmasker_type?: string;
  repeatmakser_subtype?: string;
  count?: string;
  aliases?: string;
}

export class Taxon {
  id: number;
  name: string;
}
