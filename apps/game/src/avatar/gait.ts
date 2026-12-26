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
  /** On a skateboard. */
  riding: boolean;
  /** How fast it turns to its left (rad/s). */
  turn: number;
  /** How often it has greeted so far: one more is one greeting. */
  greetings: number;
}

export const standing = (): Pose => ({
  speed: 0,
  climb: 0,
  grounded: true,
  riding: false,
  turn: 0,
  greetings: 0,
});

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

/** On the board: the body stands sideways (rad), ducks a little, and leans into a turn. */
const SIDEWAYS = 1.05;
const DUCK = 0.07;
const CARVE = 0.05;
const MAX_CARVE = 0.42;
/** One push with the foot, and the pause to the next (s). Pushes happen while the board gets faster. */
const PUSH = 0.32;
const PUSH_EVERY = 0.85;
/** The board turns once around its long axis in a jump (s). */
const FLIP = 0.45;
/** The little jumps of a greeting: height (m) and time for both (s). */
const HOP = 0.24;
const HOPS_TIME = 0.62;

export class Gait {
  /** Column of the sheet. */
  public column: number;
  /** Height above the ground (m). */
  public lift = 0;
  /** Forward tilt (rad). */
  public lean = 0;
  /** Vertical scale; the figure keeps its volume, so it gets thinner when it gets taller. */
  public stretch = 1;
  /** Lean to the left (rad). */
  public roll = 0;
  /** The body's turn away from where it goes (rad). */
  public side = 0;
  /** The board: nose up (rad), and the turn around its long axis in a jump. */
  public nose = 0;
  public flip = 0;
  private flipLeft = 0;
  private pushClock = 0;
  private lastSpeed = 0;
  private hopLeft = 0;
  private greetings: number | null = null;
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

    this.ride(dt, pose);
    this.greet(dt, pose);
    this.spring(dt, pose);
    const breath = moving ? 0 : Math.sin(this.time * 2.4) * 0.008;
    this.stretch = 1 + this.squash + (pose.riding ? -DUCK : breath);
  }

  private ride(dt: number, pose: Pose): void {
    const ease = 1 - Math.exp(-dt * 8);
    const { riding, grounded } = pose;
    const carve = riding ? Math.max(-MAX_CARVE, Math.min(MAX_CARVE, pose.turn * pose.speed * CARVE)) : 0;
    this.roll += (carve - this.roll) * ease;
    this.side += ((riding ? SIDEWAYS : 0) - this.side) * ease;
    this.nose += ((riding && !grounded ? Math.max(-0.3, Math.min(0.5, pose.climb * 0.09)) : 0) - this.nose) * ease;
    if (!riding) {
      this.flipLeft = 0;
      this.flip = 0;
      return;
    }
    if (!(grounded || this.flying) && pose.climb > 2) {
      this.flipLeft = FLIP;
    }
    this.flipLeft = Math.max(0, this.flipLeft - dt);
    this.flip = (this.flipLeft / FLIP) * Math.PI * 2;
    // feet stay on the deck, except for a push now and then while it gets faster
    const faster = pose.speed > this.lastSpeed + dt * 0.4;
    this.lastSpeed = pose.speed;
    this.pushClock = faster || this.pushClock > PUSH_EVERY - PUSH ? this.pushClock - dt : PUSH_EVERY;
    if (this.pushClock <= 0) {
      this.pushClock = PUSH_EVERY;
    }
    const pushing = grounded && this.pushClock > PUSH_EVERY - PUSH && pose.speed > 0.5 && faster;
    this.column = pushing ? (this.layout.order[0] ?? this.layout.idle) : this.layout.idle;
    this.lift *= 0.5;
  }

  private greet(dt: number, pose: Pose): void {
    if (this.greetings !== null && pose.greetings > this.greetings) {
      this.hopLeft = HOPS_TIME;
    }
    this.greetings = pose.greetings;
    if (this.hopLeft > 0) {
      this.hopLeft = Math.max(0, this.hopLeft - dt);
      this.lift = Math.abs(Math.sin((this.hopLeft / HOPS_TIME) * Math.PI * 2)) * HOP;
    }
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
