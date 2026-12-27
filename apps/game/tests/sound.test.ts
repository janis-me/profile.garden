import { RAMP_WIDTH, SOLID } from '@profile-garden/assets';
import { RENDER_CHUNK, WATER_LEVEL } from '@profile-garden/core';
import { CONTROL_STRIDE, G } from '@profile-garden/worldgen';
import { describe, expect, it } from 'vitest';
import type { EditorState } from '../src/plot/editor.ts';
import { footingAt, materialAt, onRamp } from '../src/sound/footing.ts';
import { editorSound } from '../src/sound/useScreenSounds.ts';

const N = 5;
/** A chunk of grass with a cobbled corner at its far x, near z end. */
function control(share: number): Uint8Array {
  const out = new Uint8Array(N * N * CONTROL_STRIDE);
  out.set([G.GRASS, G.COBBLE, share, 255], (N - 1) * CONTROL_STRIDE);
  return out;
}

describe('footing', () => {
  it('is the material that covers most of the nearest texel', () => {
    const corner = { x: RENDER_CHUNK * 0.99, z: 0.1 };
    expect(materialAt(control(200), corner)).toBe('stone');
    expect(materialAt(control(60), corner)).toBe('grass');
    expect(materialAt(control(200), { x: 0.1, z: RENDER_CHUNK * 0.99 })).toBe('grass');
  });

  it('counts from the corner of the chunk, west of the origin too', () => {
    expect(materialAt(control(200), { x: -0.2, z: -RENDER_CHUNK + 0.2 })).toBe('stone');
  });

  /** Wedges of a ramp in the chunk (0, 0) that runs along +z, near its far border. */
  const at = { x: 10, z: RENDER_CHUNK - 1 };
  const solids = (cx: number, cz: number) =>
    cx === 0 && cz === 0 ? Float32Array.from([SOLID.WEDGE, at.x, 0, at.z, 2, 0, 1, -Math.PI / 2]) : null;

  it('is water below its surface and wood on a ramp', () => {
    const ground = { nearChunk: () => ({ control: control(0) }), water: () => null, solids };
    const on = { ...at, y: WATER_LEVEL + 1 };
    expect(footingAt(ground, on)).toBe('wood');
    expect(footingAt({ ...ground, solids: () => null }, on)).toBe('grass');
    expect(footingAt(ground, { ...on, y: WATER_LEVEL - 0.5 })).toBe('water');
  });

  it('is water in a pond that lies above the sea, also from the next chunk', () => {
    const level = WATER_LEVEL + 20;
    const pond = Float32Array.from([-4, level, -4, 4, level, -4, 0, level, 6]);
    const ground = {
      nearChunk: () => ({ control: control(0) }),
      water: (cx: number, cz: number) => (cx === 1 && cz === 0 ? pond : null),
      solids: () => null,
    };
    const feet = { x: RENDER_CHUNK - 0.5, y: level - 0.3, z: 0.5 };
    expect(footingAt(ground, feet)).toBe('water');
    expect(footingAt(ground, { ...feet, y: level })).toBe('grass');
    expect(footingAt(ground, { ...feet, x: RENDER_CHUNK - 5 })).toBe('grass');
  });

  it('knows how far a ramp reaches along and across its run, also from the next chunk', () => {
    const on = (dx: number, dz: number) => onRamp({ solids }, { x: at.x + dx, z: at.z + dz });
    expect([on(0, 1.95), on(0, 2.05), on(0, -1.95)]).toEqual([true, false, true]);
    expect([on(RAMP_WIDTH / 2 - 0.05, 0), on(RAMP_WIDTH / 2 + 0.05, 0)]).toEqual([true, false]);
  });
});

describe('editorSound', () => {
  const state = (phase: EditorState['phase'], draft: object, saved: object = {}) =>
    ({ phase, draft, saved }) as EditorState;
  const none = { items: [] };
  const one = { items: [{}] };

  it('hears placing, removing and moving', () => {
    expect(editorSound(state('editing', none), state('editing', one))).toBe('place');
    expect(editorSound(state('editing', one), state('editing', none))).toBe('remove');
    expect(editorSound(state('editing', one), state('editing', { items: [{}] }))).toBe('click');
    expect(editorSound(state('editing', one), state('editing', one))).toBeNull();
  });

  it('hears a save that worked, but not one that failed or the plot being loaded', () => {
    const saved = {};
    expect(editorSound(state('saving', one, saved), state('editing', one, one))).toBe('saved');
    expect(editorSound(state('saving', one, saved), state('editing', one, saved))).toBeNull();
    expect(editorSound(state('loading', none), state('editing', one))).toBeNull();
  });
});
