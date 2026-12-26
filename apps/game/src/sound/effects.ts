// What each effect is made of: recordings (packages/assets, `SOUNDS`), tones and bursts of noise. The game says what
// happens; how it sounds is decided here only.
import type { Voice } from './engine.ts';
import type { Footing } from './footing.ts';

type Play = (voice: Voice, t: number) => void;

const step =
  (of: 'grass' | 'dirt' | 'gravel' | 'stone' | 'wood', gain: number): Play =>
  (v, t) =>
    v.recording(t, `step-${of}`, gain);

const STEPS: Record<Footing, Play> = {
  grass: step('grass', 0.3),
  dirt: step('dirt', 0.34),
  gravel: step('gravel', 0.34),
  stone: step('stone', 0.3),
  wood: step('wood', 0.42),
  // sand has no hard sound at all, and water is noise anyway
  sand: (v, t) => {
    v.burst(t, 1700, 0.11, 0.05);
    v.burst(t + 0.05, 900, 0.09, 0.04);
  },
  water: (v, t) => {
    v.burst(t, 1300, 0.16, 0.1);
    v.tone(t + 0.03, 'sine', 420, 760, 0.07, 0.035);
  },
};

const splash: Play = (v, t) => {
  v.burst(t, 900, 0.5, 0.34);
  v.burst(t + 0.06, 2600, 0.38, 0.12);
  for (const [i, hz] of [380, 520, 450].entries()) {
    v.tone(t + 0.16 + i * 0.09, 'sine', hz, hz * 1.9, 0.07, 0.05);
  }
};

/** A landing is a heavy step. */
const LANDINGS = Object.fromEntries(
  Object.entries(STEPS).map(([footing, play]) => [
    footing,
    footing === 'water'
      ? splash
      : (v: Voice, t: number) => {
          play(v, t);
          play(v, t + 0.03);
          v.tone(t, 'sine', 130, 55, 0.13, 0.26);
        },
  ]),
) as Record<Footing, Play>;

const EFFECTS = {
  jump: (v, t) => v.tone(t, 'triangle', 190, 330, 0.11, 0.09),
  /** The tail of the skateboard hits the ground. */
  pop: (v, t) => {
    v.recording(t, 'step-wood', 0.7);
    v.burst(t, 1500, 0.05, 0.12);
  },
  boing: (v, t) => {
    v.tone(t, 'triangle', 140, 520, 0.34, 0.26);
    v.tone(t + 0.05, 'sine', 90, 260, 0.3, 0.2);
  },
  kick: (v, t) => v.tone(t, 'sine', 240, 110, 0.12, 0.25),
  hello: (v, t) => {
    for (const [i, hz] of [523, 659, 784].entries()) {
      v.tone(t + i * 0.09, 'triangle', hz, hz, 0.16, 0.11);
    }
  },
  bird: (v, t) => {
    const base = between(2300, 4100);
    const pan = between(-0.8, 0.8);
    const gain = between(0.008, 0.03);
    const notes = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < notes; i++) {
      const hz = base * between(0.86, 1.14);
      v.tone(t + i * between(0.1, 0.17), 'sine', hz, hz * between(0.8, 1.3), 0.09, gain, pan);
    }
  },
  click: (v, t) => v.recording(t, 'click', 0.16),
  open: (v, t) => v.recording(t, 'open', 0.3),
  close: (v, t) => v.recording(t, 'close', 0.3),
  place: (v, t) => v.recording(t, 'place', 0.4),
  remove: (v, t) => v.recording(t, 'remove', 0.4),
  /** The two clicks of a camera. */
  shutter: (v, t) => {
    v.burst(t, 3200, 0.035, 0.3);
    v.burst(t + 0.09, 2100, 0.06, 0.24);
  },
  saved: (v, t) => v.recording(t, 'done', 0.22),
} as const satisfies Readonly<Record<string, Play>>;

export type Effect = keyof typeof EFFECTS | `step ${Footing}` | `land ${Footing}`;

export const between = (from: number, to: number): number => from + Math.random() * (to - from);

export function effect(name: Effect): Play {
  if (name in EFFECTS) {
    return EFFECTS[name as keyof typeof EFFECTS];
  }
  const [move, footing] = name.split(' ') as ['step' | 'land', Footing];
  return (move === 'step' ? STEPS : LANDINGS)[footing];
}
