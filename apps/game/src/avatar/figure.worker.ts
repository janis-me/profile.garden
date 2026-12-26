// Makes the solid figures of characters off the main thread: decodes the sprite sheet, builds one mesh per step of the
// walk (voxel.ts, about 15 ms each) and a picture of the character for the UI.
import type { CarriedSheet } from '@profile-garden/core';
import * as Comlink from 'comlink';
import type { Prop } from './props.ts';
import { type Frame, type SheetLayout, sheetViews, strideOf } from './sheet.ts';
import { footRow, type VoxelMesh, voxelize } from './voxel.ts';

/** Sheets whose frames are larger than this were not drawn as pixel art of a small character (px). */
const MAX_SHEET = 4096;

export interface FigureData {
  /** One per column of the sheet. */
  steps: VoxelMesh[];
  /** Height of a frame in pixels, the unit of the meshes. */
  frameHeight: number;
  /** Rows from the feet to the top of the head. */
  height: number;
  /** The front view of the standing character, cropped to what is drawn. */
  picture: Blob;
}

async function decode(image: Blob): Promise<Frame> {
  const bitmap = await createImageBitmap(image, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const { width, height } = bitmap;
  if (width > MAX_SHEET || height > MAX_SHEET) {
    throw new Error(`sprite sheet of ${width} x ${height} px`);
  }
  const c = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  if (!c) {
    throw new Error('no 2D canvas');
  }
  c.drawImage(bitmap, 0, 0);
  bitmap.close();
  return c.getImageData(0, 0, width, height);
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The smallest box around the drawn pixels, or null for an empty frame. */
function drawn(f: Frame): Box | null {
  const b = { x0: f.width, y0: f.height, x1: -1, y1: -1 };
  for (let y = 0; y < f.height; y++) {
    for (let x = 0; x < f.width; x++) {
      if (f.data[(y * f.width + x) * 4 + 3]) {
        b.x0 = Math.min(b.x0, x);
        b.x1 = Math.max(b.x1, x);
        b.y0 = Math.min(b.y0, y);
        b.y1 = Math.max(b.y1, y);
      }
    }
  }
  return b.x1 < 0 ? null : b;
}

function picture(f: Frame, b: Box): Promise<Blob> {
  const canvas = new OffscreenCanvas(b.x1 - b.x0 + 1, b.y1 - b.y0 + 1);
  canvas.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(f.data), f.width, f.height), -b.x0, -b.y0);
  return canvas.convertToBlob();
}

/** The carried things in every column of the sheet. One that cannot be read stays a part of the body's drawing. */
async function carriedViews(carried: readonly CarriedSheet[], sheet: Frame, layout: SheetLayout): Promise<Prop[][]> {
  const sheets = await Promise.all(
    carried.map(async ({ place, image }) => ({ place, frame: await decode(image).catch(() => null) })),
  );
  const things = sheets.flatMap(({ place, frame }) =>
    frame?.width === sheet.width && frame.height === sheet.height ? [{ place, steps: sheetViews(frame, layout) }] : [],
  );
  return Array.from({ length: layout.columns }, (_, c) =>
    things.flatMap(({ place, steps }) => (steps[c] ? [{ kind: place, views: steps[c] }] : [])),
  );
}

const api = {
  /** The figure of a sheet, given as pixels or as an image file. Null if there is nothing drawn on it. */
  async build(
    source: Frame | Blob,
    layout: SheetLayout,
    carried: readonly CarriedSheet[] = [],
  ): Promise<FigureData | null> {
    const sheet = source instanceof Blob ? await decode(source) : source;
    const views = sheetViews(sheet, layout);
    const front = views[layout.idle]?.front;
    const box = front && drawn(front);
    if (!(front && box)) {
      return null;
    }
    // the same ground row for all steps, so the figure does not bob by a drawn pixel
    const foot = Math.max(...views.map(footRow));
    const props = await carriedViews(carried, sheet, layout);
    const steps = views.map((v, column) =>
      voxelize(v, foot, { stride: strideOf(layout, column), props: props[column] ?? [] }),
    );
    const data = {
      steps,
      frameHeight: front.height,
      height: foot - box.y0 + 1,
      picture: await picture(front, box),
    };
    return Comlink.transfer(
      data,
      steps.flatMap(m => [m.position.buffer, m.normal.buffer, m.color.buffer, m.index.buffer] as ArrayBuffer[]),
    );
  },
};

export type FigureWorkerApi = typeof api;

Comlink.expose(api);
