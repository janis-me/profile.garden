// The characters in the world that are somebody: plot owners at home now, other players once the game has multiplayer.
// Whoever draws a character adds it here and keeps its position up to date; the card (plot/PlotFocus.tsx) finds them.
import { Store } from '../plot/store.ts';

export interface Character {
  did: string;
  /** The feet, in the world. The object stays the same while the character moves. */
  at: { x: number; y: number; z: number };
  /** From the feet to the top of the head (m). */
  height: number;
}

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

  private changed(): void {
    this.here.set({ dids: new Set([...this.all].map(c => c.did)) });
  }
}
