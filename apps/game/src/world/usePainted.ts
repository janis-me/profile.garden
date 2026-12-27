// A small canvas as the material of a plane in the world: its pixels are shown as they are. What is see-through on the
// canvas is so in the world.
import { useEffect, useMemo } from 'react';
import * as THREE from 'three/webgpu';

/** `paint` draws the canvas, and again whenever it is another function; `size` stays the same. */
export function usePainted(
  { width, height }: { width: number; height: number },
  paint: (c: CanvasRenderingContext2D) => void,
): THREE.Material {
  const { material, texture, context } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const made = new THREE.CanvasTexture(canvas);
    made.colorSpace = THREE.SRGBColorSpace;
    made.magFilter = THREE.NearestFilter;
    made.anisotropy = 8;
    return {
      texture: made,
      context: canvas.getContext('2d'),
      material: new THREE.MeshBasicNodeMaterial({ map: made, alphaTest: 0.5 }),
    };
  }, [width, height]);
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
    const draw = () => {
      if (current) {
        paint(context);
        texture.needsUpdate = true;
      }
    };
    draw();
    // a canvas does not wait for a font of the page
    void document.fonts.load('20px "Jersey 10"').then(draw, () => undefined);
    return () => {
      current = false;
    };
  }, [context, texture, paint]);
  return material;
}
