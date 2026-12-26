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
import type { Figure } from './FigureStore.ts';
import { standing } from './gait.ts';
import { GARDENERS } from './gardeners.ts';
import { Ground, type Point, terrainHeight } from './ground.ts';
import { dayOf, guestsOf } from './guests.ts';
import { Stroller } from './Stroller.tsx';
import { useGardener } from './usePlayerFigure.ts';

/** They walk between the fountain's basin and the first of the old trees (m from the middle). */
const WALK = [6.5, 21.5] as const;
const REACH = 24;
/** Accounts on the green at once, and how many are asked: some have no public profile, or no character that works. */
const MOST = 6;
const ASKED = 14;
const LOOK_MS = 700;
/** The game's own gardeners among them; they are there without a network too. */
const HELPERS = ['poppy', 'sage'];
const SKATER = 'blue';
const SKATER_SPEED = 6.5;

export function Visitors({ game }: { game: Game }) {
  const green = useGreenReady(game, REACH);
  return green && <OnTheGreen game={game} green={green} />;
}

function OnTheGreen({ game, green }: { game: Game; green: Point }) {
  const ground = useMemo(() => Ground.ring(game.manager, green, WALK, obstacles(green)), [game.manager, green]);
  const own = useStore(game.editor.store, s => s.account?.did ?? null);
  const [guests, setGuests] = useState<readonly string[]>([]);
  const asked = useRef<{ from: ReadonlySet<string>; dids: readonly string[] } | null>(null);
  const last = useRef(0);
  const { figures, profiles } = game;
  useEffect(
    () => () => {
      profiles.guests = [];
    },
    [profiles],
  );
  useFrame(() => {
    const now = performance.now();
    if (now - last.current < LOOK_MS) {
      return;
    }
    last.current = now;
    // the list of characters may still be on its way
    if (asked.current?.from !== figures.owners) {
      asked.current = { from: figures.owners, dids: guestsOf(figures.owners, dayOf(Date.now()), ASKED) };
      profiles.guests = asked.current.dids;
    }
    // the profile feed leaves out who does not want to be shown
    const shown = asked.current.dids.filter(did => did !== own && profiles.profile(did)).slice(0, MOST);
    if (shown.join() !== guests.join()) {
      setGuests(shown);
    }
  });
  return (
    <>
      {guests.map(did => (
        <Guest key={did} game={game} ground={ground} did={did} />
      ))}
      {HELPERS.map(id => (
        <Helper key={id} game={game} ground={ground} id={id} />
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

function Helper({ game, ground, id }: { game: Game; ground: Ground; id: string }) {
  const figure = useGardener(game.figures, id);
  return figure && <Stroller game={game} ground={ground} figure={figure} did={null} />;
}

/** Rounds on the ring path. Where it is depends on the clock only, so everybody sees it at the same place. */
function Skater({ game, green }: { game: Game; green: Point }) {
  const figure = useGardener(game.figures, GARDENERS.find(g => g.id === SKATER)?.id ?? '');
  const group = useRef<THREE.Group>(null);
  const pose = useRef({ ...standing(), riding: true, speed: SKATER_SPEED, turn: -SKATER_SPEED / RING_RADIUS });
  useFrame(() => {
    const g = group.current;
    if (!g) {
      return;
    }
    const round = (2 * Math.PI * RING_RADIUS) / SKATER_SPEED;
    const a = (((Date.now() / 1000) % round) / round) * Math.PI * 2;
    const at = { x: green.x + Math.cos(a) * RING_RADIUS, z: green.z + Math.sin(a) * RING_RADIUS };
    const y = terrainHeight(game.manager, at);
    g.visible = y !== null;
    g.position.set(at.x, y ?? 0, at.z);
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
