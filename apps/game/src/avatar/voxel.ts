// Turns the four drawn views of a character into a solid figure of small cubes, so a flat sprite can stand in the 3D
// world: it is lit from the sun's side, casts a real shadow and can be seen from any angle.
// solid.ts decides which cubes there are, paint.ts prepares the colours, and this file makes the mesh.
import { paint, withoutEye } from './paint.ts';
import { takeOff } from './props.ts';
import { column, drawnAt, opaque } from './rows.ts';
import type { Views } from './sheet.ts';
import { Figure, type VoxelOptions } from './solid.ts';

export interface VoxelMesh {
  position: Float32Array;
  normal: Int8Array;
  color: Uint8Array;
  index: Uint32Array;
}

/** How much of a face's normal follows the rounded body instead of the cube face, so the figure shades as one. */
const SOFT_NORMAL = 0.8;

/** Faces of a cube: outward direction and the four corners, counter-clockwise from outside. */
const FACES = [
  {
    n: [1, 0, 0],
    c: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
  },
  {
    n: [-1, 0, 0],
    c: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
  },
  {
    n: [0, 1, 0],
    c: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
  },
  {
    n: [0, -1, 0],
    c: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
  },
  {
    n: [0, 0, 1],
    c: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
  },
  {
    n: [0, 0, -1],
    c: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
  },
] as const;

/** Lowest drawn row of a frame's front view, or -1 for an empty frame. */
export function footRow(v: Views): number {
  for (let y = v.front.height - 1; y >= 0; y--) {
    for (let x = 0; x < v.front.width; x++) {
      if (opaque(v.front, x, y)) {
        return y;
      }
    }
  }
  return -1;
}

type Vec3 = readonly [number, number, number];

/** The solid figure of one step. `foot` is the pixel row that stands on the ground (y = 0 is below it). */
export function voxelize(v: Views, foot: number, options: VoxelOptions = { stride: 0 }): VoxelMesh {
  const { body, props } = takeOff(v, options.props ?? []);
  const fig = new Figure(body, options, props);
  const paints = {
    front: paint(body.front),
    back: paint(body.back),
    left: withoutEye(body.left, paint(body.left), false),
    right: withoutEye(body.right, paint(body.right), true),
  };
  const out = { position: [] as number[], normal: [] as number[], color: [] as number[], index: [] as number[] };
  const { w, h, d } = fig;

  const colourAt = (x: number, y: number, z: number, soft: Vec3): readonly [Uint8ClampedArray, number] => {
    const front = [paints.front, (y * w + x) * 4] as const;
    const back = [paints.back, (y * w + (w - 1 - x)) * 4] as const;
    const left = [paints.left, (y * d + (d - 1 - z)) * 4] as const;
    const right = [paints.right, (y * d + z) * 4] as const;
    const facing = soft[2] >= 0 ? [front, back] : [back, front];
    const sides = soft[0] >= 0 ? [left, right] : [right, left];
    const order = fig.paintedBySide(x, y, z) ? [...sides, ...facing] : [...facing, ...sides];
    // the views of some sheets are not equally high: a row that one leaves empty is painted by the next
    return order.find(([data, i]) => data[i + 3] === 255) ?? front;
  };
  /** The faces of the cube at (x, y, z) that nothing covers. */
  const cube = (x: number, y: number, z: number) => {
    const k = fig.propAt(x, y, z);
    const prop = props[k];
    // small hard things keep their flat faces, and show on each the view that looks at it
    const hard = prop?.kind === 'hand';
    const soft = softNormal(fig, x, y, z);
    const [bodyFrom, bodyAt] = colourAt(x, y, z, soft);
    for (const { n, c } of FACES) {
      // y grows downwards in the drawing and upwards in the figure
      if (fig.has(x + n[0], y - n[1], z + n[2])) {
        continue;
      }
      const base = out.position.length / 3;
      const m = hard ? n : blend(n, soft);
      const [from, at] = prop ? propColour(prop.views, hard ? n : soft, x, y, z - fig.movedBy(k)) : [bodyFrom, bodyAt];
      for (const [cx, cy, cz] of c) {
        out.position.push(x + cx - w / 2, foot - y + cy, z + cz - d / 2);
        out.normal.push(m[0] * 127, m[1] * 127, m[2] * 127, 0);
        out.color.push(from[at] ?? 0, from[at + 1] ?? 0, from[at + 2] ?? 0, 255);
      }
      out.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };

  for (let y = 0; y < h; y++) {
    for (let z = 0; z < d; z++) {
      for (let x = 0; x < w; x++) {
        if (fig.has(x, y, z) && FACES.some(({ n }) => !fig.has(x + n[0], y + n[1], z + n[2]))) {
          cube(x, y, z);
        }
      }
    }
  }
  return {
    position: new Float32Array(out.position),
    normal: new Int8Array(out.normal),
    color: new Uint8Array(out.color),
    index: new Uint32Array(out.index),
  };
}

/** The colour of a prop's cube, from the view that a direction looks at, or the next one that shows the cube. */
function propColour(v: Views, to: Vec3, x: number, y: number, z: number): readonly [Uint8ClampedArray, number] {
  const front = { l: { f: v.front, flip: false }, i: x };
  const back = { l: { f: v.back, flip: true }, i: x };
  const right = { l: { f: v.right, flip: false }, i: z };
  const left = { l: { f: v.left, flip: true }, i: z };
  const facing = to[2] >= 0 ? [front, back] : [back, front];
  const sides = to[0] >= 0 ? [left, right] : [right, left];
  const order = Math.abs(to[0]) > Math.abs(to[2]) ? [...sides, ...facing] : [...facing, ...sides];
  const best = order.find(({ l, i }) => drawnAt(l, i, y)) ?? front;
  return [best.l.f.data, (y * best.l.f.width + column(best.l, best.i)) * 4];
}

/** The normal of a cube face, bent towards the rounded body's. */
function blend(face: Vec3, soft: Vec3): Vec3 {
  const x = face[0] * (1 - SOFT_NORMAL) + soft[0] * SOFT_NORMAL;
  const y = face[1] * (1 - SOFT_NORMAL) + soft[1] * SOFT_NORMAL;
  const z = face[2] * (1 - SOFT_NORMAL) + soft[2] * SOFT_NORMAL;
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

/** Away from where the figure is solid around a cube: the direction its rounded surface faces. */
function softNormal(fig: Figure, x: number, y: number, z: number): Vec3 {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  const R = 2;
  for (let dy = -R; dy <= R; dy++) {
    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        if (fig.has(x + dx, y + dy, z + dz)) {
          nx -= dx;
          ny += dy;
          nz -= dz;
        }
      }
    }
  }
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}
