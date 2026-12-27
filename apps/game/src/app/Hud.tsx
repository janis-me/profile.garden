import { useEffect, useState } from 'react';
import { MapOverlay } from '../map/MapOverlay.tsx';
import { PhotoOverlay } from '../photo/PhotoOverlay.tsx';
import { usePendingShare } from '../photo/pending.ts';
import { TouchControls } from '../player/TouchControls.tsx';
import { EditPanel } from '../plot/EditPanel.tsx';
import { PlotCard } from '../plot/PlotCard.tsx';
import { useStore } from '../plot/store.ts';
import { usePrefs } from '../settings.ts';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Kbd } from '../ui/Panel.tsx';
import { useTouch } from '../ui/touch.ts';
import { useIntro } from './intro.ts';
import type { Game } from './load.ts';
import type { FrameStats } from './stats.ts';
import { Tour } from './Tour.tsx';
import { useTour } from './tour.ts';
import { notify, useUi } from './ui.ts';
import { useWindowKeys } from './windowKeys.ts';
import { Windows } from './windows/Windows.tsx';

const openHub = () => useUi.getState().openWindow('hub');
const openMap = () => useUi.getState().openWindow('map');

export function Hud({ game, stats, webgl }: { game: Game; stats: FrameStats; webgl: boolean }) {
  const editing = useStore(game.editor.store, s => s.phase !== 'off');
  const showStats = usePrefs(s => s.debug.stats);
  const windows = useUi(s => s.windows.length > 0);
  const taken = useUi(s => s.cameraTaken);
  const notice = useUi(s => s.notice);
  const touch = useTouch();
  const lookHint = useUi(s => !(s.looking || s.dialog));
  const touring = useTour(s => s.phase !== 'over');
  useWindowKeys(!editing);
  usePendingShare();
  useEffect(() => {
    if (game.note !== null) {
      notify(game.note);
    }
  }, [game]);
  const arriving = useIntro(s => s.stage !== 'done');
  return (
    <div className="hud" data-hidden={arriving || undefined}>
      {showStats ? <DebugStats game={game} stats={stats} /> : null}
      {editing || windows || taken ? null : (
        <>
          {touch ? (
            <>
              <nav className="touch-bar" aria-label="Menu and map">
                <Button iconOnly aria-label="Menu" onClick={openHub}>
                  <Icon name="flower" />
                </Button>
                <Button iconOnly aria-label="Map" onClick={openMap}>
                  <Icon name="map" />
                </Button>
              </nav>
              <TouchControls player={game.player} />
            </>
          ) : null}
          <PlotCard game={game} />
          <Tour game={game} />
          {lookHint && !touch && !touring ? (
            <p className="sign look-hint">
              Click to look around <Kbd>R</Kbd> Skateboard <Kbd>G</Kbd> Hello <Kbd>M</Kbd> Map <Kbd>P</Kbd> Camera{' '}
              <Kbd>Esc</Kbd> Menu
            </p>
          ) : null}
        </>
      )}
      {editing ? (
        <EditHelp />
      ) : (
        <>
          <MapOverlay game={game} />
          <PhotoOverlay game={game} />
          <Windows game={game} stats={stats} />
        </>
      )}
      <EditPanel editor={game.editor} geoms={game.items} forceWebGL={webgl} />
      {notice === null ? null : <Notice key={notice.n} text={notice.text} />}
    </div>
  );
}

function EditHelp() {
  return (
    <p className="sign help">
      <Kbd>E</Kbd> Place or select <Kbd>F</Kbd> Remove <Kbd>R</Kbd> Turn <Kbd>Ctrl Z</Kbd> Undo <Kbd>B</Kbd> Back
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
