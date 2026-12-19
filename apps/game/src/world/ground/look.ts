// How each ground material looks: texture files (packages/assets) and shading parameters. One entry per worldgen
// ground material; a missing entry in either table is a type error.
import { GROUND_TEXTURES, type GroundTextureFiles } from '@profile-garden/assets';
import { GROUND, type GroundName } from '@profile-garden/worldgen';

export interface GroundLook {
  /** Metres covered by one texture tile. */
  tile: number;
  /** How strongly the per-vertex biome tint recolours the texture (0 to 1). */
  tint: number;
  roughness: number;
}

export const GROUND_LOOK: Record<GroundName, GroundLook> = {
  grass: { tile: 3.2, tint: 0.85, roughness: 0.95 },
  dirt: { tile: 3.5, tint: 0.45, roughness: 0.95 },
  rock: { tile: 7, tint: 0.25, roughness: 0.85 },
  cobble: { tile: 2.8, tint: 0.1, roughness: 0.8 },
  soil: { tile: 3, tint: 0.35, roughness: 0.97 },
  sand: { tile: 4, tint: 0.15, roughness: 0.95 },
  gravel: { tile: 2.2, tint: 0.2, roughness: 0.9 },
};

const TEXTURES: Record<GroundName, GroundTextureFiles> = GROUND_TEXTURES;

/** Texture files in the order of the texture array layers (worldgen's GROUND order). */
export const groundFiles = (): GroundTextureFiles[] => GROUND.map(name => TEXTURES[name]);
