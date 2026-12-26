import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { ICON_SIZE, iconPath } from '../ui/icons.ts';

/** Size of the speech bubble in the world (m), and its gap to the head. */
const SIZE = 0.62;
const GAP = 0.12;
/** Pixels of the drawing. */
const PIXELS = 20;
/** The bubble goes away again after this long (s). */
const SECONDS = 4;

/** A speech bubble with a flower, drawn in the colours of the UI. */
function draw(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = PIXELS;
  canvas.height = PIXELS;
  const c = canvas.getContext('2d');
  if (c) {
    const style = getComputedStyle(document.documentElement);
    const colour = (name: string) => style.getPropertyValue(`--color-${name}`);
    c.fillStyle = colour('wood-dark');
    c.fillRect(1, 0, 18, 17);
    c.fillRect(0, 1, 20, 15);
    c.fillRect(8, 17, 4, 2);
    c.fillStyle = colour('paper');
    c.fillRect(1, 1, 18, 15);
    c.fillRect(9, 16, 2, 2);
    c.translate((PIXELS - ICON_SIZE) / 2, 2.5 - 0.5);
    c.fillStyle = colour('rose');
    c.fill(new Path2D(iconPath('flower', '+')));
    c.fillStyle = colour('leaf-shade');
    c.fill(new Path2D(iconPath('flower', '#')));
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}

/** Pops up over a character of this height each time `times`, the number of its greetings, goes up. */
export function Bubble({ times, height }: { times: number; height: number }) {
  const sprite = useRef<THREE.Sprite>(null);
  const material = useMemo(() => new THREE.SpriteNodeMaterial({ map: draw(), alphaTest: 0.5 }), []);
  useEffect(
    () => () => {
      material.map?.dispose();
      material.dispose();
    },
    [material],
  );
  const left = useRef(0);
  useEffect(() => {
    left.current = times > 0 ? SECONDS : 0;
  }, [times]);
  useFrame((_, dt) => {
    const s = sprite.current;
    if (!s) {
      return;
    }
    left.current -= dt;
    const size = s.scale.x + ((left.current > 0 ? SIZE : 0) - s.scale.x) * (1 - Math.exp(-dt * 12));
    s.scale.setScalar(size);
    s.visible = size > 0.02;
    s.position.y = height + GAP + size / 2;
  });
  return <sprite ref={sprite} material={material} scale={0} visible={false} />;
}
