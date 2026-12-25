// Single decorations as three.js geometry, from the same templates the chunks stamp, for everything the editor draws
// on its own: the ghost of the item being placed, the hover and selection outlines, and the palette previews.
import { MeshWriter, PLACEMENTS, stampInstance, type TemplateSet } from '@profile-garden/assets';
import { FEATURE_KINDS } from '@profile-garden/worldgen';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { float, normalLocal, positionLocal, uniform } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { Decoration } from './catalog.ts';

const flat = () => 0;

/** The item at the origin, facing +x, standing on y = 0, at full detail; colours as linear rgb. */
function build(templates: TemplateSet, deco: Decoration, variant: number): THREE.BufferGeometry {
  const w = new MeshWriter();
  const placement = PLACEMENTS[FEATURE_KINDS[deco.kind].name];
  // a bed is its rows, each an edge along z; anything else one instance facing +x
  const parts = deco.rows?.map(r => ({ x: r.x, z: r.z0, ax: 0, az: r.z1 - r.z0 })) ?? [{ x: 0, z: 0, ax: 1, az: 0 }];
  for (const p of parts) {
    stampInstance(w, templates, deco.kind, placement, { ...p, y: 0, scale: deco.scale, variant }, flat, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(w.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(w.nor, 3));
  // drop the sway byte: the editor's copies stand still
  const rgb = new Float32Array((w.col.length / 4) * 3);
  for (let v = 0; v < w.col.length / 4; v++) {
    rgb[v * 3] = (w.col[v * 4] ?? 0) / 255;
    rgb[v * 3 + 1] = (w.col[v * 4 + 1] ?? 0) / 255;
    rgb[v * 3 + 2] = (w.col[v * 4 + 2] ?? 0) / 255;
  }
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/**
 * The item's own surface with smooth normals (coincident corners merged), so it can be pushed outwards evenly for an
 * outline. Not the convex hull: that would fill concave gaps, such as the space between a table and its benches.
 */
function shell(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const positions = new THREE.BufferGeometry();
  positions.setAttribute('position', g.getAttribute('position'));
  const merged = mergeVertices(positions, 1e-4);
  merged.computeVertexNormals();
  return merged;
}

/** Geometries by kind and template variant, made on first use. */
export class ItemGeometries {
  private readonly templates: TemplateSet;
  private readonly meshes = new Map<string, THREE.BufferGeometry>();
  private readonly outlines = new Map<string, THREE.BufferGeometry>();

  public constructor(templates: TemplateSet) {
    this.templates = templates;
  }

  private key(deco: Decoration, variant: number): string {
    // the template variant decides the shape; the shade only changes colours a little
    return `${deco.id}:${PLACEMENTS[FEATURE_KINDS[deco.kind].name].variantOf(variant)}`;
  }

  public mesh(deco: Decoration, variant: number): THREE.BufferGeometry {
    const k = this.key(deco, variant);
    let g = this.meshes.get(k);
    if (!g) {
      g = build(this.templates, deco, variant);
      this.meshes.set(k, g);
    }
    return g;
  }

  public outline(deco: Decoration, variant: number): THREE.BufferGeometry {
    const k = this.key(deco, variant);
    let g = this.outlines.get(k);
    if (!g) {
      g = shell(this.mesh(deco, variant));
      this.outlines.set(k, g);
    }
    return g;
  }

  public dispose(): void {
    for (const g of [...this.meshes.values(), ...this.outlines.values()]) {
      g.dispose();
    }
    this.meshes.clear();
    this.outlines.clear();
  }
}

/** Vertex-coloured, shaded like the props (without wind). */
export function createItemMaterial(opacity = 1): THREE.MeshLambertNodeMaterial {
  const m = new THREE.MeshLambertNodeMaterial({ vertexColors: true, flatShading: true });
  if (opacity < 1) {
    m.transparent = true;
    m.opacity = opacity;
    m.depthWrite = false;
  }
  return m;
}

/**
 * An outline drawn as the back faces of the item's surface pushed outwards along smooth normals (the inverted-hull
 * technique): it shows around the item and its parts, never over them.
 */
export function createOutlineMaterial(color: THREE.ColorRepresentation, width = 0.06): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ color, side: THREE.BackSide });
  m.positionNode = positionLocal.add(normalLocal.mul(float(uniform(width))));
  return m;
}
