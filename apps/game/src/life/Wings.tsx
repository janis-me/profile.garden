// Butterflies over the meadows and birds in the sky around the player. Only decoration, so every player has their own.
import { WATER_LEVEL } from '@profile-garden/core';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as THREE from 'three/webgpu';
import { type GroundSource, terrainHeight } from '../avatar/ground.ts';
import type { PlayerState } from '../player/state.ts';

/** One animal: where it is, where it looks (rad), how far its wings are up (rad) and its size (m). */
interface Flier {
  x: number;
  y: number;
  z: number;
  yaw: number;
  wings: number;
  size: number;
}

/** Boxes of a wing seen from above, from the body outwards: [from x, to x, from z, to z], forward is +z. */
type Wing = readonly (readonly [number, number, number, number])[];

const BUTTERFLY_WING: Wing = [
  [0, 0.75, 0.02, 0.62],
  [0.75, 1, 0.22, 0.75],
  [0, 0.62, -0.5, 0.02],
];
const BIRD_WING: Wing = [
  [0, 0.45, -0.2, 0.22],
  [0.45, 0.8, -0.18, 0.14],
  [0.8, 1, -0.2, 0.02],
];
const THICK = 0.05;

const wingGeometry = (wing: Wing): THREE.BufferGeometry =>
  mergeGeometries(
    wing.map(([x0, x1, z0, z1]) =>
      new THREE.BoxGeometry(x1 - x0, THICK, z1 - z0).translate((x0 + x1) / 2, 0, (z0 + z1) / 2),
    ),
  );

/** Animals of one kind in two draw calls: their wings and their bodies. */
class Flock {
  public readonly group = new THREE.Group();
  private readonly wings: THREE.InstancedMesh;
  private readonly bodies: THREE.InstancedMesh;
  private readonly length: number;
  private readonly m = new THREE.Matrix4();
  private readonly part = new THREE.Matrix4();
  private readonly turn = new THREE.Euler();

  /** `length`: that of the body as a share of the wing span. */
  public constructor(wing: Wing, colours: readonly string[], dark: string, length: number) {
    this.length = length;
    // not lit: they are thin, and light shines through a wing
    this.wings = new THREE.InstancedMesh(wingGeometry(wing), new THREE.MeshBasicNodeMaterial(), colours.length * 2);
    this.bodies = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicNodeMaterial({ color: dark }),
      colours.length,
    );
    colours.forEach((c, i) => {
      this.wings.setColorAt(i * 2, new THREE.Color(c));
      this.wings.setColorAt(i * 2 + 1, new THREE.Color(c));
    });
    for (const mesh of [this.wings, this.bodies]) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
    }
  }

  /** Places every animal; null hides one. */
  public update(at: (i: number) => Flier | null): void {
    for (let i = 0; i < this.bodies.count; i++) {
      this.place(i, at(i));
    }
    this.wings.instanceMatrix.needsUpdate = true;
    this.bodies.instanceMatrix.needsUpdate = true;
  }

  private place(i: number, f: Flier | null): void {
    const { m, part, turn } = this;
    const reach = (f?.size ?? 0) / 2;
    m.makeRotationFromEuler(turn.set(0, f?.yaw ?? 0, 0)).setPosition(f?.x ?? 0, f?.y ?? 0, f?.z ?? 0);
    for (const side of [1, -1]) {
      part.makeRotationZ(side * (f?.wings ?? 0)).scale(scale.set(side * reach, reach, reach));
      this.wings.setMatrixAt(i * 2 + (side > 0 ? 0 : 1), part.premultiply(m));
    }
    part.makeScale(reach * 0.14, reach * 0.14, reach * 2 * this.length).premultiply(m);
    this.bodies.setMatrixAt(i, part);
  }

  public dispose(): void {
    for (const mesh of [this.wings, this.bodies]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }
}
const scale = new THREE.Vector3();

const BUTTERFLIES = [
  '#f7d34a',
  '#f4f1e8',
  '#f08a3c',
  '#7fb8f0',
  '#f4f1e8',
  '#e87fa8',
  '#f7d34a',
  '#b48ae8',
  '#f08a3c',
  '#f4f1e8',
  '#7fb8f0',
  '#f7d34a',
  '#e87fa8',
  '#f4f1e8',
];
/** They live within this distance of the player (m), and this high above the ground. */
const MEADOW = 16;
const LOW = 0.5;
const HIGH = 1.7;

const BIRDS = Array.from({ length: 7 }, () => '#46505e');
/** The flock circles this high above the player's ground, in rounds of this radius (m). */
const SKY = 34;
const ROUND = 55;
const BIRD_SPEED = 0.13;

const frac = (v: number): number => v - Math.floor(v);
/** The copy of a place, repeated every 2 x MEADOW metres, that is nearest the player. */
const near = (home: number, player: number): number => {
  const size = 2 * MEADOW;
  return home + Math.round((player - home) / size) * size;
};

function butterfly(i: number, t: number, player: PlayerState, ground: GroundSource): Flier | null {
  const phase = i * 2.4;
  const home = {
    x: near(frac(i * 0.618) * 2 * MEADOW, player.x),
    z: near(frac(i * 0.382 + 0.2) * 2 * MEADOW, player.z),
  };
  const path = (s: number) => ({
    x: home.x + Math.sin(s * 0.31 + phase) * 3.4 + Math.sin(s * 0.93 + phase * 2) * 0.9,
    z: home.z + Math.cos(s * 0.27 + phase * 1.3) * 3.4 + Math.sin(s * 1.13 + phase) * 0.9,
  });
  const at = path(t);
  const next = path(t + 0.1);
  const y = terrainHeight(ground, at);
  if (y === null || y < WATER_LEVEL + 0.3) {
    return null;
  }
  // they shrink away at the edge, where they jump to the other side
  const edge = Math.max(Math.abs(home.x - player.x), Math.abs(home.z - player.z)) / MEADOW;
  const height = LOW + (HIGH - LOW) * (0.5 + 0.5 * Math.sin(t * 0.7 + phase)) + Math.sin(t * 5 + phase) * 0.06;
  return {
    ...at,
    y: y + height,
    yaw: Math.atan2(next.x - at.x, next.z - at.z),
    wings: 0.35 + Math.sin(t * 17 + phase) * 0.95,
    size: 0.26 * Math.min(1, (1 - edge) * 6),
  };
}

function bird(i: number, t: number, middle: { x: number; y: number; z: number }): Flier {
  const a = t * BIRD_SPEED - i * 0.055;
  const r = ROUND + Math.sin(i * 1.9 + t * 0.2) * 5 + (i % 2) * 6;
  const beat = Math.sin(t * 0.5 + i) > -0.2 ? Math.sin(t * 9 + i * 1.3) * 0.55 : 0.12;
  return {
    x: middle.x + Math.cos(a) * r,
    y: middle.y + SKY + Math.sin(a * 2 + i) * 4,
    z: middle.z + Math.sin(a) * r,
    yaw: -a,
    wings: beat,
    size: 1.5,
  };
}

export function Wings({ player, ground }: { player: PlayerState; ground: GroundSource }) {
  const flocks = useMemo(
    () => ({
      low: new Flock(BUTTERFLY_WING, BUTTERFLIES, '#5a4038', 0.5),
      high: new Flock(BIRD_WING, BIRDS, '#2f3742', 0.4),
    }),
    [],
  );
  useEffect(
    () => () => {
      flocks.low.dispose();
      flocks.high.dispose();
    },
    [flocks],
  );
  // the flock follows the player slowly instead of being tied to them
  const middle = useMemo(() => ({ x: player.x, y: player.y, z: player.z }), [player]);
  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime;
    const far = Math.hypot(player.x - middle.x, player.z - middle.z) > 400;
    const k = far ? 1 : 1 - Math.exp(-delta * 0.15);
    middle.x += (player.x - middle.x) * k;
    middle.y += (player.y - middle.y) * k;
    middle.z += (player.z - middle.z) * k;
    flocks.low.update(i => butterfly(i, t, player, ground));
    flocks.high.update(i => bird(i, t, middle));
  });
  return (
    <>
      <primitive object={flocks.low.group} />
      <primitive object={flocks.high.group} />
    </>
  );
}
