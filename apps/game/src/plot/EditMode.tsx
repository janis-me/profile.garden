// Edit mode in the scene: an orbit camera over the plot (it replaces the walking or the free camera), the plot grid,
// the highlighted cells under the pointer with a ghost of the item about to be placed, outlines around the hovered and
// the selected item, clicks, drags and keyboard shortcuts. The placed items themselves are drawn by the chunks from
// the draft (PlotLayer), so they look exactly as they will once saved.
import { cellToWorld, type P2, PLOT_UNITS, plotFront, plotToWorld, worldToPlot } from '@profile-garden/core';
import type { CameraControlsImpl } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { type RefObject, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { applyRig, lookFrom, RIGS, useCamera } from '../player/camera.ts';
import { KEYS } from '../player/keys.ts';
import { typing } from '../player/state.ts';
import { type Decoration, decorationById, variantAt } from './catalog.ts';
import { facing } from './custom.ts';
import { type PlotEditor, TURN } from './editor.ts';
import { cellCentre, GRID, GRID_UNITS, gridCell, type Placed } from './grid.ts';
import { createItemMaterials, createOutlineMaterial, type ItemGeometries } from './itemMesh.ts';
import { useStore } from './store.ts';

/** Pointer travel (px) below which a press and release count as a click, not a drag. */
const CLICK_PX = 5;
/** Overlays float this far above the terrace so they do not flicker with the ground. */
const LIFT = 0.04;
/** A phone held upright, where the panel covers the lower half (plot.css). */
const SHEET = '(max-width: 600px) and (orientation: portrait)';
const COLOURS = { grid: '#ffffff', free: '#7ee08a', blocked: '#ff6b5b', hover: '#ffffff', selected: '#ffd34d' };

interface Cell {
  i: number;
  j: number;
}

interface Hover {
  /** Grid cell under the pointer, null off the plot. */
  cell: Cell | null;
  /** The item covering that cell. */
  item: number | null;
}

interface Plot {
  seed: number;
  cx: number;
  cz: number;
  y: number;
}

const scratch: P2 = { x: 0, z: 0 };
const ahead: P2 = { x: 0, z: 0 };

/** Puts a mesh at a cell centre, turned by a rotation in degrees (the template's +x is its front). */
function placeAt(m: THREE.Object3D, plot: Plot, c: Cell, rotation: number): void {
  const x = cellCentre(c.i);
  const y = cellCentre(c.j);
  const [dx, dy] = facing(rotation);
  const a = plotToWorld(plot.seed, plot.cx, plot.cz, x, y, scratch);
  const b = plotToWorld(plot.seed, plot.cx, plot.cz, x + dx * 10, y + dy * 10, ahead);
  m.position.set(a.x, plot.y, a.z);
  m.rotation.set(0, Math.atan2(-(b.z - a.z), b.x - a.x), 0);
}

/** Lines between the usable grid cells, in world space (the warp bends them a little, so every vertex is mapped). */
function gridLines(plot: Plot): THREE.BufferGeometry {
  const v: number[] = [];
  const lo = GRID_UNITS;
  const hi = PLOT_UNITS - GRID_UNITS;
  for (let k = 1; k <= GRID - 1; k++) {
    const t = k * GRID_UNITS;
    for (const [ax, ay, bx, by] of [
      [t, lo, t, hi],
      [lo, t, hi, t],
    ] as const) {
      plotToWorld(plot.seed, plot.cx, plot.cz, ax, ay, scratch);
      v.push(scratch.x, plot.y + LIFT, scratch.z);
      plotToWorld(plot.seed, plot.cx, plot.cz, bx, by, scratch);
      v.push(scratch.x, plot.y + LIFT, scratch.z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  return g;
}

/** What the overlays show this frame. */
function targets(editor: PlotEditor, hover: Hover) {
  const s = editor.store.get();
  const deco = s.tool.type === 'place' ? decorationById.get(s.tool.kind) : undefined;
  const placing = deco && s.tool.type === 'place' ? { deco, rotation: s.tool.rotation } : undefined;
  const { placed } = editor.layout();
  const find = (i: number | null) => (i === null ? undefined : placed.find(p => p.index === i));
  return {
    cell: hover.cell,
    placing,
    // while placing, items under the pointer are not outlined
    under: placing ? undefined : find(hover.item),
    selected: find(s.selection),
  };
}

function showGhost(
  m: THREE.Mesh,
  geoms: ItemGeometries,
  plot: Plot,
  g: { deco: Decoration; cell: Cell; rotation: number } | null,
): void {
  m.visible = g !== null;
  if (g) {
    m.geometry = geoms.mesh(g.deco, variantAt(g.deco, cellCentre(g.cell.i), cellCentre(g.cell.j)));
    placeAt(m, plot, g.cell, g.rotation);
  }
}

function showOutline(m: THREE.Mesh, geoms: ItemGeometries, plot: Plot, p: Placed | undefined): void {
  m.visible = p !== undefined;
  if (p) {
    m.geometry = geoms.outline(p.deco, variantAt(p.deco, cellCentre(p.i), cellCentre(p.j)));
    placeAt(m, plot, p, p.rotation);
  }
}

/** Moves the quad's corners onto the footprint of radius r around cell (i, j). */
function setQuad(g: THREE.BufferGeometry, plot: Plot, c: Cell, r: number): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const x0 = (c.i - r) * GRID_UNITS;
  const x1 = (c.i + r + 1) * GRID_UNITS;
  const y0 = (c.j - r) * GRID_UNITS;
  const y1 = (c.j + r + 1) * GRID_UNITS;
  const corners = [x0, y0, x1, y0, x1, y1, x0, y1];
  for (let k = 0; k < 4; k++) {
    plotToWorld(plot.seed, plot.cx, plot.cz, corners[k * 2] ?? 0, corners[k * 2 + 1] ?? 0, scratch);
    pos.setXYZ(k, scratch.x, plot.y + LIFT, scratch.z);
  }
  pos.needsUpdate = true;
  g.computeBoundingSphere();
}

function useLook() {
  const look = useMemo(() => {
    const overlay = (color: string) =>
      new THREE.MeshBasicNodeMaterial({
        color,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        // grass blades stand up to 0.6 m tall and would hide a fill near the ground
        depthTest: false,
        side: THREE.DoubleSide,
      });
    return {
      ghost: createItemMaterials(0.6),
      hover: createOutlineMaterial(COLOURS.hover, 0.05),
      selected: createOutlineMaterial(COLOURS.selected, 0.07),
      free: overlay(COLOURS.free),
      blocked: overlay(COLOURS.blocked),
      grid: new THREE.LineBasicNodeMaterial({ color: COLOURS.grid, transparent: true, opacity: 0.25 }),
    };
  }, []);
  useEffect(
    () => () => {
      for (const m of Object.values(look).flat()) {
        m.dispose();
      }
    },
    [look],
  );
  return look;
}

export function EditMode({ editor, seed, geoms }: { editor: PlotEditor; seed: number; geoms: ItemGeometries }) {
  const home = useStore(editor.store, s => s.home);
  const terraceY = useStore(editor.store, s => s.terraceY);
  const plot = useMemo<Plot | null>(
    () => (home ? { seed, cx: home.cx, cz: home.cz, y: terraceY } : null),
    [home, seed, terraceY],
  );
  const controls = useCamera();
  const hover = useRef<Hover>({ cell: null, item: null });
  const look = useLook();
  const grid = useMemo(() => (plot ? gridLines(plot) : null), [plot]);
  useEffect(() => () => grid?.dispose(), [grid]);
  const quad = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    return g;
  }, []);
  useEffect(() => () => quad.dispose(), [quad]);

  useStartView(controls, plot);
  useInput(editor, controls, hover, plot);

  const cellQuad = useRef<THREE.Mesh>(null);
  const ghost = useRef<THREE.Mesh>(null);
  const hoverOutline = useRef<THREE.Mesh>(null);
  const selectOutline = useRef<THREE.Mesh>(null);

  useFrame(() => {
    const q = cellQuad.current;
    const gh = ghost.current;
    const ho = hoverOutline.current;
    const so = selectOutline.current;
    if (!(plot && q && gh && ho && so)) {
      return;
    }
    const t = targets(editor, hover.current);
    // the highlighted cells: the footprint of the item being placed, or of the item or cell under the pointer
    q.visible = t.cell !== null;
    if (t.cell) {
      setQuad(quad, plot, t.under ?? t.cell, t.placing?.deco.footprint ?? t.under?.deco.footprint ?? 0);
      q.material = t.placing && !editor.canPlace(t.cell.i, t.cell.j) ? look.blocked : look.free;
    }
    showGhost(gh, geoms, plot, t.placing && t.cell ? { ...t.placing, cell: t.cell } : null);
    showOutline(ho, geoms, plot, t.under && t.under !== t.selected ? t.under : undefined);
    showOutline(so, geoms, plot, t.selected);
  });

  return (
    <>
      {grid ? <lineSegments geometry={grid} material={look.grid} renderOrder={2} /> : null}
      <mesh ref={cellQuad} geometry={quad} material={look.free} renderOrder={2} visible={false} />
      <mesh ref={ghost} material={look.ghost} renderOrder={3} visible={false} />
      <mesh ref={hoverOutline} material={look.hover} visible={false} />
      <mesh ref={selectOutline} material={look.selected} visible={false} />
    </>
  );
}

/** Starts on the street side, looking down at the plot; the camera target stays over the plot. */
function useStartView(c: CameraControlsImpl | null, plot: Plot | null) {
  useEffect(() => {
    if (!(c && plot)) {
      return;
    }
    const centre = cellToWorld(plot.seed, plot.cx, plot.cz, { x: 0, z: 0 });
    const front = plotFront(plot.seed, plot.cx, plot.cz, { x: 0, z: 0 });
    const dx = front.x - centre.x;
    const dz = front.z - centre.z;
    const l = Math.hypot(dx, dz) || 1;
    applyRig(c, RIGS.plot);
    const sheet = matchMedia(SHEET).matches;
    const away = sheet ? 21 : 16;
    const eye = { x: centre.x + (dx / l) * away, y: plot.y + away, z: centre.z + (dz / l) * away };
    // over the sheet, the plot belongs in the middle of the upper half
    void c.setFocalOffset(0, sheet ? 7 : 0, 0, true);
    lookFrom(c, eye, { x: centre.x, y: plot.y, z: centre.z }, true);
    c.setBoundary(
      new THREE.Box3(
        new THREE.Vector3(centre.x - 10, plot.y - 2, centre.z - 10),
        new THREE.Vector3(centre.x + 10, plot.y + 6, centre.z + 10),
      ),
    );
    return () => {
      c.setBoundary();
      void c.setFocalOffset(0, 0, 0, true);
      c.enabled = true;
    };
  }, [c, plot]);
}

/** Pointer and keyboard input: hover, click to place or select, drag to move, shortcuts. */
function useInput(editor: PlotEditor, controls: CameraControlsImpl | null, hover: RefObject<Hover>, plot: Plot | null) {
  const { camera, gl } = useThree();
  useEffect(() => {
    if (!(plot && controls)) {
      return;
    }
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -plot.y);
    const ndc = new THREE.Vector2();
    const point = new THREE.Vector3();
    const frame: P2 = { x: 0, z: 0 };

    const pick = (e: PointerEvent): Cell | null => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      if (!ray.ray.intersectPlane(plane, point)) {
        return null;
      }
      worldToPlot(plot.seed, plot.cx, plot.cz, point.x, point.z, frame);
      const inside = frame.x >= 0 && frame.x < PLOT_UNITS && frame.z >= 0 && frame.z < PLOT_UNITS;
      return inside ? { i: gridCell(frame.x), j: gridCell(frame.z) } : null;
    };
    const itemAt = (c: Cell | null): number | null => (c ? editor.layout().occupancy.at(c.i, c.j) : null);

    let down: { x: number; y: number; drag: number | null; moved: boolean; cell: Cell | null } | null = null;

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) {
        return;
      }
      const cell = pick(e);
      const i = editor.store.get().tool.type === 'select' ? itemAt(cell) : null;
      down = { x: e.clientX, y: e.clientY, drag: i, moved: false, cell };
      if (i !== null) {
        editor.select(i);
        // dragging an item moves it instead of the camera
        controls.enabled = false;
        el.setPointerCapture(e.pointerId);
      }
    };

    const onMove = (e: PointerEvent) => {
      const cell = pick(e);
      hover.current.cell = cell;
      hover.current.item = itemAt(cell);
      const d = down;
      if (!(d && d.drag !== null && cell) || (d.cell?.i === cell.i && d.cell.j === cell.j)) {
        return;
      }
      // a drag is one undo step; cells the item does not fit in are skipped
      if (editor.move(d.drag, cell.i, cell.j, d.moved)) {
        d.moved = true;
        d.cell = cell;
      }
    };

    const onUp = (e: PointerEvent) => {
      const d = down;
      down = null;
      controls.enabled = true;
      if (!d || e.button !== 0) {
        return;
      }
      if (d.drag !== null) {
        el.releasePointerCapture(e.pointerId);
      } else if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= CLICK_PX) {
        click(editor, pick(e));
      }
    };

    const onLeave = () => {
      hover.current.cell = null;
      hover.current.item = null;
    };

    const onKey = (e: KeyboardEvent) => {
      if (!typing()) {
        editKey(editor, e, hover.current);
      }
    };

    // capture: runs before the camera controls' own listener, so a press on an item never starts an orbit
    el.addEventListener('pointerdown', onDown, { capture: true });
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointerleave', onLeave);
    window.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('pointerdown', onDown, { capture: true });
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('keydown', onKey);
    };
  }, [editor, plot, camera, gl, controls, hover]);
}

/** A click without a drag: place with the place tool, otherwise clear the selection. */
function click(editor: PlotEditor, cell: Cell | null): void {
  if (editor.store.get().tool.type !== 'place') {
    editor.select(null);
  } else if (cell) {
    editor.place(cell.i, cell.j);
  }
}

/** Ctrl+Z, and Ctrl+Shift+Z or Ctrl+Y. */
function historyKey(editor: PlotEditor, e: KeyboardEvent): void {
  if (e.altKey || !(e.code === 'KeyZ' || e.code === 'KeyY')) {
    return;
  }
  e.preventDefault();
  if (e.code === 'KeyY' || e.shiftKey) {
    editor.redo();
  } else {
    editor.undo();
  }
}

/** Keyboard shortcuts of edit mode: the main key works on what is under the pointer, the second one removes. */
function editKey(editor: PlotEditor, e: KeyboardEvent, hover: Hover): void {
  const { selection, tool } = editor.store.get();
  if (e.ctrlKey || e.metaKey || e.altKey) {
    historyKey(editor, e);
  } else if (e.code === 'Escape' || e.code === KEYS.back) {
    if (tool.type === 'place') {
      editor.pick(null);
    } else if (selection === null) {
      editor.close();
    } else {
      editor.select(null);
    }
  } else if (e.code === KEYS.primary) {
    if (tool.type === 'place' || hover.item === null) {
      click(editor, hover.cell);
    } else {
      editor.select(hover.item);
    }
  } else if (e.code === 'KeyR') {
    editor.rotate(e.shiftKey ? -TURN : TURN);
  } else if (e.code === KEYS.secondary || e.code === 'Delete' || e.code === 'Backspace') {
    editor.removeSelected();
  }
}
