// Life on the green at the start: visitors who stroll about and a skater on the ring path.
import { RING_RADIUS } from '@profile-garden/worldgen';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import type * as THREE from 'three/webgpu';
import type { Game } from '../app/load.ts';
import { obstacles } from '../playground/layout.ts';
import { useGreenReady } from '../playground/usePlayground.ts';
import { useStore } from '../plot/store.ts';
import { Avatar } from './Avatar.tsx';
import type { Character } from './Characters.ts';
import type { Figure } from './FigureStore.ts';
import { standing } from './gait.ts';
import { GARDENERS } from './gardeners.ts';
import { Ground, type Point, terrainHeight } from './ground.ts';
import { dayOf, guestsOf } from './guests.ts';
import { Stroller } from './Stroller.tsx';
import { swerve } from './skate.ts';
import { useGardener } from './usePlayerFigure.ts';

/** They walk between the fountain's basin and the first of the old trees (m from the middle). */
const WALK = [6.5, 21.5] as const;
const REACH = 24;
/** Visitors on the green at once. */
const MOST = 8;
const LOOK_MS = 700;
const SKATER = 'blue';
const SKATER_SPEED = 6.5;
/** How fast the skater leaves its ring for somebody on it, and comes back (per second). */
const SWERVE_RATE = 7;

export function Visitors({ game }: { game: Game }) {
  const green = useGreenReady(game, REACH);
  return green && <OnTheGreen game={game} green={green} />;
}

function OnTheGreen({ game, green }: { game: Game; green: Point }) {
  const ground = useMemo(() => Ground.ring(game.manager, green, WALK, obstacles(green)), [game.manager, green]);
  const own = useStore(game.editor.store, s => s.account?.did ?? null);
  const [guests, setGuests] = useState<readonly string[]>([]);
  const last = useRef(0);
  const { profiles } = game;
  const [asked] = useState(() => guestsOf(dayOf(Date.now())));
  useEffect(() => {
    profiles.guests = asked;
    return () => {
      profiles.guests = [];
    };
  }, [profiles, asked]);
  useFrame(() => {
    const now = performance.now();
    if (now - last.current < LOOK_MS) {
      return;
    }
    last.current = now;
    // the profile feed leaves out who does not want to be shown
    const shown = asked.filter(did => did !== own && profiles.profile(did)).slice(0, MOST);
    if (shown.join() !== guests.join()) {
      setGuests(shown);
    }
  });
  return (
    <>
      {guests.map(did => (
        <Guest key={did} game={game} ground={ground} did={did} />
      ))}
      <Skater game={game} green={green} />
    </>
  );
}

function Guest({ game, ground, did }: { game: Game; ground: Ground; did: string }) {
  const [figure, setFigure] = useState<Figure | null>(null);
  useEffect(() => {
    let current = true;
    void game.figures.account(did).then(f => current && setFigure(f));
    return () => {
      current = false;
    };
  }, [game, did]);
  return figure && <Stroller game={game} ground={ground} figure={figure} did={did} />;
}

/**
 * Rounds on the ring path. Where it is depends on the clock only, so everybody sees it at the same place, except for the
 * way around the player.
 */
function Skater({ game, green }: { game: Game; green: Point }) {
  const figure = useGardener(game.figures, GARDENERS.find(g => g.id === SKATER)?.id ?? '');
  const group = useRef<THREE.Group>(null);
  const pose = useRef({ ...standing(), riding: true, speed: SKATER_SPEED, turn: -SKATER_SPEED / RING_RADIUS });
  const character = useMemo(
    (): Character | null => figure && { did: null, at: { x: green.x, y: 0, z: green.z }, height: figure.height },
    [figure, green],
  );
  useEffect(() => (character ? game.characters.add(character) : undefined), [game, character]);
  const aside = useRef(0);
  useFrame((_, delta) => {
    const g = group.current;
    if (!(g && character)) {
      return;
    }
    const round = (2 * Math.PI * RING_RADIUS) / SKATER_SPEED;
    const a = (((Date.now() / 1000) % round) / round) * Math.PI * 2;
    const other = { x: game.player.x - green.x, z: game.player.z - green.z };
    const turn = Math.atan2(other.z, other.x) - a;
    const ahead = Math.atan2(Math.sin(turn), Math.cos(turn)) * RING_RADIUS;
    const want = swerve(ahead, Math.hypot(other.x, other.z) - RING_RADIUS);
    aside.current += (want - aside.current) * (1 - Math.exp(-delta * SWERVE_RATE));
    const radius = RING_RADIUS + aside.current;
    const at = { x: green.x + Math.cos(a) * radius, z: green.z + Math.sin(a) * radius };
    const y = terrainHeight(game.manager, at);
    g.visible = y !== null;
    g.position.set(at.x, y ?? 0, at.z);
    Object.assign(character.at, { ...at, y: y ?? 0 });
    g.rotation.y = -a;
  });
  return (
    figure && (
      <group ref={group} visible={false}>
        <Avatar figure={figure} pose={pose} />
      </group>
    )
  );
}
