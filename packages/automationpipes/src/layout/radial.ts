import {
  boundsOf,
  type PipeSide,
  type PipesLayout,
  type PipesLayoutInput,
  type PipesLayoutNode,
  type PipesLayoutPlacement,
} from './types';

/**
 * Centre-out layout.
 *
 * Pipelines start around the middle of the canvas and grow outwards. A
 * lone pipeline puts its first tile in the centre; several pipelines
 * share the circle, each owning a wedge proportional to its number of
 * leaves, with the first one pointing right.
 *
 * Every tile gets a ray from the centre (its angle) and then slides
 * outwards along it, starting at its parent's distance, until it is
 * clear of everything placed before it. Tiles are placed parents
 * first, so each pair is checked once and no two can overlap.
 *
 * Distances are measured in cells: a cell fits the biggest tile plus
 * its gaps, so two tiles whose centres are √2 cells apart can never
 * touch. That bounds every search: a tile √2 cells beyond the farthest
 * one placed so far is always free.
 */

/** Distance, in cells, at which two tiles are apart whatever their size. */
const CLEARANCE = Math.SQRT2 + 0.02;
/** Widest fan a tile may spread its children over. */
const MAX_FAN = Math.PI * 0.85;
const FULL = Math.PI * 2;
/** Step, in cells, of the outward scan for a free spot. */
const SCAN_STEP = 0.04;

interface Polar {
  node: PipesLayoutNode;
  depth: number;
  angle: number;
  parent: Polar | null;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function gapX(a: Box, b: Box): number {
  return Math.max(a.left - b.right, b.left - a.right);
}

function gapY(a: Box, b: Box): number {
  return Math.max(a.top - b.bottom, b.top - a.bottom);
}

function leafCount(node: PipesLayoutNode): number {
  if (node.children.length === 0) return 1;
  return node.children.reduce((sum, c) => sum + leafCount(c), 0);
}

function sideFacing(dx: number, dy: number): PipeSide {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'bottom' : 'top';
}

const OPPOSITE: Record<PipeSide, PipeSide> = {
  left: 'right',
  right: 'left',
  top: 'bottom',
  bottom: 'top',
};

function compute(input: PipesLayoutInput) {
  const tiles = new Map<string, PipesLayoutPlacement>();
  const roots = input.pipelines.flatMap((p) => p.roots);
  if (roots.length === 0) {
    return { tiles, bounds: boundsOf(input, tiles), align: 'center' as const };
  }

  const placed: Polar[] = [];

  /** Spread `nodes` over a wedge, each getting a share proportional to its leaves. */
  const fan = (
    nodes: PipesLayoutNode[],
    start: number,
    span: number,
    depth: number,
    parent: Polar | null,
  ): void => {
    const total = nodes.reduce((sum, n) => sum + leafCount(n), 0);
    let cursor = start;
    for (const node of nodes) {
      const share = (span * leafCount(node)) / total;
      const polar: Polar = { node, depth, angle: cursor + share / 2, parent };
      placed.push(polar);
      cursor += share;
      if (node.children.length) {
        const childSpan = Math.min(share, MAX_FAN);
        fan(node.children, polar.angle - childSpan / 2, childSpan, depth + 1, polar);
      }
    }
  };

  /** Rotate a full-circle fan so that its first member points right (angle 0). */
  const fullCircle = (nodes: PipesLayoutNode[], depth: number, parent: Polar | null): void => {
    const total = nodes.reduce((sum, n) => sum + leafCount(n), 0);
    const firstShare = (FULL * leafCount(nodes[0])) / total;
    fan(nodes, -firstShare / 2, FULL, depth, parent);
  };

  if (roots.length === 1) {
    const centre: Polar = { node: roots[0], depth: 0, angle: 0, parent: null };
    placed.push(centre);
    if (roots[0].children.length) fullCircle(roots[0].children, 1, centre);
  } else {
    fullCircle(roots, 1, null);
  }

  const { flow, sibling } = input.spacing;

  /** Cell size: the largest tile (with headroom) plus the widest gap it may need. */
  let cellWidth = 0;
  let cellHeight = 0;
  for (const p of placed) {
    cellWidth = Math.max(cellWidth, p.node.width);
    cellHeight = Math.max(cellHeight, p.node.height + p.node.headroom);
  }
  cellWidth += flow;
  cellHeight += Math.max(flow, sibling);

  /** The tile with its headroom, centred on its spot along the ray. */
  const boxAt = (p: Polar, radius: number): Box => {
    const { width, height, headroom } = p.node;
    const cx = Math.cos(p.angle) * radius * cellWidth;
    const cy = Math.sin(p.angle) * radius * cellHeight;
    const top = cy - (height + headroom) / 2;
    return { left: cx - width / 2, right: cx + width / 2, top, bottom: top + height + headroom };
  };

  /**
   * Two tiles are clear of each other when a full gap separates them on
   * either axis. A tile and its parent need room for the connection, so
   * for them the gap is the flow gap both ways.
   */
  const clear = (a: Box, b: Box, related: boolean): boolean =>
    gapX(a, b) >= flow || gapY(a, b) >= (related ? flow : sibling);

  const radius = new Map<Polar, number>();
  const boxes = new Map<Polar, Box>();
  const settle = (p: Polar, r: number): void => {
    radius.set(p, r);
    boxes.set(p, boxAt(p, r));
  };
  /** Farthest tile so far; anything √2 cells beyond it cannot touch a thing. */
  let reach = 0;

  /**
   * Smallest radius from `from` on at which `isFree` holds. The scan is
   * bounded by `limit`, where the unit-cell argument guarantees a fit.
   */
  const firstFree = (from: number, limit: number, isFree: (r: number) => boolean): number => {
    let r = from;
    while (r < limit && !isFree(r)) r += SCAN_STEP;
    if (r >= limit) return limit;
    /** Tighten to the edge of the free stretch, keeping `hi` valid. */
    let lo = Math.max(from, r - SCAN_STEP);
    let hi = r;
    for (let i = 0; i < 7 && hi - lo > 1e-4; i++) {
      const mid = (lo + hi) / 2;
      if (isFree(mid)) hi = mid;
      else lo = mid;
    }
    return hi;
  };

  const ordered = [...placed].sort((a, b) => a.depth - b.depth);
  const ring = ordered.filter((p) => !p.parent && p.depth === 1);

  if (ring.length) {
    /** Several pipelines: their first tiles share the innermost ring. */
    let tightest = FULL;
    const angles = ring.map((p) => p.angle).sort((a, b) => a - b);
    for (let i = 0; i < angles.length; i++) {
      const next = i + 1 < angles.length ? angles[i + 1] : angles[0] + FULL;
      tightest = Math.min(tightest, next - angles[i]);
    }
    /** At this radius neighbours are a full clearance apart, whatever their size. */
    const limit = CLEARANCE / (2 * Math.sin(Math.min(tightest, Math.PI) / 2));
    const r = firstFree(0, limit, (candidate) => {
      const trial = ring.map((p) => boxAt(p, candidate));
      return trial.every((a, i) => trial.every((b, j) => j <= i || clear(a, b, false)));
    });
    for (const p of ring) settle(p, r);
    reach = r;
  }

  for (const p of ordered) {
    if (radius.has(p)) continue;
    if (!p.parent) {
      settle(p, 0);
      continue;
    }
    const from = radius.get(p.parent) ?? 0;
    const r = firstFree(from, Math.max(from, reach) + CLEARANCE, (candidate) => {
      const box = boxAt(p, candidate);
      for (const [other, placedBox] of boxes) {
        if (!clear(box, placedBox, other === p.parent)) return false;
      }
      return true;
    });
    settle(p, r);
    reach = Math.max(reach, r);
  }

  for (const p of placed) {
    const r = radius.get(p) ?? 0;
    const box = boxes.get(p) as Box;
    /** Direction this tile's own flow continues in: away from the middle. */
    const outward = r === 0 ? 'right' : sideFacing(Math.cos(p.angle), Math.sin(p.angle));
    let entrySide: PipeSide = OPPOSITE[outward];
    if (p.parent) {
      /** The connection crosses whichever gap to the parent is wider. */
      const parentBox = boxes.get(p.parent) as Box;
      const horizontal = gapX(box, parentBox) >= gapY(box, parentBox);
      if (horizontal) entrySide = box.left >= parentBox.right ? 'left' : 'right';
      else entrySide = box.top >= parentBox.bottom ? 'top' : 'bottom';
    }
    tiles.set(p.node.id, {
      x: box.left,
      y: box.top + p.node.headroom,
      plusSide: outward,
      entrySide,
      exitSide: OPPOSITE[entrySide],
    });
  }

  return { tiles, bounds: boundsOf(input, tiles), align: 'center' as const };
}

export const radialLayout: PipesLayout = {
  id: 'center-out',
  label: 'From the center',
  compute,
};
