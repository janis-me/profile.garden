// The ramps of a skate park: wooden sides under a smooth deck, with a metal edge where a board leaves it. The shapes
// are those of the physics (packages/assets ramps.ts).
import { RAMP_FOOT, RAMP_PROFILES, RAMP_WIDTH } from '@profile-garden/assets';
import { useMemo } from 'react';
import * as THREE from 'three/webgpu';
import { type AssetProps, Block, Body, Paint, Surface } from './parts.tsx';

const DECK = '#c98f56';
const FRAME = '#8c623c';
const EDGE = '#e8604c';
const CONCRETE = '#a9aaa8';
const HALF = RAMP_WIDTH / 2;
/** The frame stands back under the deck by this much (m). */
const SET_BACK = 0.03;
const DECK_THICK = 0.07;

/** A profile as a solid across `half` meters to both sides, its top lowered by `drop`. */
function useSolid(profile: readonly (readonly [number, number])[], half: number, drop: number): THREE.BufferGeometry {
  return useMemo(() => {
    const first = profile[0]?.[0] ?? 0;
    const last = profile.at(-1)?.[0] ?? 0;
    const shape = new THREE.Shape();
    shape.moveTo(first, -RAMP_FOOT);
    for (const [x, y] of profile) {
      shape.lineTo(x, y - drop);
    }
    shape.lineTo(last, -RAMP_FOOT);
    return new THREE.ExtrudeGeometry(shape, { depth: half * 2, bevelEnabled: false }).translate(0, 0, -half);
  }, [profile, half, drop]);
}

export function Ramp({ detail, variant }: AssetProps) {
  const profile = RAMP_PROFILES[variant] ?? [];
  // a ledge is flat: a block of concrete
  const ledge = profile[0]?.[1] !== 0;
  const frame = useSolid(profile, ledge ? HALF / 4 : HALF - SET_BACK, ledge ? 0 : DECK_THICK);
  const lips = profile.filter(([, up], i) => up > 0.9 && up !== profile[i - 1]?.[1]);
  const planks = profile.slice(1).map((to, i) => ({ from: profile[i] ?? to, to }));
  return (
    <Body>
      <Surface of={ledge ? 'STONE' : 'WOOD'}>
        <mesh geometry={frame}>
          <Paint color={ledge ? CONCRETE : FRAME} />
        </mesh>
        {ledge ? null : planks.map(p => <Plank key={p.to[0]} {...p} />)}
      </Surface>
      {detail < 2
        ? lips.map(([x, up]) => (
            <Block key={x} from={[x - 0.05, up - 0.06, -HALF]} to={[x + 0.05, up + 0.02, HALF]} color={EDGE} />
          ))
        : null}
    </Body>
  );
}

type Corner = readonly [along: number, up: number];

/** A piece of the deck between two points of the profile. */
function Plank({ from, to }: { from: Corner; to: Corner }) {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dy);
  return (
    <group position={[from[0], from[1], 0]} rotation-z={Math.atan2(dy, dx)}>
      <Block from={[0, -DECK_THICK, -HALF]} to={[length, 0, HALF]} color={DECK} />
    </group>
  );
}
