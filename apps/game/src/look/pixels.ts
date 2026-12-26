// Pixel texture for surfaces without an image: a grid of small cubes in the world, each in one of a few shades. The
// characters are made of cubes and the map is drawn in pixels with few colours; this gives everything else the same
// grain. Far away a cube is smaller than a pixel of the screen and would flicker, so the shades fade to their mean.
import { cameraPosition, dot, float, floor, fract, mix, mod, smoothstep, texture3D, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { volumePixels } from './tileable.ts';

type V3 = THREE.Node<'vec3'>;
type F = THREE.Node<'float'>;

/** Cubes per metre: about three of a character's in one. */
export const CUBES = 11;
/** The grain fades out between these distances (m), farther for larger cubes. */
const FADE = [30, 90] as const;
/** The point is moved this far into the surface, or a face that lies between two cubes would show both. */
const INSET = 0.02;

const VOLUME = 32;
const VOLUME_CELLS = 8;
const volume = new THREE.Data3DTexture(volumePixels(VOLUME, VOLUME_CELLS), VOLUME, VOLUME, VOLUME);
volume.format = THREE.RedFormat;
volume.wrapS = THREE.RepeatWrapping;
volume.wrapT = THREE.RepeatWrapping;
volume.wrapR = THREE.RepeatWrapping;
volume.magFilter = THREE.LinearFilter;
volume.minFilter = THREE.LinearFilter;
volume.needsUpdate = true;

export interface Grain {
  /** The middle of the cube, as a point in the world. */
  cube: V3;
  /** Three random numbers per cube, 0 to 1. */
  random: V3;
  /** 1 near the camera, 0 where cubes are too small to see. */
  near: F;
}

/** Random numbers for a cube, after Dave Hoskins' hash without sine; the index repeats, or it would lose precision. */
function scatter(index: V3): V3 {
  const p = fract(
    mod(index, 1024)
      .add(0.5)
      .mul(vec3(0.1031, 0.103, 0.0973)),
  );
  const q = p.add(dot(p, p.yxz.add(33.33)));
  return fract(q.xxy.add(q.yxx).mul(q.zyx));
}

export function grain(at: V3, normal: V3, cubes: F): Grain {
  const index = floor(at.sub(normal.mul(INSET)).mul(cubes)).toVar();
  const distance = cameraPosition.sub(at).length().mul(cubes).div(CUBES);
  return {
    cube: index.add(0.5).div(cubes).toVar(),
    random: scatter(index).toVar(),
    near: smoothstep(FADE[0], FADE[1], distance).oneMinus().toVar(),
  };
}

/** Patches of `size` metres in `steps` even shades from 0 to 1, with a ragged edge of single cubes between them. */
export function patches({ cube, random, near }: Grain, size: V3, steps: F, ragged: F): F {
  // stretched, since averages of noise are rarely near 0 or 1
  const n = texture3D(volume, cube.div(size.mul(VOLUME_CELLS)))
    .level(float(0))
    .r.sub(0.5)
    .mul(1.35)
    .add(0.5)
    .toVar();
  const v = n.add(random.x.sub(0.5).mul(ragged)).clamp(0, 0.999);
  return mix(n.clamp(0, 1), floor(v.mul(steps)).div(steps.sub(1)), near);
}
