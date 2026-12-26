// A character that the game walks about on some ground: the owner of a plot at home, or a visitor on the green.
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import type * as THREE from 'three/webgpu';
import type { Game } from '../app/load.ts';
import { Avatar } from './Avatar.tsx';
import { Bubble } from './Bubble.tsx';
import type { Character } from './Characters.ts';
import type { Figure } from './FigureStore.ts';
import { standing } from './gait.ts';
import type { Ground } from './ground.ts';
import { Wanderer } from './wander.ts';

/** `did`: whose character it is, so the card finds it; null for the game's own gardeners. */
export function Stroller({
  game,
  ground,
  figure,
  did,
}: {
  game: Game;
  ground: Ground;
  figure: Figure;
  did: string | null;
}) {
  const { player, characters } = game;
  const group = useRef<THREE.Group>(null);
  const [greetings, setGreetings] = useState(0);
  const wanderer = useMemo(() => Wanderer.at(ground), [ground]);
  const character = useMemo(
    (): Character | null =>
      did !== null && wanderer
        ? {
            did,
            at: { x: wanderer.x, y: ground.height(wanderer) ?? player.y, z: wanderer.z },
            height: figure.height,
          }
        : null,
    [did, wanderer, ground, figure, player],
  );
  useEffect(() => (character ? characters.add(character) : undefined), [characters, character]);
  const pose = useRef(wanderer?.pose ?? standing());
  useFrame((_, delta) => {
    const g = group.current;
    if (!(g && wanderer)) {
      return;
    }
    wanderer.update(Math.min(delta, 0.1), player, player.pose.greetings);
    pose.current = wanderer.pose;
    const y = ground.height(wanderer);
    g.visible = y !== null;
    g.position.set(wanderer.x, (y ?? 0) + wanderer.air, wanderer.z);
    g.rotation.y = wanderer.yaw;
    if (character) {
      character.at.x = wanderer.x;
      character.at.y = y ?? character.at.y;
      character.at.z = wanderer.z;
    }
    if (wanderer.greetings !== greetings) {
      setGreetings(wanderer.greetings);
    }
  });
  if (!wanderer) {
    return null;
  }
  return (
    <group ref={group} visible={false}>
      <Avatar figure={figure} pose={pose} />
      <Bubble times={greetings} height={figure.height} />
    </group>
  );
}
