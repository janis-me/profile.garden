// Draws fewer pixels while the frame rate is low (governor.ts). The world is made of blocks and pixels, so a lower
// resolution is hardly seen, but it is what weak GPUs gain the most from.
import { useFrame, useThree } from '@react-three/fiber';
import { useState } from 'react';
import { Governor } from './governor.ts';

/** Pixels of the game per CSS pixel, at most. */
const MOST = 2;

export function Resolution() {
  const setDpr = useThree(s => s.setDpr);
  const [governor] = useState(() => new Governor());
  useFrame((_, delta) => {
    const before = governor.scale;
    governor.frame(delta);
    if (governor.scale !== before) {
      setDpr(Math.min(MOST, window.devicePixelRatio) * governor.scale);
    }
  });
  return null;
}
