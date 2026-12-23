export interface TrackConfig { type: string; name: string; features?: object[]; url?: string; [option: string]: unknown }
export interface BrowserConfig {
  alignment?: { url?: string; text?: string; format?: string; family?: string };
  consensus?: string;
  name?: string;
  tracks?: TrackConfig[];
  openFiles?: boolean;
  crosshair?: boolean;
  msa?: Record<string, unknown>;
}
export class TEBrowser {
  addTrack(config: TrackConfig): Promise<unknown>;
  destroy(): void;
}
export function createBrowser(container: HTMLElement, config: BrowserConfig): Promise<TEBrowser>;
export function dfamTracks(records: {
  tandemRepeats?: object[] | null; selfAlignments?: object[] | null; relationships?: object[] | null; proteins?: object[] | null;
}): TrackConfig[];
