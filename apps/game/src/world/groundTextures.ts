/** Size of one ground texture layer in pixels. */
export const LAYER_SIZE = 256;
/** Texture array layers, in the order of worldgen's texture weights. */
export const LAYERS = ['grass', 'dirt', 'stone', 'path'] as const;
/** World meters covered by one texture tile. */
export const TILE_METERS = 4;
