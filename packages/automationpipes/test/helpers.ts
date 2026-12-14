import { expect } from 'vitest';
import type { PipesLayoutInput, PipesLayoutNode, PipesLayoutResult } from '../src/layout/types';
import { createDefaultPipesCatalog, type PipesCatalog } from '../src/model/catalog';
import type { PipeConnection, PipeTile, Pipeline, PipesDocument } from '../src/model/document';
import type { PipeIdFactory } from '../src/model/mutations';

export const catalog: PipesCatalog = createDefaultPipesCatalog();

/** Ids that stay readable in failure messages: t1, c2, p3. */
export function sequentialIds(): PipeIdFactory {
  let n = 0;
  return (prefix) => `${prefix[0]}${++n}`;
}

export function tile(partial: Partial<PipeTile> & Pick<PipeTile, 'id'>): PipeTile {
  return { kind: 'when', source: null, config: {}, ...partial };
}

export function connection(
  id: string,
  from: string,
  to: string,
  flow?: string | null,
): PipeConnection {
  return flow === undefined ? { id, from, to } : { id, from, to, flow };
}

export function pipeline(
  tiles: PipeTile[],
  connections: PipeConnection[] = [],
  partial: Partial<Pipeline> = {},
): Pipeline {
  return { id: 'p1', name: 'Review', enabled: true, tiles, connections, ...partial };
}

export function doc(...pipelines: Pipeline[]): PipesDocument {
  return { pipelines };
}

/** Run an edit and prove the input document was not mutated. */
export function apply<T>(input: PipesDocument, edit: () => T): T {
  const snapshot = structuredClone(input);
  const result = edit();
  expect(input).toEqual(snapshot);
  return result;
}

export function layoutNode(
  id: string,
  children: PipesLayoutNode[] = [],
  size: { width?: number; height?: number; headroom?: number } = {},
): PipesLayoutNode {
  return {
    id,
    width: size.width ?? 160,
    height: size.height ?? 56,
    headroom: size.headroom ?? 0,
    children,
  };
}

export function layoutInput(pipelines: PipesLayoutNode[][], spacing = { flow: 76, sibling: 28, pipeline: 44 }): PipesLayoutInput {
  return {
    pipelines: pipelines.map((roots, index) => ({ id: `p${index + 1}`, roots })),
    spacing,
  };
}

interface ReservedRect {
  id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Tile box plus the header band the layout reserves above it. */
export function reservedRects(input: PipesLayoutInput, result: PipesLayoutResult): ReservedRect[] {
  const rects: ReservedRect[] = [];
  const visit = (node: PipesLayoutNode): void => {
    const at = result.tiles.get(node.id);
    expect(at, `placement for ${node.id}`).toBeDefined();
    if (!at) return;
    rects.push({
      id: node.id,
      left: at.x,
      top: at.y - node.headroom,
      right: at.x + node.width,
      bottom: at.y + node.height,
    });
    for (const child of node.children) visit(child);
  };
  for (const pipeline of input.pipelines) {
    for (const root of pipeline.roots) visit(root);
  }
  return rects;
}

export function expectPlacedOnce(input: PipesLayoutInput, result: PipesLayoutResult): void {
  const expected: string[] = [];
  const visit = (node: PipesLayoutNode): void => {
    expected.push(node.id);
    node.children.forEach(visit);
  };
  for (const pipeline of input.pipelines) pipeline.roots.forEach(visit);
  expect(new Set(expected).size).toBe(expected.length);
  expect([...result.tiles.keys()].sort()).toEqual([...expected].sort());
  for (const rect of reservedRects(input, result)) {
    expect(Number.isFinite(rect.left), rect.id).toBe(true);
    expect(Number.isFinite(rect.top), rect.id).toBe(true);
    expect(rect.right).toBeGreaterThan(rect.left);
    expect(rect.bottom).toBeGreaterThan(rect.top);
  }
}

/** Touching edges are allowed. A shared interior is not. */
export function expectNoOverlap(input: PipesLayoutInput, result: PipesLayoutResult): void {
  const rects = reservedRects(input, result);
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      const separated =
        a.right <= b.left + 1e-4 ||
        b.right <= a.left + 1e-4 ||
        a.bottom <= b.top + 1e-4 ||
        b.bottom <= a.top + 1e-4;
      expect(separated, `${a.id} overlaps ${b.id}`).toBe(true);
    }
  }
}
