// Blades of grass that fly up where the player's character lands at the start (arrival.ts), in one draw call.
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { arrivedAt, intro } from '../app/intro.ts';
import type { PlayerState } from '../player/state.ts';
import { blade, FALL } from './arrival.ts';
import { type GroundSource, terrainHeight } from './ground.ts';

const COLOURS = ['#79a848', '#94a24a', '#5f9a44', '#aede7c'];
const COUNT = 20;
const SIZE = { width: 0.09, thick: 0.02, length: 0.24 };

const matrix = new THREE.Matrix4();
const turn = new THREE.Euler();

export function Blades({ player, ground }: { player: PlayerState; ground: GroundSource }) {
  const mesh = useMemo(() => {
    const m = new THREE.InstancedMesh(
      new THREE.BoxGeometry(SIZE.width, SIZE.thick, SIZE.length),
      new THREE.MeshBasicNodeMaterial(),
      COUNT,
    );
    m.frustumCulled = false;
    for (let i = 0; i < COUNT; i++) {
      m.setColorAt(i, new THREE.Color(COLOURS[i % COLOURS.length]));
      m.setMatrixAt(i, matrix.makeScale(0, 0, 0));
    }
    return m;
  }, []);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    },
    [mesh],
  );
  const since = useRef(0);
  useFrame((_, delta) => {
    const landed = since.current > FALL;
    since.current = Math.max(arrivedAt(intro.t), landed ? since.current + delta : 0);
    if (since.current <= FALL) {
      return;
    }
    if (!landed) {
      mesh.position.set(player.x, terrainHeight(ground, player) ?? player.y, player.z);
    }
    for (let i = 0; i < COUNT; i++) {
      const b = blade(i, COUNT, since.current);
      matrix
        .makeRotationFromEuler(turn.set(b.turn, b.turn * 0.7, 0))
        .scale(size.setScalar(b.size))
        .setPosition(b.x, b.y, b.z);
      mesh.setMatrixAt(i, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={mesh} />;
}
const size = new THREE.Vector3();
