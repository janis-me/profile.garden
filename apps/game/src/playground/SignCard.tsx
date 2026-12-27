// The card at the signpost: which town the road leads to, and the two ways to go farther than on foot.
import { useMemo } from 'react';
import type { Game } from '../app/load.ts';
import { goTo } from '../app/travel.ts';
import { notify, useUi } from '../app/ui.ts';
import { errorText } from '../errorText.ts';
import { distanceTo } from '../map/distance.ts';
import { anyGarden, toGarden } from '../map/gardens.ts';
import { CardFrame } from '../plot/CardFrame.tsx';
import { actions } from '../plot/menu.ts';
import { townOf } from './town.ts';

const openMap = () => useUi.getState().openWindow('map');

async function surprise(game: Game): Promise<void> {
  try {
    const garden = await anyGarden(game.snapshot);
    if (garden) {
      goTo(game, toGarden(game.snapshot, garden));
    }
  } catch (e) {
    notify(`Could not find a garden: ${errorText(e)}`);
  }
}

export function SignCard({ game, leaving }: { game: Game; leaving: boolean }) {
  const town = useMemo(() => townOf(game), [game]);
  const page = useMemo(
    () =>
      actions(
        { id: 'map', label: 'Open the map', detail: 'Everybody has a garden', symbol: 'map', run: openMap },
        {
          id: 'surprise',
          label: 'Surprise me',
          detail: 'Travel to any garden',
          symbol: 'dice',
          run: () => void surprise(game),
        },
      ),
    [game],
  );
  return (
    <CardFrame
      kind="sign"
      label="Signpost"
      leaving={leaving}
      page={page}
      head={
        <header className="plot-card__head">
          <h2 className="plot-card__name">{town ? town.name : 'Signpost'}</h2>
          <p className="plot-card__handle">
            {town ? `Down this road, ${distanceTo(game.player, town)}` : 'Gardens in every direction'}
          </p>
        </header>
      }
    />
  );
}
