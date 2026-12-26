// The lit glass of a screen: a plane with a small canvas on it, painted again when its picture changes.
import { useEffect, useMemo } from 'react';
import * as THREE from 'three/webgpu';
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
  const { material, texture, context } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = pixels.width;
    canvas.height = pixels.height;
    const made = new THREE.CanvasTexture(canvas);
    made.colorSpace = THREE.SRGBColorSpace;
    made.magFilter = THREE.NearestFilter;
    made.anisotropy = 8;
    return {
      texture: made,
      context: canvas.getContext('2d'),
      material: new THREE.MeshBasicNodeMaterial({ map: made }),
    };
  }, [pixels]);
  useEffect(
    () => () => {
      material.dispose();
      texture.dispose();
    },
    [material, texture],
  );
  useEffect(() => {
    if (!context) {
      return;
    }
    let current = true;
    const paint = () => {
      if (current) {
        drawScreen(context, picture);
        texture.needsUpdate = true;
      }
    };
    paint();
    // a canvas does not wait for a font of the page
    void document.fonts.load('20px "Jersey 10"').then(paint, () => undefined);
    return () => {
      current = false;
    };
  }, [context, texture, picture]);
  return (
    <mesh material={material}>
      <planeGeometry args={[size.width, size.height]} />
    </mesh>
  );
}
