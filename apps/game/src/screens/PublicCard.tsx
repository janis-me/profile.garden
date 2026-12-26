// The card at the public screen: who is on it, and the way to the window where all streams can be watched.
import { useMemo } from 'react';
import { CardFrame } from '../plot/CardFrame.tsx';
import { actions } from '../plot/menu.ts';
import { useOnAir } from './onAir.ts';
import { openPublicScreen } from './screenWindow.ts';

export function PublicCard({ leaving }: { leaving: boolean }) {
  const broadcast = useOnAir(s => s.broadcast);
  const first = broadcast?.stream.did ?? null;
  const app = broadcast?.app.name;
  const page = useMemo(
    () =>
      actions({
        id: 'watch',
        label: first === null ? 'See who is live' : 'Watch',
        detail: app ? `On ${app}` : 'Live streams',
        symbol: 'screen',
        run: () => openPublicScreen(first),
      }),
    [first, app],
  );
  return (
    <CardFrame
      kind="public"
      label="Public screen"
      leaving={leaving}
      page={page}
      head={
        <header className="plot-card__head">
          <h2 className="plot-card__name">{broadcast ? broadcast.name : 'Public screen'}</h2>
          <p className="plot-card__handle">{broadcast ? 'Live now' : 'For everybody who comes by'}</p>
        </header>
      }
    />
  );
}
