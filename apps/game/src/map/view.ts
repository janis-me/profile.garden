// The maths of the map view: where a world point is on the canvas, zooming around a point, and the path of a flight
// between two views. Pure functions; control.ts moves the view with them.

/** The world point in the middle of the canvas and the metres per CSS pixel. North (-z) is up. */
export interface View {
  x: number;
  z: number;
  s: number;
}

/** In CSS pixels. */
export interface Size {
  w: number;
  h: number;
}

export interface Bounds {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

/** The closest zoom (metres per pixel): a plot is 40 px wide. */
export const MIN_SCALE = 0.4;

export const toScreen = (v: View, size: Size, x: number, z: number): [px: number, py: number] => [
  (x - v.x) / v.s + size.w / 2,
  (z - v.z) / v.s + size.h / 2,
];

export const toWorldPoint = (v: View, size: Size, px: number, py: number): { x: number; z: number } => ({
  x: v.x + (px - size.w / 2) * v.s,
  z: v.z + (py - size.h / 2) * v.s,
});

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** The scale at which the whole world fits. */
const fitScale = (b: Bounds, size: Size): number =>
  Math.max((b.maxX - b.minX) / Math.max(1, size.w), (b.maxZ - b.minZ) / Math.max(1, size.h)) * 1.04;

/** Keeps the middle of the view in the world and the scale between a plot and the whole world. */
export function clampView(v: View, b: Bounds, size: Size): View {
  return {
    x: clamp(v.x, b.minX, b.maxX),
    z: clamp(v.z, b.minZ, b.maxZ),
    s: clamp(v.s, MIN_SCALE, Math.max(MIN_SCALE, fitScale(b, size))),
  };
}

/** Changes the scale while the world point under the pixel (px, py) stays there. */
export function zoomAround(v: View, size: Size, px: number, py: number, s: number): View {
  const p = toWorldPoint(v, size, px, py);
  return { x: p.x - (px - size.w / 2) * s, z: p.z - (py - size.h / 2) * s, s };
}

export interface FlightPath {
  /** Length of the path as the eye sees it; the time it takes should follow it. */
  length: number;
  /** The view at t from 0 to 1. */
  at(t: number): View;
}

/** How much a flight zooms out on the way: higher is a higher arc. */
const RHO = 1.3;

/**
 * The smoothest way from one view to another: it zooms out, travels and zooms in at a constant perceived speed (van
 * Wijk and Nuij, "Smooth and efficient zooming and panning", 2003). `width` is the canvas width in pixels.
 */
export function flightPath(a: View, b: View, width: number): FlightPath {
  const w0 = a.s * width;
  const w1 = b.s * width;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d2 = dx * dx + dz * dz;
  if (d2 < (w0 * 1e-3) ** 2) {
    const k = Math.log(w1 / w0);
    return { length: Math.abs(k) / RHO, at: t => ({ x: a.x + dx * t, z: a.z + dz * t, s: a.s * Math.exp(k * t) }) };
  }
  const d = Math.sqrt(d2);
  const r2 = RHO * RHO;
  const b0 = (w1 * w1 - w0 * w0 + r2 * r2 * d2) / (2 * w0 * r2 * d);
  const b1 = (w1 * w1 - w0 * w0 - r2 * r2 * d2) / (2 * w1 * r2 * d);
  const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
  const r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
  const length = (r1 - r0) / RHO;
  return {
    length,
    at: t => {
      const k = RHO * t * length + r0;
      const u = (w0 / (r2 * d)) * (Math.cosh(r0) * Math.tanh(k) - Math.sinh(r0));
      return { x: a.x + u * dx, z: a.z + u * dz, s: (a.s * Math.cosh(r0)) / Math.cosh(k) };
    },
  };
}
