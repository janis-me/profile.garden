// Some real gardens on their way from the heap, where only likeness counts, to their place on the map.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Slider } from '../ui/Slider.tsx';
import { colourOf, type Picture, type Rgb, usePicture } from './picture.ts';

const SIZE = 420;
const MARGIN = 6;
const PLAY_MS = 3200;

const ease = (t: number): number => t * t * (3 - 2 * t);
const css = ([r, g, b]: Rgb): string => `rgb(${r} ${g} ${b})`;

/** The colour of each region, taken from its first neighbourhood. */
function regionColours(picture: Picture): string[] {
  const [, towns, hoods] = picture.groups;
  return picture.groups[0].map(region => {
    const hood = hoods.find(h => towns[h.parent]?.parent === region.id);
    return css(colourOf(picture, hood?.id ?? 0, 0));
  });
}

function draw(c: CanvasRenderingContext2D, picture: Picture, colours: readonly string[], t: number): void {
  const { before, after, region } = picture;
  c.fillStyle = '#f3e1b4';
  c.fillRect(0, 0, SIZE, SIZE);
  const scale = (SIZE - 2 * MARGIN) / 65_535;
  const k = ease(t);
  for (let i = 0; i < region.length; i++) {
    const [x0 = 0, y0 = 0] = [before[2 * i], before[2 * i + 1]];
    const [x1 = 0, y1 = 0] = [after[2 * i], after[2 * i + 1]];
    c.fillStyle = colours[region[i] ?? 0] ?? '#000';
    c.fillRect(
      Math.round(MARGIN + (x0 + (x1 - x0) * k) * scale),
      Math.round(MARGIN + (y0 + (y1 - y0) * k) * scale),
      2,
      2,
    );
  }
}

const percent = (v: number): string => {
  if (v === 0) {
    return 'The heap';
  }
  return v === 100 ? 'The map' : 'On the way';
};

export function MoveMap() {
  const picture = usePicture();
  const canvas = useRef<HTMLCanvasElement>(null);
  const colours = useRef<string[]>([]);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const ready = picture !== null && picture !== 'failed';
  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!(context && ready)) {
      return;
    }
    if (colours.current.length === 0) {
      colours.current = regionColours(picture);
    }
    draw(context, picture, colours.current, at / 100);
  }, [picture, ready, at]);
  useEffect(() => {
    if (!playing) {
      return;
    }
    const from = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, (now - from) / PLAY_MS));
      setAt(t * 100);
      if (t < 1) {
        frame = requestAnimationFrame(step);
      } else {
        setPlaying(false);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  const play = useCallback(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setAt(a => (a === 100 ? 0 : 100));
    } else {
      setPlaying(true);
    }
  }, []);
  const slide = useCallback((v: number) => {
    setPlaying(false);
    setAt(v);
  }, []);
  return (
    <figure className="figure figure--square">
      <div className="figure__map">
        {ready ? (
          <canvas
            ref={canvas}
            className="pixels"
            width={SIZE}
            height={SIZE}
            role="img"
            aria-label="Dots for gardens, moving from one heap to separate pieces of land"
          />
        ) : (
          <p className="figure__empty">{picture === 'failed' ? 'The map did not load.' : 'Loading the map'}</p>
        )}
      </div>
      <figcaption className="figure__controls">
        <Button variant="primary" disabled={!ready || playing} onClick={play}>
          <Icon name="play" />
          Move the gardens
        </Button>
        <Slider
          label="From the heap to the map"
          min={0}
          max={100}
          step={1}
          value={Math.round(at)}
          format={percent}
          disabled={!ready}
          onChange={slide}
        />
      </figcaption>
    </figure>
  );
}
