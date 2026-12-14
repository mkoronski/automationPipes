/** Id of one wrap drawn around a `then` tile. The host chooses the ids. */
export type ThenToolId = string;

/** Id of one isolation wrap drawn around a `then` tile. The host chooses the ids. */
export type ThenIsolationId = string;

export type ThenScopeOptionId = string;

export interface ThenScopeOption {
  id: string;
  label: string;
  group: 'tools' | 'isolation';
  /** Icon body, see `PIPE_ICONS`. */
  icon: string;
  /**
   * Drawn as the outermost wrap, with the label as a caption, and
   * marks the tool icons inside it.
   */
  captioned?: boolean;
}

export interface ThenScopeSelection {
  tools: readonly ThenToolId[];
  isolation: readonly ThenIsolationId[];
}

/**
 * No wraps are built in. A host that wants them passes `scopeOptions`
 * on the editor configuration.
 */
export const THEN_SCOPE_OPTIONS: readonly ThenScopeOption[] = [];

export const THEN_TOOL_IDS: readonly ThenToolId[] = [];
export const THEN_ISOLATION_IDS: readonly ThenIsolationId[] = [];

export function emptyThenScope(): ThenScopeSelection {
  return { tools: [], isolation: [] };
}

export function isThenToolId(id: string, options: readonly ThenScopeOption[] = THEN_SCOPE_OPTIONS): id is ThenToolId {
  return options.some((option) => option.group === 'tools' && option.id === id);
}

export function isThenIsolationId(
  id: string,
  options: readonly ThenScopeOption[] = THEN_SCOPE_OPTIONS,
): id is ThenIsolationId {
  return options.some((option) => option.group === 'isolation' && option.id === id);
}

/** Toggle one option in a scope selection; returns a new object. */
export function toggleThenScope(
  selection: ThenScopeSelection,
  id: string,
  group: 'tools' | 'isolation',
): ThenScopeSelection {
  if (group === 'tools') {
    const has = selection.tools.includes(id);
    return {
      ...selection,
      tools: has ? selection.tools.filter((tool) => tool !== id) : [...selection.tools, id],
    };
  }
  const has = selection.isolation.includes(id);
  return {
    ...selection,
    isolation: has ? selection.isolation.filter((item) => item !== id) : [...selection.isolation, id],
  };
}

export function thenScopeSelectedIds(selection: ThenScopeSelection): string[] {
  return [...selection.tools, ...selection.isolation];
}

/** True when nothing is selected. */
export function isThenScopeEmpty(selection: ThenScopeSelection | null | undefined): boolean {
  return !selection || (selection.tools.length === 0 && selection.isolation.length === 0);
}

/**
 * Coerce unknown stored JSON into a scope selection. Drops unknown
 * ids and duplicates. Returns `null` when empty so callers can omit
 * the field on write.
 */
export function normalizeThenScope(value: unknown): ThenScopeSelection | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { tools?: unknown; isolation?: unknown };
  const tools = takeScopeIds(raw.tools);
  const isolation = takeScopeIds(raw.isolation);
  if (!tools.length && !isolation.length) return null;
  return { tools, isolation };
}

function takeScopeIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of value) {
    if (typeof id !== 'string') continue;
    const trimmed = id.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/** Stable compare for no-op mutation guards. */
export function thenScopesEqual(
  a: ThenScopeSelection | null | undefined,
  b: ThenScopeSelection | null | undefined,
): boolean {
  const left = normalizeThenScope(a) ?? emptyThenScope();
  const right = normalizeThenScope(b) ?? emptyThenScope();
  if (left.tools.length !== right.tools.length) return false;
  if (left.isolation.length !== right.isolation.length) return false;
  const tools = new Set(left.tools);
  for (const id of right.tools) if (!tools.has(id)) return false;
  const isolation = new Set(left.isolation);
  for (const id of right.isolation) if (!isolation.has(id)) return false;
  return true;
}
