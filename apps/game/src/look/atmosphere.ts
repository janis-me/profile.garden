// Sky, haze and fog, all from one set of parameters, so the fog at the horizon is the sky at the horizon and distant
// terrain fades into the sky without a visible line. Colours are given as sRGB hex and kept linear in uniforms.
import { WATER_LEVEL } from '@profile-garden/core';
import {
  abs,
  cameraPosition,
  dot,
  exp,
  Fn,
  float,
  fog,
  max,
  mix,
  normalize,
  normalWorldGeometry,
  positionWorld,
  pow,
  select,
  smoothstep,
  texture,
  time,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { reveal } from './reveal.ts';
import { cloudPixels } from './tileable.ts';

type V3 = THREE.Node<'vec3'>;

/** Direction towards the sun: afternoon, about 30 degrees high and from the side, so trees cast long shadows. */
export const SUN_DIRECTION = new THREE.Vector3(0.78, 0.5, 0.22).normalize();

/** The picture of the clouds covers this much of the layer they lie on (its height above the camera is 1). */
const CLOUD_TILE = 9;
const CLOUD_PIXELS = 512;
const cloudPicture = new THREE.DataTexture(
  cloudPixels(CLOUD_PIXELS, 10, 5),
  CLOUD_PIXELS,
  CLOUD_PIXELS,
  THREE.RedFormat,
);
cloudPicture.wrapS = THREE.RepeatWrapping;
cloudPicture.wrapT = THREE.RepeatWrapping;
cloudPicture.magFilter = THREE.LinearFilter;
cloudPicture.minFilter = THREE.LinearMipmapLinearFilter;
cloudPicture.generateMipmaps = true;
cloudPicture.needsUpdate = true;

const linear = (hex: string) => new THREE.Color(hex);

const atmosphere = {
  sunDirection: uniform(SUN_DIRECTION.clone()),
  zenith: uniform(linear('#3f78c4')),
  horizon: uniform(linear('#c4d8e8')),
  /** Warm scattering around the sun, in the sky and in the fog towards the sun. */
  sunHaze: uniform(linear('#f2d6ae')),
  sunColor: uniform(linear('#fff1d8')),
  cloudColor: uniform(linear('#ffffff')),
  cloudShade: uniform(linear('#9aa9bb')),
  cloudCover: uniform(0.42),
  /** Fog per metre of view distance through air at any height. */
  fogDensity: uniform(0.0005),
  /** Extra fog near the ground: density at the water level and how fast it thins with height (per metre). */
  mistDensity: uniform(0.004),
  mistFalloff: uniform(0.045),
};

/** Sun colour and direction for the light, matching the sky. */
export const SUN_LIGHT = { color: '#fff0d6', intensity: 3.1 };
export const AMBIENT_LIGHT = { sky: '#c3d6ec', ground: '#6a5a43', intensity: 1.15 };

/** The sky's colour at the horizon in direction `dir`, warmer towards the sun. Shared by the sky and the fog. */
const hazeAt = Fn(([dir]: [V3]) => {
  const flat = normalize(vec3(dir.x, 0, dir.z));
  const towards = max(dot(flat, normalize(vec3(atmosphere.sunDirection.x, 0, atmosphere.sunDirection.z))), 0);
  return mix(atmosphere.horizon, atmosphere.sunHaze, pow(towards, float(6)).mul(0.55));
});

export const sunDirection = atmosphere.sunDirection;

/** The sky without clouds and sun, for what mirrors it. */
export const skyColour = Fn(([dir]: [V3]) =>
  mix(hazeAt(dir), atmosphere.zenith, pow(smoothstep(0, 0.65, max(dir.y, 0)), float(0.6))),
);

/** The background: a gradient from haze to zenith, a sun disc with glow, and slow clouds. */
export const skyNode = Fn(() => {
  const dir = normalize(normalWorldGeometry);
  const up = max(dir.y, 0);
  const sunDot = max(dot(dir, atmosphere.sunDirection), 0);
  const base = skyColour(dir);
  const glow = atmosphere.sunHaze.mul(
    pow(sunDot, float(12))
      .mul(0.45)
      .add(pow(sunDot, float(180)).mul(0.6)),
  );
  // clouds on a flat layer: project the view ray onto a plane above the camera, fade them out at the horizon
  const plane = dir.xz.div(max(up, 0.06)).mul(0.9);
  const drift = plane.add(vec2(time.mul(0.004), 0)).div(CLOUD_TILE);
  // the second, slower copy keeps the pattern from repeating in view
  const n = texture(cloudPicture, drift)
    .r.mul(0.7)
    .add(texture(cloudPicture, drift.mul(0.37).add(0.31)).r.mul(0.3));
  const cover = smoothstep(atmosphere.cloudCover.oneMinus(), atmosphere.cloudCover.oneMinus().add(0.3), n);
  const lit = mix(atmosphere.cloudShade, atmosphere.cloudColor, smoothstep(0.35, 0.95, n).oneMinus().mul(0.6).add(0.4));
  const cloud = mix(lit, atmosphere.sunHaze, pow(sunDot, float(6)).mul(0.4));
  const clouds = cover.mul(smoothstep(0.02, 0.3, up)).mul(0.85);
  const sky = mix(base.add(glow), cloud, clouds);
  const disc = smoothstep(0.99955, 0.9998, sunDot).mul(clouds.oneMinus());
  return sky.add(atmosphere.sunColor.mul(disc).mul(24));
})();

/**
 * Fog for every lit material: haze through air plus mist that thickens towards the water level (analytic height fog),
 * and a ramp to the full sky colour where the sight ends, which hides where chunks end.
 */
export const fogNode = (() => {
  const factor = Fn(() => {
    const ray = positionWorld.sub(cameraPosition);
    const d = ray.length();
    const rd = ray.div(max(d, 1e-4));
    // integral of mistDensity * exp(-falloff * (y - water)) along the ray from the camera
    const k = atmosphere.mistFalloff.mul(rd.y).mul(d);
    const shape = select(abs(k).lessThan(1e-4), float(1), exp(k.negate()).oneMinus().div(k));
    const mist = atmosphere.mistDensity
      .mul(exp(atmosphere.mistFalloff.mul(cameraPosition.y.sub(WATER_LEVEL)).negate()))
      .mul(d)
      .mul(shape);
    const optical = atmosphere.fogDensity.mul(d).add(mist);
    const edge = smoothstep(reveal.sight.mul(0.62), reveal.sight.mul(0.98), d);
    return max(exp(optical.negate()).oneMinus(), edge);
  })();
  const color = hazeAt(normalize(positionWorld.sub(cameraPosition)));
  return fog(color, factor);
})();
