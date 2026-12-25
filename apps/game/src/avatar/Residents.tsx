// Plot owners at home: the owner of a plot near the player who has a character on rpg.actor walks around in it.
import type { PlotAnchor } from '@profile-garden/assets';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import type * as THREE from 'three/webgpu';
import type { Game } from '../app/load.ts';
import { useStore } from '../plot/store.ts';
import { Avatar } from './Avatar.tsx';
import { Bubble } from './Bubble.tsx';
import type { Figure } from './FigureStore.ts';
import { PlotGround } from './plotGround.ts';
import { Wanderer } from './wander.ts';

/** Residents appear within this distance (m) and stay until LEAVE; the chunks there are in full detail. */
const APPEAR = 60;
const LEAVE = 80;
/** At most this many at once, the nearest first. */
const MOST = 8;
const LOOK_MS = 500;

const key = (a: PlotAnchor): string => `${a.cx},${a.cz}`;

export function Residents({ game }: { game: Game }) {
  const [near, setNear] = useState<readonly PlotAnchor[]>([]);
  const own = useStore(game.editor.store, s => s.account?.did ?? null);
  const last = useRef(0);
  useFrame(() => {
    const now = performance.now();
    if (now - last.current < LOOK_MS) {
      return;
    }
    last.current = now;
    const { player, manager, figures, profiles } = game;
    const found = manager
      .anchorsNear(player.x, player.z, LEAVE)
      // the player is at home in their own plot; owners who do not want to be shown to visitors stay away
      .filter(a => figures.owners.has(a.did) && a.did !== own && profiles.profile(a.did))
      .map(a => ({ a, d: Math.hypot(a.x - player.x, a.z - player.z) }))
      .filter(({ a, d }) => d < (near.some(n => n.did === a.did) ? LEAVE : APPEAR))
      .sort((a, b) => a.d - b.d)
      .slice(0, MOST)
      .map(({ a }) => a);
    if (found.length !== near.length || found.some(a => !near.some(n => key(n) === key(a)))) {
      setNear(found);
    }
  });
  return near.map(a => <Resident key={key(a)} game={game} anchor={a} />);
}

function Resident({ game, anchor }: { game: Game; anchor: PlotAnchor }) {
  const [figure, setFigure] = useState<Figure | null>(null);
  useEffect(() => {
    let current = true;
    void game.figures.account(anchor.did).then(f => current && setFigure(f));
    return () => {
      current = false;
    };
  }, [game, anchor.did]);
  return figure && <AtHome game={game} anchor={anchor} figure={figure} />;
}

function AtHome({ game, anchor, figure }: { game: Game; anchor: PlotAnchor; figure: Figure }) {
  const { manager, player, snapshot } = game;
  const group = useRef<THREE.Group>(null);
  const [greeting, setGreeting] = useState(false);
  const ground = useMemo(() => new PlotGround(manager, snapshot.manifest.seed, anchor), [manager, snapshot, anchor]);
  const wanderer = useMemo(() => Wanderer.at(ground), [ground]);
  const pose = useRef(wanderer?.pose ?? { speed: 0, climb: 0, grounded: true });
  useFrame((_, delta) => {
    const g = group.current;
    if (!(g && wanderer)) {
      return;
    }
    wanderer.update(Math.min(delta, 0.1), player);
    pose.current = wanderer.pose;
    const y = ground.height(wanderer);
    g.visible = y !== null;
    g.position.set(wanderer.x, (y ?? 0) + wanderer.air, wanderer.z);
    g.rotation.y = wanderer.yaw;
    if (wanderer.greeting !== greeting) {
      setGreeting(wanderer.greeting);
    }
  });
  if (!wanderer) {
    return null;
  }
  return (
    <group ref={group} visible={false}>
      <Avatar figure={figure} pose={pose} />
      <Bubble shown={greeting} height={figure.height} />
    </group>
  );
}
