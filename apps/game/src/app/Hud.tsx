import { useCallback, useEffect, useState } from 'react';
import { AccountBox, EditPanel } from '../plot/EditPanel.tsx';
import { PlotCard } from '../plot/PlotCard.tsx';
import { useStore } from '../plot/store.ts';
import { type UrlOptions, usePrefs } from '../settings.ts';
import { Button } from '../ui/Button.tsx';
import { Kbd } from '../ui/Panel.tsx';
import type { Game } from './load.ts';
import { Menu } from './Menu.tsx';
import { useMenuKeys } from './menuKeys.ts';
import { Search } from './Search.tsx';
import type { FrameStats } from './stats.ts';
import { travelTo } from './travel.ts';
import { useUi } from './ui.ts';

const openMenu = () => useUi.getState().setMenu(true);

export function Hud({ game, stats, options }: { game: Game; stats: FrameStats; options: UrlOptions }) {
  // the counter restarts the notice's timer when the same text comes again
  const [notice, setNotice] = useState(game.note === null ? null : { text: game.note, n: 0 });
  const showNotice = useCallback((t: string) => setNotice(prev => ({ text: t, n: (prev?.n ?? 0) + 1 })), []);
  const editing = useStore(game.editor.store, s => s.phase !== 'off');
  const showStats = usePrefs(s => s.debug.stats);
  const menu = useUi(s => s.menu);
  // while the mouse turns the camera, the controls on screen fade out (Enter brings them back)
  const looking = useUi(s => s.looking);
  // the free camera has its own controls
  const lookHint = useUi(s => s.camera === 'walk' && !s.looking && !s.dialog);
  useMenuKeys(!editing);
  const goHome = useCallback(() => {
    const did = game.editor.store.get().account?.did;
    if (did) {
      travelTo(game, did)
        .then(note => note && showNotice(note))
        .catch((e: unknown) => showNotice(`could not go to your plot: ${e instanceof Error ? e.message : String(e)}`));
    }
  }, [game, showNotice]);
  return (
    <>
      {showStats ? <DebugStats game={game} stats={stats} /> : null}
      {editing || menu ? null : (
        <>
          <div className="chrome" data-hidden={looking}>
            <Button className="menu-button" variant="ghost" onClick={openMenu} title="Esc">
              Menu <Kbd>Esc</Kbd>
            </Button>
            <Search world={game} onNotice={showNotice} />
            <AccountBox editor={game.editor} onHome={goHome} />
          </div>
          <PlotCard profiles={game.profiles} editor={game.editor} onNotice={showNotice} />
          {lookHint ? (
            <p className="look-hint">
              Click the world or press <Kbd>Enter</Kbd> to look around with the mouse
            </p>
          ) : null}
        </>
      )}
      {editing ? <EditHelp /> : null}
      <EditPanel editor={game.editor} geoms={game.items} forceWebGL={options.forceWebGL} />
      <Menu editor={game.editor} onHome={goHome} />
      {notice !== null && <Notice key={notice.n} text={notice.text} />}
    </>
  );
}

function EditHelp() {
  return (
    <p className="overlay help">
      Drag to turn the view, wheel to zoom, right-drag to pan. <Kbd>Q</Kbd> <Kbd>E</Kbd> turn, <Kbd>Del</Kbd> removes,{' '}
      <Kbd>Ctrl Z</Kbd> undo, <Kbd>Esc</Kbd> back.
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
  return <pre className="overlay stats">{text}</pre>;
}

/** A message at the top of the screen that goes away after a while, for example why the spawn was not found. */
function Notice({ text }: { text: string }) {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setShown(false), NOTICE_MS);
    return () => clearTimeout(id);
  }, []);
  return shown ? <p className="overlay notice">{text}</p> : null;
}

const NOTICE_MS = 10_000;
