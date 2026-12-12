import { useCallback, useEffect, useState } from 'react';
import type { Settings } from '../settings.ts';
import type { Game } from './load.ts';
import { Search } from './Search.tsx';
import type { FrameStats } from './stats.ts';

const HELP = {
  fly: 'WASD move, E/Space up, Q/C down, drag to look, Shift fast, / to search. Add ?walk to the URL to walk.',
  walk: 'WASD move, Space jump, Shift run, V first person, drag to look, / to search.',
};

export function Hud({ game, stats, settings }: { game: Game; stats: FrameStats; settings: Settings }) {
  const [text, setText] = useState('');
  // the counter restarts the notice's timer when the same text comes again
  const [notice, setNotice] = useState(game.note === null ? null : { text: game.note, n: 0 });
  const showNotice = useCallback((t: string) => setNotice(prev => ({ text: t, n: (prev?.n ?? 0) + 1 })), []);
  useEffect(() => {
    const id = setInterval(() => {
      const { player, manager } = game;
      setText(
        [
          `${stats.backend}  ${stats.fps.toFixed(0)} fps  draws ${stats.drawCalls}  tris ${(stats.triangles / 1000).toFixed(0)}k`,
          `chunks ${manager.loadedCount}  pending ${manager.pending}`,
          `pos ${player.x.toFixed(0)} ${player.y.toFixed(0)} ${player.z.toFixed(0)}`,
        ].join('\n'),
      );
    }, 250);
    return () => clearInterval(id);
  }, [game, stats]);
  return (
    <>
      <pre className="overlay stats">{text}</pre>
      <p className="overlay help">{HELP[settings.mode]}</p>
      <Search world={game} onNotice={showNotice} />
      {notice !== null && <Notice key={notice.n} text={notice.text} />}
    </>
  );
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
