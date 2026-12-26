// The photo mode's choices, and the picture that was taken last with what the player wrote to it.
import { create } from 'zustand';
import type { Aspect } from './frame.ts';

export interface Picture {
  blob: Blob;
  /** An object URL of the blob, to show it. */
  url: string;
  width: number;
  height: number;
}

interface PhotoStore {
  aspect: Aspect;
  zoom: number;
  /** Degrees around the line of sight. */
  tilt: number;
  /** Whether the player's character is in the picture, and whether it looks at the camera. */
  figure: boolean;
  facing: boolean;
  /** The game's name in the corner. */
  mark: boolean;
  picture: Picture | null;
  /** The text of a post, and what the picture shows for people who cannot see it. */
  text: string;
  alt: string;
  /** The form that is open in the share window, by the id of its target (targets.ts). */
  composing: string | null;
  /** The player comes from the sign-in that asked for the permission to post. */
  asked: boolean;
  /** Where the picture was posted. */
  posted: string | null;
  set(
    choice: Partial<
      Pick<
        PhotoStore,
        'aspect' | 'zoom' | 'tilt' | 'figure' | 'facing' | 'mark' | 'text' | 'alt' | 'composing' | 'asked'
      >
    >,
  ): void;
  /** The lens of a new session; the frame and the mark stay as they were. */
  resetLens(): void;
  /** Replaces the last picture and the texts that belonged to it. */
  setPicture(blob: Blob, size: { width: number; height: number }, texts: { text: string; alt: string }): void;
  /** Remembers the post, unless another picture was taken meanwhile. */
  setPosted(picture: Picture, url: string): void;
}

const LENS = { zoom: 1, tilt: 0, figure: true, facing: false };

export const usePhoto = create<PhotoStore>()((set, get) => ({
  ...LENS,
  aspect: globalThis.innerHeight > globalThis.innerWidth ? 'portrait' : 'wide',
  mark: true,
  picture: null,
  text: '',
  alt: '',
  composing: null,
  asked: false,
  posted: null,
  set: choice => set(choice),
  resetLens: () => set(LENS),
  setPicture: (blob, { width, height }, texts) => {
    const last = get().picture;
    if (last) {
      URL.revokeObjectURL(last.url);
    }
    const picture = { blob, url: URL.createObjectURL(blob), width, height };
    set({ picture, ...texts, composing: null, asked: false, posted: null });
  },
  setPosted: (picture, posted) => set(s => (s.picture === picture ? { posted } : s)),
}));
