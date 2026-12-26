// The bodies of everybody but the player: whoever is in `Characters` and near is solid for the player and the balls.
// Their owner moves them (a stroller, the skater, later a remote player); a body only follows.
import { useFrame } from '@react-three/fiber';
import { type RapierRigidBody, useRapier } from '@react-three/rapier';
import type { Character, Characters } from '../avatar/Characters.ts';
import { BESIDE, besidePlayer, OFF_AXIS } from './beside.ts';
import { FEET, HALF_HEIGHT, RADIUS } from './body.ts';
import type { PlayerState } from './state.ts';
import { useBodies } from './useBodies.ts';

/** Bodies appear within this distance of the player (m). */
const NEAR = 20;
export function CharacterBodies({ characters, player }: { characters: Characters; player: PlayerState }) {
  const { world, rapier } = useRapier();
  const bodies = useBodies<Character, RapierRigidBody>();
  useFrame(() => {
    const active = bodies.current;
    if (!active) {
      return;
    }
    const near = new Set(characters.near(player.x, player.z, NEAR));
    for (const [c, body] of active) {
      if (!near.has(c)) {
        world.removeRigidBody(body);
        active.delete(c);
      }
    }
    for (const c of near) {
      const y = c.at.y + FEET;
      // over their head there is nobody to push
      const level = Math.abs(player.y - y) < 2 * (HALF_HEIGHT + RADIUS);
      const { x, z } = besidePlayer(c.at, player, level ? BESIDE : OFF_AXIS);
      const body = active.get(c);
      if (body) {
        body.setNextKinematicTranslation({ x, y, z });
        continue;
      }
      const made = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z));
      // nobody stands on a head: ecctrl finds no ground there, and the player slides off
      made.userData = { ecctrl: { excludeCharacterRay: true } };
      world.createCollider(rapier.ColliderDesc.capsule(HALF_HEIGHT, RADIUS).setFriction(0), made);
      active.set(c, made);
    }
  });
  return null;
}
