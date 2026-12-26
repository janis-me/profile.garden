// Water, in the few blues of the map and drawn in pixels like everything else. All of it is the same surface (`surface`
// below): a see-through film in two blues with a net of light on it, for the sea, rivers and lakes as well as for ponds
// and fountains. What lies below is tinted by its depth (`underWater`), which the ground and the stone of a basin know
// themselves. No depth texture is read, so it looks the same on both backends.
import {
  abs,
  cameraPosition,
  Fn,
  float,
  floor,
  fract,
  log2,
  max,
  mix,
  mx_noise_float,
  positionWorld,
  select,
  smoothstep,
  texture,
  time,
  transformNormalToView,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { skyColour, sunDirection } from './atmosphere.ts';
import { WATER_TEXTURE, waterPixels } from './waterTexture.ts';

type V2 = THREE.Node<'vec2'>;
type V3 = THREE.Node<'vec3'>;
type V4 = THREE.Node<'vec4'>;
type F = THREE.Node<'float'>;

const rgb = (hex: string): V3 => {
  const c = new THREE.Color(hex);
  return vec3(c.r, c.g, c.b);
};

const WATER = {
  shallow: rgb('#86dcd6'),
  middle: rgb('#4fb0cc'),
  deep: rgb('#2b7fae'),
  foam: rgb('#effaf2'),
};

/** From this depth on (m) only the colour of deep water is seen of the ground (see `createSeabedMaterial`). */
export const DEEP = 6;

/** How wide the foam is at the edge: the waves of small water are small. */
export const FOAM = { sea: 1, pond: 0.5, basin: 0.15 } as const;

/** Pixels per metre on the water. */
const PIXELS = 8;
/** One pixel is smaller than one of the screen from about this distance (m), and the texture gets blurred. */
const SHARP = 14;

const picture = new THREE.DataTexture(waterPixels(), WATER_TEXTURE, WATER_TEXTURE);
picture.wrapS = THREE.RepeatWrapping;
picture.wrapT = THREE.RepeatWrapping;
picture.magFilter = THREE.LinearFilter;
picture.minFilter = THREE.LinearMipmapLinearFilter;
picture.generateMipmaps = true;
picture.needsUpdate = true;

/** A point on the water, moved to the middle of its pixel. */
const pixelOf = (xz: V2): V2 => floor(xz.mul(PIXELS)).add(0.5).div(PIXELS);

/** The picture at a point moved by a drift (m/s): the pixels stay where they are and their contents move. */
const read = (pixel: V2, distance: F, drift: readonly [number, number] = [0, 0]): V4 =>
  texture(picture, pixel.add(vec2(time.mul(drift[0]), time.mul(drift[1]))).mul(PIXELS / WATER_TEXTURE)).level(
    // mip levels from the distance: the jumps between pixels would confuse the usual ones
    log2(max(distance.div(SHARP), 1)),
  );

const line = (border: F): F => smoothstep(0.02, 0.11, border).oneMinus();

/** What the water looks like from above, as a colour and how much of it covers what is below. */
function surface(pixel: V2, distance: F): V4 {
  const a = read(pixel, distance, [0.16, 0.09]);
  const b = read(pixel, distance, [-0.11, 0.13]);
  // two nets that drift apart: the light is brightest where they cross
  const net = line(a.r).mul(0.6).add(line(b.g).mul(0.4));
  const near = smoothstep(50, 130, distance).oneMinus();
  const steps = floor(net.mul(3.99)).div(3).mul(near);
  const blue = mix(WATER.middle, WATER.shallow, floor(a.b.add(b.b).mul(0.5).mul(3.99)).div(4));
  return vec4(mix(blue, WATER.foam, steps.mul(0.5)), steps.mul(0.3).add(0.24));
}

/** Threads of falling water: above 0 where there is some. */
export function streams(at: V3): F {
  const cell = floor(at.mul(14));
  const run = mx_noise_float(
    vec3(cell.x.mul(0.63), cell.y.mul(0.12).add(floor(time.mul(16)).mul(0.12)), cell.z.mul(0.63)),
  );
  return run.add(0.13);
}

/** Colour of water that falls: streaks that run down. */
export function fallingWater(at: V3): V3 {
  const cell = floor(at.mul(vec3(11)));
  const run = mx_noise_float(
    vec3(cell.x.mul(0.9), cell.y.mul(0.22).add(floor(time.mul(14)).mul(0.22)), cell.z.mul(0.9)),
  );
  return mix(WATER.shallow, WATER.foam, smoothstep(-0.15, 0.3, run).mul(3).floor().div(3));
}

/**
 * The colour of ground under water: its own at the edge, the blues of the map further down, the light that the
 * waves throw on it, and foam where the water ends. `depth` is that of the ground below the surface (m), negative on
 * land; `slope` its rise per metre; `foamWidth` one of FOAM.
 */
export function underWater(ground: V3, xz: V2, depth: F, slope: F, distance: F, foamWidth: F): V3 {
  const pixel = pixelOf(xz).toVar();
  const still = read(pixel, distance).toVar();
  // the light on the bottom is larger and softer than the net on the surface
  const light = line(read(pixel.mul(0.5), distance.mul(0.5), [0.05, -0.07]).r);
  const shallow = smoothstep(0.05, 0.4, depth).mul(smoothstep(0.8, 3.5, depth).oneMinus());
  const lit = ground.mul(vec3(0.58, 0.9, 0.94)).mul(light.mul(shallow).mul(0.45).add(1));
  const blue = mix(WATER.middle, WATER.deep, smoothstep(1, DEEP * 0.8, depth));
  const below = mix(lit, blue, smoothstep(0, 1.9, depth));
  const wet = ground.mul(mix(0.62, 1, smoothstep(0.05, 0.4, depth.negate())));
  // on a flat beach a few centimetres of depth are many metres of water
  const foam = shoreFoam(still, depth.div(slope.max(0.012)), foamWidth);
  return mix(select(depth.greaterThan(0), below, wet), WATER.foam, foam);
}

/** 1 at the water's edge, and in lines that roll in and die away; `out` is how far the water's edge is (m). */
function shoreFoam(still: V4, out: F, width: F): F {
  const at = out.div(width).add(still.b.sub(0.5).mul(0.9));
  // it runs up the shore unevenly, which hides the straight edges of the ground's triangles
  const wet = out.greaterThan(still.g.mul(-0.4).sub(0.05)).select(float(1), float(0));
  const edge = smoothstep(0.35, 0.5, at).oneMinus();
  const phase = fract(time.mul(0.14).add(still.b.mul(0.5)));
  const roll = phase.oneMinus().mul(6).add(0.4);
  const rolling = smoothstep(0.12, 0.3, abs(at.sub(roll)))
    .oneMinus()
    .mul(phase.mul(phase.oneMinus()).mul(3));
  return edge.max(rolling).mul(wet).mul(0.85);
}

/** The surface of all water: see-through from above, the sky at a flat angle, and the sun in single pixels. */
export function createWaterMaterial(): THREE.MeshBasicNodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial();
  material.transparent = true;
  material.depthWrite = false;
  const seen = Fn(() => {
    const away = cameraPosition.sub(positionWorld).toVar();
    const distance = away.length().toVar();
    const view = away.div(distance);
    const pixel = pixelOf(positionWorld.xz).toVar();
    const top = surface(pixel, distance).toVar();
    const flat = view.y.max(0).oneMinus().pow(5).mul(0.6);
    // the way the light goes on from a level surface; the pixels that catch the sun are tilted a little
    const on = vec3(view.x.negate(), view.y, view.z.negate());
    const sky = skyColour(on);
    const towards = max(on.dot(sunDirection), 0);
    const flicker = fract(read(pixel, float(0)).a.add(time.mul(0.35)));
    const glitter = smoothstep(0.86, 1, towards)
      .mul(flicker.greaterThan(0.985).select(float(1), float(0)))
      .mul(smoothstep(60, 180, distance).oneMinus())
      // close up a glint is a white square
      .mul(smoothstep(4, 14, distance));
    const colour = mix(mix(top.rgb, sky, flat), vec3(1), glitter);
    return vec4(colour, max(top.a, flat).max(glitter));
  })().toVar();
  material.colorNode = seen.rgb;
  material.opacityNode = seen.a;
  return material;
}

/** Ground that lies deeper than DEEP everywhere: what `underWater` gives there, without its textures. */
export function createSeabedMaterial(): THREE.Material {
  const material = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 1 });
  material.colorNode = vec4(WATER.deep, 1);
  // `createTerrainMaterial` levels its normals towards this depth too
  material.normalNode = transformNormalToView(vec3(0, 1, 0));
  return material;
}
