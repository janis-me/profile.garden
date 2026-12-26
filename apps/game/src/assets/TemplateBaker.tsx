// Turns the asset components into templates once at startup: renders every kind, detail and variant into a hidden group,
// then flattens each part (body, span, post) into non-indexed, vertex-coloured triangles in the part's frame. The chunk
// workers stamp these into one merged mesh per chunk, so the scene keeps about one draw call per chunk.
import {
  PART_NAMES,
  PLACEMENTS,
  SURFACE,
  type SurfaceKind,
  surfaceByte,
  type TemplatePart,
  type TemplateSet,
  type VariantTemplate,
} from '@profile-garden/assets';
import { FEATURE_KINDS } from '@profile-garden/worldgen';
import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { ASSET_COMPONENTS } from './registry.ts';
import { SURFACE_KEY, SWAY_KEY } from './sway.ts';

const DETAILS = [0, 1, 2] as const;

/** Every kind, detail and variant to render, with the name its holder group gets. */
const ENTRIES = FEATURE_KINDS.flatMap((kind, k) =>
  DETAILS.flatMap(detail =>
    Array.from({ length: PLACEMENTS[kind.name].variants }, (_, variant) => ({
      id: `${k}/${detail}/${variant}`,
      Asset: ASSET_COMPONENTS[kind.name],
      detail,
      variant,
    })),
  ),
);

/** One mesh's triangles, transformed into the part's frame, coloured by its material. */
function flatten(mesh: THREE.Mesh, toPart: THREE.Matrix4): { position: number[]; normal: number[]; color: number[] } {
  const g = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(
    new THREE.Matrix4().multiplyMatrices(toPart, mesh.matrixWorld),
  );
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  const position = Array.from(g.getAttribute('position').array);
  const normal = Array.from(g.getAttribute('normal').array);
  const material = mesh.material as THREE.MeshBasicMaterial;
  // three keeps colours linear; vertex colours are read as linear too
  const rgb = [material.color.r, material.color.g, material.color.b].map(c => Math.round(Math.min(1, c) * 255));
  const color = Array.from({ length: position.length }, (_, i) => rgb[i % 3] ?? 0);
  g.dispose();
  return { position, normal, color };
}

/** A userData value of a mesh: from the nearest ancestor (up to the part root) that sets one. */
function inherited(mesh: THREE.Object3D, root: THREE.Object3D, key: string): unknown {
  for (let o: THREE.Object3D | null = mesh; o && o !== root.parent; o = o.parent) {
    const v = (o.userData as Record<string, unknown>)[key];
    if (v !== undefined) {
      return v;
    }
  }
  return undefined;
}

function part(root: THREE.Object3D): TemplatePart | undefined {
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  /** Sway amount per vertex, before the height falloff. */
  const amount: number[] = [];
  const surfaces: SurfaceKind[] = [];
  const toPart = root.matrixWorld.clone().invert();
  root.traverse(o => {
    if (o instanceof THREE.Mesh) {
      const f = flatten(o, toPart);
      position.push(...f.position);
      normal.push(...f.normal);
      color.push(...f.color);
      const s = inherited(o, root, SWAY_KEY);
      const a = typeof s === 'number' ? s : 0;
      const surface = (inherited(o, root, SURFACE_KEY) ?? SURFACE.PLAIN) as SurfaceKind;
      for (let v = 0; v < f.position.length / 3; v++) {
        amount.push(a);
        surfaces.push(surface);
      }
    }
  });
  if (!position.length) {
    return undefined;
  }
  let top = 0;
  for (let v = 1; v < position.length; v += 3) {
    top = Math.max(top, position[v] ?? 0);
  }
  // higher vertices move more, so a crown bends over its trunk
  const sway = Uint8Array.from(amount, (a, v) =>
    surfaceByte(a * Math.max(0, (position[v * 3 + 1] ?? 0) / (top || 1)), surfaces[v] ?? SURFACE.PLAIN),
  );
  return {
    position: Float32Array.from(position),
    normal: Float32Array.from(normal),
    color: Uint8Array.from(color),
    ...(sway.some(s => s > 0) ? { sway } : {}),
  };
}

function extract(groups: THREE.Group): TemplateSet {
  groups.updateWorldMatrix(true, true);
  return FEATURE_KINDS.map((kind, k) =>
    DETAILS.map(detail =>
      Array.from({ length: PLACEMENTS[kind.name].variants }, (_, v): VariantTemplate => {
        const holder = groups.getObjectByName(`${k}/${detail}/${v}`);
        const t: VariantTemplate = {};
        for (const name of PART_NAMES) {
          const p = holder?.getObjectByName(name);
          const tp = p && part(p);
          if (tp) {
            t[name] = tp;
          }
        }
        if (detail === 0 && Object.keys(t).length === 0 && !('marker' in kind)) {
          throw new Error(`asset ${kind.name} draws nothing for variant ${v}`);
        }
        return t;
      }),
    ),
  );
}

/** Renders all asset components hidden, reports their templates once, and renders nothing afterwards. */
export function TemplateBaker({ onBaked }: { onBaked: (templates: TemplateSet) => void }) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    if (ref.current) {
      onBaked(extract(ref.current));
    }
  }, [onBaked]);
  return (
    <group ref={ref} visible={false}>
      {ENTRIES.map(({ id, Asset, detail, variant }) => (
        <group key={id} name={id}>
          <Asset detail={detail} variant={variant} />
        </group>
      ))}
    </group>
  );
}
