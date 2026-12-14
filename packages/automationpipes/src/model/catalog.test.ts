import { describe, expect, it } from 'vitest';
import { tile } from '../../test/helpers';
import {
  connectionHasFlowNode,
  createDefaultPipesCatalog,
  findKind,
  findSource,
  resolveFieldOptions,
  type PipesCatalog,
  type PipeSelectField,
} from './catalog';

const from = tile({ id: 'a', kind: 'when' });
const to = tile({ id: 'b', kind: 'then' });

describe('catalog lookup', () => {
  const catalog = createDefaultPipesCatalog();

  it('finds a kind and a source, and returns null for an unknown id', () => {
    expect(findKind(catalog, 'then')?.label).toBe('Then');
    expect(findKind(catalog, 'missing')).toBeNull();
    expect(findSource(catalog, 'when', 'schedule')?.label).toBe('Schedule');
    expect(findSource(catalog, 'when', 'note')).toBeNull();
    expect(findSource(catalog, 'when', null)).toBeNull();
  });
});

describe('connectionHasFlowNode', () => {
  it('places a flow node only between two tiles of the default kind', () => {
    const catalog = createDefaultPipesCatalog();
    const when = tile({ id: 'a', kind: 'when' });
    const then = tile({ id: 'b', kind: 'then' });

    expect(connectionHasFlowNode(catalog, when, tile({ id: 'c', kind: 'when' }))).toBe(true);
    expect(connectionHasFlowNode(catalog, when, then)).toBe(false);
    expect(connectionHasFlowNode(catalog, then, then)).toBe(false);
  });

  it('lets the host predicate replace the default, unless the catalog has no flow modes', () => {
    const base = createDefaultPipesCatalog();
    const custom: PipesCatalog = { ...base, hasFlowNode: (left, right) => left.kind === 'when' && right.kind === 'then' };
    expect(connectionHasFlowNode(custom, from, to)).toBe(true);

    const silent: PipesCatalog = { ...custom, flowModes: [] };
    expect(connectionHasFlowNode(silent, from, to)).toBe(false);
  });
});

describe('resolveFieldOptions', () => {
  const field: PipeSelectField = {
    key: 'event',
    type: 'select',
    placeholder: 'Choose',
    optionSet: 'events',
    options: [{ value: 'fallback', label: 'Fallback' }],
  };

  it('uses the runtime option set when the host has provided one', () => {
    const live = [{ value: 'created', label: 'Created' }];
    expect(resolveFieldOptions(field, { events: live })).toBe(live);
  });

  it('falls back to the field options when the named set is absent, including an empty list', () => {
    expect(resolveFieldOptions(field, {}).map((option) => option.value)).toEqual(['fallback']);
    expect(resolveFieldOptions(field, { events: [] })).toEqual([]);
  });

  it('reads fixed options when the field names no option set', () => {
    const fixed: PipeSelectField = { ...field, optionSet: undefined };
    expect(resolveFieldOptions(fixed, { events: [{ value: 'created', label: 'Created' }] }).map((o) => o.value)).toEqual([
      'fallback',
    ]);
  });
});
