/**
 * Markers on the map (`garden.profile.marker`) in the repo of the account that placed them. Where a marker is on the
 * current map is worked out by its reader (anchors.ts).
 */
import type { Client } from '@atcute/client';
import { type Did, safeParse } from '@atcute/lexicons';
import { now as currentTid } from '@atcute/tid';
import { GardenProfileMarker, MARKER_COLLECTION } from '@profile-garden/lexicons';
import { type FetchOptions, fetchRecords, type PdsLocator } from './repos.ts';
import { deleteRecord, putRecord } from './writes.ts';

export type MarkerRecord = GardenProfileMarker.Main;

export interface StoredMarker {
  rkey: string;
  /** null while the first save is on its way. */
  cid: string | null;
  /** The record as stored, with the fields this client does not know. */
  record: MarkerRecord;
}

/** What a player chooses about a marker. */
export interface MarkerLook {
  name: string;
  icon: string;
  color: string;
}

/** The key of a new marker. */
export const newMarkerKey = (): string => currentTid();

/** The markers of an account, the newest first. Invalid records are left out. */
export async function fetchMarkers(
  did: string,
  locate: PdsLocator,
  options: FetchOptions = {},
): Promise<StoredMarker[]> {
  const markers: StoredMarker[] = [];
  for (const { rkey, cid, value } of await fetchRecords(did, MARKER_COLLECTION, locate, options)) {
    const marker = safeParse(GardenProfileMarker.mainSchema, value);
    if (marker.ok) {
      markers.push({ rkey, cid, record: marker.value });
    }
  }
  return markers.sort((a, b) => Date.parse(b.record.createdAt) - Date.parse(a.record.createdAt));
}

/** The record of a new marker, or of a changed one, which keeps the fields this client does not know. */
export function markerRecord(
  before: MarkerRecord | null,
  place: MarkerRecord['place'],
  { name, icon, color }: MarkerLook,
  now: Date,
): MarkerRecord {
  const time = now.toISOString();
  const { name: _, ...rest } = before ?? { $type: MARKER_COLLECTION, createdAt: time, place };
  return {
    ...rest,
    place,
    icon,
    color,
    ...(name.trim() ? { name: name.trim() } : {}),
    ...(before ? { updatedAt: time } : {}),
  };
}

/**
 * Saves a marker over the version it was read as (`cid`, null for a new one) and returns its new CID; throws
 * `RecordConflictError` if it changed since. `client` must be authenticated as `did`.
 */
export async function saveMarker(client: Client, did: Did, { rkey, cid, record }: StoredMarker): Promise<string> {
  const checked = safeParse(GardenProfileMarker.mainSchema, record);
  if (!checked.ok) {
    throw new Error(`refusing to save an invalid marker: ${checked.message}`);
  }
  return await putRecord(client, { did, collection: MARKER_COLLECTION, rkey }, record, cid);
}

export const removeMarker = (client: Client, did: Did, rkey: string): Promise<void> =>
  deleteRecord(client, { did, collection: MARKER_COLLECTION, rkey });
