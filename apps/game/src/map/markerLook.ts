// What markers look like: the names and colours a player can choose from, and what stands in for ones this version of
// the game does not know (records can come from a newer one).
import type { MarkerLook, MarkerRecord } from '@profile-garden/core';
import type { IconName } from '../ui/icons.ts';

/** Colours of the signs on the map. */
export const SIGN_COLOURS = {
  marigold: '#ffc93f',
  leaf: '#84c354',
  rose: '#dd5f48',
  sky: '#7fb8e6',
  cream: '#fff3d2',
} as const;

export type SignColour = keyof typeof SIGN_COLOURS;

export const MARKER_ICONS = [
  { value: 'pin', label: 'Pin' },
  { value: 'star', label: 'Star' },
  { value: 'heart', label: 'Heart' },
  { value: 'flower', label: 'Flower' },
  { value: 'leaf', label: 'Leaf' },
  { value: 'house', label: 'House' },
] as const satisfies readonly { value: IconName; label: string }[];

export const MARKER_COLOURS: readonly { value: string; label: string; colour: SignColour }[] = [
  { value: 'yellow', label: 'Yellow', colour: 'marigold' },
  { value: 'green', label: 'Green', colour: 'leaf' },
  { value: 'red', label: 'Red', colour: 'rose' },
  { value: 'blue', label: 'Blue', colour: 'sky' },
  { value: 'white', label: 'White', colour: 'cream' },
];

export const NEW_LOOK: MarkerLook = { name: '', icon: 'pin', color: 'yellow' };

export const lookOf = ({ name, icon, color }: MarkerRecord): MarkerLook => ({
  name: name ?? '',
  icon: icon ?? NEW_LOOK.icon,
  color: color ?? NEW_LOOK.color,
});

export const signIcon = (icon: string): IconName => MARKER_ICONS.find(i => i.value === icon)?.value ?? 'pin';

export const signColour = (color: string): SignColour =>
  MARKER_COLOURS.find(c => c.value === color)?.colour ?? 'marigold';

export const markerName = (record: MarkerRecord): string => record.name || 'My marker';
