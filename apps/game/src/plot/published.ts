// Published plots of other players: the relay lists every repo with a garden.profile.plot record, and each record is
// read from its owner's PDS. Fine while there are few; a backend index replaces this later (docs/research/21).
import { createPdsLocator, fetchPlot, listPlotOwners, type PdsLocator } from '@profile-garden/core';
import { findPlot, type Snapshot } from '../snapshot/snapshot.ts';
import type { PlotLayer } from './PlotLayer.ts';

/** Owners read at most; past this a backend index is needed anyway. */
const MAX_OWNERS = 2000;
const CONCURRENCY = 6;

export async function loadPublishedPlots(
  snapshot: Snapshot,
  layer: PlotLayer,
  locate: PdsLocator = createPdsLocator(),
  signal?: AbortSignal,
): Promise<number> {
  const owners = [...(await listPlotOwners())].slice(0, MAX_OWNERS);
  let shown = 0;
  const next = async (): Promise<void> => {
    for (let did = owners.pop(); did !== undefined && !signal?.aborted; did = owners.pop()) {
      try {
        const cell = await findPlot(snapshot, did);
        const stored = cell && (await fetchPlot(did, locate));
        if (cell && stored?.record && !signal?.aborted) {
          layer.setPublished(cell.cx, cell.cz, stored.record);
          shown++;
        }
      } catch (e) {
        console.warn(`plot of ${did} not loaded`, e);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, next));
  return shown;
}
