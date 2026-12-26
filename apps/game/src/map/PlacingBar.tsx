import { Button } from '../ui/Button.tsx';
import { useTouch } from '../ui/touch.ts';
import { useFlight } from './flight.ts';

const cancel = () => useFlight.getState().setPlacing(null);

/** Shown while the next click on the map chooses the place of a marker. */
export function PlacingBar() {
  const touch = useTouch();
  return (
    <section className="ui-panel map-card" aria-label="Placing a marker" aria-live="polite">
      <div className="map-card__row">
        <div className="map-card__text">
          <strong className="map-card__title">Where should it stand?</strong>
          <span className="map-card__detail">{touch ? 'Tap' : 'Click'} a garden or any other spot of the map.</span>
        </div>
        <Button onClick={cancel}>Cancel</Button>
      </div>
    </section>
  );
}
