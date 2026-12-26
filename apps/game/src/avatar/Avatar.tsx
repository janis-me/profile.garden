import { useFrame } from '@react-three/fiber';
import { type RefObject, useEffect, useMemo, useRef } from 'react';
import { attribute, sRGBTransferEOTF, vec4 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { Board } from './Board.tsx';
import type { Figure } from './FigureStore.ts';
import { Gait, type Pose } from './gait.ts';
import { DECK_HEIGHT } from './size.ts';

/** Characters glow a little in their own colours, so a face turned away from the sun can still be read. */
const FILL = 0.1;

/** Drawn colours are sRGB; the vertices carry them as they are, so dark colours keep their steps. */
function createFigureMaterial(): THREE.MeshLambertNodeMaterial {
  const m = new THREE.MeshLambertNodeMaterial();
  const rgb = sRGBTransferEOTF(attribute('color', 'vec4').rgb) as THREE.Node<'vec3'>;
  m.colorNode = vec4(rgb, 1);
  m.emissiveNode = rgb.mul(FILL);
  return m;
}

/** A character standing at the origin of its parent and facing +z. `pose` is read every frame. */
export function Avatar({ figure, pose, visible = true }: { figure: Figure; pose: RefObject<Pose>; visible?: boolean }) {
  const mesh = useRef<THREE.Mesh>(null);
  const tilt = useRef<THREE.Group>(null);
  const board = useRef<THREE.Group>(null);
  const material = useMemo(createFigureMaterial, []);
  useEffect(() => () => material.dispose(), [material]);
  const gait = useMemo(() => new Gait(figure.layout), [figure]);

  useFrame((_, delta) => {
    const m = mesh.current;
    const t = tilt.current;
    const b = board.current;
    if (!(m && t && b)) {
      return;
    }
    gait.update(Math.min(delta, 0.1), pose.current);
    const step = figure.steps[gait.column];
    if (step) {
      m.geometry = step;
    }
    const width = figure.scale / Math.sqrt(gait.stretch);
    m.scale.set(width, figure.scale * gait.stretch, width);
    const { riding } = pose.current;
    m.position.y = gait.lift + (riding ? DECK_HEIGHT : 0);
    m.rotation.set(riding ? 0 : gait.lean, gait.side, 0);
    t.rotation.z = -gait.roll;
    b.visible = riding;
    b.position.y = gait.flip > 0 ? 0.06 : 0;
    b.rotation.set(-gait.nose, 0, gait.flip);
  });

  return (
    <group ref={tilt} visible={visible}>
      <mesh ref={mesh} geometry={figure.steps[figure.layout.idle]} material={material} castShadow receiveShadow />
      <Board ref={board} />
    </group>
  );
}
