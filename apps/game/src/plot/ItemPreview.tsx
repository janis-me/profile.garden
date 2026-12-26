// A small canvas of its own that shows one decoration turning slowly, plus a one-off bake of a still picture of every
// decoration for the palette tiles. One extra renderer for the whole palette, not one per tile.
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { DECORATIONS, type Decoration } from './catalog.ts';
import { createItemMaterials, type ItemGeometries } from './itemMesh.ts';

/** Pictures of the decorations by id, as data URLs. */
export type Thumbnails = ReadonlyMap<string, string>;

const FOV = 30;
/** Turning speed while shown (rad/s). */
const SPIN = 0.9;
/** The angle a still picture is taken from: three quarters, from the front-right. */
const STILL_YAW = -0.6;

/** Puts the camera so the whole geometry fits, looking at it from above at a slant. */
function frame(camera: THREE.PerspectiveCamera, g: THREE.BufferGeometry): void {
  const s = g.boundingSphere ?? new THREE.Sphere(new THREE.Vector3(), 1);
  const d = (s.radius / Math.sin(((FOV / 2) * Math.PI) / 180)) * 1.05;
  const c = s.center;
  camera.position.set(c.x + d * 0.75, c.y + d * 0.45, c.z + d * 0.5);
  camera.lookAt(c);
  camera.near = d / 20;
  camera.far = d * 4;
  camera.updateProjectionMatrix();
}

function Scene({
  geoms,
  shown,
  spinning,
  onThumbnails,
}: {
  geoms: ItemGeometries;
  shown: Decoration | null;
  spinning: boolean;
  onThumbnails?: ((t: Thumbnails) => void) | undefined;
}) {
  const { gl, scene, camera } = useThree();
  const mesh = useRef<THREE.Mesh>(null);
  const materials = useMemo(() => createItemMaterials(), []);
  useEffect(
    () => () => {
      for (const m of materials) {
        m.dispose();
      }
    },
    [materials],
  );

  // still pictures, rendered one after another before the first regular frame
  useEffect(() => {
    const m = mesh.current;
    if (!(m && onThumbnails)) {
      return;
    }
    const renderer = gl as unknown as THREE.WebGPURenderer;
    const cam = camera as THREE.PerspectiveCamera;
    const out = new Map<string, string>();
    m.rotation.y = STILL_YAW;
    for (const d of DECORATIONS) {
      const g = geoms.mesh(d, d.variant);
      m.geometry = g;
      frame(cam, g);
      renderer.render(scene, cam);
      out.set(d.id, renderer.domElement.toDataURL('image/png'));
    }
    onThumbnails(out);
  }, [gl, scene, camera, geoms, onThumbnails]);

  useEffect(() => {
    const m = mesh.current;
    if (!m) {
      return;
    }
    m.visible = shown !== null;
    if (shown) {
      m.geometry = geoms.mesh(shown, shown.variant);
      m.rotation.y = STILL_YAW;
      frame(camera as THREE.PerspectiveCamera, m.geometry);
    }
  }, [shown, geoms, camera]);

  useFrame((_, dt) => {
    if (spinning && mesh.current) {
      mesh.current.rotation.y += dt * SPIN;
    }
  });

  return (
    <>
      <hemisphereLight args={['#e8f2ff', '#5a6b4a', 1.6]} />
      <directionalLight position={[3, 5, 2]} intensity={2.2} />
      <mesh ref={mesh} material={materials} />
    </>
  );
}

/**
 * The preview canvas. `shown` turns while `spinning`; `onThumbnails`, if given, receives the still pictures once the
 * canvas is ready.
 */
export function ItemPreview({
  geoms,
  shown,
  spinning,
  forceWebGL,
  onThumbnails,
}: {
  geoms: ItemGeometries;
  shown: Decoration | null;
  spinning: boolean;
  forceWebGL: boolean;
  onThumbnails?: ((t: Thumbnails) => void) | undefined;
}) {
  const createRenderer = useCallback(
    async (props: object) => {
      const renderer = new THREE.WebGPURenderer({
        ...(props as ConstructorParameters<typeof THREE.WebGPURenderer>[0]),
        antialias: true,
        alpha: true,
        forceWebGL,
      });
      await renderer.init();
      return renderer;
    },
    [forceWebGL],
  );
  return (
    <Canvas className="preview" camera={{ fov: FOV }} gl={createRenderer} flat>
      <Scene geoms={geoms} shown={shown} spinning={spinning} onThumbnails={onThumbnails} />
    </Canvas>
  );
}
