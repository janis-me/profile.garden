// Draws the map on a 2D canvas: the tiles as crisp pixels, clouds, the names of the places that fit, and the signs.
import { CELL, type P2, PLOT_UNITS, plotToWorld } from '@profile-garden/core';
import { ICON_SIZE, type IconName, iconPath } from '../ui/icons.ts';
import { LEVELS, levelFor, tileSize, visibleTiles } from './levels.ts';
import { SIGN_COLOURS } from './markerLook.ts';
import type { Place } from './places.ts';
import { placeSigns, SIGN, type Sign } from './signs.ts';
import type { TileStore } from './TileStore.ts';
import { type Size, toScreen, type View } from './view.ts';

const COLOURS = {
  paper: '#efdcae',
  ink: '#3b2314',
  cream: '#fff3d2',
  marigold: '#ffc93f',
  leaf: '#84c354',
};

export interface Scene {
  view: View;
  size: Size;
  /** Device pixels per CSS pixel. */
  dpr: number;
  tiles: TileStore;
  places: readonly Place[];
  signs: readonly Sign[];
  /** The player, with the picture of their character once it is known. */
  player: { x: number; z: number; heading: number; picture: HTMLImageElement | null };
  /** Outlined plots: under the pointer and chosen. */
  cells: readonly { cx: number; cz: number; chosen: boolean }[];
  seed: number;
  /** Seconds, for what moves. */
  time: number;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A name on the map, where it was drawn (CSS pixels). */
interface LabelBox extends Box {
  place: Place;
}

/** What was drawn where, for clicks. */
export interface Drawn {
  labels: readonly LabelBox[];
  /** The last one is on top. */
  signs: readonly (Box & { sign: Sign })[];
}

type Ctx = CanvasRenderingContext2D;

function drawTiles(c: Ctx, { view, size, dpr, tiles }: Scene): void {
  const level = levelFor(view.s);
  tiles.want(visibleTiles(level, view, size));
  // from the coarsest up to the wanted one, so finer tiles cover coarser ones when they arrive
  for (let l = LEVELS.length - 1; l >= level; l--) {
    const spec = LEVELS[l];
    if (!spec) {
      continue;
    }
    const side = tileSize(spec);
    const list = visibleTiles(l, view, size);
    if (l !== level && list.length > 0) {
      tiles.want(list);
    }
    for (const t of list) {
      const picture = tiles.get(t);
      if (picture) {
        // edges on whole device pixels, shared with the neighbours: no seams
        const [x0, y0] = toScreen(view, size, t.tx * side, t.tz * side);
        const [x1, y1] = toScreen(view, size, (t.tx + 1) * side, (t.tz + 1) * side);
        const ax = Math.round(x0 * dpr);
        const ay = Math.round(y0 * dpr);
        c.drawImage(picture, ax, ay, Math.round(x1 * dpr) - ax, Math.round(y1 * dpr) - ay);
      }
    }
  }
  // then the tiles just out of view, so the map is there already when it is dragged or zoomed out a little
  const side = tileSize(LEVELS[level] ?? { m: 1, px: 1 });
  tiles.want(visibleTiles(level, view, { w: size.w + (2 * side) / view.s, h: size.h + (2 * side) / view.s }));
}

const CLOUD = [
  '....####........',
  '..########..##..',
  '.#############..',
  '################',
  '.++############.',
  '...++++++++++...',
];
/** Clouds over the whole world, each with its place and speed (m, m/s). */
const CLOUDS = Array.from({ length: 26 }, (_, i) => ({
  x: ((i * 7919) % 100) / 100,
  z: ((i * 4231) % 97) / 97,
  v: 60 + ((i * 37) % 50),
  size: 1 + (i % 3) * 0.4,
}));
const CLOUD_SPAN = 56_000;

/** Clouds drift by when the map shows a whole region; closer they fade away. */
function drawClouds(c: Ctx, { view, size, dpr, time }: Scene): void {
  const alpha = Math.min(0.85, Math.max(0, (view.s - 9) / 14));
  if (alpha === 0) {
    return;
  }
  const px = Math.round(4 * dpr);
  for (const cloud of CLOUDS) {
    const wx = ((cloud.x * CLOUD_SPAN + cloud.v * time) % CLOUD_SPAN) - 5000;
    const [sx, sy] = toScreen(view, size, wx, cloud.z * CLOUD_SPAN - 5000);
    const p = Math.round(px * cloud.size);
    const x = Math.round((sx * dpr) / px) * px;
    const y = Math.round((sy * dpr) / px) * px;
    if (x < -20 * p || y < -20 * p || x > size.w * dpr || y > size.h * dpr) {
      continue;
    }
    for (const [dy, tone] of [
      [14, 'shadow'],
      [0, 'cloud'],
    ] as const) {
      CLOUD.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
          const mark = row[i];
          if (mark === undefined || mark === '.') {
            continue;
          }
          c.globalAlpha = tone === 'shadow' ? alpha * 0.16 : alpha;
          const lit = mark === '#' ? '#fffaf0' : '#d5dfe6';
          c.fillStyle = tone === 'shadow' ? COLOURS.ink : lit;
          c.fillRect(x + i * p, y + (j + dy) * p, p, p);
        }
      });
    }
  }
  c.globalAlpha = 1;
}

/** Text size per level and the scales (m per pixel) between which its names show. */
const LABELS: Readonly<Record<Place['level'], { font: number; from: number; to: number }>> = {
  0: { font: 28, from: 16, to: Number.POSITIVE_INFINITY },
  1: { font: 23, from: 2.2, to: 40 },
  2: { font: 19, from: 0, to: 6 },
};
const LABEL_GAP = 10;

function drawLabels(c: Ctx, { view, size, dpr, places }: Scene): LabelBox[] {
  const boxes: LabelBox[] = [];
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'miter';
  c.miterLimit = 2;
  for (const place of places) {
    const look = LABELS[place.level];
    if (view.s < look.from || view.s > look.to) {
      continue;
    }
    const [x, y] = toScreen(view, size, place.x, place.z);
    if (x < 0 || y < 0 || x > size.w || y > size.h) {
      continue;
    }
    c.font = `${look.font * dpr}px "Jersey 10", system-ui, sans-serif`;
    const w = c.measureText(place.name).width / dpr;
    const box = { place, x: x - w / 2, y: y - look.font / 2, w, h: look.font };
    const free = boxes.every(
      b =>
        box.x > b.x + b.w + LABEL_GAP ||
        b.x > box.x + box.w + LABEL_GAP ||
        box.y > b.y + b.h + LABEL_GAP / 2 ||
        b.y > box.y + box.h + LABEL_GAP / 2,
    );
    if (!free) {
      continue;
    }
    boxes.push(box);
    c.lineWidth = 6 * dpr;
    c.strokeStyle = COLOURS.ink;
    c.strokeText(place.name, Math.round(x * dpr), Math.round(y * dpr));
    c.fillStyle = place.level === 0 ? COLOURS.marigold : COLOURS.cream;
    c.fillText(place.name, Math.round(x * dpr), Math.round(y * dpr));
  }
  return boxes;
}

const icons = new Map<IconName, { full: Path2D; half: Path2D }>();
function iconOf(name: IconName): { full: Path2D; half: Path2D } {
  let i = icons.get(name);
  if (!i) {
    i = { full: new Path2D(iconPath(name, '#')), half: new Path2D(iconPath(name, '+')) };
    icons.set(name, i);
  }
  return i;
}

/** A little sign on a peg, its tip at (x, y) in CSS pixels. */
function drawSign(c: Ctx, dpr: number, x: number, y: number, icon: IconName, colour: string): void {
  c.save();
  c.translate(Math.round(x * dpr), Math.round(y * dpr));
  c.scale(dpr, dpr);
  c.fillStyle = COLOURS.ink;
  c.fillRect(-17, -45, 34, 36);
  c.fillRect(-19, -43, 38, 32);
  c.fillRect(-5, -9, 10, 4);
  c.fillRect(-3, -5, 6, 5);
  c.fillStyle = colour;
  c.fillRect(-16, -42, 32, 30);
  c.fillRect(-2, -12, 4, 8);
  c.fillStyle = COLOURS.ink;
  c.translate(-ICON_SIZE, -39);
  c.scale(2, 2);
  const i = iconOf(icon);
  c.globalAlpha = 0.4;
  c.fill(i.half);
  c.globalAlpha = 1;
  c.fill(i.full);
  c.restore();
}

/** The player's character standing on the map, with a pointer to where they look. */
function drawPlayer(c: Ctx, { view, size, dpr, player, time }: Scene): void {
  const [x, y] = toScreen(view, size, player.x, player.z);
  c.save();
  c.translate(Math.round(x * dpr), Math.round(y * dpr));
  c.scale(dpr, dpr);
  const wave = (time * 0.7) % 1;
  c.globalAlpha = 1 - wave;
  c.strokeStyle = COLOURS.cream;
  c.lineWidth = 3;
  c.beginPath();
  c.ellipse(0, 0, 12 + wave * 22, 8 + wave * 15, 0, 0, Math.PI * 2);
  c.stroke();
  c.globalAlpha = 1;
  c.save();
  // heading 0 looks along -z, which is up on the map, and grows to the left
  c.rotate(-player.heading);
  c.fillStyle = COLOURS.ink;
  c.beginPath();
  c.moveTo(0, -34);
  c.lineTo(11, -16);
  c.lineTo(-11, -16);
  c.fill();
  c.fillStyle = COLOURS.marigold;
  c.beginPath();
  c.moveTo(0, -28);
  c.lineTo(6, -18.5);
  c.lineTo(-6, -18.5);
  c.fill();
  c.restore();
  c.fillStyle = 'rgb(43 28 14 / 35%)';
  c.beginPath();
  c.ellipse(0, 1, 13, 6, 0, 0, Math.PI * 2);
  c.fill();
  if (player.picture) {
    const { width, height } = player.picture;
    const k = Math.max(1, Math.round((46 / height) * 2 * dpr) / (2 * dpr));
    c.drawImage(player.picture, (-width * k) / 2, -height * k + 3, width * k, height * k);
  } else {
    c.fillStyle = COLOURS.leaf;
    c.fillRect(-6, -6, 12, 12);
  }
  c.restore();
}

const corner: P2 = { x: 0, z: 0 };

function drawCells(c: Ctx, { view, size, dpr, cells, seed }: Scene): void {
  // smaller than this, an outline would hide the plot
  if (CELL / view.s < 7) {
    return;
  }
  for (const cell of cells) {
    c.beginPath();
    for (const [i, j] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const) {
      plotToWorld(seed, cell.cx, cell.cz, i * PLOT_UNITS, j * PLOT_UNITS, corner);
      const [x, y] = toScreen(view, size, corner.x, corner.z);
      c.lineTo(Math.round(x * dpr), Math.round(y * dpr));
    }
    c.closePath();
    c.lineWidth = 6 * dpr;
    c.strokeStyle = COLOURS.ink;
    c.stroke();
    c.lineWidth = 3 * dpr;
    c.strokeStyle = cell.chosen ? COLOURS.marigold : COLOURS.cream;
    c.stroke();
  }
}

/** Draws everything. */
export function drawMap(c: Ctx, scene: Scene): Drawn {
  const { size, dpr, view, time } = scene;
  c.imageSmoothingEnabled = false;
  c.fillStyle = COLOURS.paper;
  c.fillRect(0, 0, size.w * dpr, size.h * dpr);
  drawTiles(c, scene);
  drawCells(c, scene);
  drawClouds(c, scene);
  const labels = drawLabels(c, scene);
  const placed = placeSigns(scene.signs, size, (x, z) => toScreen(view, size, x, z));
  for (const { sign, x, y } of placed) {
    const hop = sign.chosen ? Math.abs(Math.sin(time * 3.2)) * 6 : 0;
    drawSign(c, dpr, x, y - hop, sign.icon, SIGN_COLOURS[sign.colour]);
  }
  drawPlayer(c, scene);
  return {
    labels,
    signs: placed.map(({ sign, x, y }) => ({ sign, x: x - SIGN.w / 2, y: y - SIGN.h, w: SIGN.w, h: SIGN.h })),
  };
}
