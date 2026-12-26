// The characters in the world beside the player: plot owners at home, visitors and gardeners at the start, and other
// players once the game has multiplayer. Whoever draws a character adds it here and keeps its position up to date. That
// makes it solid (player/CharacterBodies.tsx), and the card (plot/PlotFocus.tsx) finds the ones that are somebody.
import { Store } from '../plot/store.ts';

export interface Character {
  /** Whose character it is; null for the game's own. */
  did: string | null;
  /** The feet, in the world. The object stays the same while the character moves. */
  at: { x: number; y: number; z: number };
  /** From the feet to the top of the head (m). */
  height: number;
}

/** A character with an account. */
export interface Somebody extends Character {
  did: string;
}

const isSomebody = (c: Character): c is Somebody => c.did !== null;

export class Characters {
  private readonly all = new Set<Character>();
  /** The accounts that are here now. */
  public readonly here = new Store<{ dids: ReadonlySet<string> }>({ dids: new Set() });

  /** Adds a character; the result takes it out again. */
  public add(c: Character): () => void {
    this.all.add(c);
    this.changed();
    return () => {
      this.all.delete(c);
      this.changed();
    };
  }

  public near(x: number, z: number, radius: number): Character[] {
    return [...this.all].filter(c => (c.at.x - x) ** 2 + (c.at.z - z) ** 2 <= radius * radius);
  }

  public somebodyNear(x: number, z: number, radius: number): Somebody[] {
    return this.near(x, z, radius).filter(isSomebody);
  }

  private changed(): void {
    this.here.set({ dids: new Set([...this.all].filter(isSomebody).map(c => c.did)) });
  }
}
