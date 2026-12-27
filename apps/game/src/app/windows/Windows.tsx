// Draws the open windows (windowStack.ts) over the game: the hub on the left with the window chosen from it on the
// right, or one window on its own. A click beside them goes back to the game.
import { lazy, type ReactNode, Suspense, useEffect, useRef } from 'react';
import { CharacterWindow } from '../../avatar/CharacterWindow.tsx';
import { MiniMap } from '../../map/MiniMap.tsx';
import { ShareWindow } from '../../photo/ShareWindow.tsx';
import { ScreenWindow } from '../../screens/ScreenWindow.tsx';
import type { Game } from '../load.ts';
import type { FrameStats } from '../stats.ts';
import { useUi } from '../ui.ts';
import { visibleWindows, type WindowId } from '../windowStack.ts';
import { AccountWindow } from './AccountWindow.tsx';
import { CreditsWindow } from './CreditsWindow.tsx';
import { HelpWindow } from './HelpWindow.tsx';
import { HubWindow } from './HubWindow.tsx';
import { SettingsWindow } from './SettingsWindow.tsx';

// an article with pictures that few open twice, so it loads when it is opened
const AboutWindow = lazy(async () => ({ default: (await import('../../about/AboutWindow.tsx')).AboutWindow }));

const closeAll = () => useUi.getState().closeWindows();

/** The map and the photo mode are not drawn here: they come and go with the camera (MapOverlay.tsx, PhotoOverlay.tsx). */
type PanelId = Exclude<WindowId, 'map' | 'photo'>;
const WINDOWS: Record<PanelId, (game: Game, stats: FrameStats) => ReactNode> = {
  hub: game => <HubWindow game={game} />,
  share: game => <ShareWindow game={game} />,
  character: game => <CharacterWindow game={game} />,
  account: game => <AccountWindow game={game} />,
  settings: () => <SettingsWindow />,
  help: (game, stats) => <HelpWindow game={game} stats={stats} />,
  credits: game => <CreditsWindow game={game} />,
  about: () => (
    <Suspense fallback={null}>
      <AboutWindow />
    </Suspense>
  ),
  screen: game => <ScreenWindow game={game} />,
};

export function Windows({ game, stats }: { game: Game; stats: FrameStats }) {
  const stack = useUi(s => s.windows);
  const shown = visibleWindows(stack).filter((id): id is PanelId => id !== 'map' && id !== 'photo');
  const alone = shown.length === 1 && shown[0] === 'hub';
  const box = useRef<HTMLDivElement>(null);
  // in the article they scroll
  useArrowKeys(box, shown.length > 0 && !shown.includes('about'));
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
          {WINDOWS[id](game, stats)}
        </div>
      ))}
      {alone ? (
        <div className="window" data-window="mini-map">
          <MiniMap game={game} />
        </div>
      ) : null}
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
      // a slider and a text of several lines use the arrows themselves
      const own = from instanceof HTMLTextAreaElement || (from instanceof HTMLInputElement && from.type === 'range');
      if (step === undefined || own) {
        return;
      }
      const all = [
        ...(box.current?.querySelectorAll<HTMLElement>('.window :is(button, input, textarea, a):not(:disabled)') ?? []),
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
