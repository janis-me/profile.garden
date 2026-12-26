// The keys of the game. The roles are the same everywhere: E does the main thing, F the second one, B goes back (Esc
// too), M is the map, P takes a picture, N turns the sounds off; while walking, R takes the skateboard and G says hello. Movement keys go through drei's KeyboardControls (App.tsx).

/** `KeyboardEvent.code` of each role. */
export const KEYS = {
  primary: 'KeyE',
  secondary: 'KeyF',
  back: 'KeyB',
  map: 'KeyM',
  board: 'KeyR',
  greet: 'KeyG',
  photo: 'KeyP',
  sound: 'KeyN',
} as const;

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
