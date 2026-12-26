"""Territories: the countries of the map. Placement's first half.

The arrangement puts all groups about equally far apart, which makes one even carpet of towns. Here the arrangement is
cut along the borders of the regions, every piece becomes a territory of its own, and the territories are moved apart:
a narrow gap between regions that are alike, a wide one between regions that have little in common. The bake turns the
gaps into open country with rivers, and the widest into sounds of the sea.

All positions here are in meters.
"""

from __future__ import annotations

import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

# Territories closer than this in the arrangement (m) are neighbours and stay together.
NEIGHBOURS_M = 500.0
# How far the first view is exploded.
EXPLODED = 1.35
# Two territories are stuck in each other if the gap between them ends up below this share of the narrowest gap.
TIGHT = 0.6


def cut(points: np.ndarray, regions: np.ndarray, step: float, blur: float, min_size: int) -> np.ndarray:
    """
    The territory of every point. The land goes to the region with the most members around it, so accounts that live
    far from their region belong to the territory they live in. Pieces of fewer than `min_size` points join the nearest
    territory. `step` is the size of the raster and `blur` the reach of "around it", both in the units of `points`.
    """
    at = np.floor((points - points.min(axis=0)) / step).astype(np.int64)
    shape = tuple(at.max(axis=0) + 1)
    flat = np.ravel_multi_index((at[:, 0], at[:, 1]), shape)
    strongest = np.zeros(shape, np.float32)
    owner = np.full(shape, -1, np.int64)
    for r in range(int(regions.max()) + 1):
        count = np.bincount(flat[regions == r], minlength=shape[0] * shape[1]).reshape(shape).astype(np.float32)
        around = ndimage.gaussian_filter(count, blur / step, mode="constant")
        more = around > strongest
        strongest[more], owner[more] = around[more], r
    lived_in = np.bincount(flat, minlength=shape[0] * shape[1]).reshape(shape)
    near = ndimage.distance_transform_edt(lived_in == 0) * step <= blur

    piece = np.zeros(shape, np.int64)
    for r in range(int(regions.max()) + 1):
        found, _ = ndimage.label((owner == r) & near, np.ones((3, 3)))
        piece[found > 0] = found[found > 0] + piece.max()
    size = np.bincount(piece.ravel(), weights=lived_in.ravel())
    kept = size >= min_size
    kept[0] = False
    if not kept.any():
        kept[np.argmax(size[1:]) + 1] = True
    nearest = ndimage.distance_transform_edt(~kept[piece], return_distances=False, return_indices=True)
    piece = piece[tuple(nearest)]
    return np.unique(piece.ravel()[flat], return_inverse=True)[1]


def differences(vectors: np.ndarray, territory: np.ndarray, centres: np.ndarray) -> np.ndarray:
    """
    How little each pair of territories has in common, from 0 to 1: the share of all pairs of neighbours that are more
    alike. Neighbours are what counts because the arrangement keeps unlike regions far from each other anyway.
    """
    count = len(centres)
    if count == 1:
        return np.zeros((1, 1))
    mean = np.array([vectors[territory == t].mean(axis=0) for t in range(count)], dtype=np.float64)
    mean -= mean.mean(axis=0)
    mean /= np.maximum(np.linalg.norm(mean, axis=1, keepdims=True), 1e-12)
    unlike = 1 - mean @ mean.T
    _, near = cKDTree(centres).query(centres, k=min(6, count))
    between = np.sort(unlike[np.repeat(np.arange(count), near.shape[1] - 1), near[:, 1:].ravel()])
    return np.searchsorted(between, unlike) / len(between)


class Body:
    """A territory as a rigid thing: its blocks, relative to its centre, and what lies inside."""

    def __init__(self, blocks: np.ndarray, block_m: np.ndarray) -> None:
        self.block_m = block_m
        self.origin = blocks.min(axis=0) - 1
        grid = np.zeros(tuple(blocks.max(axis=0) - self.origin + 2), bool)
        grid[tuple((blocks - self.origin).T)] = True
        # lakes inside a territory are no place for another one
        self.solid = ndimage.binary_fill_holes(ndimage.binary_closing(grid, iterations=2))
        edge = np.argwhere(self.solid & ~ndimage.binary_erosion(self.solid)) + self.origin
        self.edge = (edge + 0.5) * block_m
        self.tree = cKDTree(self.edge)
        self.radius = float(np.linalg.norm(self.edge, axis=1).max())

    def clearance(self, points: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Distance of points (relative to the centre) from the body, negative inside, and the way out of it."""
        distance, i = self.tree.query(points)
        way = (points - self.edge[i]) / np.maximum(distance, 1e-9)[:, None]
        at = np.floor(points / self.block_m).astype(np.int64) - self.origin
        within = ((at >= 0) & (at < self.solid.shape)).all(axis=1)
        inside = np.zeros(len(points), bool)
        inside[within] = self.solid[tuple(at[within].T)]
        return np.where(inside, -distance, distance), np.where(inside[:, None], -way, way)


def spread(
    lands: list[np.ndarray], block_m: np.ndarray, centres: np.ndarray, gaps: np.ndarray, rounds: int
) -> tuple[np.ndarray, list[tuple[int, int]]]:
    """
    Moves the territories, without turning them, until every pair of neighbours is as far apart as `gaps` says.
    `lands` holds the blocks of each, relative to its centre. Starts from an exploded view and pulls neighbours
    together, so who lies next to whom stays as it was. Returns the new centres, and the pairs that are still far too
    close because one lies in a bay of the other that is too tight for it.
    """
    bodies = [Body(land, block_m) for land in lands]
    count = len(bodies)
    radius = np.array([b.radius for b in bodies])
    # the outline goes through the middle of blocks
    gaps = gaps + float(np.linalg.norm(block_m))
    pairs = [(a, b) for a in range(count) for b in range(a + 1, count)]

    apart = np.full((count, count), np.inf)
    for a, b in pairs:
        apart[a, b] = apart[b, a] = bodies[a].clearance(bodies[b].edge + centres[b] - centres[a])[0].min()
    neighbours = {(a, b) for a, b in pairs if apart[a, b] < NEIGHBOURS_M}
    if count > 1:
        neighbours |= {(min(a, int(b)), max(a, int(b))) for a, b in enumerate(apart.argmin(axis=1))}

    middle = centres.mean(axis=0)
    at = middle + (centres - middle) * EXPLODED
    for i in range(rounds):
        move = np.zeros_like(at)
        weight = np.full(count, 1e-9)
        for a, b in pairs:
            near = (a, b) in neighbours
            if not near and np.linalg.norm(at[a] - at[b]) > radius[a] + radius[b] + gaps[a, b]:
                continue
            distance, way = bodies[a].clearance(bodies[b].edge + at[b] - at[a])
            lack = gaps[a, b] - distance.min()
            if lack > 0:
                close = distance < gaps[a, b]
                # cubed: the few points that are far too close count more than a long shore that is a little too close
                push = (way[close] * (gaps[a, b] - distance[close])[:, None] ** 3).sum(axis=0)
                push *= lack / max(float(np.linalg.norm(push)), 1e-9)
                strength = 4.0
            elif near and i < rounds * 0.75:
                push = way[np.argmin(distance)] * max(lack, -300.0)
                strength = 1.0
            else:
                continue
            # the larger one moves less
            share = radius[a] ** 2 / (radius[a] ** 2 + radius[b] ** 2)
            move[b] += strength * push * share
            move[a] -= strength * push * (1 - share)
            weight[a] += strength
            weight[b] += strength
        at += move / weight[:, None] * 1.5

    def too_close(a: int, b: int) -> bool:
        distance, _ = bodies[a].clearance(bodies[b].edge + at[b] - at[a])
        return bool(distance.min() < TIGHT * gaps.min())

    return at, [(a, b) for a, b in pairs if too_close(a, b)]
