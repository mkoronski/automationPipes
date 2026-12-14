/**
 * The document the renderer draws.
 *
 * A document is a list of pipelines. Each pipeline is a tree of tiles
 * joined by one-directional connections, rooted at its first tile.
 * Everything here is plain JSON so a host can persist it as-is.
 */

import type { ThenScopeSelection } from './then-scope';

export type PipeFieldValue = string | number | boolean | null;

export interface PipeTile {
  id: string;
  /** Kind id from the catalog (`when` / `then` in the default catalog). */
  kind: string;
  /** Source id within the kind. `null` until the user picks one. */
  source: string | null;
  /** Field values keyed by the field's `key`. */
  config: Record<string, PipeFieldValue>;
  /**
   * Display labels for select values, cached at pick time so a tile
   * still reads correctly while (or if) its option set is unavailable.
   */
  labels?: Record<string, string>;
  /**
   * Optional wraps drawn around a `then` tile. Ids come from the host's
   * `scopeOptions`. Absent or empty draws the tile on its own.
   */
  scope?: ThenScopeSelection;
}

export interface PipeConnection {
  id: string;
  /** Upstream tile id. */
  from: string;
  /** Downstream tile id. */
  to: string;
  /**
   * Flow-control mode id. Only meaningful on connections where the
   * catalog places a flow node (two `when` tiles by default).
   */
  flow?: string | null;
}

/**
 * Live signals the host paints on a pipeline. Never persisted: the
 * host fills them from its own watchers when building the document.
 */
export interface PipelineLive {
  /**
   * Latest automation start number (`#1`, `#2`, …). Shown as a chip on
   * every connection leaving the pipeline's first tile.
   */
  latestStart?: number | null;
  /**
   * Items waiting on each aggregate connection, keyed by connection id.
   * Shown as a chip on those connections (e.g. `3`).
   */
  aggregates?: Record<string, number> | null;
}

export interface Pipeline {
  id: string;
  name: string;
  /** The operator's on/off intent for the whole pipeline. */
  enabled: boolean;
  tiles: PipeTile[];
  connections: PipeConnection[];
  /** Runtime-only; hosts must not write this back to storage. */
  live?: PipelineLive | null;
}

export interface PipesDocument {
  pipelines: Pipeline[];
}

/** True when there is nothing to draw. */
export function isPipesDocumentEmpty(doc: PipesDocument | null | undefined): boolean {
  if (!doc || !Array.isArray(doc.pipelines)) return true;
  return !doc.pipelines.some((p) => Array.isArray(p.tiles) && p.tiles.length > 0);
}

/**
 * Structure of one pipeline, resolved once and shared by validation,
 * layout and rendering.
 *
 * Input is treated defensively: connections pointing at missing tiles
 * are ignored, a tile keeps only its first incoming connection, and
 * tiles caught in a cycle are promoted to roots so nothing disappears.
 */
export interface PipelineGraph {
  pipeline: Pipeline;
  tiles: Map<string, PipeTile>;
  /** Root tiles in document order. The first one carries the header. */
  roots: PipeTile[];
  /** Incoming connection per tile (absent for roots). */
  incoming: Map<string, PipeConnection>;
  /** Outgoing connections per tile, in document order. */
  outgoing: Map<string, PipeConnection[]>;
  /** Connections that are part of the tree, in document order. */
  connections: PipeConnection[];
  /** Tiles in breadth-first order from the roots. */
  order: PipeTile[];
}

export function buildPipelineGraph(pipeline: Pipeline): PipelineGraph {
  const tiles = new Map<string, PipeTile>();
  for (const t of pipeline.tiles ?? []) {
    if (t && typeof t.id === 'string' && !tiles.has(t.id)) tiles.set(t.id, t);
  }

  const incoming = new Map<string, PipeConnection>();
  const outgoing = new Map<string, PipeConnection[]>();
  const connections: PipeConnection[] = [];
  for (const c of pipeline.connections ?? []) {
    if (!c || !tiles.has(c.from) || !tiles.has(c.to) || c.from === c.to) continue;
    if (incoming.has(c.to)) continue;
    incoming.set(c.to, c);
    const list = outgoing.get(c.from);
    if (list) list.push(c);
    else outgoing.set(c.from, [c]);
    connections.push(c);
  }

  const roots: PipeTile[] = [];
  const order: PipeTile[] = [];
  const seen = new Set<string>();
  const walk = (root: PipeTile): void => {
    roots.push(root);
    const queue: PipeTile[] = [root];
    seen.add(root.id);
    while (queue.length) {
      const tile = queue.shift() as PipeTile;
      order.push(tile);
      for (const c of outgoing.get(tile.id) ?? []) {
        if (seen.has(c.to)) continue;
        seen.add(c.to);
        queue.push(tiles.get(c.to) as PipeTile);
      }
    }
  };
  for (const t of tiles.values()) {
    if (!incoming.has(t.id)) walk(t);
  }
  /** Whatever is left sits on a cycle: break it at the first tile found. */
  for (const t of tiles.values()) {
    if (seen.has(t.id)) continue;
    const back = incoming.get(t.id);
    if (back) {
      incoming.delete(t.id);
      const siblings = outgoing.get(back.from);
      if (siblings) outgoing.set(back.from, siblings.filter((c) => c !== back));
      const at = connections.indexOf(back);
      if (at >= 0) connections.splice(at, 1);
    }
    walk(t);
  }

  return { pipeline, tiles, roots, incoming, outgoing, connections, order };
}

/** Ancestors of a tile, nearest first. */
export function ancestorsOf(graph: PipelineGraph, tileId: string): PipeTile[] {
  const out: PipeTile[] = [];
  const guard = new Set<string>([tileId]);
  let link = graph.incoming.get(tileId);
  while (link && !guard.has(link.from)) {
    guard.add(link.from);
    const parent = graph.tiles.get(link.from);
    if (!parent) break;
    out.push(parent);
    link = graph.incoming.get(parent.id);
  }
  return out;
}

/** A tile and everything downstream of it. */
export function subtreeOf(graph: PipelineGraph, tileId: string): PipeTile[] {
  const start = graph.tiles.get(tileId);
  if (!start) return [];
  const out: PipeTile[] = [];
  const stack: PipeTile[] = [start];
  const seen = new Set<string>();
  while (stack.length) {
    const tile = stack.pop() as PipeTile;
    if (seen.has(tile.id)) continue;
    seen.add(tile.id);
    out.push(tile);
    for (const c of graph.outgoing.get(tile.id) ?? []) {
      const child = graph.tiles.get(c.to);
      if (child) stack.push(child);
    }
  }
  return out;
}
