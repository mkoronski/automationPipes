/**
 * Layout contract.
 *
 * A layout receives the pipelines as trees of measured boxes and
 * returns where every tile goes. It must never let two tiles overlap.
 * Layouts are plain objects, so a host can register its own next to
 * the built-in ones.
 */

export type PipeSide = 'left' | 'right' | 'top' | 'bottom';

export interface PipesLayoutNode {
  id: string;
  width: number;
  height: number;
  /**
   * Space to keep free directly above the tile. Used by the first tile
   * of a pipeline, which carries the pipeline header.
   */
  headroom: number;
  children: PipesLayoutNode[];
}

export interface PipesLayoutPipeline {
  id: string;
  /** Normally one root; more only for malformed input. */
  roots: PipesLayoutNode[];
}

export interface PipesLayoutSpacing {
  /** Gap between a tile and its children, along the flow. */
  flow: number;
  /** Gap between neighbouring tiles, across the flow. */
  sibling: number;
  /** Gap between pipelines. */
  pipeline: number;
}

export interface PipesLayoutInput {
  pipelines: PipesLayoutPipeline[];
  spacing: PipesLayoutSpacing;
}

export interface PipesLayoutPlacement {
  /** Top-left corner of the tile. */
  x: number;
  y: number;
  /** Side of the tile where its "+" button sits. */
  plusSide: PipeSide;
  /** Side of this tile its incoming connection enters through. */
  entrySide: PipeSide;
  /** Side of the parent tile that connection leaves from. */
  exitSide: PipeSide;
}

export interface PipesLayoutBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PipesLayoutResult {
  tiles: Map<string, PipesLayoutPlacement>;
  /** Box around every tile and its headroom. */
  bounds: PipesLayoutBounds;
  /**
   * How content smaller than the viewport is positioned: pinned to the
   * top-left corner or centred.
   */
  align: 'top-left' | 'center';
}

export interface PipesLayout {
  id: string;
  label: string;
  compute(input: PipesLayoutInput): PipesLayoutResult;
}

export function boundsOf(
  input: PipesLayoutInput,
  tiles: Map<string, PipesLayoutPlacement>,
): PipesLayoutBounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const visit = (node: PipesLayoutNode): void => {
    const at = tiles.get(node.id);
    if (at) {
      minX = Math.min(minX, at.x);
      minY = Math.min(minY, at.y - node.headroom);
      maxX = Math.max(maxX, at.x + node.width);
      maxY = Math.max(maxY, at.y + node.height);
    }
    node.children.forEach(visit);
  };
  for (const p of input.pipelines) p.roots.forEach(visit);
  if (minX === Infinity) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
