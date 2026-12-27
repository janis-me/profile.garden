// The small picture of the map that the figures draw (data/map.bin, written by packages/map about.py), and its colours.
import { useEffect, useState } from 'react';

/** Groups are nested: regions, their towns, and the neighbourhoods of those. */
export type Level = 0 | 1 | 2;

export interface Group {
  id: number;
  parent: number;
  size: number;
  name: string;
  about: string[];
}

interface Packed {
  columns: number;
  land: string;
  before: string;
  after: string;
  region: string;
  groups: [Group[], Group[], Group[]];
}

export interface Picture {
  columns: number;
  rows: number;
  /** The neighbourhood of every cell, row by row, or NO_LAND. */
  land: Uint16Array;
  /** x, y of some gardens where the arrangement had them and where they are now, from 0 to 65535. */
  before: Uint16Array;
  after: Uint16Array;
  /** The region of each of them. */
  region: Uint8Array;
  groups: [Group[], Group[], Group[]];
}

export const NO_LAND = 0xffff;

const bytes = (text: string): ArrayBuffer => Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer;

async function load(): Promise<Picture> {
  const response = await fetch(new URL('./data/map.bin', import.meta.url));
  if (!(response.ok && response.body)) {
    throw new Error(`map.bin: ${response.status}`);
  }
  const unpacked = response.body.pipeThrough(new DecompressionStream('gzip'));
  const p = (await new Response(unpacked).json()) as Packed;
  const land = new Uint16Array(bytes(p.land));
  return {
    columns: p.columns,
    rows: land.length / p.columns,
    land,
    before: new Uint16Array(bytes(p.before)),
    after: new Uint16Array(bytes(p.after)),
    region: new Uint8Array(bytes(p.region)),
    groups: p.groups,
  };
}

let loading: Promise<Picture> | null = null;

/** The picture, null while it loads; 'failed' when it does not come. */
export function usePicture(): Picture | 'failed' | null {
  const [picture, setPicture] = useState<Picture | 'failed' | null>(null);
  useEffect(() => {
    let current = true;
    loading ??= load();
    loading.then(
      p => current && setPicture(p),
      (e: unknown) => {
        // opening the window again tries again
        loading = null;
        console.warn('picture of the map not loaded', e);
        if (current) {
          setPicture('failed');
        }
      },
    );
    return () => {
      current = false;
    };
  }, []);
  return picture;
}

export function groupOf({ groups }: Pick<Picture, 'groups'>, hood: number, level: Level): Group | undefined {
  let group = groups[2][hood];
  for (let l = 2; l > level && group; l--) {
    group = groups[l - 1]?.[group.parent];
  }
  return group;
}

export type Rgb = readonly [r: number, g: number, b: number];

function hsl(h: number, s: number, l: number): Rgb {
  const channel = (n: number) => {
    const k = (n + h * 12) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [channel(0), channel(8), channel(4)];
}

/** Steps of the golden ratio: numbers next to each other come out far apart. */
const spread = (i: number): number => (i * 0.618_034) % 1;

/** A region has a colour of its own; its towns and their neighbourhoods are shades of it. */
export function colourOf(picture: Pick<Picture, 'groups'>, hood: number, level: Level): Rgb {
  const region = groupOf(picture, hood, 0)?.id ?? 0;
  const town = level > 0 ? spread(groupOf(picture, hood, 1)?.id ?? 0) - 0.5 : 0;
  const part = level > 1 ? spread(hood) - 0.5 : 0;
  return hsl((spread(region) + town * 0.07 + 1) % 1, 0.44 + part * 0.16, 0.63 + town * 0.16 + part * 0.1);
}
