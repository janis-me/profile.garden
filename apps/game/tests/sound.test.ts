import { RENDER_CHUNK, WATER_LEVEL } from '@profile-garden/core';
import { CONTROL_STRIDE, G } from '@profile-garden/worldgen';
import { describe, expect, it } from 'vitest';
import { onRamp, RAMPS } from '../src/playground/layout.ts';
import type { EditorState } from '../src/plot/editor.ts';
import { footingAt, materialAt } from '../src/sound/footing.ts';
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

  it('is water below its surface and wood on a ramp', () => {
    const ground = { nearChunk: () => ({ control: control(0) }), water: () => null };
    const [ramp] = RAMPS;
    const green = { x: 100, z: 100 };
    const on = { x: green.x + (ramp?.at.x ?? 0), y: WATER_LEVEL + 1, z: green.z + (ramp?.at.z ?? 0) };
    expect(footingAt(ground, green, on)).toBe('wood');
    expect(footingAt(ground, null, on)).toBe('grass');
    expect(footingAt(ground, green, { ...on, y: WATER_LEVEL - 0.5 })).toBe('water');
  });

  it('is water in a pond that lies above the sea, also from the next chunk', () => {
    const level = WATER_LEVEL + 20;
    const pond = Float32Array.from([-4, level, -4, 4, level, -4, 0, level, 6]);
    const ground = {
      nearChunk: () => ({ control: control(0) }),
      water: (cx: number, cz: number) => (cx === 1 && cz === 0 ? pond : null),
    };
    const feet = { x: RENDER_CHUNK - 0.5, y: level - 0.3, z: 0.5 };
    expect(footingAt(ground, null, feet)).toBe('water');
    expect(footingAt(ground, null, { ...feet, y: level })).toBe('grass');
    expect(footingAt(ground, null, { ...feet, x: RENDER_CHUNK - 5 })).toBe('grass');
  });

  it('knows how far a ramp reaches along and across its run', () => {
    for (const { at, yaw, width, profile } of RAMPS) {
      const end = Math.max(...profile.map(([x]) => x));
      const along = (d: number) => ({ x: at.x + Math.cos(yaw) * d, z: at.z - Math.sin(yaw) * d });
      const across = (d: number) => ({ x: at.x + Math.sin(yaw) * d, z: at.z + Math.cos(yaw) * d });
      expect(onRamp(along(end - 0.05))).toBe(true);
      expect(onRamp(along(end + 0.05))).toBe(false);
      expect(onRamp(across(width / 2 - 0.05))).toBe(true);
      expect(onRamp(across(width / 2 + 0.05))).toBe(false);
    }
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
