// A small menu at a point: opened by a right click, a long press or the menu key. The arrow keys move through its rows,
// a row's own key runs it, and Esc, B, Tab or a press anywhere else closes it.
import { type SyntheticEvent, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { KEYS, keyLabel } from '../player/keys.ts';
import { Icon } from './Icon.tsx';
import type { IconName } from './icons.ts';
import { Kbd } from './Panel.tsx';

export interface ContextMenuItem {
  id: string;
  icon: IconName;
  label: string;
  /** `KeyboardEvent.code` of the row's key. */
  code?: string;
  primary?: boolean;
  run: () => void;
}

/** Room between the menu and the edges of its box, and between the menu and the pointer (px). */
const EDGE = 8;
const OFFSET = 4;

/** Moves the focus for a key; false when the key is not for that. */
function moveFocus(menu: HTMLElement, code: string): boolean {
  const rows = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  const at = rows.indexOf(document.activeElement as HTMLElement);
  const next: Readonly<Record<string, number>> = {
    ArrowDown: (at + 1) % rows.length,
    ArrowUp: (Math.max(at, 0) - 1 + rows.length) % rows.length,
    Home: 0,
    End: rows.length - 1,
  };
  const to = next[code];
  if (to === undefined) {
    return false;
  }
  rows[to]?.focus();
  return true;
}

export function ContextMenu({
  label,
  x,
  y,
  items,
  onClose,
}: {
  label: string;
  /** Where it opens, in its positioned parent (px). It stays inside of that. */
  x: number;
  y: number;
  items: readonly ContextMenuItem[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const menu = ref.current;
    const parent = menu?.offsetParent;
    if (menu && parent) {
      const place = (at: number, length: number, room: number) =>
        Math.max(EDGE, at + OFFSET + length + EDGE > room ? Math.min(at - OFFSET, room - EDGE) - length : at + OFFSET);
      menu.style.left = `${place(x, menu.offsetWidth, parent.clientWidth)}px`;
      menu.style.top = `${place(y, menu.offsetHeight, parent.clientHeight)}px`;
    }
  }, [x, y]);

  useEffect(() => {
    const before = document.activeElement;
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    return () => {
      if (before instanceof HTMLElement && before !== document.body) {
        before.focus({ preventScroll: true });
      } else if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    };
  }, []);

  const run = useCallback(
    (item: ContextMenuItem) => {
      onClose();
      item.run();
    },
    [onClose],
  );

  // capture: these keys are for the menu and not for what it lies over
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const menu = ref.current;
      if (!menu || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      const item = items.find(i => i.code === e.code);
      if (e.code === 'Escape' || e.code === KEYS.back || e.code === 'Tab') {
        onClose();
      } else if (item && !e.repeat) {
        run(item);
      } else if (!moveFocus(menu, e.code)) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    const onPress = (e: PointerEvent) => {
      if (!(e.target instanceof Node && ref.current?.contains(e.target))) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    window.addEventListener('pointerdown', onPress, { capture: true });
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('keydown', onKey, { capture: true });
      window.removeEventListener('pointerdown', onPress, { capture: true });
      window.removeEventListener('blur', onClose);
    };
  }, [items, onClose, run]);

  return (
    <div ref={ref} className="ui-context-menu" role="menu" aria-label={label} onContextMenu={keepMenu}>
      {items.map(item => (
        <MenuRow key={item.id} item={item} onRun={run} />
      ))}
    </div>
  );
}

/** The browser's own menu would open over it. */
const keepMenu = (e: SyntheticEvent) => e.preventDefault();

function MenuRow({ item, onRun }: { item: ContextMenuItem; onRun: (item: ContextMenuItem) => void }) {
  const click = useCallback(() => onRun(item), [onRun, item]);
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      className="ui-context-menu__row"
      data-primary={item.primary || undefined}
      onClick={click}
    >
      <Icon name={item.icon} />
      <span>{item.label}</span>
      {item.code ? <Kbd>{keyLabel(item.code)}</Kbd> : null}
    </button>
  );
}
