// Pointers on the map: drag to move, wheel or two fingers to zoom, click or tap to choose, right click or long press for
// the menu.
import { cellAt } from '@profile-garden/core';
import type { MapControl } from './control.ts';
import type { Drawn } from './draw.ts';
import type { Place } from './places.ts';
import type { Sign } from './signs.ts';
import { toWorldPoint } from './view.ts';

/** Pointer travel (px) below which a press and release count as a click. */
const CLICK_PX = 6;
/** A finger that rests this long (ms) opens the menu. */
const LONG_PRESS_MS = 500;
/** A pointer that rested this long before it was lifted (ms) does not throw the map. */
const REST_MS = 80;
/** Zoom per pixel of wheel travel. */
const WHEEL = 0.0016;
/** Single plots can be pointed at from this scale on (m per pixel). */
export const PLOT_SCALE = 2;

/** A press on the map: the point of the ground, and the sign or else the name that lies over it. */
export interface MapPress {
  x: number;
  z: number;
  sign: Sign['selection'] | null;
  place: Place | null;
  /** Where on the canvas (CSS pixels). */
  px: number;
  py: number;
}

export interface Hover {
  cell: { cx: number; cz: number } | null;
}

interface Point {
  x: number;
  y: number;
}

/** Listens on a map's canvas; returns the clean-up. */
export function listen(
  canvas: HTMLCanvasElement,
  control: MapControl,
  drawn: { current: Drawn },
  hover: { current: Hover },
  seed: number,
  on: { click: (press: MapPress) => void; menu: (press: MapPress) => void },
): () => void {
  const down = new Map<number, Point>();
  let travelled = 0;
  let lastMove = 0;
  let longPress = 0;
  /** This press opened the menu, so it is not a click as well. */
  let menuOpened = false;

  const at = (e: MouseEvent): Point => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const over = (p: Point) => (b: Point & { w: number; h: number }) =>
    p.x >= b.x - 4 && p.x <= b.x + b.w + 4 && p.y >= b.y - 4 && p.y <= b.y + b.h + 4;
  const press = (p: Point): MapPress => {
    const { signs, labels } = drawn.current;
    const sign = signs.findLast(s => s.sign.selection && over(p)(s))?.sign.selection ?? null;
    const place = sign ? null : (labels.find(over(p))?.place ?? null);
    return { ...toWorldPoint(control.view, control.size, p.x, p.y), sign, place, px: p.x, py: p.y };
  };
  const openMenu = (p: Point) => {
    if (!menuOpened) {
      menuOpened = true;
      on.menu(press(p));
    }
  };
  const middle = (): Point & { spread: number } => {
    const [a, b = a] = [...down.values()];
    if (!(a && b)) {
      return { x: 0, y: 0, spread: 1 };
    }
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  };

  const onDown = (e: PointerEvent) => {
    if (down.size === 0) {
      travelled = 0;
      menuOpened = false;
    }
    if (e.button !== 0) {
      return;
    }
    const p = at(e);
    down.set(e.pointerId, p);
    clearTimeout(longPress);
    if (e.pointerType === 'touch' && down.size === 1) {
      longPress = window.setTimeout(() => openMenu(p), LONG_PRESS_MS);
    }
    lastMove = performance.now();
    canvas.setPointerCapture(e.pointerId);
    // a text field in the window gives the keys back to the map
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  };

  const onMove = (e: PointerEvent) => {
    const p = at(e);
    if (!down.has(e.pointerId)) {
      const { x, z, sign, place } = press(p);
      const named = sign !== null || place !== null;
      hover.current.cell =
        e.pointerType === 'mouse' && !named && control.view.s <= PLOT_SCALE ? cellAt(seed, x, z) : null;
      canvas.style.cursor = named || hover.current.cell ? 'pointer' : 'grab';
      return;
    }
    const before = middle();
    down.set(e.pointerId, p);
    const after = middle();
    travelled += Math.hypot(after.x - before.x, after.y - before.y) + Math.abs(after.spread - before.spread);
    if (travelled <= CLICK_PX) {
      return;
    }
    clearTimeout(longPress);
    const now = performance.now();
    canvas.style.cursor = 'grabbing';
    control.drag(after.x - before.x, after.y - before.y, (now - lastMove) / 1000);
    if (down.size > 1) {
      control.zoomNow(after.spread / before.spread, after.x, after.y);
    }
    lastMove = now;
  };

  const onUp = (e: PointerEvent) => {
    if (!down.delete(e.pointerId) || down.size > 0) {
      return;
    }
    clearTimeout(longPress);
    canvas.style.cursor = 'grab';
    if (travelled > CLICK_PX) {
      control.release(performance.now() - lastMove > REST_MS);
    } else if (e.type === 'pointerup' && !menuOpened) {
      on.click(press(at(e)));
    }
  };

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    // a finger has its own timer, which is the same in every browser
    if (!('pointerType' in e && e.pointerType === 'touch')) {
      openMenu(at(e));
    }
  };

  const onLeave = () => {
    hover.current.cell = null;
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = at(e);
    // lines instead of pixels in some browsers
    const travel = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 30 : e.deltaY;
    control.zoom(Math.exp(-travel * WHEEL), p.x, p.y);
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('contextmenu', onContextMenu);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  return () => {
    clearTimeout(longPress);
    canvas.removeEventListener('contextmenu', onContextMenu);
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
    canvas.removeEventListener('pointerleave', onLeave);
    canvas.removeEventListener('wheel', onWheel);
  };
}
