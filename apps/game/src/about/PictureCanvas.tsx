// The picture of the map on a canvas with one pixel for each cell; the page scales it up.
import { type Ref, useCallback } from 'react';
import { drawMap } from './drawMap.ts';
import type { Level, Picture } from './picture.ts';

export function PictureCanvas({
  picture,
  level,
  chosen,
  label,
  ref,
}: {
  picture: Picture;
  level: Level;
  chosen: number | null;
  label: string;
  ref?: Ref<HTMLCanvasElement>;
}) {
  const draw = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      const context = canvas?.getContext('2d');
      if (context) {
        drawMap(context, picture, level, chosen);
      }
      if (typeof ref === 'function') {
        ref(canvas);
      } else if (ref) {
        ref.current = canvas;
      }
    },
    [picture, level, chosen, ref],
  );
  return (
    <canvas ref={draw} className="pixels" width={picture.columns} height={picture.rows} role="img" aria-label={label} />
  );
}
