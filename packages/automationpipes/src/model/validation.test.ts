import { describe, expect, it } from 'vitest';
import { catalog, connection, doc, pipeline, tile } from '../../test/helpers';
import { createDefaultPipesCatalog, type PipesCatalog } from './catalog';
import type { PipesDocument } from './document';
import { validatePipes } from './validation';

function schedule(id: string, time: string | null = '09:00') {
  return tile({
    id,
    kind: 'when',
    source: 'schedule',
    config: time === null ? {} : { time },
  });
}

function note(id: string, text = 'Write it down') {
  return tile({ id, kind: 'then', source: 'note', config: { note: text } });
}

describe('validatePipes', () => {
  it('accepts an empty document', () => {
    const result = validatePipes(null, catalog);
    expect(result.valid).toBe(true);
    expect(result.tiles.size).toBe(0);
    expect(result.brokenConnections.size).toBe(0);
  });

  it('reports a missing source, and stops there for an unknown kind', () => {
    const result = validatePipes(doc(pipeline([tile({ id: 'a' }), tile({ id: 'b', kind: 'nope' })])), catalog);

    expect(result.tiles.get('a')).toMatchObject({
      valid: false,
      live: false,
      issues: [{ code: 'missing-source' }],
    });
    expect(result.tiles.get('b')?.issues.map((issue) => issue.code)).toEqual(['unknown-kind']);
    expect(result.valid).toBe(false);
  });

  it('treats a blank string as an empty required field and a zero as filled', () => {
    const blank = validatePipes(doc(pipeline([schedule('a', '   ')])), catalog);
    expect(blank.tiles.get('a')?.issues).toEqual([
      expect.objectContaining({ code: 'missing-field', field: 'time' }),
    ]);

    const numeric: PipesCatalog = {
      ...createDefaultPipesCatalog(),
      kinds: [
        {
          id: 'when',
          label: 'When',
          sources: [{ id: 'count', label: 'Count', fields: [{ key: 'n', type: 'text', placeholder: 'Count' }] }],
        },
      ],
    };
    const filled = validatePipes(
      doc(pipeline([tile({ id: 'a', kind: 'when', source: 'count', config: { n: 0 } })])),
      numeric,
    );
    expect(filled.tiles.get('a')?.valid).toBe(true);
  });

  it('does not require an info line or a field marked optional', () => {
    const custom: PipesCatalog = {
      kinds: [
        {
          id: 'when',
          label: 'When',
          sources: [
            {
              id: 'note',
              label: 'Note',
              fields: [
                { key: 'about', type: 'info', text: 'Shown only' },
                { key: 'extra', type: 'text', placeholder: 'Optional', required: false },
              ],
            },
          ],
        },
      ],
      defaultKind: 'when',
      flowModes: [],
      defaultFlowMode: 'free-flow',
    };
    const result = validatePipes(
      doc(pipeline([tile({ id: 'a', kind: 'when', source: 'note', config: {} })])),
      custom,
    );
    expect(result.tiles.get('a')).toMatchObject({ valid: true, live: true, issues: [] });
  });

  it('keeps a configured then-step invalid until a when-step sits upstream', () => {
    const alone = validatePipes(doc(pipeline([note('a')])), catalog);
    expect(alone.tiles.get('a')?.issues.map((issue) => issue.code)).toEqual(['rule']);

    const unchosen = validatePipes(doc(pipeline([tile({ id: 'a', kind: 'then' })])), catalog);
    expect(unchosen.tiles.get('a')?.issues.map((issue) => issue.code)).toEqual(['missing-source', 'rule']);
  });

  it('marks a configured then-step valid but not live when its when-step is incomplete', () => {
    const document = doc(
      pipeline(
        [schedule('when', null), note('then')],
        [connection('edge', 'when', 'then')],
      ),
    );
    const result = validatePipes(document, catalog);

    expect(result.tiles.get('when')?.valid).toBe(false);
    expect(result.tiles.get('then')).toMatchObject({ valid: true, live: false, issues: [] });
    expect(result.brokenConnections).toEqual(new Set(['edge']));
    expect(result.pipelines.get('p1')?.liveTileIds).toEqual([]);
  });

  it('carries liveness down the live branch only', () => {
    const document: PipesDocument = doc(
      pipeline(
        [schedule('root'), schedule('gap', null), note('after-gap'), note('side')],
        [
          connection('to-gap', 'root', 'gap'),
          connection('to-after', 'gap', 'after-gap'),
          connection('to-side', 'root', 'side'),
        ],
      ),
    );
    const result = validatePipes(document, catalog);

    expect(result.pipelines.get('p1')?.liveTileIds).toEqual(['root', 'side']);
    expect([...result.brokenConnections]).toEqual(['to-after']);
    expect(result.tiles.get('side')).toMatchObject({ valid: true, live: true });
    expect(result.tiles.get('after-gap')?.live).toBe(false);
  });

  it('lets one broken pipeline fail the document without dropping the other', () => {
    const result = validatePipes(
      doc(pipeline([schedule('ok')], [], { id: 'good' }), pipeline([tile({ id: 'bad' })], [], { id: 'bad' })),
      catalog,
    );

    expect(result.valid).toBe(false);
    expect(result.pipelines.get('good')).toMatchObject({ valid: true, liveTileIds: ['ok'] });
    expect(result.pipelines.get('bad')?.valid).toBe(false);
  });

  it('runs the source rule and the kind rule together', () => {
    const custom: PipesCatalog = {
      kinds: [
        {
          id: 'when',
          label: 'When',
          validate: () => 'kind failed',
          sources: [{ id: 'schedule', label: 'Schedule', validate: () => 'source failed' }],
        },
      ],
      defaultKind: 'when',
      flowModes: [],
      defaultFlowMode: 'free-flow',
    };
    const result = validatePipes(
      doc(pipeline([tile({ id: 'a', kind: 'when', source: 'schedule', config: {} })])),
      custom,
    );
    expect(result.tiles.get('a')?.issues.map((issue) => issue.message)).toEqual(['source failed', 'kind failed']);
  });

  it('rejects an unknown source without inspecting fields', () => {
    const result = validatePipes(
      doc(pipeline([tile({ id: 'a', kind: 'when', source: 'missing', config: { time: '09:00' } })])),
      catalog,
    );
    expect(result.tiles.get('a')?.issues).toEqual([
      expect.objectContaining({ code: 'unknown-source', message: 'Unknown source "missing"' }),
    ]);
  });
});
