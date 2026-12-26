// What screens show: posts, repositories and live streams of accounts, asked for once and kept for a while. The screens
// in the world, their windows and the public screen all read it here, so standing before one costs a single request.
import {
  type Actor,
  type AppAccess,
  type AppFeed,
  type AppLive,
  ATPROTO_APPS,
  type AtprotoApp,
  type AtprotoClient,
  type FeedPage,
  type FetchOptions,
  fetchProfiles,
  isAdult,
  isHidden,
  type LiveDetails,
  type LiveStream,
  type PdsLocator,
} from '@profile-garden/core';
import type { OptOuts } from '../profiles/OptOuts.ts';

/** An app that a screen can show. */
export type FeedApp = AtprotoApp & { feed: AppFeed };
export type LiveApp = AtprotoApp & { live: AppLive };
export type ScreenApp = FeedApp | LiveApp;

/** Whether it is browsed; everything else on screens is watched. */
export const isFeed = (app: AtprotoApp): app is FeedApp => app.feed !== undefined;
const isLive = (app: AtprotoApp): app is LiveApp => app.live !== undefined;

/** What the owner of a screen can choose from. */
export const SCREEN_APPS: readonly ScreenApp[] = ATPROTO_APPS.filter(app => isFeed(app) || isLive(app));

/** The app a screen names as its source; null for one that this version does not know. */
export const screenApp = (source: string | null): ScreenApp | null =>
  SCREEN_APPS.find(app => app.id === source) ?? null;

/** Somebody who is live, with everything needed to show it. */
export interface Broadcast {
  app: LiveApp;
  stream: LiveStream;
  details: LiveDetails;
}

/** A broadcast that may be shown to everybody who walks past. */
export interface PublicBroadcast extends Broadcast {
  name: string;
  avatar: string | null;
}

const MINUTE = 60_000;
const FEED_MS = 10 * MINUTE;
const LIVE_MS = MINUTE;
const PUBLIC_MS = 2 * MINUTE;
const DETAILS_MS = 5 * MINUTE;
/** At most this many streams are looked into for the public screen, the most watched first. */
const MOST_PUBLIC = 20;
/** Pages read in a row in search of something to show: a page of reposts has nothing by the account itself. */
const EMPTY_PAGES = 4;

/** Answers by key, asked for again when they are older than `ms`. A failure is not kept. */
class Kept<T> {
  private readonly entries = new Map<string, { at: number; answer: Promise<T> }>();
  private readonly ms: number;

  public constructor(ms: number) {
    this.ms = ms;
  }

  public get(key: string, ask: () => Promise<T>): Promise<T> {
    const old = this.entries.get(key);
    if (old && Date.now() - old.at < this.ms) {
      return old.answer;
    }
    const entry = { at: Date.now(), answer: ask() };
    this.entries.set(key, entry);
    entry.answer.catch(() => {
      if (this.entries.get(key) === entry) {
        this.entries.delete(key);
      }
    });
    return entry.answer;
  }
}

/** The first page from `load` on that has something in it, or the last one tried. */
export async function filledPage(load: () => Promise<FeedPage>): Promise<FeedPage> {
  let page = await load();
  for (let i = 1; i < EMPTY_PAGES && page.items.length === 0 && page.more; i++) {
    page = await page.more();
  }
  return page;
}

export class Media {
  private readonly access: AppAccess;
  private readonly optOuts: OptOuts;
  private readonly feeds = new Kept<FeedPage>(FEED_MS);
  private readonly lists = new Kept<LiveStream[]>(LIVE_MS);
  private readonly about = new Kept<LiveDetails>(DETAILS_MS);
  private readonly open = new Kept<PublicBroadcast[]>(PUBLIC_MS);

  public constructor(sources: { client: AtprotoClient; locate: PdsLocator; optOuts: OptOuts } & FetchOptions) {
    const { client, locate, fetch } = sources;
    this.access = { appview: client, locate, ...(fetch && { fetch }) };
    this.optOuts = sources.optOuts;
  }

  /** The newest things of an account on an app. */
  public feed(app: FeedApp, actor: Actor): Promise<FeedPage> {
    return this.feeds.get(`${app.id} ${actor.did}`, () => filledPage(() => app.feed.load(actor, this.access)));
  }

  /** The account's live stream, or null when it is not live now. */
  public async broadcast(app: LiveApp, did: string): Promise<Broadcast | null> {
    const stream = (await this.streams(app)).find(s => s.did === did);
    return stream ? { app, stream, details: await this.details(app, stream) } : null;
  }

  /**
   * Who is live and fit for a place that everybody walks past, the most watched first. Left out: accounts that hide
   * themselves or are labelled, streams with a strong warning, and everybody whose warnings cannot be read.
   */
  public publicBroadcasts(): Promise<PublicBroadcast[]> {
    return this.open.get('', async () => {
      const apps = SCREEN_APPS.filter(isLive);
      return (await Promise.all(apps.map(app => this.fitFor(app)))).flat();
    });
  }

  private streams(app: LiveApp): Promise<LiveStream[]> {
    return this.lists.get(app.id, () => app.live.streams(this.access));
  }

  private details(app: LiveApp, stream: LiveStream): Promise<LiveDetails> {
    return this.about.get(`${app.id} ${stream.did} ${stream.picture}`, () => app.live.details(stream, this.access));
  }

  private async fitFor(app: LiveApp): Promise<PublicBroadcast[]> {
    const streams = [...(await this.streams(app))].sort((a, b) => b.viewers - a.viewers).slice(0, MOST_PUBLIC);
    const profiles = await fetchProfiles(
      this.access.appview,
      streams.map(s => s.did),
    );
    const checked = streams.map(async (stream): Promise<PublicBroadcast | null> => {
      const profile = profiles.get(stream.did);
      const labels = profile?.labels.map(val => ({ val }));
      if (!profile || isHidden(labels) || isAdult(labels) || (await this.optOuts.hides(stream.did))) {
        return null;
      }
      const details = await this.details(app, stream).catch(() => null);
      return details?.warnings.every(w => w.level === 'mild')
        ? { app, stream, details, name: profile.displayName || stream.handle, avatar: profile.avatar }
        : null;
    });
    return (await Promise.all(checked)).filter(b => b !== null);
  }
}
