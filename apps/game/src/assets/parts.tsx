// Building blocks of asset components. An asset is drawn in its own frame (see placement.ts in @profile-garden/assets):
// point assets stand on the origin and face +x; edge assets draw a `span` from x = 0 to 1 and optional `post`s, with
// y from 0 to 1 as the instance height. Only colours and shapes count: the baker turns the meshes into templates and
// ignores every other material property.
import { SURFACE } from '@profile-garden/assets';
import { type ReactNode, useMemo } from 'react';
import * as THREE from 'three/webgpu';
import { LEVEL_KEY, SURFACE_KEY, SWAY_KEY } from './sway.ts';

export interface AssetProps {
  /** 0 near, 1 mid, 2 far. */
  detail: 0 | 1 | 2;
  /** Template variant, below the asset's variant count in PLACEMENTS. */
  variant: number;
}

type PartProps = { children: ReactNode };

/** The whole asset of a point kind. */
export const Body = ({ children }: PartProps) => <group name="body">{children}</group>;
/** The stretched part of an edge kind. */
export const Span = ({ children }: PartProps) => <group name="span">{children}</group>;
/** The part of an edge kind repeated along it. */
export const Post = ({ children }: PartProps) => <group name="post">{children}</group>;

/** The surface of the water in or around a `Body`: only its shape counts, all water of the world looks the same. */
export const Water = ({ children }: PartProps) => <group name="water">{children}</group>;

/**
 * Meshes inside move in the wind (leaves, needles, grass, flowers). `amount` scales the motion (1: a leafy crown); a
 * vertex moves more the higher it sits in its part, so stems and bases stay put.
 */
export const Sway = ({ amount = 1, children }: PartProps & { amount?: number }) => (
  <group userData={{ [SWAY_KEY]: amount }}>{children}</group>
);

/** What the meshes inside are made of; the prop shader draws the grain. */
export const Surface = ({ of, children }: PartProps & { of: keyof typeof SURFACE }) => (
  <group userData={{ [SURFACE_KEY]: SURFACE[of] }}>{children}</group>
);

/** The meshes inside are the stone of a basin, under water that stands at the height `level`. */
export const Basin = ({ level, children }: PartProps & { level: number }) => (
  <group userData={{ [LEVEL_KEY]: level }}>
    <Surface of="BASIN">{children}</Surface>
  </group>
);

export const Paint = ({ color }: { color: string }) => <meshBasicMaterial color={color} />;

type Vec = [number, number, number];

/** A box given by its two corners. */
export function Block({ from, to, color }: { from: Vec; to: Vec; color: string }) {
  const size: Vec = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const centre: Vec = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
  return (
    <mesh position={centre}>
      <boxGeometry args={size} />
      <Paint color={color} />
    </mesh>
  );
}

/** A frustum (top radius 0: a cone) standing on y0; `open` leaves out its two ends. */
export function Frustum({
  y0,
  y1,
  r0,
  r1,
  sides,
  color,
  x = 0,
  z = 0,
  open = false,
}: {
  y0: number;
  y1: number;
  r0: number;
  r1: number;
  sides: number;
  color: string;
  x?: number;
  z?: number;
  open?: boolean;
}) {
  return (
    <mesh position={[x, (y0 + y1) / 2, z]}>
      <cylinderGeometry args={[r1, r0, y1 - y0, sides, 1, open]} />
      <Paint color={color} />
    </mesh>
  );
}

interface BlobProps {
  at: Vec;
  radii: Vec;
  color: string;
  /** Four times the faces, with their corners pushed in and out by this share. */
  rough?: number;
  /** Lit as a round body, not face by face (leaves). */
  round?: boolean;
}

/** A low-poly ellipsoid: crowns, bushes, rocks. */
export function Blob({ at, radii, color, rough = 0, round = false }: BlobProps) {
  const [x, y, z] = at;
  const shape = useMemo(() => {
    const g = new THREE.IcosahedronGeometry(1, rough > 0 ? 1 : 0);
    const p = g.getAttribute('position');
    const v = new THREE.Vector3();
    for (let i = 0; rough > 0 && i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      // the same corner is stored once per face: the bump depends on the place only, so no crack opens
      const bump = Math.sin(v.x * 5.1 + x * 3 + z) + Math.sin(v.y * 4.3 + y * 2) + Math.sin(v.z * 5.7 + z * 3 + x);
      v.multiplyScalar(1 + (bump / 3) * rough);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    if (round) {
      // on a sphere the normal is the point itself
      g.setAttribute('normal', p.clone());
    } else {
      g.computeVertexNormals();
    }
    return g;
  }, [rough, round, x, y, z]);
  return (
    <mesh position={at} scale={radii} geometry={shape}>
      <Paint color={color} />
    </mesh>
  );
}

/**
 * A shape turned on a lathe, for vessels: `profile` lists radius and height from the outer foot up over the rim and down
 * to the middle of the inside.
 */
export function Turned({
  profile,
  sides,
  color,
}: {
  profile: readonly (readonly [radius: number, y: number])[];
  sides: number;
  color: string;
}) {
  const shape = useMemo(() => {
    const smooth = new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(r, y)),
      sides,
    );
    // every face gets its own normal: the depth of a basin and its foam depend on how steep it is
    const g = smooth.toNonIndexed();
    g.computeVertexNormals();
    smooth.dispose();
    return g;
  }, [profile, sides]);
  return (
    <mesh geometry={shape}>
      <Paint color={color} />
    </mesh>
  );
}

/** A flat disc facing up. */
export function Disc({
  y,
  radius,
  sides,
  color = '#ffffff',
}: {
  y: number;
  radius: number;
  sides: number;
  color?: string;
}) {
  return (
    <mesh position={[0, y, 0]} rotation-x={-Math.PI / 2}>
      <circleGeometry args={[radius, sides]} />
      <Paint color={color} />
    </mesh>
  );
}
