// Draws the open windows (windowStack.ts) over the game: the hub on the left with the window chosen from it on the
// right, or one window on its own. A click beside them goes back to the game.
import { type ReactNode, useEffect, useRef } from 'react';
import { CharacterWindow } from '../../avatar/CharacterWindow.tsx';
import type { Game } from '../load.ts';
import { useUi } from '../ui.ts';
import { visibleWindows, type WindowId } from '../windowStack.ts';
import { AccountWindow } from './AccountWindow.tsx';
import { HelpWindow } from './HelpWindow.tsx';
import { HubWindow } from './HubWindow.tsx';
import { SettingsWindow } from './SettingsWindow.tsx';

const closeAll = () => useUi.getState().closeWindows();

const WINDOWS: Record<WindowId, (game: Game) => ReactNode> = {
  hub: game => <HubWindow game={game} />,
  map: () => null,
  character: game => <CharacterWindow game={game} />,
  account: game => <AccountWindow game={game} />,
  settings: () => <SettingsWindow />,
  help: () => <HelpWindow />,
};

export function Windows({ game }: { game: Game }) {
  const stack = useUi(s => s.windows);
  const shown = visibleWindows(stack);
  const box = useRef<HTMLDivElement>(null);
  useArrowKeys(box, shown.length > 0);
  if (shown.length === 0) {
    return null;
  }
  return (
    <div ref={box} className="windows" data-count={shown.length}>
      <button
        type="button"
        className="windows__scrim"
        aria-label="Back to the garden"
        tabIndex={-1}
        onClick={closeAll}
      />
      {shown.map(id => (
        <div key={id} className="window" data-window={id} role="dialog">
          {WINDOWS[id](game)}
        </div>
      ))}
    </div>
  );
}

/** The up and down arrows move between the buttons and fields of the windows, as in most games. */
function useArrowKeys(box: { current: HTMLElement | null }, open: boolean): void {
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.code];
      const from = document.activeElement;
      // a slider uses the arrows itself
      if (step === undefined || (from instanceof HTMLInputElement && from.type === 'range')) {
        return;
      }
      const all = [
        ...(box.current?.querySelectorAll<HTMLElement>('.window :is(button, input, a):not(:disabled)') ?? []),
      ];
      if (all.length === 0) {
        return;
      }
      e.preventDefault();
      const at = all.indexOf(from as HTMLElement);
      const next = at < 0 ? all.find(el => el.closest('.ui-list')) : all[(at + step + all.length) % all.length];
      (next ?? all[0])?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [box, open]);
}
