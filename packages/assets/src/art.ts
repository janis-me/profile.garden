// Packed art files for the game, as URLs the bundler resolves and fingerprints (`new URL(..., import.meta.url)`).
export { ACCEPTED_LICENSES, ASSETS, type AssetSource } from './manifest.ts';

export interface GroundTextureFiles {
  /** Colour with ambient occlusion, sRGB. */
  color: string;
  /** Normal x, y (OpenGL convention) in red and green, height in blue; linear. */
  data: string;
}

/** Ground texture files by ground material name (worldgen's GROUND). */
export const GROUND_TEXTURES = {
  grass: {
    color: new URL('../ground/grass.color.jpg', import.meta.url).href,
    data: new URL('../ground/grass.data.jpg', import.meta.url).href,
  },
  dirt: {
    color: new URL('../ground/dirt.color.jpg', import.meta.url).href,
    data: new URL('../ground/dirt.data.jpg', import.meta.url).href,
  },
  rock: {
    color: new URL('../ground/rock.color.jpg', import.meta.url).href,
    data: new URL('../ground/rock.data.jpg', import.meta.url).href,
  },
  cobble: {
    color: new URL('../ground/cobble.color.jpg', import.meta.url).href,
    data: new URL('../ground/cobble.data.jpg', import.meta.url).href,
  },
  soil: {
    color: new URL('../ground/soil.color.jpg', import.meta.url).href,
    data: new URL('../ground/soil.data.jpg', import.meta.url).href,
  },
  sand: {
    color: new URL('../ground/sand.color.jpg', import.meta.url).href,
    data: new URL('../ground/sand.data.jpg', import.meta.url).href,
  },
  gravel: {
    color: new URL('../ground/gravel.color.jpg', import.meta.url).href,
    data: new URL('../ground/gravel.data.jpg', import.meta.url).href,
  },
} as const satisfies Readonly<Record<string, GroundTextureFiles>>;
