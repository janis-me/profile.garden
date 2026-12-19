// Decodes the packed ground images (packages/assets) into the raw layers of two texture arrays, off the main thread.
import * as Comlink from 'comlink';

export interface GroundLayers {
  size: number;
  /** One RGBA layer per material, sRGB colour. */
  color: Uint8Array;
  /** One RGBA layer per material: normal x, y and height, linear. */
  data: Uint8Array;
}

async function decode(url: string, size: number): Promise<Uint8ClampedArray> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`${url}: HTTP ${res.status}`);
  }
  // no colour conversion: the data images are not colours, and the colour images are already sRGB
  const bitmap = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  if (bitmap.width !== size || bitmap.height !== size) {
    throw new Error(`${url}: ${bitmap.width} x ${bitmap.height}, expected ${size} x ${size}`);
  }
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('no 2d context in the ground texture worker');
  }
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return ctx.getImageData(0, 0, size, size).data;
}

const api = {
  async load(files: { color: string; data: string }[], size: number): Promise<GroundLayers> {
    const layer = size * size * 4;
    const color = new Uint8Array(layer * files.length);
    const data = new Uint8Array(layer * files.length);
    await Promise.all(
      files.map(async (f, i) => {
        const [c, d] = await Promise.all([decode(f.color, size), decode(f.data, size)]);
        color.set(c, i * layer);
        data.set(d, i * layer);
      }),
    );
    return Comlink.transfer({ size, color, data }, [color.buffer, data.buffer]);
  },
};

export type GroundTextureApi = typeof api;

Comlink.expose(api);
