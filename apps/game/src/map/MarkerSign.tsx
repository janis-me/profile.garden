import type { MarkerLook } from '@profile-garden/core';
import { Icon } from '../ui/Icon.tsx';
import { SIGN_COLOURS, signColour, signIcon } from './markerLook.ts';

/** A marker's sign as it stands on the map, for lists and cards. */
export function MarkerSign({ look, scale = 2 }: { look: MarkerLook; scale?: number }) {
  return (
    <span className="marker-sign" style={{ background: SIGN_COLOURS[signColour(look.color)] }}>
      <Icon name={signIcon(look.icon)} scale={scale} />
    </span>
  );
}
