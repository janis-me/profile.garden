// The pictures on the screens of the plots near the player. A screen lights up when the player comes close, and asks for
// its picture then; farther screens stay dark, as their asset is drawn.
import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import type { Game } from '../app/load.ts';
import { SCREEN_PIXELS, type ScreenPicture } from './drawScreen.ts';
import { SCREEN_FACE } from './face.ts';
import { Glass } from './Glass.tsx';
import { type NearScreen, screensNear } from './near.ts';
import { idle, plotPicture } from './pictures.ts';

/** Screens light up within this distance (m), and stay on until OFF. */
const ON = 28;
const OFF = 36;
/** At most this many at once, the nearest first. */
const MOST = 4;
const LOOK_MS = 500;
/** Screens are asked again this often: somebody may have gone live, or written something. */
const REFRESH_MS = 90_000;

const same = (a: NearScreen, b: NearScreen | undefined): boolean =>
  a.id === b?.id && a.source === b.source && a.x === b.x && a.z === b.z && a.angle === b.angle && a.y === b.y;

export function PlotScreens({ game }: { game: Game }) {
  const [near, setNear] = useState<readonly NearScreen[]>([]);
  const last = useRef(0);
  useFrame(() => {
    const now = performance.now();
    if (now - last.current < LOOK_MS) {
      return;
    }
    last.current = now;
    const { manager, plots, player } = game;
    const found = screensNear({ manager, plots, seed: game.snapshot.manifest.seed }, player, OFF)
      .filter(s => s.away < ON || near.some(n => n.id === s.id))
      .slice(0, MOST);
    if (found.length !== near.length || found.some((s, i) => !same(s, near[i]))) {
      setNear(found);
    }
  });
  return near.map(s => <PlotScreen key={s.id} game={game} screen={s} />);
}

const DARK = idle();

function PlotScreen({ game, screen }: { game: Game; screen: NearScreen }) {
  const { did, source } = screen;
  const [picture, setPicture] = useState<ScreenPicture>(DARK);
  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    const show = async () => {
      // null for owners who do not want to be shown to visitors; the profile feed asks for the ones near the player
      const profile = game.profiles.profile(did);
      if (profile) {
        const name = profile.displayName || profile.handle;
        const next = await plotPicture(game.media, source, { did, handle: profile.handle, name });
        if (current) {
          setPicture(next);
        }
      }
      if (current) {
        timer = setTimeout(() => void show(), profile ? REFRESH_MS : LOOK_MS);
      }
    };
    void show();
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [game, did, source]);
  return (
    <group position={[screen.x, screen.y, screen.z]} rotation-y={screen.angle}>
      <group position={[SCREEN_FACE.x, SCREEN_FACE.y, 0]} rotation-y={Math.PI / 2}>
        <Glass size={SCREEN_FACE} pixels={SCREEN_PIXELS} picture={picture} />
      </group>
    </group>
  );
}
