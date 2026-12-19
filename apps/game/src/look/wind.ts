// One wind for everything that sways (tree crowns, bushes, grass): a slow gust field drifting downwind plus a faster
// per-plant sway, so nearby plants move together but not in lockstep. Visual only, in the vertex shader.
import { cos, dot, Fn, mx_noise_float, normalize, sin, time, uniform, vec2, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';

type V3 = THREE.Node<'vec3'>;
type F = THREE.Node<'float'>;

const wind = {
  /** Horizontal direction the wind blows towards (x, z). */
  direction: uniform(new THREE.Vector2(0.8, 0.6).normalize()),
  /** Metres a fully swaying vertex moves in an average gust. */
  strength: uniform(0.35),
  /** Gust cells (m) and how fast they drift downwind (m/s). */
  gustScale: uniform(40),
  gustSpeed: uniform(6),
};

/** Offset of a vertex at world position `p` with sway weight `weight` (0 rigid, 1 a crown's top). */
export const windOffset = Fn(([p, weight]: [V3, F]) => {
  const dir = normalize(wind.direction);
  const drift = dir.mul(time.mul(wind.gustSpeed));
  const gust = mx_noise_float(vec3(p.xz.sub(drift).div(wind.gustScale), time.mul(0.05)))
    .mul(0.5)
    .add(0.5);
  // phase by position, so neighbouring plants sway a little apart
  const phase = dot(p.xz, vec2(0.37, 0.23));
  const sway = sin(time.mul(1.6).add(phase))
    .mul(0.35)
    .add(sin(time.mul(2.7).add(phase.mul(1.7))).mul(0.15));
  const flutter = cos(time.mul(4.3).add(phase.mul(2.3))).mul(0.08);
  const along = gust.mul(0.8).add(sway).mul(wind.strength).mul(weight);
  const across = flutter.mul(wind.strength).mul(weight);
  // bending down a little as the plant leans keeps its length roughly constant
  return vec3(
    dir.x.mul(along).sub(dir.y.mul(across)),
    along.mul(along).mul(-0.15),
    dir.y.mul(along).add(dir.x.mul(across)),
  );
});
