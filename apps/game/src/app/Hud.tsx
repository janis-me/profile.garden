import { useEffect, useState } from 'react';
import { EditPanel } from '../plot/EditPanel.tsx';
import { PlotCard } from '../plot/PlotCard.tsx';
import { useStore } from '../plot/store.ts';
import { type UrlOptions, usePrefs } from '../settings.ts';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Kbd } from '../ui/Panel.tsx';
import type { Game } from './load.ts';
import type { FrameStats } from './stats.ts';
import { notify, useUi } from './ui.ts';
import { useWindowKeys } from './windowKeys.ts';
import { Windows } from './windows/Windows.tsx';

const openHub = () => useUi.getState().openWindow('hub');

export function Hud({ game, stats, options }: { game: Game; stats: FrameStats; options: UrlOptions }) {
  const editing = useStore(game.editor.store, s => s.phase !== 'off');
  const showStats = usePrefs(s => s.debug.stats);
  const windows = useUi(s => s.windows.length > 0);
  const notice = useUi(s => s.notice);
  const lookHint = useUi(s => !(s.looking || s.dialog));
  useWindowKeys(!editing);
  useEffect(() => {
    if (game.note !== null) {
      notify(game.note);
    }
  }, [game]);
  return (
    <>
      {showStats ? <DebugStats game={game} stats={stats} /> : null}
      {editing || windows ? null : (
        <>
          {/* touch screens have no Esc key */}
          <Button className="menu-button" iconOnly aria-label="Menu" onClick={openHub}>
            <Icon name="flower" />
          </Button>
          <PlotCard profiles={game.profiles} editor={game.editor} />
          {lookHint ? (
            <p className="sign look-hint">
              Click to look around <Kbd>Esc</Kbd> Menu
            </p>
          ) : null}
        </>
      )}
      {editing ? <EditHelp /> : <Windows game={game} />}
      <EditPanel editor={game.editor} geoms={game.items} forceWebGL={options.forceWebGL} />
      {notice === null ? null : <Notice key={notice.n} text={notice.text} />}
    </>
  );
}

function EditHelp() {
  return (
    <p className="sign help">
      Drag to turn the view, wheel to zoom <Kbd>Q</Kbd> <Kbd>E</Kbd> Turn the item <Kbd>Del</Kbd> Remove{' '}
      <Kbd>Ctrl Z</Kbd> Undo <Kbd>Esc</Kbd> Back
    </p>
  );
}

/** Frame and streaming statistics, top left in debug mode. */
function DebugStats({ game, stats }: { game: Game; stats: FrameStats }) {
  const [text, setText] = useState('');
  const camera = useUi(s => s.camera);
  useEffect(() => {
    const id = setInterval(() => {
      const { player, manager } = game;
      setText(
        [
          `${stats.backend}  ${stats.fps.toFixed(0)} fps  draws ${stats.drawCalls}  tris ${(stats.triangles / 1000).toFixed(0)}k`,
          `chunks ${manager.loadedCount}  pending ${manager.pending}`,
          `pos ${player.x.toFixed(1)} ${player.y.toFixed(1)} ${player.z.toFixed(1)}  ${camera}`,
          'F3 hides this',
        ].join('\n'),
      );
    }, 250);
    return () => clearInterval(id);
  }, [game, stats, camera]);
  return <pre className="sign stats">{text}</pre>;
}

/** A message at the top of the screen that goes away after a while, for example why the spawn was not found. */
function Notice({ text }: { text: string }) {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setShown(false), NOTICE_MS);
    return () => clearTimeout(id);
  }, []);
  return shown ? (
    <p className="sign notice" role="status">
      {text}
    </p>
  ) : null;
}

const NOTICE_MS = 10_000;
