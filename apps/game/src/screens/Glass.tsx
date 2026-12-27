// The lit glass of a screen: a plane with a small canvas on it, painted again when its picture changes.
import { useCallback } from 'react';
import { usePainted } from '../world/usePainted.ts';
import { drawScreen, type ScreenPicture } from './drawScreen.ts';

/** Looks towards local +z. */
export function Glass({
  size,
  pixels,
  picture,
}: {
  size: { width: number; height: number };
  pixels: { width: number; height: number };
  picture: ScreenPicture;
}) {
  const paint = useCallback((c: CanvasRenderingContext2D) => drawScreen(c, picture), [picture]);
  const material = usePainted(pixels, paint);
  return (
    <mesh material={material}>
      <planeGeometry args={[size.width, size.height]} />
    </mesh>
  );
}
