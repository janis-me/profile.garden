// Which atproto apps an account uses (core apps.ts), read once per account and page.
import { type AtprotoApp, appsUsed, createPdsLocator, type PdsLocator, repoCollections } from '@profile-garden/core';

type ReadCollections = (did: string, locate: PdsLocator) => Promise<string[] | null>;

/** The apps of accounts, kept for the page: a repo's collections rarely change while someone plays. */
export class ProfileApps {
  private readonly known = new Map<string, AtprotoApp[]>();
  private readonly asked = new Map<string, Promise<AtprotoApp[]>>();
  private readonly locate: PdsLocator;
  private readonly read: ReadCollections;

  public constructor(locate: PdsLocator, read: ReadCollections = repoCollections) {
    this.locate = locate;
    this.read = read;
  }

  /** The answer if it is here already, so that a list can be drawn without a loading state. */
  public get(did: string): AtprotoApp[] | null {
    return this.known.get(did) ?? null;
  }

  /** The account's apps; Bluesky only if the repo cannot be read, and then the next call asks again. */
  public load(did: string): Promise<AtprotoApp[]> {
    let apps = this.asked.get(did);
    if (!apps) {
      apps = this.ask(did);
      this.asked.set(did, apps);
    }
    return apps;
  }

  private async ask(did: string): Promise<AtprotoApp[]> {
    const collections = await this.read(did, this.locate).catch(() => null);
    if (!collections) {
      this.asked.delete(did);
      return appsUsed([]);
    }
    const apps = appsUsed(collections);
    this.known.set(did, apps);
    return apps;
  }
}

export const profileApps = new ProfileApps(createPdsLocator());
