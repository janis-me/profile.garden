// Decides how sharp the game is drawn, from its frame rate. It looks at the rate over a while, tries one step, and
// keeps it only if it helped: a phone that saves power runs at 30 fps whatever is drawn, and must not get blurred for it.

/** Shares of the full resolution (per side). */
const STEPS = [1, 0.85, 0.7, 0.55] as const;
/** Slower than this many frames per second is worth fewer pixels; from `FAST` on more may be tried again. */
const SLOW = 45;
const FAST = 56;
/** How long the rate is measured (s). */
const LOOK = 1.5;
/** A step down must make it this much faster. */
const GAIN = 1.08;
/** After a step that did not help it stays as it is for this long (s); each time twice as long. */
const REST = 20;
/** Frames longer than this (s) are pauses: another tab, a loading hitch. */
const PAUSE = 0.25;

export class Governor {
  private step = 0;
  private time = 0;
  private frames = 0;
  private rest = 0;
  private pause = REST;
  /** The step before the last change and the rate it had. */
  private before: { step: number; fps: number } | null = null;

  /** The share of the full resolution to draw with now. */
  public get scale(): number {
    return STEPS[this.step];
  }

  /** Call every frame with its time (s). */
  public frame(dt: number): void {
    if (dt > PAUSE) {
      return;
    }
    this.rest -= dt;
    this.time += dt;
    this.frames++;
    if (this.time < LOOK) {
      return;
    }
    const fps = this.frames / this.time;
    this.time = 0;
    this.frames = 0;
    this.judge(fps);
  }

  private judge(fps: number): void {
    const { before } = this;
    this.before = null;
    const lowered = before !== null && this.step > before.step;
    const raised = before !== null && this.step < before.step;
    if (before && ((lowered && fps < before.fps * GAIN) || (raised && fps < SLOW))) {
      this.step = before.step;
      this.rest = this.pause;
      this.pause *= 2;
    } else if (this.rest <= 0 && fps < SLOW && this.step < STEPS.length - 1) {
      this.before = { step: this.step, fps };
      this.step++;
    } else if (this.rest <= 0 && fps >= FAST && this.step > 0) {
      this.before = { step: this.step, fps };
      this.step--;
      // not again right away: more pixels are a guess
      this.rest = REST / 2;
    }
  }
}
