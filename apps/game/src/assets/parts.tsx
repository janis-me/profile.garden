// Building blocks of asset components. An asset is drawn in its own frame (see placement.ts in @profile-garden/assets):
// point assets stand on the origin and face +x; edge assets draw a `span` from x = 0 to 1 and optional `post`s, with
// y from 0 to 1 as the instance height. Only colours and shapes count: the baker turns the meshes into templates and
// ignores every other material property.
import type { ReactNode } from 'react';
import { LEAFY_KEY, SWAY_KEY } from './sway.ts';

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

/**
 * Meshes inside move in the wind (leaves, needles, grass, flowers). `amount` scales the motion (1: a leafy crown); a
 * vertex moves more the higher it sits in its part, so stems and bases stay put.
 */
export const Sway = ({ amount = 1, children }: PartProps & { amount?: number }) => (
  <group userData={{ [SWAY_KEY]: amount }}>{children}</group>
);

/** Meshes inside are drawn with leaves on their surface by the prop shader (hedges). */
export const Leafy = ({ children }: PartProps) => <group userData={{ [LEAFY_KEY]: true }}>{children}</group>;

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

/** A frustum (top radius 0: a cone) standing on y0. */
export function Frustum({
  y0,
  y1,
  r0,
  r1,
  sides,
  color,
  x = 0,
  z = 0,
}: {
  y0: number;
  y1: number;
  r0: number;
  r1: number;
  sides: number;
  color: string;
  x?: number;
  z?: number;
}) {
  return (
    <mesh position={[x, (y0 + y1) / 2, z]}>
      <cylinderGeometry args={[r1, r0, y1 - y0, sides]} />
      <Paint color={color} />
    </mesh>
  );
}

/** A low-poly ellipsoid: crowns, bushes, rocks. */
export function Blob({ at, radii, color }: { at: Vec; radii: Vec; color: string }) {
  return (
    <mesh position={at} scale={radii}>
      <icosahedronGeometry args={[1, 0]} />
      <Paint color={color} />
    </mesh>
  );
}

/** A flat disc facing up. */
export function Disc({ y, radius, sides, color }: { y: number; radius: number; sides: number; color: string }) {
  return (
    <mesh position={[0, y, 0]} rotation-x={-Math.PI / 2}>
      <circleGeometry args={[radius, sides]} />
      <Paint color={color} />
    </mesh>
  );
}
