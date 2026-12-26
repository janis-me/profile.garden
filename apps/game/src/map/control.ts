// Moves the view of a map: dragging with a little glide, zooming around the pointer, and flights to a place. Outside
// React; the canvas (MapCanvas.tsx) calls `step` every frame and draws `view`.
import { type Bounds, clampView, flightPath, type Size, type View, zoomAround } from './view.ts';

/** How fast the view catches up with where it was dragged or zoomed to (1/s). */
const FOLLOW = 14;
/** A drag that ends in motion glides on by this many seconds of it. */
const GLIDE = 0.18;
/** Seconds per unit of a flight's length, and its limits. */
const PACE = 0.34;
const MIN_TIME = 0.35;
const MAX_TIME = 2.6;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2);

export interface FlightOptions {
  /** Longest time it may take (s). */
  within?: number;
  /** Goes past the limits of the view: the camera's own view of the ground is closer than the map zooms. */
  free?: boolean;
}

export class MapControl {
  public view: View;
  public size: Size = { w: 1, h: 1 };
  private goal: View;
  private readonly bounds: Bounds;
  private flight: { at: (t: number) => View; time: number; t: number; done: (arrived: boolean) => void } | null = null;
  private velocity = { x: 0, z: 0 };

  public constructor(bounds: Bounds, view: View) {
    this.bounds = bounds;
    this.view = view;
    this.goal = view;
  }

  /** Cuts to a view. */
  public set(view: View): void {
    this.stop();
    this.view = view;
    this.goal = view;
  }

  /** Flies to a view; false when something else moved the map before it arrived. */
  public flyTo(to: View, { within = MAX_TIME, free = false }: FlightOptions = {}): Promise<boolean> {
    this.stop();
    const goal = free ? to : clampView(to, this.bounds, this.size);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.set(goal);
      return Promise.resolve(true);
    }
    const path = flightPath(this.view, goal, this.size.w);
    const time = Math.min(within, Math.max(MIN_TIME, path.length * PACE));
    this.goal = goal;
    return new Promise(done => {
      this.flight = { at: path.at, time, t: 0, done };
    });
  }

  /** Moves the map with the pointer (pixels); `dt` is the time since the last move (s). */
  public drag(dx: number, dy: number, dt: number): void {
    this.stop();
    const { s } = this.view;
    this.view = this.clamp({ x: this.view.x - dx * s, z: this.view.z - dy * s, s });
    this.goal = this.view;
    if (dt > 0) {
      const k = 0.5;
      this.velocity.x += ((-dx * s) / dt - this.velocity.x) * k;
      this.velocity.z += ((-dy * s) / dt - this.velocity.z) * k;
    }
  }

  /** The drag is over; `still` when the pointer rested before it was lifted. */
  public release(still: boolean): void {
    if (!still) {
      this.goal = this.clamp({
        x: this.view.x + this.velocity.x * GLIDE,
        z: this.view.z + this.velocity.z * GLIDE,
        s: this.view.s,
      });
    }
    this.velocity = { x: 0, z: 0 };
  }

  /** Zooms by a factor (above 1: closer) around a pixel, the middle by default. */
  public zoom(factor: number, px = this.size.w / 2, py = this.size.h / 2): void {
    this.stop();
    const { s } = clampView({ ...this.goal, s: this.goal.s / factor }, this.bounds, this.size);
    this.goal = this.clamp(zoomAround(this.goal, this.size, px, py, s));
  }

  /** Zooms at once, as fingers do. */
  public zoomNow(factor: number, px: number, py: number): void {
    const { s } = clampView({ ...this.view, s: this.view.s / factor }, this.bounds, this.size);
    this.view = this.clamp(zoomAround(this.view, this.size, px, py, s));
    this.goal = this.view;
  }

  /** Moves the map by keys, in pixels. */
  public push(dx: number, dy: number): void {
    this.stop();
    this.goal = this.clamp({ x: this.goal.x + dx * this.goal.s, z: this.goal.z + dy * this.goal.s, s: this.goal.s });
  }

  public step(dt: number): void {
    const f = this.flight;
    if (f) {
      f.t = Math.min(1, f.t + dt / f.time);
      this.view = f.at(ease(f.t));
      if (f.t === 1) {
        this.view = this.goal;
        this.flight = null;
        f.done(true);
      }
      return;
    }
    const k = 1 - Math.exp(-dt * FOLLOW);
    const { view: v, goal: g } = this;
    // all three by the same share, so the point under the pointer stays there while zooming
    this.view = { x: v.x + (g.x - v.x) * k, z: v.z + (g.z - v.z) * k, s: v.s + (g.s - v.s) * k };
  }

  /** Ends a flight where it is. */
  private stop(): void {
    const f = this.flight;
    if (f) {
      this.flight = null;
      this.goal = this.view;
      f.done(false);
    }
  }

  private clamp(v: View): View {
    return clampView(v, this.bounds, this.size);
  }
}
