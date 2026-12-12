// Group labels (contract F, labels.json): one anchor per group on the member plot nearest to the members' mean
// position, so a label never floats over open land between two parts of a group.
import type { GroupLabel } from '@profile-garden/core';
import type { BakeInput } from './input.ts';
import type { Cities } from './macro.ts';
import type { Point } from './roads.ts';

export interface GroupAnchors {
  groups: GroupLabel[];
  /** Account of each label's anchor plot, aligned with `groups`. */
  anchors: number[];
}

export function groupLabels(input: BakeInput, plotWorld: Float64Array): GroupAnchors {
  const index = new Map(input.groups.map((g, i) => [g.id, i]));
  const n = input.accounts;
  const groupOf = new Int32Array(n * 3);
  for (let a = 0; a < n; a++) {
    for (let level = 0; level < 3; level++) {
      const id = `L${level}-${input.membership[a * 3 + level]}`;
      const g = index.get(id);
      if (g === undefined) {
        throw new Error(`account ${a} is in group ${id}, which groups.json does not list`);
      }
      groupOf[a * 3 + level] = g;
    }
  }
  const count = new Float64Array(input.groups.length);
  const sx = new Float64Array(input.groups.length);
  const sz = new Float64Array(input.groups.length);
  for (let a = 0; a < n; a++) {
    for (let level = 0; level < 3; level++) {
      const g = groupOf[a * 3 + level];
      count[g]++;
      sx[g] += plotWorld[a * 2];
      sz[g] += plotWorld[a * 2 + 1];
    }
  }
  const best = new Float64Array(input.groups.length).fill(Number.POSITIVE_INFINITY);
  const anchor = new Int32Array(input.groups.length).fill(-1);
  for (let a = 0; a < n; a++) {
    for (let level = 0; level < 3; level++) {
      const g = groupOf[a * 3 + level];
      const dx = plotWorld[a * 2] - sx[g] / count[g];
      const dz = plotWorld[a * 2 + 1] - sz[g] / count[g];
      const d = dx * dx + dz * dz;
      if (d < best[g]) {
        best[g] = d;
        anchor[g] = a;
      }
    }
  }
  const out: GroupAnchors = { groups: [], anchors: [] };
  input.groups.forEach((g, i) => {
    const a = anchor[i];
    if (a >= 0) {
      const x = Math.round(plotWorld[a * 2] * 10) / 10;
      const z = Math.round(plotWorld[a * 2 + 1] * 10) / 10;
      out.groups.push({
        level: g.level,
        id: g.id,
        parent: g.parent,
        name: g.name,
        keywords: g.keywords,
        size: count[i],
        x,
        z,
      });
      out.anchors.push(a);
    }
  });
  return out;
}

/** Cities with fewer plots get no ground level of their own and no road. */
const MAJOR_CITY = 300;
const CITY_LEVEL = 1;

/** The major cities, centred on their label anchors (cities of the grouping, not of the map). */
export function majorCities(input: BakeInput, labels: readonly GroupLabel[]): Cities {
  const major = new Map<number, number>();
  const centres: Point[] = [];
  for (const g of labels) {
    if (g.level === CITY_LEVEL && g.size >= MAJOR_CITY) {
      major.set(Number(g.id.slice(3)), centres.length);
      centres.push([g.x, g.z]);
    }
  }
  const cityOf = new Int32Array(input.accounts);
  for (let a = 0; a < input.accounts; a++) {
    cityOf[a] = major.get(input.membership[a * 3 + CITY_LEVEL]) ?? -1;
  }
  return { cityOf, centres };
}
