import {
  boundsOf,
  type PipesLayout,
  type PipesLayoutInput,
  type PipesLayoutNode,
  type PipesLayoutPlacement,
  type PipesLayoutResult,
} from './types';

/**
 * Layered tree layout, shared by the left-to-right and top-to-bottom
 * layouts.
 *
 * Along the flow axis a tile's position is fixed by its depth. Across
 * it every subtree owns a contiguous band: children are stacked side by
 * side and their parent sits on the midpoint between its first and last
 * child. Bands of sibling subtrees never intersect, so no two tiles can
 * collide regardless of their sizes. Pipelines are stacked across the
 * flow, all starting from the same edge.
 */

type Axis = 'horizontal' | 'vertical';

interface Measured {
  node: PipesLayoutNode;
  depth: number;
  /** Subtree extent across the flow, relative to this tile's centre line. */
  before: number;
  after: number;
  /** Centre-line offsets of the children, relative to this tile's. */
  childOffsets: number[];
  children: Measured[];
}

function measure(node: PipesLayoutNode, depth: number, axis: Axis, gap: number): Measured {
  /** Own extent across the flow; headroom sits above the tile. */
  const ownBefore = axis === 'horizontal' ? node.height / 2 + node.headroom : node.width / 2;
  const ownAfter = axis === 'horizontal' ? node.height / 2 : node.width / 2;

  const children = node.children.map((c) => measure(c, depth + 1, axis, gap));
  if (children.length === 0) {
    return { node, depth, before: ownBefore, after: ownAfter, childOffsets: [], children };
  }

  const centres: number[] = [];
  let cursor = 0;
  for (const child of children) {
    centres.push(cursor + child.before);
    cursor += child.before + child.after + gap;
  }
  const total = cursor - gap;
  const middle = (centres[0] + centres[centres.length - 1]) / 2;

  return {
    node,
    depth,
    before: Math.max(ownBefore, middle),
    after: Math.max(ownAfter, total - middle),
    childOffsets: centres.map((c) => c - middle),
    children,
  };
}

function layered(input: PipesLayoutInput, axis: Axis): PipesLayoutResult {
  const tiles = new Map<string, PipesLayoutPlacement>();
  const { spacing } = input;
  const horizontal = axis === 'horizontal';
  let cross = 0;

  for (const pipeline of input.pipelines) {
    const trees = pipeline.roots.map((r) => measure(r, 0, axis, spacing.sibling));
    if (trees.length === 0) continue;

    /** Thickness of every layer along the flow, so layers line up within a pipeline. */
    const layerSize: number[] = [];
    const layerHeadroom: number[] = [];
    const scan = (m: Measured): void => {
      const size = horizontal ? m.node.width : m.node.height;
      layerSize[m.depth] = Math.max(layerSize[m.depth] ?? 0, size);
      layerHeadroom[m.depth] = Math.max(layerHeadroom[m.depth] ?? 0, horizontal ? 0 : m.node.headroom);
      m.children.forEach(scan);
    };
    trees.forEach(scan);

    const layerStart: number[] = [];
    let along = 0;
    for (let d = 0; d < layerSize.length; d++) {
      along += layerHeadroom[d];
      layerStart[d] = along;
      along += layerSize[d] + spacing.flow;
    }

    const place = (m: Measured, centre: number): void => {
      const { node } = m;
      tiles.set(
        node.id,
        horizontal
          ? {
              x: layerStart[m.depth],
              y: centre - node.height / 2,
              plusSide: 'right',
              entrySide: 'left',
              exitSide: 'right',
            }
          : {
              x: centre - node.width / 2,
              y: layerStart[m.depth],
              plusSide: 'bottom',
              entrySide: 'top',
              exitSide: 'bottom',
            },
      );
      m.children.forEach((child, i) => place(child, centre + m.childOffsets[i]));
    };

    for (const tree of trees) {
      place(tree, cross + tree.before);
      cross += tree.before + tree.after + spacing.sibling;
    }
    cross += spacing.pipeline - spacing.sibling;
  }

  return { tiles, bounds: boundsOf(input, tiles), align: 'top-left' };
}

/**
 * Rows: every pipeline flows left to right and pipelines are stacked
 * top to bottom, all starting at the left edge.
 */
export const leftToRightLayout: PipesLayout = {
  id: 'left-to-right',
  label: 'Left to right',
  compute: (input) => layered(input, 'horizontal'),
};

/**
 * Columns: every pipeline flows top to bottom and pipelines stand side
 * by side, all starting at the top edge.
 */
export const topToBottomLayout: PipesLayout = {
  id: 'top-to-bottom',
  label: 'Top to bottom',
  compute: (input) => layered(input, 'vertical'),
};
