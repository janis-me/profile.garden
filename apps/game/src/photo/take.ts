// Takes the picture that is in the frame.
import type { Game } from '../app/load.ts';
import { drawPicture } from '../look/capture.ts';
import { nearestPlace } from '../map/places.ts';
import { fovAt, framedFov, frameOn, PICTURE_SIZE } from './frame.ts';
import { toBlob, toCanvas } from './image.ts';
import { MARK, MARK_SIZE } from './mark.ts';
import { usePhoto } from './store.ts';

/** What a post says until the player writes something else. */
const TEXT = 'Hello from https://profile.garden';
const QUALITY = 0.95;

/** The game's name in the lower right corner: cream letters with a dark outline, like on the loading screen. */
async function drawMark(canvas: HTMLCanvasElement): Promise<void> {
  const c = canvas.getContext('2d');
  if (!c) {
    return;
  }
  const style = getComputedStyle(document.documentElement);
  const side = Math.min(canvas.width, canvas.height);
  const font = `${Math.round(side * MARK_SIZE)}px ${style.getPropertyValue('--font-title')}`;
  await document.fonts.load(font, MARK);
  const o = Math.max(1, Math.round(side * MARK_SIZE * 0.05));
  const [x, y] = [canvas.width - side * MARK_SIZE * 0.6, canvas.height - side * MARK_SIZE * 0.6];
  c.font = font;
  c.textAlign = 'right';
  c.fillStyle = style.getPropertyValue('--color-wood-dark');
  for (const [dx, dy] of [
    [-o, 0],
    [o, 0],
    [0, -o],
    [0, o],
    [0, 2 * o],
  ] as const) {
    c.fillText(MARK, x + dx, y + dy);
  }
  c.fillStyle = style.getPropertyValue('--color-paper');
  c.fillText(MARK, x, y);
}

/** Describes the picture for people who cannot see it, as far as the game knows. */
function describe({ places, player }: Pick<Game, 'places' | 'player'>, figure: boolean): string {
  const open = places.filter(p => !p.adult);
  const place = nearestPlace(open, 2, player.x, player.z) ?? nearestPlace(open, 1, player.x, player.z);
  const what = figure && !player.flying ? 'My character, a small figure made of cubes, in the gardens' : 'The gardens';
  return `${what}${place ? ` of ${place.name}` : ''} in the game profile.garden.`;
}

export async function takePicture(game: Game): Promise<void> {
  const { aspect, zoom, mark, figure, setPicture } = usePhoto.getState();
  const size = PICTURE_SIZE[aspect];
  const screen = { width: window.innerWidth, height: window.innerHeight };
  const fov = framedFov(fovAt(zoom), screen.height, frameOn(screen, aspect).height);
  const canvas = await toCanvas(await drawPicture(c => toBlob(c, 'image/png'), { ...size, fov }));
  if (mark) {
    await drawMark(canvas);
  }
  setPicture(await toBlob(canvas, 'image/jpeg', QUALITY), size, { text: TEXT, alt: describe(game, figure) });
}
