import { findKind, findSource, type PipesCatalog } from './catalog';
import {
  ancestorsOf,
  buildPipelineGraph,
  type PipeTile,
  type PipesDocument,
  type Pipeline,
} from './document';

export type PipeIssueCode =
  | 'unknown-kind'
  | 'missing-source'
  | 'unknown-source'
  | 'missing-field'
  | 'rule';

export interface PipeIssue {
  code: PipeIssueCode;
  message: string;
  /** Field key for `missing-field`. */
  field?: string;
}

export interface PipeTileValidation {
  /** The tile itself is fully configured. */
  valid: boolean;
  /**
   * The tile is valid and so is everything upstream of it, i.e. the
   * automation actually reaches and runs this step.
   */
  live: boolean;
  issues: PipeIssue[];
}

export interface PipelineValidation {
  /** Every tile is valid. */
  valid: boolean;
  /** Ids of live tiles, breadth-first from the root. */
  liveTileIds: string[];
}

export interface PipesValidation {
  tiles: Map<string, PipeTileValidation>;
  /**
   * Connections that carry nothing because the automation stops at or
   * before their upstream tile.
   */
  brokenConnections: Set<string>;
  pipelines: Map<string, PipelineValidation>;
  /** True when every pipeline is valid. */
  valid: boolean;
}

function isFilled(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  return true;
}

function validateTile(
  tile: PipeTile,
  pipeline: Pipeline,
  ancestors: PipeTile[],
  catalog: PipesCatalog,
): PipeIssue[] {
  const issues: PipeIssue[] = [];
  const kind = findKind(catalog, tile.kind);
  if (!kind) {
    issues.push({ code: 'unknown-kind', message: `Unknown step type "${tile.kind}"` });
    return issues;
  }
  const ctx = { tile, pipeline, ancestors, catalog };

  if (!tile.source) {
    issues.push({ code: 'missing-source', message: 'Choose a source' });
  } else {
    const source = findSource(catalog, tile.kind, tile.source);
    if (!source) {
      issues.push({ code: 'unknown-source', message: `Unknown source "${tile.source}"` });
    } else {
      for (const field of source.fields ?? []) {
        if (field.type === 'info' || field.required === false) continue;
        if (!isFilled(tile.config?.[field.key])) {
          issues.push({ code: 'missing-field', message: field.placeholder, field: field.key });
        }
      }
      const message = source.validate?.(ctx);
      if (message) issues.push({ code: 'rule', message });
    }
  }

  const message = kind.validate?.(ctx);
  if (message) issues.push({ code: 'rule', message });
  return issues;
}

/**
 * Validate a document against a catalog.
 *
 * A tile is `valid` when it is fully configured. Validity then flows
 * downstream: once a tile is not valid, every connection after it is
 * `broken` and no tile behind it is `live`.
 */
export function validatePipes(
  doc: PipesDocument | null | undefined,
  catalog: PipesCatalog,
): PipesValidation {
  const result: PipesValidation = {
    tiles: new Map(),
    brokenConnections: new Set(),
    pipelines: new Map(),
    valid: true,
  };
  for (const pipeline of doc?.pipelines ?? []) {
    const graph = buildPipelineGraph(pipeline);
    const liveTileIds: string[] = [];
    let allValid = true;
    /** Breadth-first order guarantees a parent is decided before its children. */
    for (const tile of graph.order) {
      const issues = validateTile(tile, pipeline, ancestorsOf(graph, tile.id), catalog);
      const valid = issues.length === 0;
      const link = graph.incoming.get(tile.id);
      const parentLive = link ? result.tiles.get(link.from)?.live === true : true;
      const live = valid && parentLive;
      result.tiles.set(tile.id, { valid, live, issues });
      if (live) liveTileIds.push(tile.id);
      if (!valid) allValid = false;
      if (!live) {
        for (const c of graph.outgoing.get(tile.id) ?? []) result.brokenConnections.add(c.id);
      }
    }
    result.pipelines.set(pipeline.id, { valid: allValid, liveTileIds });
    if (!allValid) result.valid = false;
  }
  return result;
}
