// Free-fly camera: WASD to move, E or Space up, Q, C or Ctrl down, drag to look, Shift for speed.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { inputBlocked } from '../app/ui.ts';
import { FLY_HEIGHT, type PlayerState } from './state.ts';

const SPEED = 25;
const FAST = 120;
const LOOK = 0.003;
const MAX_PITCH = 1.5;
/** Longest frame step, so a stall does not throw the camera far away. */
const MAX_DT = 0.1;

const UP = new Set(['KeyE', 'Space']);
const DOWN = new Set(['KeyQ', 'KeyC', 'ControlLeft']);

export function FlyCamera({ player }: { player: PlayerState }) {
  const { camera, gl } = useThree();
  const keys = useRef(new Set<string>());
  const look = useRef({ yaw: player.heading, pitch: -0.25 });

  useEffect(() => {
    camera.position.set(player.x, player.y, player.z);
    const down = (e: KeyboardEvent) => {
      if (!inputBlocked()) {
        keys.current.add(e.code);
      }
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const blur = () => keys.current.clear();
    const move = (e: PointerEvent) => {
      if (!(e.buttons & 1)) {
        return;
      }
      look.current.yaw -= e.movementX * LOOK;
      look.current.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, look.current.pitch - e.movementY * LOOK));
    };
    const el = gl.domElement;
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    el.addEventListener('pointermove', move);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      el.removeEventListener('pointermove', move);
    };
  }, [camera, gl, player]);

  const forward = useRef(new THREE.Vector3());
  const right = useRef(new THREE.Vector3());
  useFrame((_, delta) => {
    const t = player.teleport;
    if (t) {
      player.teleport = null;
      camera.position.set(t.x, t.y + FLY_HEIGHT, t.z);
      look.current.yaw = t.heading;
      keys.current.clear();
    }
    const k = keys.current;
    const step = (k.has('ShiftLeft') ? FAST : SPEED) * Math.min(delta, MAX_DT);
    const { yaw, pitch } = look.current;
    const f = forward.current.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    const r = right.current.set(-f.z, 0, f.x);
    const p = camera.position;
    const axis = (plus: boolean, minus: boolean) => (plus ? 1 : 0) - (minus ? 1 : 0);
    p.addScaledVector(f, step * axis(k.has('KeyW'), k.has('KeyS')));
    p.addScaledVector(r, step * axis(k.has('KeyD'), k.has('KeyA')));
    p.y +=
      step *
      axis(
        [...UP].some(c => k.has(c)),
        [...DOWN].some(c => k.has(c)),
      );
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    player.x = p.x;
    player.y = p.y;
    player.z = p.z;
    player.heading = yaw;
  });

  return null;
}
