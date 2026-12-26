// Accounts that do not want to be in the game (core/optOut.ts). A new map leaves them out; this hides the ones that
// opted out since the map was made. Everything that shows an account asks here first.
import { hasOptOut, listOptOuts, type PdsLocator } from '@profile-garden/core';

export class OptOuts {
  private readonly listed: Promise<ReadonlySet<string>>;
  private readonly settled = new Map<string, Promise<boolean>>();
  private readonly locate: PdsLocator;

  public constructor(listed: Promise<ReadonlySet<string>>, locate: PdsLocator) {
    this.locate = locate;
    this.listed = listed.catch((e: unknown) => {
      // the map itself has no account that had opted out when it was made
      console.warn('list of opt-outs not loaded', e);
      return new Set<string>();
    });
  }

  public static live(locate: PdsLocator): OptOuts {
    return new OptOuts(listOptOuts(), locate);
  }

  public static none(locate: PdsLocator): OptOuts {
    return new OptOuts(Promise.resolve(new Set()), locate);
  }

  /** Whether the account must not be shown. */
  public hides(did: string): Promise<boolean> {
    let answer = this.settled.get(did);
    if (!answer) {
      answer = this.settle(did);
      this.settled.set(did, answer);
    }
    return answer;
  }

  /** The signed-in player opted out or back in. */
  public set(did: string, out: boolean): void {
    this.settled.set(did, Promise.resolve(out));
  }

  /** Listed accounts may have come back, which only their own server knows; they stay hidden while it is silent. */
  private async settle(did: string): Promise<boolean> {
    if (!(await this.listed).has(did)) {
      return false;
    }
    return hasOptOut(did, this.locate).catch(() => true);
  }
}
