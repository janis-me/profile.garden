/**
 * What the game knows about an atproto app: who it is, how to see that an account uses it, and what the game can show
 * of it. One file per app, listed in all.ts. The capabilities are read by the game without knowing the app
 * (a feed fills the browse window of a screen), so an app that gains one needs no new user interface.
 */
import type { Client } from '@atcute/client';
import type { FetchOptions, PdsLocator } from '../repos.ts';

export interface Actor {
  did: string;
  handle: string;
}

export interface AtprotoApp {
  /** Never changes: plot records name the source of a screen by it (`garden.profile.item.screen`). */
  id: string;
  name: string;
  /** What the account has there, in a few words. */
  about: string;
  /** NSID prefixes of the records the app writes, each ending in a dot. */
  prefixes: readonly string[];
  /** The account's page on the app. */
  url(actor: Actor): string;
  /**
   * Using the app says something about health, body, sexuality, relationships, religion or politics. The game never
   * says by itself that an account uses it; when in doubt, set it.
   */
  sensitive?: true;
  feed?: AppFeed;
  live?: AppLive;
}

/** How the data of apps is reached. */
export interface AppAccess extends FetchOptions {
  /** The public Bluesky AppView. */
  appview: Client;
  locate: PdsLocator;
}

/** Public things of an account to browse, newest first. */
export interface AppFeed {
  /** What the items are, as a heading. */
  title: string;
  load(actor: Actor, access: AppAccess): Promise<FeedPage>;
}

export interface FeedPage {
  items: FeedItem[];
  /** Loads what comes after; null at the end. */
  more: (() => Promise<FeedPage>) | null;
}

export interface FeedItem {
  /** Unique in the feed. */
  id: string;
  /** The original. */
  url: string;
  title: string | null;
  text: string;
  /** ISO date, or null if the app does not say. */
  at: string | null;
  pictures: readonly FeedPicture[];
  /** Its author or a moderator marked it as adult; the pictures are left out. */
  adult: boolean;
  counts: readonly { label: string; value: number }[];
}

export interface FeedPicture {
  url: string;
  /** What the author says is in the picture; empty if they do not. */
  alt: string;
}

/** Live video of accounts. */
export interface AppLive {
  /** Who is live now. One request, whoever is asked for. */
  streams(access: AppAccess): Promise<LiveStream[]>;
  /** What the streamer says about their streams, and the picture of this one. */
  details(stream: LiveStream, access: AppAccess): Promise<LiveDetails>;
  /** The app's own player, for a frame. */
  player(actor: Actor): string;
}

export interface LiveStream extends Actor {
  title: string;
  /** ISO date. */
  since: string | null;
  viewers: number;
  /** The blob with its picture, in the streamer's repo. */
  picture: string | null;
}

export interface LiveDetails {
  /** A picture that a canvas may read (CORS). */
  picture: string | null;
  warnings: readonly LiveWarning[];
}

export interface LiveWarning {
  label: string;
  /** mild: worth a word before watching. strong: not for a place that everybody walks past. adult: not shown at all. */
  level: 'mild' | 'strong' | 'adult';
}

/** For apps whose page is an address and the handle. */
export const byHandle =
  (base: string) =>
  ({ handle }: Actor): string =>
    base + encodeURIComponent(handle);
