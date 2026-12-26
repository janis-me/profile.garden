// What the player stands on and bumps into: the terrain and the props of the 3 x 3 render chunks around them, and walls
// where the world ends.
import { SOLID_STRIDE } from '@profile-garden/assets';
import { RENDER_CHUNK } from '@profile-garden/core';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, type RapierRigidBody, RigidBody, useRapier } from '@react-three/rapier';
import type { ChunkManager } from '../world/ChunkManager.ts';
import { type Area, footing } from './shore.ts';
import { solidShape } from './solidShape.ts';
import type { PlayerState } from './state.ts';
import { useBodies } from './useBodies.ts';

type Rapier = ReturnType<typeof useRapier>;

interface ActiveCollider {
  body: RapierRigidBody;
  heights: Float32Array;
}

/** Keeps one fixed body per render chunk around the player: terrain heightfield and prop shapes. */
export function ChunkColliders({
  manager,
  player,
  onReady,
}: {
  manager: ChunkManager;
  player: PlayerState;
  onReady: () => void;
}) {
  const rapier = useRapier();
  const bodies = useBodies<string, ActiveCollider>();

  useFrame(() => {
    const active = bodies.current;
    if (!active) {
      return;
    }
    const cx = Math.floor(player.x / RENDER_CHUNK);
    const cz = Math.floor(player.z / RENDER_CHUNK);
    const keep = new Set<string>();
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const k = `${cx + dx},${cz + dz}`;
        keep.add(k);
        const heights = manager.heightfield(cx + dx, cz + dz);
        const current = active.get(k);
        if (heights && current?.heights !== heights) {
          if (current) {
            rapier.world.removeRigidBody(current.body);
          }
          active.set(k, chunkBody(rapier, heights, manager.solids(cx + dx, cz + dz), cx + dx, cz + dz));
        }
      }
    }
    for (const [k, c] of active) {
      if (!keep.has(k)) {
        rapier.world.removeRigidBody(c.body);
        active.delete(k);
      }
    }
    if ([...keep].every(k => active.has(k))) {
      onReady();
    }
  });
  return null;
}

/** One fixed body for a render chunk: its terrain heightfield and the physics shapes of its props. */
function chunkBody(
  { world, rapier }: Rapier,
  heights: Float32Array,
  solids: Float32Array | null,
  cx: number,
  cz: number,
): ActiveCollider {
  const ox = (cx + 0.5) * RENDER_CHUNK;
  const oz = (cz + 0.5) * RENDER_CHUNK;
  const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(ox, 0, oz));
  const segs = Math.sqrt(heights.length) - 1;
  const scale = { x: RENDER_CHUNK, y: 1, z: RENDER_CHUNK };
  const flags = rapier.HeightFieldFlags.FIX_INTERNAL_EDGES;
  const ground = heights.map(footing);
  world.createCollider(rapier.ColliderDesc.heightfield(segs, segs, ground, scale, flags), body);
  const s = solids ?? new Float32Array(0);
  for (let i = 0; i < s.length; i += SOLID_STRIDE) {
    const [, x = 0, y = 0, z = 0, , , , yaw = 0] = s.subarray(i, i + SOLID_STRIDE);
    const desc = solidShape(rapier, s.subarray(i, i + SOLID_STRIDE));
    desc?.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }).setTranslation(x - ox, y, z - oz);
    if (desc) {
      world.createCollider(desc, body);
    }
  }
  return { body, heights };
}

/** Half the height of the walls around the world, and half their thickness (m). */
const WALL = [500, 5] as const;

/** Invisible walls out at sea, where the world ends. */
export function SeaWalls({ area }: { area: Area }) {
  const x = (area.minX + area.maxX) / 2;
  const z = (area.minZ + area.maxZ) / 2;
  const halfX = (area.maxX - area.minX) / 2;
  const halfZ = (area.maxZ - area.minZ) / 2;
  const [high, thick] = WALL;
  return (
    <RigidBody type="fixed" colliders={false}>
      <CuboidCollider args={[halfX, high, thick]} position={[x, 0, area.minZ - thick]} />
      <CuboidCollider args={[halfX, high, thick]} position={[x, 0, area.maxZ + thick]} />
      <CuboidCollider args={[thick, high, halfZ]} position={[area.minX - thick, 0, z]} />
      <CuboidCollider args={[thick, high, halfZ]} position={[area.maxX + thick, 0, z]} />
    </RigidBody>
  );
}
