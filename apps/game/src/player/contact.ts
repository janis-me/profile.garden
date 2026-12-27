/**
 * Rolling over uneven ground lifts the feet for a moment (s) without a jump. Longer than that is the air, also at the
 * top of a jump, where the character hangs still.
 */
const LIFTED = 0.15;
/** Going up or down faster than this without ground below (m/s) is a jump or a fall at once. */
const LEAVING = 1;

/** Whether a character counts as standing, from what the physics says every frame. */
export class Contact {
  private air = 0;

  public update(onGround: boolean, climb: number, dt: number): boolean {
    this.air = onGround ? 0 : this.air + dt;
    return onGround || (this.air < LIFTED && Math.abs(climb) < LEAVING);
  }
}
