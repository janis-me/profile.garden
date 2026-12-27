// The keys of the game. The roles are the same everywhere: E does the main thing, F the second one, B goes back (Esc
// too), M is the map, P takes a picture, N turns the sounds off, L likes a garden; while walking, R takes the skateboard
// and G says hello. T starts the tour and X ends it. Movement keys go through drei's KeyboardControls (App.tsx).

/** `KeyboardEvent.code` of each role. */
export const KEYS = {
  primary: 'KeyE',
  secondary: 'KeyF',
  back: 'KeyB',
  map: 'KeyM',
  board: 'KeyR',
  greet: 'KeyG',
  like: 'KeyL',
  photo: 'KeyP',
  sound: 'KeyN',
  tour: 'KeyT',
  skip: 'KeyX',
} as const;

/** What a key cap shows for a `KeyboardEvent.code`. */
export const keyLabel = (code: string): string => code.replace(/^Key|^Digit/, '').replace('Escape', 'Esc');

export const MOVE_KEYS = [
  { name: 'forward', keys: ['KeyW', 'ArrowUp'] },
  { name: 'backward', keys: ['KeyS', 'ArrowDown'] },
  { name: 'leftward', keys: ['KeyA', 'ArrowLeft'] },
  { name: 'rightward', keys: ['KeyD', 'ArrowRight'] },
  // up in the free camera
  { name: 'jump', keys: ['Space'] },
  { name: 'run', keys: ['Shift'] },
  // down in the free camera
  { name: 'sink', keys: ['KeyQ'] },
];

export type MoveKeys = Record<(typeof MOVE_KEYS)[number]['name'], boolean>;
