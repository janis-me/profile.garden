// The map in its groups: regions, towns or neighbourhoods, with the name of the one under the pointer.
import { type PointerEvent, useCallback, useRef, useState } from 'react';
import { Choice } from '../ui/Choice.tsx';
import { PictureCanvas } from './PictureCanvas.tsx';
import { groupOf, type Level, NO_LAND, usePicture } from './picture.ts';

const LEVELS = [
  { value: 'regions', label: 'Regions' },
  { value: 'towns', label: 'Towns' },
  { value: 'neighbourhoods', label: 'Neighbourhoods' },
] as const;
type LevelId = (typeof LEVELS)[number]['value'];

export function GroupMap() {
  const picture = usePicture();
  const [at, setAt] = useState<LevelId>('regions');
  const [hood, setHood] = useState<number | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const level = LEVELS.findIndex(l => l.value === at) as Level;
  const point = useCallback(
    (e: PointerEvent) => {
      const box = canvas.current?.getBoundingClientRect();
      if (!box || picture === null || picture === 'failed') {
        return;
      }
      const x = Math.floor(((e.clientX - box.left) / box.width) * picture.columns);
      const y = Math.floor(((e.clientY - box.top) / box.height) * picture.rows);
      const found = picture.land[y * picture.columns + x] ?? NO_LAND;
      setHood(found === NO_LAND ? null : found);
    },
    [picture],
  );
  const leave = useCallback((e: PointerEvent) => {
    // a finger always leaves; what it chose stays
    if (e.pointerType === 'mouse') {
      setHood(null);
    }
  }, []);
  const ready = picture !== null && picture !== 'failed';
  const group = ready && hood !== null ? groupOf(picture, hood, level) : undefined;
  return (
    <figure className="figure figure--square">
      <Choice label="Show" options={LEVELS} value={at} onChange={setAt} />
      <div className="figure__map" onPointerMove={point} onPointerDown={point} onPointerLeave={leave}>
        {ready ? (
          <PictureCanvas
            ref={canvas}
            picture={picture}
            level={level}
            chosen={group?.id ?? null}
            label="A map of all gardens, coloured by group"
          />
        ) : (
          <p className="figure__empty">{picture === 'failed' ? 'The map did not load.' : 'Loading the map'}</p>
        )}
      </div>
      <figcaption className="figure__sign" aria-live="polite">
        {group ? (
          <>
            <strong>{group.name || 'No name yet'}</strong>
            <span>
              {group.size.toLocaleString('en')} gardens{group.about.length > 0 ? `, ${group.about.join(', ')}` : null}
            </span>
          </>
        ) : (
          <span>Point at the map, or tap it, to see who lives there.</span>
        )}
      </figcaption>
    </figure>
  );
}
