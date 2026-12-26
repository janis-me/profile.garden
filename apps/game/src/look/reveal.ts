// How much of the world is seen, for the way it appears at the start: the fog opens from the player outwards and lays
// the ground free, and what stands on it grows out of it in a wave. Both are numbers the shaders work with anyway or
// next to nothing, so they cost the same before and after.
import { smoothstep, uniform, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';

/** The wave is this wide (m), and lifts things out of the ground from this deep (m): deeper than a tree is high. */
const WAVE = 30;
const DEPTH = 16;

/** Farther than any place is from another (m); a float still holds the width of the wave at this size. */
export const EVERYWHERE = 1e7;

export const reveal = {
  /** The fog closes at this distance from the camera (m); World.tsx opens it as far as the world is there. */
  sight: uniform(0),
  /** Where the wave starts, and how far it has come (m). Everything stands unless the start says otherwise. */
  centre: uniform(new THREE.Vector2()),
  risen: uniform(EVERYWHERE),
};

/** Metres that things at a place are still in the ground. */
const sunk = (xz: THREE.Node<'vec2'>): THREE.Node<'float'> =>
  smoothstep(reveal.risen.sub(WAVE), reveal.risen, xz.sub(reveal.centre).length()).mul(DEPTH);

/** `position` (local, in a mesh that is only moved) of a thing at `world`, while it may still be on its way up. */
export const rising = (position: THREE.Node<'vec3'>, world: THREE.Node<'vec3'>): THREE.Node<'vec3'> =>
  position.sub(vec3(0, sunk(world.xz), 0));
