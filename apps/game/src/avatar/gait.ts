// How a figure moves, from what its character does: which step of the walk it shows, and the small motions that make a
// rigid figure feel alive (bobbing, leaning into a run, breathing, stretching in a jump, squashing on landing).
import type { SheetLayout } from './sheet.ts';

/** What a character does now. */
export interface Pose {
  /** Speed over the ground (m/s). */
  speed: number;
  /** Speed upwards (m/s). */
  climb: number;
  grounded: boolean;
}

/** The speed at which a sheet plays at its own pace (m/s); a run plays faster, but less than in proportion. */
const WALK = 3;
const RUN_PACE = 0.6;
const STANDING = 0.25;
/** Leaning forward per m/s, at most MAX_LEAN (rad). */
const LEAN = 0.022;
const MAX_LEAN = 0.16;
/** The spring that carries squash and stretch: stiffness and damping per second. */
const STIFF = 260;
const DAMP = 16;
/** Squash speed per m/s of the landing. */
const LANDING = 0.9;

export class Gait {
  /** Column of the sheet. */
  public column: number;
  /** Height above the ground (m). */
  public lift = 0;
  /** Forward tilt (rad). */
  public lean = 0;
  /** Vertical scale; the figure keeps its volume, so it gets thinner when it gets taller. */
  public stretch = 1;
  private readonly layout: SheetLayout;
  /** Place in the walk cycle, in steps. */
  private phase = 0;
  private time = 0;
  private squash = 0;
  private squashSpeed = 0;
  private fall = 0;
  private flying = false;

  public constructor(layout: SheetLayout) {
    this.layout = layout;
    this.column = layout.idle;
  }

  public update(dt: number, pose: Pose): void {
    const { layout } = this;
    this.time += dt;
    const moving = pose.speed > STANDING;
    if (moving && pose.grounded) {
      this.phase += (dt * 1000 * (pose.speed / WALK) ** RUN_PACE) / layout.speed;
    } else if (!moving) {
      // the next walk starts with a step, not with the standing frame
      this.phase = 0;
    }
    const at = Math.floor(this.phase) % layout.order.length;
    this.column = moving || !pose.grounded ? (layout.order[at] ?? layout.idle) : layout.idle;
    if (!pose.grounded) {
      // legs apart in the air
      this.column = layout.order[0] ?? layout.idle;
    }

    // the body is highest over the standing leg, between two steps
    const bob = moving && pose.grounded && this.column === layout.idle ? 0.045 : 0;
    this.lift += (bob - this.lift) * (1 - Math.exp(-dt * 24));
    const lean = pose.grounded ? Math.min(MAX_LEAN, pose.speed * LEAN) : MAX_LEAN / 2;
    this.lean += ((moving ? lean : 0) - this.lean) * (1 - Math.exp(-dt * 9));

    this.spring(dt, pose);
    const breath = moving ? 0 : Math.sin(this.time * 2.4) * 0.008;
    this.stretch = 1 + this.squash + breath;
  }

  private spring(dt: number, pose: Pose): void {
    if (pose.grounded && this.flying) {
      this.squashSpeed -= Math.min(6, -this.fall) * LANDING;
    }
    this.flying = !pose.grounded;
    this.fall = Math.min(0, pose.climb);
    const target = pose.grounded ? 0 : Math.min(0.1, Math.abs(pose.climb) * 0.02);
    // small steps keep the spring stable on a slow frame
    const n = Math.ceil(dt / 0.008);
    for (let i = 0; i < n; i++) {
      this.squashSpeed += ((target - this.squash) * STIFF - this.squashSpeed * DAMP) * (dt / n);
      this.squash += this.squashSpeed * (dt / n);
    }
    this.squash = Math.max(-0.3, Math.min(0.2, this.squash));
  }
}
