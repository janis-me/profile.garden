import { describe, expect, it } from 'vitest';
import {
  characterFocus,
  FOCUS_RADIUS,
  type Focus,
  focusPoint,
  pickFocus,
  plotFocus,
  publicFocus,
  RELEASE_RADIUS,
  screenFocus,
} from '../src/plot/focus.ts';

const anchor = (did: string, x: number, z: number): Focus => plotFocus({ did, x, y: 0, z, cx: x, cz: z });

describe('pickFocus', () => {
  const a = anchor('did:plc:a', 0, 0);
  const b = anchor('did:plc:b', 10, 0);

  it('picks the nearest anchor within reach, and none further away', () => {
    expect(pickFocus([a, b], null, 6, 0)).toBe(b);
    expect(pickFocus([a, b], null, 3, 0)).toBe(a);
    expect(pickFocus([a], null, FOCUS_RADIUS + 0.5, 0)).toBeNull();
  });

  it('keeps the current anchor halfway, and moves to a clearly nearer one', () => {
    // b is nearer at x = 5.4 by 0.8 m, less than SWITCH_MARGIN: a keeps the focus
    expect(pickFocus([a, b], a, 5.4, 0)).toBe(a);
    // nearer by 1.2 m: b takes it, although a is still within RELEASE_RADIUS
    expect(pickFocus([a, b], a, 5.6, 0)).toBe(b);
    expect(pickFocus([a, b], a, RELEASE_RADIUS + 0.5, 0)).toBe(b);
  });

  it('keeps the current anchor in release range when no other is in reach', () => {
    expect(pickFocus([a], a, FOCUS_RADIUS + 1, 0)).toBe(a);
  });

  it('drops a current anchor that is no longer among the anchors (its chunk was rebuilt or left)', () => {
    expect(pickFocus([b], a, 1, 0)).toBeNull();
  });

  it('takes the gate the player faces when two are equally near', () => {
    const north = anchor('did:plc:north', 0, -3.9);
    const south = anchor('did:plc:south', 0, 3.8);
    const facing = (heading: number) => {
      const p = focusPoint(0, 0, heading);
      return pickFocus([north, south], null, p.x, p.z);
    };
    expect(facing(0)).toBe(north);
    expect(facing(Math.PI)).toBe(south);
  });

  it('gives a screen the focus from near only: from the street the card is the one of the plot', () => {
    const at = { id: 'screen', did: 'did:plc:a', source: 'bluesky', x: 6, y: 0, z: 0, angle: 0, away: 0 };
    const screen = screenFocus(at);
    expect(pickFocus([screen], null, 2, 0)).toBeNull();
    expect(pickFocus([a, screen], a, 2, 0)).toBe(a);
    expect(pickFocus([a, screen], a, 5, 0)).toBe(screen);
    // and back, once the gate is clearly nearer
    expect(pickFocus([a, screen], screen, 2.8, 0)).toBe(screen);
    expect(pickFocus([a, screen], screen, 2, 0)).toBe(a);
  });

  it('measures the public screen from its edge, and a character before it is still nearer', () => {
    const wide = publicFocus({ x: 0, y: 0, z: 0 }, { yaw: 0, width: 6 });
    expect(pickFocus([wide], null, 8.5, 0)).toBe(wide);
    expect(pickFocus([wide], null, 9.5, 0)).toBeNull();
    const near = characterFocus({ did: 'did:plc:a', at: { x: 6, y: 0, z: 0 }, height: 1.5 });
    expect(pickFocus([wide, near], wide, 6, 0)).toBe(near);
    expect(pickFocus([wide, near], wide, 3, 0)).toBe(wide);
  });

  it('follows a character that moves, and leaves its plot for it', () => {
    const at = { x: 3, y: 0, z: 0 };
    const walker = characterFocus({ did: 'did:plc:a', at, height: 1.7 });
    expect(pickFocus([a, walker], a, 2.5, 0)).toBe(walker);
    at.x = 8;
    expect(pickFocus([a, walker], walker, 1, 0)).toBe(a);
  });
});
