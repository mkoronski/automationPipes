import { describe, expect, it } from 'vitest';
import { connection, pipeline, tile } from '../../test/helpers';
import { ancestorsOf, buildPipelineGraph, isPipesDocumentEmpty, subtreeOf } from './document';

describe('isPipesDocumentEmpty', () => {
  it('treats missing, empty, and tile-less documents as nothing to draw', () => {
    expect(isPipesDocumentEmpty(null)).toBe(true);
    expect(isPipesDocumentEmpty(undefined)).toBe(true);
    expect(isPipesDocumentEmpty({ pipelines: [] })).toBe(true);
    expect(isPipesDocumentEmpty({ pipelines: [pipeline([])] })).toBe(true);
  });

  it('is false as soon as one pipeline holds a tile', () => {
    expect(isPipesDocumentEmpty({ pipelines: [pipeline([]), pipeline([tile({ id: 'a' })])] })).toBe(false);
  });
});

describe('buildPipelineGraph', () => {
  it('walks breadth-first so a parent is ordered before its children', () => {
    const graph = buildPipelineGraph(
      pipeline(
        [tile({ id: 'a' }), tile({ id: 'b' }), tile({ id: 'c' }), tile({ id: 'd' })],
        [connection('c1', 'a', 'b'), connection('c2', 'a', 'c'), connection('c3', 'b', 'd')],
      ),
    );

    expect(graph.roots.map((t) => t.id)).toEqual(['a']);
    expect(graph.order.map((t) => t.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(graph.incoming.get('d')?.id).toBe('c3');
    expect(graph.outgoing.get('a')?.map((c) => c.to)).toEqual(['b', 'c']);
  });

  it('keeps several roots in document order and ignores edges that cannot be a tree', () => {
    const graph = buildPipelineGraph(
      pipeline(
        [tile({ id: 'a' }), tile({ id: 'b' }), tile({ id: 'c' })],
        [
          connection('loop', 'a', 'a'),
          connection('missing', 'a', 'gone'),
          connection('first', 'a', 'c'),
          connection('second', 'b', 'c'),
        ],
      ),
    );

    expect(graph.roots.map((t) => t.id)).toEqual(['a', 'b']);
    expect(graph.connections.map((c) => c.id)).toEqual(['first']);
    expect(graph.incoming.has('b')).toBe(false);
  });

  it('drops a duplicate tile id and a second incoming edge', () => {
    const first = tile({ id: 'a', source: 'schedule' });
    const graph = buildPipelineGraph(
      pipeline(
        [first, tile({ id: 'a', source: 'event' }), tile({ id: 'b' })],
        [connection('kept', 'a', 'b'), connection('dropped', 'a', 'b')],
      ),
    );

    expect(graph.tiles.get('a')).toBe(first);
    expect(graph.connections.map((c) => c.id)).toEqual(['kept']);
  });

  it('breaks a cycle at the first tile and still returns every tile', () => {
    const graph = buildPipelineGraph(
      pipeline(
        [tile({ id: 'a' }), tile({ id: 'b' }), tile({ id: 'c' })],
        [connection('ab', 'a', 'b'), connection('bc', 'b', 'c'), connection('ca', 'c', 'a')],
      ),
    );

    expect(graph.order.map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(graph.roots.map((t) => t.id)).toEqual(['a']);
    expect(graph.connections.map((c) => c.id)).toEqual(['ab', 'bc']);
    expect(graph.incoming.has('a')).toBe(false);
  });
});

describe('ancestorsOf', () => {
  it('lists ancestors nearest first and stops at the root', () => {
    const graph = buildPipelineGraph(
      pipeline(
        [tile({ id: 'a' }), tile({ id: 'b' }), tile({ id: 'c' })],
        [connection('ab', 'a', 'b'), connection('bc', 'b', 'c')],
      ),
    );

    expect(ancestorsOf(graph, 'c').map((t) => t.id)).toEqual(['b', 'a']);
    expect(ancestorsOf(graph, 'a')).toEqual([]);
  });
});

describe('subtreeOf', () => {
  it('returns the tile and everything downstream, not its siblings', () => {
    const graph = buildPipelineGraph(
      pipeline(
        [tile({ id: 'a' }), tile({ id: 'b' }), tile({ id: 'c' }), tile({ id: 'd' })],
        [connection('ab', 'a', 'b'), connection('ac', 'a', 'c'), connection('bd', 'b', 'd')],
      ),
    );

    expect(subtreeOf(graph, 'b').map((t) => t.id).sort()).toEqual(['b', 'd']);
    expect(subtreeOf(graph, 'missing')).toEqual([]);
  });
});
