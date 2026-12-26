// What the player hears: their own steps, wheels and jumps, by the ground they are on, the wind, birds, and water when
// it is near. Sounds of buttons and windows are in useScreenSounds.ts.
import { WATER_LEVEL } from '@profile-garden/core';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import type { Game } from '../app/load.ts';
import type { Pose } from '../avatar/gait.ts';
import { FEET } from '../player/body.ts';
import { useGreen } from '../playground/usePlayground.ts';
import { usePrefs } from '../settings.ts';
import { sound } from './engine.ts';
import { type Footing, footingAt } from './footing.ts';
import { useScreenSounds } from './useScreenSounds.ts';
import { useSoundKey } from './useSoundKey.ts';

/** Metres per step, walking and running. */
const STRIDE = { walk: 1.15, run: 2 };
const RUNNING = 4.5;
/** The fountain is heard this far (m), and the shore up to this height above the water. */
const FOUNTAIN = 22;
const SHORE = 5;
const TOP_SPEED = 13;
/** How loud wheels roll; soft ground swallows most of it. */
const ROLLING: Partial<Record<Footing, number>> = { stone: 1, wood: 0.9, gravel: 0.8 };
const SOFT = 0.45;

/** What the character did since the last frame, as sounds. */
class Steps {
  private walked = 0;
  private grounded: boolean = true;
  private climb = 0;
  private wading = false;
  private greetings: number;

  public constructor(greetings: number) {
    this.greetings = greetings;
  }

  public update(pose: Pose, footing: Footing, delta: number): void {
    const wading = footing === 'water';
    if (this.grounded && !pose.grounded && pose.climb > 2) {
      sound.play(pose.riding ? 'pop' : 'jump');
    } else if (
      (!this.grounded && pose.grounded && this.climb < -2) ||
      (wading && !this.wading && pose.speed > RUNNING)
    ) {
      sound.play(`land ${footing}`);
    }
    if (pose.greetings !== this.greetings) {
      sound.play('hello');
    }
    this.grounded = pose.grounded;
    this.climb = pose.climb;
    this.wading = wading;
    this.greetings = pose.greetings;
    this.walk(pose, footing, delta);
  }

  private walk(pose: Pose, footing: Footing, delta: number): void {
    if (!pose.grounded || pose.riding || pose.speed < 0.5) {
      return;
    }
    this.walked += pose.speed * Math.min(delta, 0.1);
    if (this.walked > (pose.speed > RUNNING ? STRIDE.run : STRIDE.walk)) {
      this.walked = 0;
      sound.play(`step ${footing}`);
    }
  }
}

export function Soundscape({ game }: { game: Game }) {
  const { player, snapshot, manager } = game;
  const volume = usePrefs(s => (s.sound ? s.volume : 0));
  const green = useGreen(snapshot);
  const steps = useMemo(() => new Steps(player.pose.greetings), [player]);

  useScreenSounds(game.editor);
  useSoundKey();
  useEffect(() => sound.setVolume(volume), [volume]);
  useEffect(() => {
    const start = () => sound.start();
    const seen = () => sound.awake(!document.hidden);
    window.addEventListener('pointerdown', start);
    window.addEventListener('keydown', start);
    document.addEventListener('visibilitychange', seen);
    return () => {
      window.removeEventListener('pointerdown', start);
      window.removeEventListener('keydown', start);
      document.removeEventListener('visibilitychange', seen);
      sound.awake(false);
    };
  }, []);

  useFrame(({ clock }, delta) => {
    const { pose, flying } = player;
    const speed = flying ? 0 : pose.speed;
    const footing = footingAt(manager, green, { x: player.x, y: player.y - FEET, z: player.z });
    if (!flying) {
      steps.update(pose, footing, delta);
    }
    const fountain = green ? 1 - Math.hypot(player.x - green.x, player.z - green.z) / FOUNTAIN : 0;
    const shore = 1 - (player.y - WATER_LEVEL) / SHORE;
    const waves = 0.65 + 0.35 * Math.sin(clock.elapsedTime * 0.9);
    sound.update(
      {
        wind: 0.35 + 0.15 * Math.sin(clock.elapsedTime * 0.23) + (speed / TOP_SPEED) * 0.8 + (flying ? 0.4 : 0),
        water: Math.max(0, fountain, Math.min(1, shore) * waves),
        wheels: pose.riding && pose.grounded ? (speed / TOP_SPEED) * (ROLLING[footing] ?? SOFT) : 0,
      },
      !flying,
    );
  });
  return null;
}
