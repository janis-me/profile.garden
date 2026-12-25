// The movement keys of walking and of the free camera, for drei's KeyboardControls (App.tsx).

export const MOVE_KEYS = [
  { name: 'forward', keys: ['KeyW', 'ArrowUp'] },
  { name: 'backward', keys: ['KeyS', 'ArrowDown'] },
  { name: 'leftward', keys: ['KeyA', 'ArrowLeft'] },
  { name: 'rightward', keys: ['KeyD', 'ArrowRight'] },
  { name: 'jump', keys: ['Space'] },
  { name: 'run', keys: ['Shift'] },
  { name: 'rise', keys: ['KeyE'] },
  { name: 'sink', keys: ['KeyQ'] },
];

export type MoveKeys = Record<(typeof MOVE_KEYS)[number]['name'], boolean>;
