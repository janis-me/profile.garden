/**
 * Read-only atproto access for live data (profiles near the player). No login, no AppView of our own.
 */
import type {} from '@atcute/atproto';
import type {} from '@atcute/bluesky';
import { Client, simpleFetchHandler } from '@atcute/client';
import type { ActorIdentifier, Handle } from '@atcute/lexicons';

export const PUBLIC_APPVIEW = 'https://public.api.bsky.app';
/** `app.bsky.actor.getProfiles` accepts at most 25 actors per call. */
const PROFILES_PER_CALL = 25;
/**
 * Self-label of accounts that asked to be shown only to signed-in users. The game has no login, so these accounts are
 * excluded from the bake and hidden if they set the label after it.
 */
export const NO_UNAUTHENTICATED = '!no-unauthenticated';

export interface ProfileSummary {
  did: string;
  handle: string;
  displayName: string;
  description: string;
  avatar: string | null;
  labels: string[];
}

export function createPublicClient(options: { service?: string; fetch?: typeof globalThis.fetch } = {}): Client {
  const service = options.service ?? PUBLIC_APPVIEW;
  return new Client({
    handler: simpleFetchHandler(options.fetch ? { service, fetch: options.fetch } : { service }),
  });
}

/**
 * Profiles for the given DIDs, in batches of 25. Accounts the AppView does not return (deleted, deactivated, taken
 * down) are missing from the result.
 */
export async function fetchProfiles(client: Client, dids: readonly string[]): Promise<Map<string, ProfileSummary>> {
  const out = new Map<string, ProfileSummary>();
  for (let i = 0; i < dids.length; i += PROFILES_PER_CALL) {
    const actors = dids.slice(i, i + PROFILES_PER_CALL) as ActorIdentifier[];
    const res = await client.get('app.bsky.actor.getProfiles', { params: { actors } });
    if (!res.ok) {
      throw new Error(`getProfiles failed: ${res.data.error}`);
    }
    for (const p of res.data.profiles) {
      out.set(p.did, summary(p));
    }
  }
  return out;
}

/** The fields the views of `app.bsky.actor.defs` have in common. */
interface ProfileView {
  did: string;
  handle: string;
  displayName?: string | undefined;
  description?: string | undefined;
  avatar?: string | undefined;
  labels?: readonly { val: string }[] | undefined;
}

const summary = (p: ProfileView): ProfileSummary => ({
  did: p.did,
  handle: p.handle,
  displayName: p.displayName ?? '',
  description: p.description ?? '',
  avatar: p.avatar ?? null,
  labels: (p.labels ?? []).map(l => l.val),
});

/** Accounts whose handle or name starts with a text, best match first. */
export async function searchProfiles(
  client: Client,
  text: string,
  limit: number,
  signal?: AbortSignal,
): Promise<ProfileSummary[]> {
  const res = await client.get('app.bsky.actor.searchActorsTypeahead', {
    params: { q: text, limit },
    ...(signal ? { signal } : {}),
  });
  if (!res.ok) {
    throw new Error(`searchActorsTypeahead failed: ${res.data.error}`);
  }
  return res.data.actors.map(summary);
}

export const isHiddenWithoutLogin = (profile: Pick<ProfileSummary, 'labels'>): boolean =>
  profile.labels.includes(NO_UNAUTHENTICATED);

/** The DID of a handle, or null if the handle does not resolve. */
export async function resolveHandle(client: Client, handle: string): Promise<string | null> {
  const res = await client.get('com.atproto.identity.resolveHandle', { params: { handle: handle as Handle } });
  return res.ok ? res.data.did : null;
}

export type { Client as AtprotoClient } from '@atcute/client';
