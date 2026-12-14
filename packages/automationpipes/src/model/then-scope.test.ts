import { describe, expect, it } from 'vitest';
import {
  isThenIsolationId,
  isThenToolId,
  normalizeThenScope,
  thenScopesEqual,
  toggleThenScope,
  type ThenScopeOption,
} from './then-scope';

const options: readonly ThenScopeOption[] = [
  { id: 'browser', label: 'Browser', group: 'tools', icon: '' },
  { id: 'vault', label: 'Vault', group: 'isolation', icon: '' },
];

describe('toggleThenScope', () => {
  it('adds and removes an id without changing the selection it was given', () => {
    const initial = { tools: ['browser'], isolation: [] as string[] };
    const removed = toggleThenScope(initial, 'browser', 'tools');
    const added = toggleThenScope(removed, 'vault', 'isolation');

    expect(initial).toEqual({ tools: ['browser'], isolation: [] });
    expect(removed).toEqual({ tools: [], isolation: [] });
    expect(added).toEqual({ tools: [], isolation: ['vault'] });
  });
});

describe('normalizeThenScope', () => {
  it('trims ids, drops blanks and duplicates, and returns null when nothing remains', () => {
    expect(
      normalizeThenScope({
        tools: [' browser ', 'browser', '', '  ', 12],
        isolation: ['vault', 'vault'],
      }),
    ).toEqual({ tools: ['browser'], isolation: ['vault'] });

    expect(normalizeThenScope({ tools: [], isolation: ['   '] })).toBeNull();
    expect(normalizeThenScope(null)).toBeNull();
    expect(normalizeThenScope('browser')).toBeNull();
  });
});

describe('thenScopesEqual', () => {
  it('ignores order, duplicates, and empty values', () => {
    expect(
      thenScopesEqual(
        { tools: ['browser', 'shell'], isolation: ['vault'] },
        { tools: ['shell', 'browser', 'browser'], isolation: ['vault'] },
      ),
    ).toBe(true);
    expect(thenScopesEqual(null, { tools: [], isolation: [] })).toBe(true);
    expect(thenScopesEqual({ tools: ['browser'], isolation: [] }, { tools: [], isolation: ['browser'] })).toBe(false);
  });
});

describe('scope option guards', () => {
  it('classifies an id against the host options', () => {
    expect(isThenToolId('browser', options)).toBe(true);
    expect(isThenToolId('vault', options)).toBe(false);
    expect(isThenIsolationId('vault', options)).toBe(true);
    expect(isThenToolId('browser')).toBe(false);
  });
});
