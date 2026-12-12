// Live profile data for plot signs. Small request budget: one request in flight, at least `interval` ms between
// requests, only DIDs the sign pool asks for (nearest first), full batches unless a sign close to the player waits,
// results cached for the session. Accounts the source does not return, hidden accounts (`!no-unauthenticated`) and
// invalid handles are cached as null: their sign shows no name, exactly like a sign whose profile is not loaded yet.
import { type AtprotoClient, fetchProfiles, isHiddenWithoutLogin, type ProfileSummary } from '@profile-garden/core';

export interface Profile {
  handle: string;
  displayName: string;
}

/** Where profiles come from: the public AppView now, possibly a shared backend cache later. */
export interface ProfileSource {
  /** Profiles of at most BATCH DIDs; missing accounts are absent from the result. */
  fetch(dids: readonly string[]): Promise<Map<string, ProfileSummary>>;
}

export const appViewSource = (client: AtprotoClient): ProfileSource => ({
  fetch: dids => fetchProfiles(client, dids),
});

/** getProfiles takes at most 25 actors. */
export const BATCH = 25;
/** A partial batch is sent after the first wanted DID has waited this long (ms). */
const MAX_WAIT = 4000;
const MAX_BACKOFF = 30_000;

export interface ProfileStoreOptions {
  source: ProfileSource;
  /** Minimum time between requests (ms). */
  interval?: number;
  /** Called after new profiles arrived. */
  onUpdate?: () => void;
}

export class ProfileStore {
  public readonly stats = { requests: 0, returned: 0, hidden: 0, missing: 0, errors: 0 };
  private readonly cache = new Map<string, Profile | null>();
  private readonly pending = new Set<string>();
  private readonly source: ProfileSource;
  private readonly interval: number;
  private readonly onUpdate: () => void;
  private wanted: readonly string[] = [];
  private last = Number.NEGATIVE_INFINITY;
  private inFlight: boolean = false;
  private backoff = 0;
  private waitingSince = Number.POSITIVE_INFINITY;

  public constructor(options: ProfileStoreOptions) {
    this.source = options.source;
    this.interval = options.interval ?? 1000;
    this.onUpdate = options.onUpdate ?? (() => undefined);
  }

  /** undefined: not loaded yet; null: no name to show. */
  public get(did: string): Profile | null | undefined {
    return this.cache.get(did);
  }

  /** The DIDs the caller wants, most important first; replaces the previous wish list. */
  public want(dids: readonly string[]): void {
    this.wanted = dids;
  }

  /** Sends a request if one is due. urgent: a sign close to the player is waiting for its name. */
  public tick(now: number, urgent: boolean): void {
    if (this.inFlight || now - this.last < this.interval + this.backoff) {
      return;
    }
    const batch = this.nextBatch();
    if (!batch.length) {
      this.waitingSince = Number.POSITIVE_INFINITY;
      return;
    }
    this.waitingSince = Math.min(this.waitingSince, now);
    if (batch.length < BATCH && !urgent && now - this.waitingSince < MAX_WAIT) {
      return;
    }
    this.waitingSince = Number.POSITIVE_INFINITY;
    this.last = now;
    void this.request(batch);
  }

  private nextBatch(): string[] {
    const batch: string[] = [];
    for (const d of this.wanted) {
      if (!(this.cache.has(d) || this.pending.has(d))) {
        batch.push(d);
        if (batch.length === BATCH) {
          break;
        }
      }
    }
    return batch;
  }

  private async request(batch: string[]): Promise<void> {
    this.inFlight = true;
    for (const d of batch) {
      this.pending.add(d);
    }
    this.stats.requests++;
    try {
      const got = await this.source.fetch(batch);
      for (const d of batch) {
        this.cache.set(d, this.accept(got.get(d)));
      }
      this.backoff = 0;
      this.onUpdate();
    } catch {
      // nothing is cached, so the DIDs stay wanted; retry later with a growing pause
      this.stats.errors++;
      this.backoff = Math.min(MAX_BACKOFF, (this.backoff || this.interval) * 2);
    } finally {
      for (const d of batch) {
        this.pending.delete(d);
      }
      this.inFlight = false;
    }
  }

  private accept(p: ProfileSummary | undefined): Profile | null {
    if (!p || p.handle === 'handle.invalid') {
      this.stats.missing++;
      return null;
    }
    if (isHiddenWithoutLogin(p)) {
      this.stats.hidden++;
      return null;
    }
    this.stats.returned++;
    return { handle: p.handle, displayName: p.displayName };
  }
}
