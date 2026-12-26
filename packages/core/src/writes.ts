/**
 * Writing records to the repo of a signed-in player. `client` must be authenticated as `did` (for example through the
 * game's OAuth session). Callers check records against their schema first.
 */
import type {} from '@atcute/atproto';
import type { Client } from '@atcute/client';
import type { Did, Nsid } from '@atcute/lexicons';

/** Thrown when the stored record is not the one the edit started from (another tab or device changed it). */
export class RecordConflictError extends Error {
  public constructor() {
    super('the record changed since it was read');
  }
}

const failure = (call: string, status: number, data: { error: string; message?: string | undefined }): Error =>
  new Error(`${call} failed (HTTP ${status}): ${data.error}${data.message ? `, ${data.message}` : ''}`);

interface RecordKey {
  did: Did;
  collection: Nsid;
  rkey: string;
}

/**
 * Writes a record and returns its new CID. `previousCid` is the CID the edit started from, or null for a record that
 * must not exist yet; if the repo has something else, nothing is written and `RecordConflictError` is thrown. Without
 * it, the record is written over whatever is there.
 */
export async function putRecord(
  client: Client,
  { did, collection, rkey }: RecordKey,
  record: object,
  previousCid?: string | null,
): Promise<string> {
  const res = await client.post('com.atproto.repo.putRecord', {
    input: {
      repo: did,
      collection,
      rkey,
      record: record as Record<string, unknown>,
      ...(previousCid === undefined ? {} : { swapRecord: previousCid }),
    },
  });
  if (!res.ok) {
    if (res.data.error === 'InvalidSwap') {
      throw new RecordConflictError();
    }
    throw failure('putRecord', res.status, res.data);
  }
  return res.data.cid;
}

/** Deletes a record; one that is gone already is fine. */
export async function deleteRecord(client: Client, { did, collection, rkey }: RecordKey): Promise<void> {
  const res = await client.post('com.atproto.repo.deleteRecord', { input: { repo: did, collection, rkey } });
  if (!res.ok) {
    throw failure('deleteRecord', res.status, res.data);
  }
}
