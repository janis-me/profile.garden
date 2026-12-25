import { CameraControls, type CameraControlsImpl } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { REST_SMOOTH } from './camera.ts';

/** How long a glide takes to give way to the direct control of the mode (s). */
const SETTLE = 0.6;

/** The camera controls every mode shares (camera.ts); found by `useCamera`. */
export function GameCamera() {
  const controls = useRef<CameraControlsImpl>(null);
  useFrame((_, dt) => {
    const c = controls.current;
    if (c) {
      c.smoothTime += (REST_SMOOTH - c.smoothTime) * (1 - Math.exp(-dt / SETTLE));
    }
  });
  return <CameraControls ref={controls} makeDefault smoothTime={REST_SMOOTH} draggingSmoothTime={0.05} />;
}
