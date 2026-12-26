// The canvas of a map: keeps its size, draws every frame, and turns pointers into dragging, zooming (wheel or two
// fingers) and clicks. Used by the big map and by the small one beside the hub, which only shows.
import { cellToWorld } from '@profile-garden/core';
import { useEffect, useRef, useState } from 'react';
import type { Game } from '../app/load.ts';
import { usePlayerFigure } from '../avatar/usePlayerFigure.ts';
import { useStore } from '../plot/store.ts';
import type { MapControl } from './control.ts';
import { drawMap, type LabelBox, type Marker } from './draw.ts';
import { useFlight } from './flight.ts';
import { type Hover, listen, type MapClick } from './pointer.ts';

export function MapCanvas({
  game,
  control,
  onClick,
  onFrame,
}: {
  game: Game;
  control: MapControl;
  /** Without it the map only shows. */
  onClick?: (click: MapClick) => void;
  /** Before every frame, with its length (s). */
  onFrame?: (dt: number) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const labels = useRef<LabelBox[]>([]);
  const hover = useRef<Hover>({ cell: null });
  const click = useRef(onClick);
  const frame = useRef(onFrame);
  useEffect(() => {
    click.current = onClick;
    frame.current = onFrame;
  }, [onClick, onFrame]);
  const picture = usePicture(usePlayerFigure(game)?.figure.picture);
  const home = useStore(game.editor.store, s => s.home);

  useEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext('2d', { alpha: false });
    if (!(canvas && c)) {
      return;
    }
    const { seed, spawn } = game.snapshot.manifest;
    const fixed: Marker[] = [{ ...spawn, icon: 'flower', colour: 'leaf' }];
    if (home) {
      fixed.push({ ...cellCentreOf(seed, home), icon: 'house', colour: 'leaf' });
    }
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const { clientWidth: w, clientHeight: h } = canvas;
      if (w > 0 && h > 0 && (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr))) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      control.size = { w, h };
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    let id = 0;
    let last = performance.now();
    const loop = (now: number) => {
      id = requestAnimationFrame(loop);
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      frame.current?.(dt);
      control.step(dt);
      const { selection } = useFlight.getState();
      const cells = [];
      if (hover.current.cell) {
        cells.push({ ...hover.current.cell, chosen: false });
      }
      if (selection?.kind === 'plot') {
        cells.push({ cx: selection.cx, cz: selection.cz, chosen: true });
      }
      labels.current = drawMap(c, {
        view: control.view,
        size: control.size,
        dpr: canvas.width / Math.max(1, control.size.w),
        tiles: game.tiles,
        places: game.places,
        markers: selection ? [...fixed, { x: selection.x, z: selection.z, icon: 'pin', colour: 'marigold' }] : fixed,
        player: { x: game.player.x, z: game.player.z, heading: game.player.heading, picture },
        cells,
        seed,
        time: now / 1000,
      });
    };
    id = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(id);
      observer.disconnect();
    };
  }, [game, control, picture, home]);

  const interactive = onClick !== undefined;
  useEffect(() => {
    const canvas = ref.current;
    if (!(canvas && interactive)) {
      return;
    }
    return listen(canvas, control, labels, hover, game.snapshot.manifest.seed, at => click.current?.(at));
  }, [control, interactive, game]);

  return <canvas ref={ref} className="map-canvas" data-interactive={interactive || undefined} />;
}

const cellCentreOf = (seed: number, cell: { cx: number; cz: number }) =>
  cellToWorld(seed, cell.cx, cell.cz, { x: 0, z: 0 });

/** An image that has loaded, or null. */
function usePicture(url: string | undefined): HTMLImageElement | null {
  const [picture, setPicture] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (url === undefined) {
      setPicture(null);
      return;
    }
    const img = new Image();
    img.onload = () => setPicture(img);
    img.src = url;
    return () => {
      img.onload = null;
    };
  }, [url]);
  return picture;
}
