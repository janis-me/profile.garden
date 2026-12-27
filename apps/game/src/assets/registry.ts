// Asset registry: the component that draws each feature kind. Typed by kind name, so a kind without an asset does not
// compile. How an instance places the component's frame (and how many variants it has) is in PLACEMENTS of
// @profile-garden/assets.
import type { FeatureKindName } from '@profile-garden/worldgen';
import type { ComponentType } from 'react';
import { Fence, Hedge, Wall } from './borders.tsx';
import { Barn, Shed } from './buildings.tsx';
import { Bench, Fountain, Lamp, PlotAnchor, Pond, Screen } from './furniture.tsx';
import { Birdbath, FlowerRow, Flowers, Reeds, Table, VegRow } from './garden.tsx';
import type { AssetProps } from './parts.tsx';
import { Ramp } from './ramps.tsx';
import { Boulder, Rock } from './stones.tsx';
import { Broadleaf, Bush, Conifer, FruitTree } from './trees.tsx';

export const ASSET_COMPONENTS: Readonly<Record<FeatureKindName, ComponentType<AssetProps>>> = {
  conifer: Conifer,
  broadleaf: Broadleaf,
  fruit_tree: FruitTree,
  bush: Bush,
  rock: Rock,
  boulder: Boulder,
  fence: Fence,
  hedge: Hedge,
  wall: Wall,
  plot_anchor: PlotAnchor,
  lamp: Lamp,
  bench: Bench,
  fountain: Fountain,
  pond: Pond,
  barn: Barn,
  shed: Shed,
  flowers: Flowers,
  flower_row: FlowerRow,
  veg_row: VegRow,
  table: Table,
  birdbath: Birdbath,
  reeds: Reeds,
  screen: Screen,
  ramp: Ramp,
};
