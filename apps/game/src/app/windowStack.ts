// The windows over the game as a stack: Esc goes back out of the top one, and the last one leads back to the game. The
// hub (Esc in the game) is the list of all windows; it stays on screen beside the window opened from it, except for
// the map, the photo mode and the About window, which need the room. Windows with a key of their own open without the
// hub.

export type WindowId =
  | 'hub'
  | 'map'
  | 'photo'
  | 'share'
  | 'character'
  | 'account'
  | 'settings'
  | 'help'
  | 'credits'
  | 'about'
  | 'screen';
export type WindowStack = readonly WindowId[];

/** Windows that take the whole screen. */
const FULL = new Set<WindowId>(['map', 'photo', 'about']);

export const topWindow = (stack: WindowStack): WindowId | undefined => stack.at(-1);

/** Opens a window on top; one that is open already comes back to the top instead of opening twice. */
export function pushWindow(stack: WindowStack, id: WindowId): WindowStack {
  const at = stack.indexOf(id);
  return at < 0 ? [...stack, id] : stack.slice(0, at + 1);
}

/** Shows a window beside the hub, in place of the one that was there; one that takes the whole screen replaces both. */
export const besideHub = (id: WindowId): WindowStack => (FULL.has(id) ? [id] : ['hub', id]);

/** A window's own key: closes it when it is on top, else opens it (beside the hub when that is open). */
export function toggleWindow(stack: WindowStack, id: WindowId): WindowStack {
  if (topWindow(stack) === id) {
    return stack.slice(0, -1);
  }
  return stack[0] === 'hub' ? besideHub(id) : [id];
}

/** The windows to draw, left to right. */
export function visibleWindows(stack: WindowStack): WindowId[] {
  const top = topWindow(stack);
  if (top === undefined) {
    return [];
  }
  return stack[0] === 'hub' && top !== 'hub' ? ['hub', top] : [top];
}
