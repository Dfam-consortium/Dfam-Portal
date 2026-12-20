// How a family's consensus was produced: the API's consensus_type
// (family.consensus_type, Dfam-Schema migration 003). null means the default,
// a consensus called from the seed alignment; 'handbuilt' means a curator
// wrote it and it is kept as written.
export interface ConsensusTypeView {
  label: string;        // e.g. "Handbuilt"
  description: string;  // a sentence that follows the label: a tooltip, or after it beside the consensus
}

export const CONSENSUS_TYPES: { [type: string]: ConsensusTypeView } = {
  handbuilt: {
    label: 'Handbuilt',
    description: 'Written by a curator and kept as written; it is not recalculated ' +
      'from the seed alignment.',
  },
};

export const CALLED_FROM_SEED: ConsensusTypeView = {
  label: 'Called from the seed alignment',
  description: 'Recalculated whenever the seed alignment is edited.',
};

// null for an API that does not send consensus_type (older than Dfam 5.1):
// then nothing is shown, rather than claim the consensus was called.
export function consensusTypeView(type: string | null | undefined): ConsensusTypeView | null {
  if (type === undefined) {
    return null;
  }
  if (type === null || type === '') {
    return CALLED_FROM_SEED;
  }
  // A type this Portal does not know yet: show it as the API gives it.
  return CONSENSUS_TYPES[type] || { label: type, description: 'A consensus type this page does not describe yet.' };
}
