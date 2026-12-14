import { describe, expect, it } from 'vitest';
import { expectNoOverlap, expectPlacedOnce, layoutInput, layoutNode } from '../../test/helpers';
import type { PipesLayoutNode, PipesLayoutPlacement } from './types';
import { leftToRightLayout, topToBottomLayout } from './layered';
import { resolveLayout, PIPES_LAYOUTS } from './registry';
import { radialLayout } from './radial';

const spacing = { flow: 76, sibling: 28, pipeline: 44 };

function unevenTree(): PipesLayoutNode {
  return layoutNode(
    'root',
    [
      layoutNode('left', [layoutNode('leaf', [], { width: 80, height: 40 })], { width: 200, height: 72 }),
      layoutNode('mid', [], { width: 60, height: 120 }),
      layoutNode('right', [layoutNode('deep', [], { width: 140, height: 36 })], { width: 90, height: 48 }),
    ],
    { width: 180, height: 64, headroom: 36 },
  );
}

function centerOf(node: PipesLayoutNode, at: PipesLayoutPlacement, axis: 'x' | 'y'): number {
  return axis === 'x' ? at.x + node.width / 2 : at.y + node.height / 2;
}

function findNode(node: PipesLayoutNode, id: string): PipesLayoutNode | null {
  if (node.id === id) return node;
  for (const child of node.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

describe('layered layouts', () => {
  it('places every tile, keeps them apart, and sends the flow to the right', () => {
    const root = unevenTree();
    const input = layoutInput([[root]], spacing);
    const result = leftToRightLayout.compute(input);

    expectPlacedOnce(input, result);
    expectNoOverlap(input, result);
    expect(result.align).toBe('top-left');

    const walk = (node: PipesLayoutNode): void => {
      const at = result.tiles.get(node.id)!;
      expect(at.plusSide).toBe('right');
      expect(at.exitSide).toBe('right');
      expect(at.entrySide).toBe('left');
      for (const child of node.children) {
        const childAt = result.tiles.get(child.id)!;
        expect(childAt.x).toBeGreaterThanOrEqual(at.x + node.width + spacing.flow - 1e-6);
        walk(child);
      }
    };
    walk(root);
  });

  it('centres a parent on the midpoint between its first and last child', () => {
    const root = layoutNode(
      'root',
      [layoutNode('a', [], { height: 40 }), layoutNode('b', [], { height: 80 }), layoutNode('c', [], { height: 20 })],
      { height: 50 },
    );
    const input = layoutInput([[root]]);
    const result = leftToRightLayout.compute(input);
    const parent = result.tiles.get('root')!;
    const first = result.tiles.get('a')!;
    const last = result.tiles.get('c')!;
    const parentCenter = centerOf(root, parent, 'y');
    const firstCenter = centerOf(findNode(root, 'a')!, first, 'y');
    const lastCenter = centerOf(findNode(root, 'c')!, last, 'y');
    expect(parentCenter).toBeCloseTo((firstCenter + lastCenter) / 2, 6);
  });

  it('stacks pipelines top to bottom with the pipeline gap between them', () => {
    const upper = layoutNode('upper', [], { height: 40, headroom: 20 });
    const lower = layoutNode('lower', [], { height: 70, headroom: 20 });
    const input = layoutInput([[upper], [lower]], spacing);
    const result = leftToRightLayout.compute(input);

    expectNoOverlap(input, result);
    const upperBox = result.tiles.get('upper')!;
    const lowerBox = result.tiles.get('lower')!;
    expect(lowerBox.y - lower.headroom).toBeGreaterThanOrEqual(upperBox.y + upper.height + spacing.pipeline - 1e-6);
    expect(lowerBox.x).toBe(upperBox.x);
  });

  it('turns the same tree downward and pins every pipeline to the top', () => {
    const left = unevenTree();
    const right = layoutNode('other', [layoutNode('child')], { headroom: 24 });
    const input = layoutInput([[left], [right]], spacing);
    const result = topToBottomLayout.compute(input);

    expectPlacedOnce(input, result);
    expectNoOverlap(input, result);
    const walk = (node: PipesLayoutNode): void => {
      const at = result.tiles.get(node.id)!;
      expect(at.plusSide).toBe('bottom');
      for (const child of node.children) {
        const childAt = result.tiles.get(child.id)!;
        expect(childAt.y).toBeGreaterThanOrEqual(at.y + node.height + spacing.flow - 1e-6);
        walk(child);
      }
    };
    walk(left);
    expect(result.tiles.get('root')!.y - left.headroom).toBe(0);
    expect(result.tiles.get('other')!.y - right.headroom).toBe(0);
    expect(result.tiles.get('other')!.x).toBeGreaterThan(result.tiles.get('root')!.x + left.width);
  });

  it('returns an empty box when there is nothing to place', () => {
    const input = layoutInput([[]]);
    const result = leftToRightLayout.compute(input);
    expect(result.tiles.size).toBe(0);
    expect(result.bounds).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });
});

describe('radial layout', () => {
  it('keeps a branching pipeline and several pipelines from overlapping', () => {
    const single = layoutInput([[unevenTree()]], spacing);
    const singleResult = radialLayout.compute(single);
    expectPlacedOnce(single, singleResult);
    expectNoOverlap(single, singleResult);
    expect(singleResult.align).toBe('center');

    const many = layoutInput(
      [
        [layoutNode('p1', [layoutNode('p1a'), layoutNode('p1b')], { headroom: 28 })],
        [layoutNode('p2', [layoutNode('p2a')], { width: 220, height: 80 })],
        [unevenTree()],
      ],
      spacing,
    );
    const manyResult = radialLayout.compute(many);
    expectPlacedOnce(many, manyResult);
    expectNoOverlap(many, manyResult);
    expect(manyResult.bounds.width).toBeGreaterThan(0);
    expect(manyResult.bounds.height).toBeGreaterThan(0);
  });

  it('puts a lone tile on the origin and grows its children outward', () => {
    const root = layoutNode('root', [layoutNode('child')], { width: 100, height: 40 });
    const input = layoutInput([[root]]);
    const result = radialLayout.compute(input);
    const rootAt = result.tiles.get('root')!;
    const childAt = result.tiles.get('child')!;
    expect(rootAt.x).toBeCloseTo(-root.width / 2, 6);
    expect(rootAt.y).toBeCloseTo(-root.height / 2, 6);
    const rootDistance = Math.hypot(rootAt.x + root.width / 2, rootAt.y + root.height / 2);
    const childDistance = Math.hypot(childAt.x + 80, childAt.y + 28);
    expect(childDistance).toBeGreaterThan(rootDistance);
  });
});

describe('resolveLayout', () => {
  it('returns the requested layout and falls back to the first one', () => {
    expect(resolveLayout(PIPES_LAYOUTS, 'center-out').id).toBe('center-out');
    expect(resolveLayout(PIPES_LAYOUTS, 'missing')).toBe(PIPES_LAYOUTS[0]);
    expect(resolveLayout(PIPES_LAYOUTS, null).id).toBe('left-to-right');
    expect(resolveLayout([], 'left-to-right').id).toBe('left-to-right');
  });
});
