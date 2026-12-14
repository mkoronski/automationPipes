import { findKind, findSource, type PipesCatalog } from './catalog';
import {
  buildPipelineGraph,
  subtreeOf,
  type PipeConnection,
  type PipeFieldValue,
  type PipeTile,
  type PipesDocument,
  type Pipeline,
} from './document';
import {
  normalizeThenScope,
  thenScopesEqual,
  type ThenScopeSelection,
} from './then-scope';

/**
 * Pure edits of a document. Every function returns a new document and
 * leaves its input untouched, so hosts can use them with any state
 * container. Unknown ids leave the document unchanged.
 */

/** Produces a unique id; the argument hints at what the id is for. */
export type PipeIdFactory = (prefix: 'pipeline' | 'tile' | 'connection') => string;

export const defaultPipeIdFactory: PipeIdFactory = (prefix) => {
  const cryptoApi = (globalThis as { crypto?: Crypto }).crypto;
  const random =
    cryptoApi && typeof cryptoApi.randomUUID === 'function'
      ? cryptoApi.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  return `${prefix[0]}_${random}`;
};

export function createTile(catalog: PipesCatalog, ids: PipeIdFactory = defaultPipeIdFactory): PipeTile {
  return { id: ids('tile'), kind: catalog.defaultKind, source: null, config: {} };
}

/** A new pipeline holding a single, unconfigured starting tile. */
export function createPipeline(
  catalog: PipesCatalog,
  init: { id?: string; name?: string; enabled?: boolean } = {},
  ids: PipeIdFactory = defaultPipeIdFactory,
): Pipeline {
  return {
    id: init.id ?? ids('pipeline'),
    name: init.name ?? '',
    enabled: init.enabled ?? false,
    tiles: [createTile(catalog, ids)],
    connections: [],
  };
}

export interface TileLocation {
  pipeline: Pipeline;
  tile: PipeTile;
}

export function findTile(doc: PipesDocument, tileId: string): TileLocation | null {
  for (const pipeline of doc.pipelines) {
    const tile = pipeline.tiles.find((t) => t.id === tileId);
    if (tile) return { pipeline, tile };
  }
  return null;
}

export function findConnection(
  doc: PipesDocument,
  connectionId: string,
): { pipeline: Pipeline; connection: PipeConnection } | null {
  for (const pipeline of doc.pipelines) {
    const connection = pipeline.connections.find((c) => c.id === connectionId);
    if (connection) return { pipeline, connection };
  }
  return null;
}

function replacePipeline(doc: PipesDocument, next: Pipeline): PipesDocument {
  return { ...doc, pipelines: doc.pipelines.map((p) => (p.id === next.id ? next : p)) };
}

function replaceTile(doc: PipesDocument, tileId: string, edit: (tile: PipeTile) => PipeTile): PipesDocument {
  const found = findTile(doc, tileId);
  if (!found) return doc;
  const next = edit(found.tile);
  if (next === found.tile) return doc;
  return replacePipeline(doc, {
    ...found.pipeline,
    tiles: found.pipeline.tiles.map((t) => (t.id === tileId ? next : t)),
  });
}

export function addPipeline(doc: PipesDocument | null | undefined, pipeline: Pipeline): PipesDocument {
  return { pipelines: [...(doc?.pipelines ?? []), pipeline] };
}

export function updatePipeline(
  doc: PipesDocument,
  pipelineId: string,
  patch: Partial<Pick<Pipeline, 'name' | 'enabled'>>,
): PipesDocument {
  const pipeline = doc.pipelines.find((p) => p.id === pipelineId);
  if (!pipeline) return doc;
  return replacePipeline(doc, { ...pipeline, ...patch });
}

export function removePipeline(doc: PipesDocument, pipelineId: string): PipesDocument {
  if (!doc.pipelines.some((p) => p.id === pipelineId)) return doc;
  return { ...doc, pipelines: doc.pipelines.filter((p) => p.id !== pipelineId) };
}

export interface AddTileResult {
  document: PipesDocument;
  tile: PipeTile | null;
  connection: PipeConnection | null;
}

/** Append a new tile after `parentId` and connect the two. */
export function addTileAfter(
  doc: PipesDocument,
  parentId: string,
  catalog: PipesCatalog,
  ids: PipeIdFactory = defaultPipeIdFactory,
): AddTileResult {
  const found = findTile(doc, parentId);
  if (!found) return { document: doc, tile: null, connection: null };
  const tile = createTile(catalog, ids);
  const connection: PipeConnection = { id: ids('connection'), from: parentId, to: tile.id };
  return {
    document: replacePipeline(doc, {
      ...found.pipeline,
      tiles: [...found.pipeline.tiles, tile],
      connections: [...found.pipeline.connections, connection],
    }),
    tile,
    connection,
  };
}

/**
 * Switch a tile's kind. The source survives when the new kind offers
 * one with the same id, and so does every value whose field still
 * exists there; the rest is dropped.
 */
export function setTileKind(
  doc: PipesDocument,
  tileId: string,
  kindId: string,
  catalog: PipesCatalog,
): PipesDocument {
  if (!findKind(catalog, kindId)) return doc;
  return replaceTile(doc, tileId, (tile) => {
    if (tile.kind === kindId) return tile;
    const source = findSource(catalog, kindId, tile.source);
    return keepKnownFields({ ...tile, kind: kindId, source: source ? source.id : null }, catalog);
  });
}

export function setTileSource(
  doc: PipesDocument,
  tileId: string,
  sourceId: string | null,
  catalog: PipesCatalog,
): PipesDocument {
  return replaceTile(doc, tileId, (tile) => {
    if (tile.source === sourceId) return tile;
    return applySelectDefaults(keepKnownFields({ ...tile, source: sourceId }, catalog), catalog);
  });
}

/** Keep scope only on `then` tiles; drop empty selections. */
function withScope(tile: PipeTile, base: PipeTile): PipeTile {
  if (base.kind !== 'then') return base;
  const scope = normalizeThenScope(tile.scope);
  return scope ? { ...base, scope } : base;
}

function keepKnownFields(tile: PipeTile, catalog: PipesCatalog): PipeTile {
  const source = findSource(catalog, tile.kind, tile.source);
  const keys = new Set(
    (source?.fields ?? []).filter((f) => f.type !== 'info').map((f) => f.key),
  );
  const config: Record<string, PipeFieldValue> = {};
  const labels: Record<string, string> = {};
  for (const key of keys) {
    const value = tile.config?.[key];
    if (value !== undefined) config[key] = value;
    const label = tile.labels?.[key];
    if (label !== undefined) labels[key] = label;
  }
  const next: PipeTile = { id: tile.id, kind: tile.kind, source: tile.source, config };
  if (Object.keys(labels).length) next.labels = labels;
  return withScope(tile, next);
}

/** Fill empty select fields that declare a `defaultValue` on the source. */
function applySelectDefaults(tile: PipeTile, catalog: PipesCatalog): PipeTile {
  const source = findSource(catalog, tile.kind, tile.source);
  if (!source?.fields?.length) return tile;
  let changed = false;
  const config: Record<string, PipeFieldValue> = { ...(tile.config ?? {}) };
  for (const field of source.fields) {
    if (field.type !== 'select' || !field.defaultValue) continue;
    const current = config[field.key];
    if (current !== undefined && current !== null && current !== '') continue;
    config[field.key] = field.defaultValue;
    changed = true;
  }
  return changed ? { ...tile, config } : tile;
}

/**
 * Set one field. Pass `label` for select values so the tile can show a
 * readable name without its option set. `null` clears the field.
 */
export function setTileField(
  doc: PipesDocument,
  tileId: string,
  key: string,
  value: PipeFieldValue,
  label?: string | null,
): PipesDocument {
  return replaceTile(doc, tileId, (tile) => {
    const config = { ...tile.config };
    const labels = { ...(tile.labels ?? {}) };
    if (value === null || value === '') delete config[key];
    else config[key] = value;
    if (label && value !== null && value !== '') labels[key] = label;
    else delete labels[key];
    const next: PipeTile = { id: tile.id, kind: tile.kind, source: tile.source, config };
    if (Object.keys(labels).length) next.labels = labels;
    return withScope(tile, next);
  });
}

/**
 * Tools / isolation wraps on a `then` tile. Empty selections clear the
 * field. Non-`then` tiles ignore the write.
 */
export function setTileThenScope(
  doc: PipesDocument,
  tileId: string,
  scope: ThenScopeSelection | null,
): PipesDocument {
  return replaceTile(doc, tileId, (tile) => {
    if (tile.kind !== 'then') return tile;
    const next = normalizeThenScope(scope);
    if (thenScopesEqual(tile.scope, next)) return tile;
    if (!next) {
      if (!tile.scope) return tile;
      const { scope: _drop, ...rest } = tile;
      return rest;
    }
    return { ...tile, scope: next };
  });
}

export type RemoveTileMode =
  /** Remove just this tile; its children are re-attached to its parent. */
  | 'splice'
  /** Remove this tile and everything downstream of it. */
  | 'subtree';

export interface RemoveTileResult {
  document: PipesDocument;
  removedTileIds: string[];
  /** Set when removing the tile emptied the pipeline, which is then dropped too. */
  removedPipelineId: string | null;
}

export function removeTile(
  doc: PipesDocument,
  tileId: string,
  mode: RemoveTileMode,
  ids: PipeIdFactory = defaultPipeIdFactory,
): RemoveTileResult {
  const found = findTile(doc, tileId);
  if (!found) return { document: doc, removedTileIds: [], removedPipelineId: null };
  const { pipeline } = found;
  const graph = buildPipelineGraph(pipeline);
  const parentLink = graph.incoming.get(tileId) ?? null;

  /** Without a parent there is nothing to re-attach children to. */
  const effectiveMode: RemoveTileMode = parentLink ? mode : 'subtree';
  const removed = new Set(
    effectiveMode === 'subtree' ? subtreeOf(graph, tileId).map((t) => t.id) : [tileId],
  );

  const tiles = pipeline.tiles.filter((t) => !removed.has(t.id));
  if (tiles.length === 0) {
    return {
      document: removePipeline(doc, pipeline.id),
      removedTileIds: [...removed],
      removedPipelineId: pipeline.id,
    };
  }

  let connections = pipeline.connections.filter((c) => !removed.has(c.from) && !removed.has(c.to));
  if (effectiveMode === 'splice' && parentLink) {
    const bridges = (graph.outgoing.get(tileId) ?? []).map<PipeConnection>((c) => ({
      id: ids('connection'),
      from: parentLink.from,
      to: c.to,
    }));
    connections = [...connections, ...bridges];
  }

  return {
    document: replacePipeline(doc, { ...pipeline, tiles, connections }),
    removedTileIds: [...removed],
    removedPipelineId: null,
  };
}

export function setConnectionFlow(
  doc: PipesDocument,
  connectionId: string,
  flow: string | null,
): PipesDocument {
  const found = findConnection(doc, connectionId);
  if (!found || (found.connection.flow ?? null) === flow) return doc;
  return replacePipeline(doc, {
    ...found.pipeline,
    connections: found.pipeline.connections.map((c) => (c.id === connectionId ? { ...c, flow } : c)),
  });
}
