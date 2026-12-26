// The marks of the signed-in player on the map: gardens they like and markers they placed. They are records in the
// player's own account (core/likes.ts, core/markers.ts), read when they sign in and again when the map opens. A change
// shows at once and is taken back if it cannot be saved. Writes run one after the other, in the order they were made.
import {
  fetchLikes,
  fetchMarkers,
  findPoint,
  type Like,
  type MarkerRecord,
  mapPoint,
  markerRecord,
  newLike,
  newMarkerKey,
  type P2,
  type PdsLocator,
  RecordConflictError,
  removeLike,
  removeMarker,
  type StoredMarker,
  saveLike,
  saveMarker,
} from '@profile-garden/core';
import { notify, useUi } from '../app/ui.ts';
import { type Account, ensureSession, SessionEndedError } from '../plot/auth.ts';
import type { PlotEditor } from '../plot/editor.ts';
import { Store } from '../plot/store.ts';
import type { OptOuts } from '../profiles/OptOuts.ts';
import type { Snapshot } from '../snapshot/snapshot.ts';
import type { Draft } from './flight.ts';
import { type Garden, gardenOf, gardensAround } from './gardens.ts';

/** More would hide the map. */
const MOST_MARKERS = 100;
/** Of an account with more likes, only the newest are looked up on the map; each costs a small file. */
const MOST_FOUND = 200;
/** Lookups at the same time. */
const AT_ONCE = 8;
/** The marks are read again when the map opens, but not sooner than this after the last time (ms). */
const FRESH_MS = 30_000;
/** Neighbours asked whether they opted out, before the nearest are taken as anchors. */
const NEIGHBOURS = 24;

/** Where a marker is on this map. */
export type Spot =
  | { state: 'looking' }
  | { state: 'found'; x: number; z: number; moved: boolean; garden: Garden | null }
  /** The map changed and the place cannot be told, or the garden is not on this map. */
  | { state: 'lost' }
  /** Offline, for example: nothing is known about the place. */
  | { state: 'unknown' };

export interface Marker extends StoredMarker {
  spot: Spot;
}

export interface LikedGarden extends Like {
  /** null when the account has no garden on this map, undefined while that is not known. */
  garden: Garden | null | undefined;
}

export interface MarksState {
  phase: 'off' | 'loading' | 'ready' | 'failed';
  /** By the DID of the liked account, the newest first. */
  likes: ReadonlyMap<string, LikedGarden>;
  markers: readonly Marker[];
}

export interface MarksDeps {
  snapshot: Snapshot;
  editor: Pick<PlotEditor, 'store' | 'endSession'>;
  locate: PdsLocator;
  optOuts: Pick<OptOuts, 'hides'>;
}

const NOTHING: MarksState = { phase: 'off', likes: new Map(), markers: [] };

/** Runs a job for every item, a few at a time, and `done` after each few. */
async function inSteps<T>(items: readonly T[], job: (item: T) => Promise<void>, done: () => void): Promise<void> {
  for (let i = 0; i < items.length; i += AT_ONCE) {
    await Promise.all(items.slice(i, i + AT_ONCE).map(job));
    done();
  }
}

export class Marks {
  public readonly store = new Store<MarksState>(NOTHING);
  private readonly deps: MarksDeps;
  private readonly stop: () => void;
  private account: Account | null = null;
  private writes: Promise<void> = Promise.resolve();
  private waiting = 0;
  private readAt = Number.NEGATIVE_INFINITY;
  /** What the account holds as far as is known here, by the same keys: a change that fails goes back to it. */
  private readonly saved = { likes: new Map<string, Like>(), markers: new Map<string, StoredMarker>() };
  /** The last change of each like, so that an older one that fails does not undo it. */
  private readonly lastLike = new Map<string, symbol>();

  public constructor(deps: MarksDeps) {
    this.deps = deps;
    const follow = () => this.follow(deps.editor.store.get().account);
    this.stop = deps.editor.store.subscribe(follow);
    follow();
  }

  public dispose(): void {
    this.stop();
    this.account = null;
  }

  private get map(): string {
    return this.deps.snapshot.manifest.snapshotVersion;
  }

  private follow(account: Account | null): void {
    if (account?.did === this.account?.did) {
      this.account = account;
      return;
    }
    this.account = account;
    this.saved.likes.clear();
    this.saved.markers.clear();
    this.lastLike.clear();
    this.readAt = Number.NEGATIVE_INFINITY;
    this.store.set(NOTHING);
    void this.refresh();
  }

  /** Reads the marks again, for changes made in another tab or on another device. */
  public async refresh(): Promise<void> {
    const { account } = this;
    if (!account || this.waiting > 0 || performance.now() - this.readAt < FRESH_MS) {
      return;
    }
    this.readAt = performance.now();
    if (this.store.get().phase !== 'ready') {
      this.store.set({ phase: 'loading' });
    }
    try {
      const [likes, markers] = await Promise.all([
        fetchLikes(account.did, this.deps.locate),
        fetchMarkers(account.did, this.deps.locate),
      ]);
      // what the player changed meanwhile is newer
      if (account.did === this.account?.did && this.waiting === 0) {
        this.adopt(likes, markers);
      }
    } catch (e) {
      console.warn('likes and markers not loaded', e);
      this.readAt = Number.NEGATIVE_INFINITY;
      if (account.did === this.account?.did && this.store.get().phase !== 'ready') {
        this.store.set({ phase: 'failed' });
      }
    }
  }

  /** Takes over what was read, and looks for the places that are not known yet. */
  private adopt(likes: readonly Like[], markers: readonly StoredMarker[]): void {
    const before = this.store.get();
    const spots = new Map(before.markers.map(m => [m.cid, m.spot]));
    this.saved.likes.clear();
    this.saved.markers.clear();
    for (const l of likes) {
      this.saved.likes.set(l.subject, l);
    }
    for (const m of markers) {
      this.saved.markers.set(m.rkey, m);
    }
    this.store.set({
      phase: 'ready',
      likes: new Map(likes.map(l => [l.subject, { ...l, garden: before.likes.get(l.subject)?.garden }])),
      markers: markers.map(m => ({ ...m, spot: spots.get(m.cid) ?? { state: 'looking' } })),
    });
    void this.findPlaces();
  }

  private async findPlaces(): Promise<void> {
    const { likes, markers } = this.store.get();
    const spots = new Map<MarkerRecord, Spot>();
    await inSteps(
      markers.filter(m => m.spot.state === 'looking' || m.spot.state === 'unknown'),
      async m => {
        spots.set(m.record, await this.spotOf(m.record));
      },
      () =>
        this.store.set({
          markers: this.store.get().markers.map(m => {
            const spot = spots.get(m.record);
            return spot ? { ...m, spot } : m;
          }),
        }),
    );
    const gardens = new Map<string, Garden | null>();
    await inSteps(
      [...likes.values()].filter(l => l.garden === undefined).slice(0, MOST_FOUND),
      async l => {
        const garden = await gardenOf(this.deps.snapshot, l.subject).catch(() => undefined);
        if (garden !== undefined) {
          gardens.set(l.subject, garden);
        }
      },
      () => {
        const now = [...this.store.get().likes].map(([did, l]): [string, LikedGarden] => [
          did,
          { ...l, garden: l.garden ?? gardens.get(did) },
        ]);
        this.store.set({ likes: new Map(now) });
      },
    );
  }

  /** Where a marker is on this map. */
  private async spotOf({ place }: MarkerRecord): Promise<Spot> {
    const { snapshot } = this.deps;
    try {
      if (place.$type === 'garden.profile.marker#plot') {
        const garden = await gardenOf(snapshot, place.did);
        return garden ? { state: 'found', x: garden.x, z: garden.z, moved: false, garden } : { state: 'lost' };
      }
      if (place.$type === 'garden.profile.marker#point') {
        const at = await findPoint(place, this.map, did => gardenOf(snapshot, did));
        return at ? { state: 'found', ...at, garden: null } : { state: 'lost' };
      }
      return { state: 'lost' };
    } catch (e) {
      console.warn('place of a marker not found', e);
      return { state: 'unknown' };
    }
  }

  public marker(rkey: string): Marker | undefined {
    return this.store.get().markers.find(m => m.rkey === rkey);
  }

  /** The account to write to; without one, the player is asked to sign in. */
  private writer(): Account | null {
    if (!this.account) {
      notify('Sign in to keep likes and markers. They are saved in your own account.');
      useUi.getState().openWindow('account');
    } else if (this.store.get().phase !== 'ready') {
      notify('Your likes and markers are not here yet. Try again in a moment.');
      void this.refresh();
      return null;
    }
    return this.account;
  }

  /** Whether the player can add a marker now; they are told why not. */
  public canPlace(): boolean {
    if (!this.writer()) {
      return false;
    }
    if (this.store.get().markers.length >= MOST_MARKERS) {
      notify(`You have ${MOST_MARKERS} markers, which is as many as fit. Remove one first.`);
      return false;
    }
    return true;
  }

  /** Likes a garden, or takes the like back. */
  public toggleLike(did: string): void {
    const account = this.writer();
    const { likes } = this.store.get();
    if (!account || did === account.did) {
      return;
    }
    const before = likes.get(did);
    const like = before ? null : newLike(did, new Date());
    if (!(before || like)) {
      return;
    }
    if (likes.size === 0) {
      notify('Your likes are saved in your account, where anyone can see them.');
    }
    const change = Symbol(did);
    this.lastLike.set(did, change);
    this.setLike(did, like && { ...like, garden: undefined });
    this.write(
      account,
      async () => {
        if (like) {
          await saveLike(account.client, account.did, like);
          this.saved.likes.set(did, like);
        } else {
          await removeLike(account.client, account.did, before?.rkey ?? did);
          this.saved.likes.delete(did);
        }
      },
      () => {
        if (this.lastLike.get(did) === change) {
          const saved = this.saved.likes.get(did);
          this.setLike(did, saved ? { ...saved, garden: before?.garden } : null);
          void this.findPlaces();
        }
      },
    );
    if (like) {
      void this.findPlaces();
    }
  }

  private setLike(did: string, like: LikedGarden | null): void {
    const rest = [...this.store.get().likes].filter(([d]) => d !== did);
    const all = like ? [...rest, [did, like] as const] : rest;
    this.store.set({ likes: new Map(all.sort(([, a], [, b]) => Date.parse(b.createdAt) - Date.parse(a.createdAt))) });
  }

  /** Saves a new marker, or the change of one. Returns its key, or null when it cannot be saved now. */
  public async saveDraft(draft: Draft): Promise<string | null> {
    const account = this.writer();
    const before = draft.rkey === null ? null : this.marker(draft.rkey);
    if (!account || before === undefined) {
      return null;
    }
    const place = await this.placeOf(draft, before?.record.place);
    const record = markerRecord(before?.record ?? null, place, draft.look, new Date());
    const { x, z, garden } = draft;
    const row: Marker = {
      rkey: before?.rkey ?? newMarkerKey(),
      cid: before?.cid ?? null,
      record,
      spot: { state: 'found', x, z, garden, moved: false },
    };
    this.setMarker(row.rkey, row);
    this.write(
      account,
      async () => {
        const known = this.saved.markers.get(row.rkey)?.cid ?? null;
        const cid = await saveMarker(account.client, account.did, { ...row, cid: known });
        this.saved.markers.set(row.rkey, { ...row, cid });
        const now = this.marker(row.rkey);
        if (now) {
          this.setMarker(row.rkey, { ...now, cid });
        }
      },
      () => {
        if (this.marker(row.rkey)?.record === record) {
          this.restoreMarker(row.rkey);
        }
      },
    );
    return row.rkey;
  }

  public removeMarker(rkey: string): void {
    const account = this.writer();
    if (!(account && this.marker(rkey))) {
      return;
    }
    this.setMarker(rkey, null);
    this.write(
      account,
      async () => {
        await removeMarker(account.client, account.did, rkey);
        this.saved.markers.delete(rkey);
      },
      () => this.restoreMarker(rkey),
    );
  }

  /** Shows a marker again as the account holds it. */
  private restoreMarker(rkey: string): void {
    const saved = this.saved.markers.get(rkey);
    this.setMarker(rkey, saved ? { ...saved, spot: { state: 'looking' } } : null);
    void this.findPlaces();
  }

  /** Puts a marker in the place of the one with its key, or takes that one away. */
  private setMarker(rkey: string, marker: Marker | null): void {
    const { markers } = this.store.get();
    if (!marker) {
      this.store.set({ markers: markers.filter(m => m.rkey !== rkey) });
    } else if (markers.some(m => m.rkey === rkey)) {
      this.store.set({ markers: markers.map(m => (m.rkey === rkey ? marker : m)) });
    } else {
      this.store.set({ markers: [marker, ...markers] });
    }
  }

  /**
   * The place to save. One that did not change stays as it is stored, unless it was found again on a new map: then the
   * player has just seen where it is, and it is tied to its neighbours of today.
   */
  private async placeOf(draft: Draft, before: MarkerRecord['place'] | undefined): Promise<MarkerRecord['place']> {
    const old = before?.$type === 'garden.profile.marker#point' && before.map !== this.map;
    if (before && !draft.placed && !old) {
      return before;
    }
    if (draft.garden && !(await this.deps.optOuts.hides(draft.garden.did))) {
      return { $type: 'garden.profile.marker#plot', did: draft.garden.did as `did:${string}:${string}` };
    }
    return mapPoint(this.map, draft, await this.neighbours(draft));
  }

  /** The gardens nearest to a point. Accounts that do not want to be on the map are not written into a record. */
  private async neighbours({ x, z }: P2): Promise<(P2 & { did: `did:${string}:${string}` })[]> {
    const all = await gardensAround(this.deps.snapshot, x, z);
    const near = all.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, NEIGHBOURS);
    const hidden = await Promise.all(near.map(g => this.deps.optOuts.hides(g.did)));
    return near.filter((_, i) => !hidden[i]).map(g => ({ x: g.x, z: g.z, did: g.did as `did:${string}:${string}` }));
  }

  private write(account: Account, run: () => Promise<unknown>, undo: () => void): void {
    this.waiting++;
    this.writes = this.writes.then(async () => {
      try {
        await ensureSession(account);
        await run();
      } catch (e) {
        if (account.did === this.account?.did) {
          undo();
          this.explain(e);
        }
      } finally {
        this.waiting--;
      }
      if (this.waiting === 0 && this.readAt === Number.NEGATIVE_INFINITY) {
        await this.refresh();
      }
    });
  }

  private explain(e: unknown): void {
    if (e instanceof SessionEndedError) {
      this.deps.editor.endSession(e);
    } else if (e instanceof RecordConflictError) {
      this.readAt = Number.NEGATIVE_INFINITY;
      notify('This marker was changed somewhere else. Here is how it is now.');
    } else {
      console.warn('mark not saved', e);
      notify('Could not save it. Your account did not answer, so it is back to how it was.');
    }
  }
}
