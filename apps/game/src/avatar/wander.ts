// What a character does at home: it stands about, strolls to another place in its plot, and greets a visitor who comes
// close, with two small jumps, then keeps an eye on them until they leave.
import type { Pose } from './gait.ts';
import type { Point } from './plotGround.ts';

/** The ground a character lives on (plotGround.ts). */
export interface Home {
  at(u: number, v: number): Point;
  free(p: Point): boolean;
  clear(a: Point, b: Point): boolean;
}

/** A visitor this close (m) is greeted... */
const GREET = 6;
/** ...and watched until they are this far away. */
const FORGET = 9;
const WALK_SPEED = 1.15;
const TURN = 7;
const REST = { min: 2, max: 8 };
const HOP_SPEED = 2.3;
const GRAVITY = 14;
const HOPS = 2;
const TRIES = 12;

export class Wanderer {
  public x: number;
  public z: number;
  /** Height above the ground (m), in a jump. */
  public air = 0;
  /** Direction the character faces: 0 is +z, a quarter turn is +x. */
  public yaw: number;
  /** Greeting or watching a visitor. */
  public greeting: boolean = false;
  public readonly pose: Pose = { speed: 0, climb: 0, grounded: true };
  private readonly home: Home;
  private readonly random: () => number;
  private goal: Point | null = null;
  private rest: number;
  private hops = 0;

  private constructor(home: Home, random: () => number, start: Point) {
    this.home = home;
    this.random = random;
    this.x = start.x;
    this.z = start.z;
    this.yaw = random() * Math.PI * 2;
    this.rest = random() * REST.max;
  }

  /** A character somewhere in its home, or null if there is no room for one. */
  public static at(home: Home, random: () => number = Math.random): Wanderer | null {
    for (let i = 0; i < TRIES; i++) {
      const p = home.at(random(), random());
      if (home.free(p)) {
        return new Wanderer(home, random, p);
      }
    }
    return null;
  }

  public update(dt: number, visitor: Point): void {
    const away = Math.hypot(visitor.x - this.x, visitor.z - this.z);
    if (!this.greeting && away < GREET) {
      this.greeting = true;
      this.goal = null;
      this.hops = HOPS;
    } else if (this.greeting && away > FORGET) {
      this.greeting = false;
      this.rest = REST.min;
    }
    this.pose.speed = 0;
    if (this.greeting) {
      this.turn(dt, visitor);
    } else if (this.goal) {
      this.walk(dt, this.goal);
    } else {
      this.rest -= dt;
      if (this.rest <= 0) {
        this.choose();
      }
    }
    this.jump(dt);
  }

  private choose(): void {
    this.rest = REST.min + this.random() * (REST.max - REST.min);
    const p = this.home.at(this.random(), this.random());
    if (this.home.clear(this, p)) {
      this.goal = p;
    }
  }

  private walk(dt: number, goal: Point): void {
    const left = Math.hypot(goal.x - this.x, goal.z - this.z);
    const step = WALK_SPEED * dt;
    if (left <= step) {
      this.goal = null;
      return;
    }
    this.turn(dt, goal);
    this.x += ((goal.x - this.x) / left) * step;
    this.z += ((goal.z - this.z) / left) * step;
    this.pose.speed = WALK_SPEED;
  }

  private turn(dt: number, to: Point): void {
    const want = Math.atan2(to.x - this.x, to.z - this.z);
    const d = want - this.yaw;
    // the short way round
    this.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-dt * TURN));
  }

  private jump(dt: number): void {
    const { pose } = this;
    if (pose.grounded) {
      if (this.hops > 0) {
        this.hops--;
        pose.grounded = false;
        pose.climb = HOP_SPEED;
      }
      return;
    }
    pose.climb -= GRAVITY * dt;
    this.air += pose.climb * dt;
    if (this.air <= 0) {
      this.air = 0;
      pose.climb = 0;
      pose.grounded = true;
    }
  }
}
