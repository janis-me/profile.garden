import { memo } from 'react';
import { ICON_SIZE, type IconName, iconPath } from './icons.ts';

/** A pixel icon in the text colour; `scale` is the size of one of its pixels in CSS pixels. */
export const Icon = memo(function PixelIcon({ name, scale = 2 }: { name: IconName; scale?: number }) {
  const size = ICON_SIZE * scale;
  return (
    <svg
      className="ui-icon"
      width={size}
      height={size}
      viewBox={`0 0 ${ICON_SIZE} ${ICON_SIZE}`}
      shapeRendering="crispEdges"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d={iconPath(name, '+')} opacity={0.4} />
      <path d={iconPath(name, '#')} />
    </svg>
  );
});
