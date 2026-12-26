// Packed art files for the game, as URLs the bundler resolves and fingerprints (`new URL(..., import.meta.url)`).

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

/** Recordings by sound; the game takes another one each time, so steps do not sound like a machine. */
export const SOUNDS = {
  'step-grass': [
    new URL('../sounds/step-grass-1.mp3', import.meta.url).href,
    new URL('../sounds/step-grass-2.mp3', import.meta.url).href,
  ],
  'step-gravel': [new URL('../sounds/step-gravel-1.mp3', import.meta.url).href],
  'step-wood': [
    new URL('../sounds/step-wood-1.mp3', import.meta.url).href,
    new URL('../sounds/step-wood-2.mp3', import.meta.url).href,
    new URL('../sounds/step-wood-3.mp3', import.meta.url).href,
  ],
  'step-dirt': [
    new URL('../sounds/step-dirt-1.mp3', import.meta.url).href,
    new URL('../sounds/step-dirt-2.mp3', import.meta.url).href,
    new URL('../sounds/step-dirt-3.mp3', import.meta.url).href,
  ],
  'step-stone': [
    new URL('../sounds/step-stone-1.mp3', import.meta.url).href,
    new URL('../sounds/step-stone-2.mp3', import.meta.url).href,
    new URL('../sounds/step-stone-3.mp3', import.meta.url).href,
  ],
  place: [
    new URL('../sounds/place-1.mp3', import.meta.url).href,
    new URL('../sounds/place-2.mp3', import.meta.url).href,
  ],
  remove: [new URL('../sounds/remove-1.mp3', import.meta.url).href],
  open: [new URL('../sounds/open-1.mp3', import.meta.url).href],
  close: [new URL('../sounds/close-1.mp3', import.meta.url).href],
  click: [new URL('../sounds/click-1.mp3', import.meta.url).href],
  done: [new URL('../sounds/done-1.mp3', import.meta.url).href],
} as const satisfies Readonly<Record<string, readonly string[]>>;
