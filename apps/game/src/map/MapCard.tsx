// The card at the bottom of the map: a picture, lines of text, and the actions on what is chosen.
import { type ReactNode, useCallback } from 'react';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Kbd } from '../ui/Panel.tsx';
import { useFlight } from './flight.ts';

const clear = () => useFlight.getState().select(null);

export function MapCard({
  label,
  busy = false,
  picture,
  onTravel,
  actions,
  below,
  children,
}: {
  label: string;
  busy?: boolean;
  picture: ReactNode;
  onTravel: () => void;
  /** Beside the way there. */
  actions?: ReactNode;
  /** Under the whole row. */
  below?: ReactNode;
  children: ReactNode;
}) {
  const travel = useCallback(() => onTravel(), [onTravel]);
  return (
    <section className="ui-panel map-card" aria-label={label} aria-busy={busy} aria-live="polite">
      <div className="map-card__row">
        {picture}
        <div className="map-card__text">{children}</div>
        <div className="map-card__actions">
          <Button variant="primary" onClick={travel}>
            <Kbd>E</Kbd>
            Travel here
          </Button>
          {actions ? <div className="map-card__more">{actions}</div> : null}
        </div>
      </div>
      {below}
      <Button size="small" iconOnly aria-label="Deselect" className="map-card__close" onClick={clear}>
        <Icon name="close" scale={1} />
      </Button>
    </section>
  );
}
