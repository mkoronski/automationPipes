import { describe, expect, it } from 'vitest';
import { apply, catalog, connection, doc, pipeline, sequentialIds, tile } from '../../test/helpers';
import type { PipesCatalog } from './catalog';
import { buildPipelineGraph, type PipesDocument } from './document';
import {
  addPipeline,
  addTileAfter,
  createPipeline,
  defaultPipeIdFactory,
  removePipeline,
  removeTile,
  setConnectionFlow,
  setTileField,
  setTileKind,
  setTileSource,
  setTileThenScope,
  updatePipeline,
} from './mutations';

const shared: PipesCatalog = {
  kinds: [
    {
      id: 'when',
      label: 'When',
      sources: [
        {
          id: 'shared',
          label: 'Shared',
          fields: [
            { key: 'keep', type: 'text', placeholder: 'Keep' },
            { key: 'whenOnly', type: 'text', placeholder: 'When' },
            {
              key: 'choice',
              type: 'select',
              placeholder: 'Choice',
              defaultValue: 'each',
              options: [{ value: 'each', label: 'Each' }],
            },
          ],
        },
      ],
    },
    {
      id: 'then',
      label: 'Then',
      sources: [
        {
          id: 'shared',
          label: 'Shared',
          fields: [
            { key: 'keep', type: 'text', placeholder: 'Keep' },
            { key: 'thenOnly', type: 'text', placeholder: 'Then' },
          ],
        },
      ],
    },
  ],
  defaultKind: 'when',
  flowModes: [{ id: 'free-flow', label: 'Free flow' }],
  defaultFlowMode: 'free-flow',
};

function sample(): PipesDocument {
  return doc(
    pipeline(
      [
        tile({
          id: 'a',
          kind: 'when',
          source: 'shared',
          config: { keep: 'yes', whenOnly: 'drop-me', choice: 'custom' },
          labels: { keep: 'Kept', choice: 'Custom', whenOnly: 'When only' },
        }),
        tile({ id: 'b', kind: 'then', source: 'shared', config: { keep: 'note' } }),
        tile({ id: 'c', kind: 'when', source: 'shared', config: { keep: 'tail' } }),
      ],
      [connection('ab', 'a', 'b'), connection('bc', 'b', 'c')],
    ),
    pipeline([tile({ id: 'other' })], [], { id: 'p2', name: 'Other' }),
  );
}

describe('createPipeline', () => {
  it('starts disabled, untitled, and holding one unconfigured tile of the default kind', () => {
    const created = createPipeline(catalog, {}, sequentialIds());
    expect(created).toMatchObject({ id: 'p1', name: '', enabled: false });
    expect(created.tiles).toEqual([{ id: 't2', kind: 'when', source: null, config: {} }]);
    expect(created.connections).toEqual([]);
  });
});

describe('document edits', () => {
  it('returns the same document when the id is unknown or the value does not change', () => {
    const document = sample();
    expect(updatePipeline(document, 'missing', { name: 'Nope' })).toBe(document);
    expect(removePipeline(document, 'missing')).toBe(document);
    expect(setTileKind(document, 'a', 'when', shared)).toBe(document);
    expect(setTileKind(document, 'a', 'no-such-kind', shared)).toBe(document);
    expect(setTileSource(document, 'a', 'shared', shared)).toBe(document);
    expect(setConnectionFlow(document, 'missing', 'aggregate')).toBe(document);
    expect(setConnectionFlow(document, 'ab', null)).toBe(document);
    expect(setTileThenScope(document, 'a', { tools: ['browser'], isolation: [] })).toBe(document);
    expect(removeTile(document, 'missing', 'splice')).toEqual({
      document,
      removedTileIds: [],
      removedPipelineId: null,
    });
  });

  it('leaves every other pipeline object in place', () => {
    const document = sample();
    const next = apply(document, () => updatePipeline(document, 'p1', { name: 'Renamed', enabled: false }));
    expect(next.pipelines[0]).toMatchObject({ name: 'Renamed', enabled: false });
    expect(next.pipelines[1]).toBe(document.pipelines[1]);
    expect(document.pipelines[0].tiles).toBe(next.pipelines[0].tiles);
  });

  it('appends a pipeline onto a missing document', () => {
    const created = createPipeline(catalog, { name: 'New' }, sequentialIds());
    expect(addPipeline(null, created)).toEqual({ pipelines: [created] });
  });
});

describe('setTileKind', () => {
  it('keeps the source and the fields that still exist, and drops the rest', () => {
    const document = sample();
    const next = apply(document, () => setTileKind(document, 'a', 'then', shared));
    expect(next.pipelines[0].tiles[0]).toEqual({
      id: 'a',
      kind: 'then',
      source: 'shared',
      config: { keep: 'yes' },
      labels: { keep: 'Kept' },
    });
    expect(next.pipelines[0].tiles[1]).toBe(document.pipelines[0].tiles[1]);
  });
});

describe('setTileSource', () => {
  it('writes a select default only when the field is still empty', () => {
    const document = doc(pipeline([tile({ id: 'a', kind: 'when', source: null, config: {} })]));
    const next = apply(document, () => setTileSource(document, 'a', 'shared', shared));
    expect(next.pipelines[0].tiles[0].config).toEqual({ choice: 'each' });

    const kept = setTileSource(
      doc(pipeline([tile({ id: 'a', source: null, config: { choice: 'custom', keep: 'stay' } })])),
      'a',
      'shared',
      shared,
    );
    expect(kept.pipelines[0].tiles[0].config).toEqual({ choice: 'custom', keep: 'stay' });
  });

  it('clears the source and the values that belonged to it', () => {
    const document = sample();
    const next = setTileSource(document, 'a', null, shared);
    expect(next.pipelines[0].tiles[0]).toEqual({ id: 'a', kind: 'when', source: null, config: {} });
  });
});

describe('setTileField', () => {
  it('stores a select label and removes both the value and the label when cleared', () => {
    const document = sample();
    const labeled = setTileField(document, 'b', 'keep', 'saved', 'Saved');
    expect(labeled.pipelines[0].tiles[1]).toMatchObject({
      config: { keep: 'saved' },
      labels: { keep: 'Saved' },
    });

    const cleared = setTileField(labeled, 'b', 'keep', null);
    expect(cleared.pipelines[0].tiles[1]).toEqual({
      id: 'b',
      kind: 'then',
      source: 'shared',
      config: {},
    });
    expect(cleared.pipelines[0].tiles[0]).toBe(document.pipelines[0].tiles[0]);
  });
});

describe('setTileThenScope', () => {
  it('normalizes a then-tile scope and omits the field when the selection is empty', () => {
    const document = doc(pipeline([tile({ id: 'a', kind: 'then', source: 'note', config: { note: 'x' } })]));
    const next = apply(document, () =>
      setTileThenScope(document, 'a', { tools: [' browser ', 'browser', ''], isolation: ['vault'] }),
    );
    expect(next.pipelines[0].tiles[0].scope).toEqual({ tools: ['browser'], isolation: ['vault'] });

    const same = setTileThenScope(next, 'a', { tools: ['browser'], isolation: ['vault'] });
    expect(same).toBe(next);

    const cleared = setTileThenScope(next, 'a', { tools: ['  '], isolation: [] });
    expect(cleared.pipelines[0].tiles[0].scope).toBeUndefined();
  });
});

describe('addTileAfter', () => {
  it('appends an unconfigured tile and a connection from its parent', () => {
    const document = sample();
    const ids = sequentialIds();
    const added = apply(document, () => addTileAfter(document, 'a', catalog, ids));

    expect(added.tile).toEqual({ id: 't1', kind: 'when', source: null, config: {} });
    expect(added.connection).toEqual({ id: 'c2', from: 'a', to: 't1' });
    expect(added.document.pipelines[0].tiles.at(-1)).toBe(added.tile);
    expect(added.document.pipelines[1]).toBe(document.pipelines[1]);
  });

  it('returns the original document when the parent does not exist', () => {
    const document = sample();
    expect(addTileAfter(document, 'missing', catalog)).toEqual({ document, tile: null, connection: null });
  });
});

describe('removeTile', () => {
  it('splices a tile out and reattaches its children to the parent', () => {
    const document = doc(
      pipeline(
        [tile({ id: 'a' }), tile({ id: 'b' }), tile({ id: 'c' }), tile({ id: 'd' })],
        [connection('ab', 'a', 'b'), connection('bc', 'b', 'c'), connection('bd', 'b', 'd')],
      ),
    );
    const removed = apply(document, () => removeTile(document, 'b', 'splice', sequentialIds()));

    expect(removed.removedTileIds).toEqual(['b']);
    expect(removed.removedPipelineId).toBeNull();
    expect(removed.document.pipelines[0].tiles.map((t) => t.id)).toEqual(['a', 'c', 'd']);
    expect(removed.document.pipelines[0].connections).toEqual([
      { id: 'c1', from: 'a', to: 'c' },
      { id: 'c2', from: 'a', to: 'd' },
    ]);
    const graph = buildPipelineGraph(removed.document.pipelines[0]);
    expect(graph.order.map((t) => t.id)).toEqual(['a', 'c', 'd']);
  });

  it('drops the subtree, and the pipeline once its last tile is gone', () => {
    const document = doc(
      pipeline(
        [tile({ id: 'a' }), tile({ id: 'b' }), tile({ id: 'c' })],
        [connection('ab', 'a', 'b'), connection('ac', 'a', 'c')],
      ),
      pipeline([tile({ id: 'keep' })], [], { id: 'p2' }),
    );

    const branch = removeTile(document, 'a', 'splice');
    expect(branch.removedTileIds.sort()).toEqual(['a', 'b', 'c']);
    expect(branch.removedPipelineId).toBe('p1');
    expect(branch.document.pipelines.map((p) => p.id)).toEqual(['p2']);

    const child = removeTile(document, 'b', 'subtree');
    expect(child.removedTileIds).toEqual(['b']);
    expect(child.document.pipelines[0].connections.map((c) => c.id)).toEqual(['ac']);
  });
});

describe('setConnectionFlow', () => {
  it('replaces the flow mode on that connection only', () => {
    const document = sample();
    const next = apply(document, () => setConnectionFlow(document, 'ab', 'aggregate'));
    expect(next.pipelines[0].connections[0]).toEqual({ id: 'ab', from: 'a', to: 'b', flow: 'aggregate' });
    expect(next.pipelines[0].connections[1]).toBe(document.pipelines[0].connections[1]);
  });
});

describe('defaultPipeIdFactory', () => {
  it('prefixes the id with the kind of thing it is creating', () => {
    const pipelineId = defaultPipeIdFactory('pipeline');
    const tileId = defaultPipeIdFactory('tile');
    expect(pipelineId.startsWith('p_')).toBe(true);
    expect(tileId.startsWith('t_')).toBe(true);
    expect(pipelineId).not.toBe(tileId);
  });
});
