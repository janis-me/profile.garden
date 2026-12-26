// Single decorations as three.js geometry, from the same templates the chunks stamp, for everything the editor draws
// on its own: the ghost of the item being placed, the hover and selection outlines, and the palette previews.
import { MeshWriter, PLACEMENTS, SURFACE, stampInstance, type TemplateSet } from '@profile-garden/assets';
import { FEATURE_KINDS } from '@profile-garden/worldgen';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { float, normalLocal, positionLocal, uniform } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { createWaterMaterial } from '../look/water.ts';
import type { Decoration } from './catalog.ts';

const flat = () => 0;
/** What the water of a basin leaves of the colour of its stone (linear rgb); the world's shader works it out by depth. */
const UNDER_WATER = [0.4, 0.9, 1] as const;
const DRY = [1, 1, 1] as const;

/**
 * The item at the origin, facing +x, standing on y = 0, at full detail; colours as linear rgb. A mesh of it takes both of
 * `createItemMaterials`: one for the item, one for the water in it.
 */
function build(templates: TemplateSet, deco: Decoration, variant: number): THREE.BufferGeometry {
  const w = new MeshWriter();
  const placement = PLACEMENTS[FEATURE_KINDS[deco.kind].name];
  // a bed is its rows, each an edge along z; anything else one instance facing +x
  const parts = deco.rows?.map(r => ({ x: r.x, z: r.z0, ax: 0, az: r.z1 - r.z0 })) ?? [{ x: 0, z: 0, ax: 1, az: 0 }];
  for (const p of parts) {
    stampInstance(w, templates, deco.kind, placement, { ...p, y: 0, scale: deco.scale, variant }, flat, 0);
  }
  const g = new THREE.BufferGeometry();
  const solid = w.pos.length / 3;
  const water = w.water.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute([...w.pos, ...w.water], 3));
  // water faces up
  const up = Array.from(w.water, (_, i) => (i % 3 === 1 ? 1 : 0));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([...w.nor, ...up], 3));
  g.addGroup(0, solid, 0);
  if (water > 0) {
    g.addGroup(solid, water, 1);
  }
  // drop the surface byte: the editor's copies stand still
  const rgb = new Float32Array((solid + water) * 3);
  for (let v = 0; v < solid; v++) {
    const seen = (w.col[v * 4 + 3] ?? 0) % 16 === SURFACE.BASIN ? UNDER_WATER : DRY;
    seen.forEach((share, c) => {
      rgb[v * 3 + c] = ((w.col[v * 4 + c] ?? 0) / 255) * share;
    });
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

/** For the item, vertex-coloured and shaded like the props (without wind), and for the water in it. */
export function createItemMaterials(opacity = 1): THREE.Material[] {
  const m = new THREE.MeshLambertNodeMaterial({ vertexColors: true, flatShading: true });
  if (opacity < 1) {
    m.transparent = true;
    m.opacity = opacity;
    m.depthWrite = false;
  }
  return [m, createWaterMaterial()];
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
