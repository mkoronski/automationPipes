import { Application, Container, Texture, TilingSprite, type Ticker } from 'pixi.js';

import type { AutomationPipesConfig } from '../config';
import { resolveLayout } from '../layout/registry';
import type { PipesLayoutNode, PipesLayoutPipeline, PipesLayoutResult } from '../layout/types';
import { connectionHasFlowNode, findKind, findSource, type PipeOptionSets } from '../model/catalog';
import { buildPipelineGraph, type PipeTile, type PipesDocument } from '../model/document';
import type { PipeTileValidation, PipesValidation } from '../model/validation';
import type { PipesPalette } from '../theme/palette';
import { clamp, Spring } from './anim';
import {
  METRICS,
  buildMeasureStyles,
  mixPalette,
  samePalette,
  toNumericPalette,
  type NumericPalette,
  type RenderContext,
  type StageActions,
} from './context';
import { EdgeView, type EdgeState } from './edge-view';
import { HeaderView } from './header-view';
import { IconTextures } from './icon-textures';
import { TileView, type TileState } from './tile-view';

/** Everything the canvas needs to draw one frame of the editor. */
export interface StageScene {
  document: PipesDocument;
  validation: PipesValidation;
  config: AutomationPipesConfig;
  optionSets: PipeOptionSets;
  palette: PipesPalette;
  /** Layout id; unknown ids fall back to the first registered layout. */
  layout: string;
  readonly: boolean;
}

const UNCONFIGURED: PipeTileValidation = { valid: false, live: false, issues: [] };
/** Free space kept between the content and the viewport edge when fitting. */
const VIEW_PADDING = 44;
const GRID_STEP = 24;

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * The PixiJS application behind the renderer component.
 *
 * It owns the scene graph and the camera, reconciles views against the
 * document it is given (keyed by id, so edits animate instead of
 * redrawing) and reports user intent through `StageActions`. It holds
 * no document state of its own.
 */
export class PipesStage {
  private readonly world = new Container();
  private readonly edgeLayer = new Container();
  private readonly dotLayer = new Container();
  private readonly nodeLayer = new Container();
  private readonly headerLayer = new Container();
  private readonly tileLayer = new Container();
  private grid: TilingSprite | null = null;
  private gridTexture: Texture | null = null;

  private readonly tiles = new Map<string, TileView>();
  private readonly edges = new Map<string, EdgeView>();
  private readonly edgeEnds = new Map<string, { from: string; to: string }>();
  private readonly headers = new Map<string, HeaderView>();
  private readonly headerRoots = new Map<string, string>();

  private readonly camX = new Spring(0, 9);
  private readonly camY = new Spring(0, 9);
  private readonly camScale = new Spring(1, 9);
  /** Once the user pans or zooms, the camera stops following the content. */
  private userMoved = false;

  private readonly ctx: RenderContext;
  private scene: StageScene;
  private layout: PipesLayoutResult | null = null;
  private layoutId: string;
  private paletteFrom: NumericPalette;
  private paletteTo: NumericPalette;
  private readonly paletteMix = new Spring(1, 10);

  private time = 0;
  private destroyed = false;
  private readonly resizeObserver: ResizeObserver;
  private resolutionTimer: ReturnType<typeof setTimeout> | null = null;
  private panning: { pointerId: number; lastX: number; lastY: number } | null = null;
  /** Fingers currently on the canvas, by pointer id, in client coordinates. */
  private readonly touches = new Map<number, { x: number; y: number }>();
  /** Two-finger gesture: the world point under the fingers' midpoint stays under it. */
  private pinch: { distance: number; scale: number; worldX: number; worldY: number } | null = null;

  static async create(host: HTMLElement, actions: StageActions, scene: StageScene): Promise<PipesStage> {
    const app = new Application();
    await app.init({
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      /** Beyond 2× the extra pixels cost fill rate without visibly sharper lines. */
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      /**
       * Off for SmoothGraphics (snapping reintroduces stair-steps on curves).
       * Labels/icons opt in via `createLabel` / `roundPixels: true`.
       */
      roundPixels: false,
      /** Max adaptive tessellation so bezier connectors stay round when zoomed. */
      bezierSmoothness: 1,
      powerPreference: 'high-performance',
      width: Math.max(1, host.clientWidth),
      height: Math.max(1, host.clientHeight),
      preference: 'webgl',
    });
    return new PipesStage(app, host, actions, scene);
  }

  private constructor(
    private readonly app: Application,
    private readonly host: HTMLElement,
    actions: StageActions,
    scene: StageScene,
  ) {
    this.scene = scene;
    this.layoutId = scene.layout;
    const palette = toNumericPalette(scene.palette);
    this.paletteFrom = palette;
    this.paletteTo = palette;

    const fontFamily = scene.config.fontFamily ?? (getComputedStyle(host).fontFamily || 'sans-serif');
    this.ctx = {
      palette,
      catalog: scene.config.catalog,
      optionSets: scene.optionSets,
      labels: scene.config.labels,
      fontFamily,
      measure: buildMeasureStyles(fontFamily),
      icons: new IconTextures(),
      actions,
      readonly: scene.readonly,
      showHeaders: scene.config.pipelineHeader,
      scopeOptions: scene.config.scopeOptions,
      animate: this.shouldAnimate(scene),
      textResolution: this.app.renderer.resolution,
      zoom: () => this.camScale.value,
    };

    const canvas = app.canvas;
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    host.appendChild(canvas);

    this.buildGrid();
    this.world.addChild(this.edgeLayer, this.dotLayer, this.nodeLayer, this.headerLayer, this.tileLayer);
    /** Lines and pulses never take input; keep them out of hit-testing on every pointer move. */
    this.edgeLayer.eventMode = 'none';
    this.dotLayer.eventMode = 'none';
    app.stage.addChild(this.world);
    app.stage.eventMode = 'static';
    app.stage.hitArea = app.screen;
    app.stage.on('pointerdown', (event) => {
      if (event.target !== app.stage || !this.scene.config.interaction.pan) return;
      this.panning = { pointerId: event.pointerId, lastX: event.clientX, lastY: event.clientY };
      canvas.style.cursor = 'grabbing';
      this.markUserMoved();
    });
    window.addEventListener('pointermove', this.gatePointerMove, true);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('pointerdown', this.onTouchStart);
    document.fonts?.addEventListener?.('loadingdone', this.onFontsLoaded);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);

    this.sync(true);
    this.fitView(false);
    app.ticker.add(this.tick);
  }

  /* ── Public API ─────────────────────────────────────────────────── */

  setScene(scene: StageScene): void {
    if (this.destroyed) return;
    const previous = this.scene;
    this.scene = scene;
    const { ctx } = this;

    ctx.catalog = scene.config.catalog;
    ctx.optionSets = scene.optionSets;
    ctx.labels = scene.config.labels;
    ctx.scopeOptions = scene.config.scopeOptions;
    ctx.animate = this.shouldAnimate(scene);

    const palette = toNumericPalette(scene.palette);
    if (!samePalette(palette, this.paletteTo)) {
      this.paletteFrom = ctx.palette;
      this.paletteTo = palette;
      this.paletteMix.snap(0);
      this.paletteMix.to(1);
    }
    if (this.grid) this.grid.visible = scene.config.background === 'dots';

    /** These are baked into the views, so changing them means starting over. */
    const structural =
      scene.readonly !== previous.readonly ||
      scene.config.pipelineHeader !== previous.config.pipelineHeader ||
      scene.config.catalog.flowIcon !== previous.config.catalog.flowIcon;
    if (structural) {
      ctx.readonly = scene.readonly;
      ctx.showHeaders = scene.config.pipelineHeader;
      this.rebuild();
      return;
    }

    const layoutChanged = scene.layout !== this.layoutId;
    this.layoutId = scene.layout;
    const added = this.sync(false);

    if (layoutChanged) {
      this.userMoved = false;
      this.fitView(true);
    } else if (!this.userMoved) {
      this.fitView(true);
    } else if (added.length) {
      this.reveal(added);
    }
  }

  /** Look up a live tile view (e.g. for scope menu selection). */
  getTile(tileId: string): TileView | undefined {
    return this.tiles.get(tileId);
  }

  /** Lay the tiles out again after a tile's footprint changed outside the document. */
  relayout(): void {
    if (this.destroyed) return;
    this.sync(false);
    if (!this.userMoved) this.fitView(true);
  }

  /** Bring the whole document into view. */
  fitView(animate = true): void {
    const layout = this.layout;
    if (!layout || this.destroyed) return;
    this.userMoved = false;
    const { bounds } = layout;
    const { width: screenW, height: screenH } = this.app.screen;
    const insets = this.scene.config.viewInsets;
    const vw = Math.max(1, screenW - insets.left - insets.right);
    const vh = Math.max(1, screenH - insets.top - insets.bottom);
    const { minZoom } = this.scene.config.interaction;
    const fit = Math.min(
      (vw - VIEW_PADDING * 2) / Math.max(1, bounds.width),
      (vh - VIEW_PADDING * 2) / Math.max(1, bounds.height),
    );
    const scale = clamp(fit, minZoom, 1);
    let x: number;
    let y: number;
    if (layout.align === 'center') {
      x = insets.left + (vw - bounds.width * scale) / 2 - bounds.x * scale;
      y = insets.top + (vh - bounds.height * scale) / 2 - bounds.y * scale;
    } else {
      x = insets.left + VIEW_PADDING - bounds.x * scale;
      y = insets.top + VIEW_PADDING - bounds.y * scale;
    }
    this.moveCamera(x, y, scale, animate);
  }

  /** Keep a flow node enlarged while its menu is open. */
  holdFlowNode(connectionId: string | null): void {
    for (const [id, edge] of this.edges) {
      if (edge.node) edge.node.held = id === connectionId;
    }
  }

  /** Hide a pipeline's name while the rename input covers it. */
  setRenaming(pipelineId: string | null): void {
    for (const [id, header] of this.headers) header.setRenaming(id === pipelineId);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.resolutionTimer) clearTimeout(this.resolutionTimer);
    this.resizeObserver.disconnect();
    window.removeEventListener('pointermove', this.gatePointerMove, true);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.app.canvas.removeEventListener('wheel', this.onWheel);
    this.app.canvas.removeEventListener('pointerdown', this.onTouchStart);
    document.fonts?.removeEventListener?.('loadingdone', this.onFontsLoaded);
    this.app.ticker.remove(this.tick);
    this.ctx.icons.destroy();
    this.gridTexture?.destroy(true);
    this.app.destroy({ removeView: true }, { children: true });
  }

  /* ── Reconciliation ─────────────────────────────────────────────── */

  private shouldAnimate(scene: StageScene): boolean {
    const { motion } = scene.config;
    return motion === 'on' || (motion === 'auto' && !prefersReducedMotion());
  }

  /** Throw every view away and draw the current scene from scratch. */
  private rebuild(): void {
    for (const view of this.tiles.values()) view.destroy();
    for (const edge of this.edges.values()) edge.destroy();
    for (const header of this.headers.values()) header.destroy();
    this.tiles.clear();
    this.edges.clear();
    this.edgeEnds.clear();
    this.headers.clear();
    this.headerRoots.clear();
    this.sync(true);
    if (!this.userMoved) this.fitView(false);
  }

  /**
   * Bring the views in line with the scene. With `snap` everything
   * lands in place immediately; otherwise changes animate. Returns the
   * tiles that were created.
   */
  private sync(snap: boolean): TileView[] {
    const { ctx, scene } = this;
    const { document: doc, validation, config } = scene;
    const graphs = doc.pipelines.map(buildPipelineGraph);

    /* Tiles first: layouts need their measured heights. */
    const created = new Set<string>();
    const seenTiles = new Set<string>();
    const layoutPipelines: PipesLayoutPipeline[] = [];
    for (const graph of graphs) {
      for (const tile of graph.order) {
        const state: TileState = {
          tile,
          kind: findKind(ctx.catalog, tile.kind),
          source: findSource(ctx.catalog, tile.kind, tile.source),
          validation: validation.tiles.get(tile.id) ?? UNCONFIGURED,
        };
        let view = this.tiles.get(tile.id);
        if (view && view.removing) {
          view.destroy();
          view = undefined;
        }
        if (view) {
          view.sync(state);
        } else {
          view = new TileView(ctx, state);
          this.tiles.set(tile.id, view);
          this.tileLayer.addChild(view.view);
          created.add(tile.id);
        }
        seenTiles.add(tile.id);
      }

      /** Layouts place the tile together with its wraps, so wraps never collide. */
      const toNode = (tile: PipeTile, headroom: number, path: Set<string>): PipesLayoutNode => {
        const view = this.tiles.get(tile.id);
        const o = view?.scopeInsets ?? { left: 0, top: 0, right: 0, bottom: 0 };
        return {
          id: tile.id,
          width: METRICS.tileWidth + o.left + o.right,
          height: (view?.targetHeight ?? 0) + o.top + o.bottom,
          headroom,
          children: (graph.outgoing.get(tile.id) ?? [])
            .filter((c) => !path.has(c.to))
            .map((c) => toNode(graph.tiles.get(c.to) as PipeTile, 0, new Set(path).add(c.to))),
        };
      };
      layoutPipelines.push({
        id: graph.pipeline.id,
        roots: graph.roots.map((root, i) =>
          toNode(root, i === 0 && ctx.showHeaders ? METRICS.headroom : 0, new Set([root.id])),
        ),
      });
    }

    const layout = resolveLayout(config.layouts, scene.layout).compute({
      pipelines: layoutPipelines,
      spacing: config.spacing,
    });
    this.layout = layout;

    /* Positions. New tiles emerge from their parent. */
    for (const graph of graphs) {
      for (const tile of graph.order) {
        const view = this.tiles.get(tile.id) as TileView;
        const placement = layout.tiles.get(tile.id);
        if (!placement) continue;
        view.placement = placement;
        view.plusCrowded = (graph.outgoing.get(tile.id) ?? []).some(
          (c) => layout.tiles.get(c.to)?.exitSide === placement.plusSide,
        );
        /** The placement is the wrapped box; the card sits inside its wraps. */
        const insets = view.scopeInsets;
        const x = placement.x + insets.left;
        const y = placement.y + insets.top;

        if (snap) {
          view.x.snap(x);
          view.y.snap(y);
          view.height.snap(view.targetHeight);
          view.enter(true);
          view.settlePlus();
        } else if (created.has(tile.id)) {
          const link = graph.incoming.get(tile.id);
          const parent = link && !created.has(link.from) ? this.tiles.get(link.from) : undefined;
          if (parent) {
            view.x.snap(parent.x.value);
            view.y.snap(parent.y.value + (parent.height.value - view.targetHeight) / 2);
          } else {
            view.x.snap(x);
            view.y.snap(y);
          }
          view.x.to(x);
          view.y.to(y);
          view.enter();
          view.settlePlus();
        } else {
          view.x.to(x);
          view.y.to(y);
        }
      }
    }

    /* Connections. */
    const seenEdges = new Set<string>();
    for (const graph of graphs) {
      for (const connection of graph.connections) {
        const from = graph.tiles.get(connection.from) as PipeTile;
        const to = graph.tiles.get(connection.to) as PipeTile;
        const placement = layout.tiles.get(to.id);
        if (!placement) continue;
        const broken = validation.brokenConnections.has(connection.id);
        const hasFlowNode = connectionHasFlowNode(ctx.catalog, from, to);
        const modeId = connection.flow ?? ctx.catalog.defaultFlowMode;
        const mode = ctx.catalog.flowModes.find((m) => m.id === modeId);
        const first = graph.roots[0];
        const latestStart = graph.pipeline.live?.latestStart;
        const startChip =
          first &&
          connection.from === first.id &&
          typeof latestStart === 'number' &&
          latestStart > 0
            ? `#${latestStart}`
            : null;
        const waiting =
          hasFlowNode && mode?.id === 'aggregate'
            ? graph.pipeline.live?.aggregates?.[connection.id]
            : null;
        const waitCount = typeof waiting === 'number' && waiting > 0 ? waiting : null;
        const modeCaption =
          hasFlowNode && mode && mode.id !== ctx.catalog.defaultFlowMode
            ? waitCount !== null && mode.id === 'aggregate'
              ? `${mode.label} · ${waitCount}`
              : mode.label
            : null;
        const state: EdgeState = {
          broken,
          flowing: graph.pipeline.enabled && !broken,
          hasFlowNode,
          flowCaption: modeCaption,
          /**
           * Live readout beside the curve: `#N` for the latest start on
           * lines leaving the first tile. Aggregate waiting counts sit
           * in the flow caption next to the Aggregate label instead.
           */
          chip: startChip,
        };

        let edge = this.edges.get(connection.id);
        if (edge && edge.removing) {
          edge.destroy();
          edge = undefined;
        }
        const fresh = !edge;
        if (edge) {
          edge.sync(state);
        } else {
          edge = new EdgeView(ctx, connection.id, state, this.nodeLayer);
          this.edges.set(connection.id, edge);
          this.edgeLayer.addChild(edge.line);
          this.dotLayer.addChild(edge.dot);
        }
        edge.setSides(placement.exitSide, placement.entrySide, snap || fresh);
        if (snap) edge.settle();
        this.edgeEnds.set(connection.id, { from: from.id, to: to.id });
        seenEdges.add(connection.id);
      }
    }

    /* Pipeline headers ride on the first tile of each pipeline. */
    const seenHeaders = new Set<string>();
    if (ctx.showHeaders) {
      for (const graph of graphs) {
        const root = graph.roots[0];
        if (!root) continue;
        const { id, name, enabled } = graph.pipeline;
        const header = this.headers.get(id);
        if (header) {
          header.sync({ name, enabled });
        } else {
          const view = new HeaderView(ctx, id, { name, enabled });
          this.headers.set(id, view);
          this.headerLayer.addChild(view.view);
        }
        this.headerRoots.set(id, root.id);
        seenHeaders.add(id);
      }
    }

    /* Whatever is no longer in the document fades out. */
    for (const [id, view] of this.tiles) {
      if (seenTiles.has(id) || view.removing) continue;
      if (snap) {
        view.destroy();
        this.tiles.delete(id);
      } else {
        view.leave();
      }
    }
    for (const [id, edge] of this.edges) {
      if (seenEdges.has(id) || edge.removing) continue;
      if (snap) this.dropEdge(id);
      else edge.leave();
    }
    for (const [id, header] of this.headers) {
      if (seenHeaders.has(id)) continue;
      /** A header leaves together with its tile; the tick removes it once that is gone. */
      if (snap || !this.tiles.has(this.headerRoots.get(id) ?? '')) {
        header.destroy();
        this.headers.delete(id);
        this.headerRoots.delete(id);
      }
    }

    return [...created].map((id) => this.tiles.get(id) as TileView);
  }

  private dropEdge(id: string): void {
    this.edges.get(id)?.destroy();
    this.edges.delete(id);
    this.edgeEnds.delete(id);
  }

  /* ── Frame loop ─────────────────────────────────────────────────── */

  private readonly tick = (ticker: Ticker): void => {
    if (this.destroyed) return;
    const dt = Math.min(0.05, ticker.deltaMS / 1000);
    const { animate } = this.ctx;
    this.time += dt;

    if (this.paletteMix.step(dt, animate)) {
      this.ctx.palette = mixPalette(this.paletteFrom, this.paletteTo, this.paletteMix.value);
      this.applyPalette();
    }

    this.camX.step(dt, animate);
    this.camY.step(dt, animate);
    this.camScale.step(dt, animate);
    const scale = this.camScale.value;
    const res = this.app.renderer.resolution;
    const camX = Math.round(this.camX.value * res) / res;
    const camY = Math.round(this.camY.value * res) / res;
    this.world.position.set(camX, camY);
    this.world.scale.set(scale);
    if (this.grid) {
      this.grid.tileScale.set(scale * 0.5);
      this.grid.tilePosition.set(camX, camY);
      /** Dots thin out as the view zooms out instead of turning into noise. */
      this.grid.alpha = clamp((scale - 0.3) / 0.4, 0, 1);
    }

    for (const [id, view] of this.tiles) {
      view.tick(dt);
      if (view.removing && view.alpha.value < 0.02) {
        view.destroy();
        this.tiles.delete(id);
      }
    }

    for (const [id, edge] of this.edges) {
      const ends = this.edgeEnds.get(id);
      const from = ends && this.tiles.get(ends.from);
      const to = ends && this.tiles.get(ends.to);
      if (!from || !to) {
        this.dropEdge(id);
        continue;
      }
      edge.tick(dt, this.time, from, to);
      if (edge.removing && edge.alpha.value < 0.02) this.dropEdge(id);
    }

    for (const [id, header] of this.headers) {
      const root = this.tiles.get(this.headerRoots.get(id) ?? '');
      if (!root) {
        header.destroy();
        this.headers.delete(id);
        this.headerRoots.delete(id);
        continue;
      }
      header.tick(dt, root);
    }
  };

  private applyPalette(): void {
    for (const view of this.tiles.values()) view.applyPalette();
    for (const edge of this.edges.values()) edge.applyPalette();
    for (const header of this.headers.values()) header.markDirty();
    if (this.grid) this.grid.tint = this.ctx.palette.grid;
  }

  /* ── Camera ─────────────────────────────────────────────────────── */

  private moveCamera(x: number, y: number, scale: number, animate: boolean): void {
    const unchanged =
      Math.abs(x - this.camX.target) < 0.5 &&
      Math.abs(y - this.camY.target) < 0.5 &&
      Math.abs(scale - this.camScale.target) < 0.001;
    if (unchanged) return;
    if (animate && this.ctx.animate) {
      this.camX.to(x);
      this.camY.to(y);
      this.camScale.to(scale);
    } else {
      this.camX.snap(x);
      this.camY.snap(y);
      this.camScale.snap(scale);
    }
    this.ctx.actions.viewMoved();
    this.scheduleTextResolution();
  }

  /** Pan just enough to bring freshly added tiles into the viewport. */
  private reveal(views: TileView[]): void {
    const scale = this.camScale.target;
    const { width: vw, height: vh } = this.app.screen;
    const margin = 28;
    const x = this.camX.target;
    const y = this.camY.target;

    /** Box around the new tiles, in screen pixels at the camera's resting position. */
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const view of views) {
      left = Math.min(left, view.x.target * scale + x);
      top = Math.min(top, view.y.target * scale + y);
      right = Math.max(right, (view.x.target + METRICS.tileWidth) * scale + x);
      bottom = Math.max(bottom, (view.y.target + view.targetHeight) * scale + y);
    }

    const insets = this.scene.config.viewInsets;
    const minX = insets.left + margin;
    const maxX = vw - insets.right - margin;
    const minY = insets.top + margin;
    const maxY = vh - insets.bottom - margin;
    let dx = 0;
    let dy = 0;
    if (right > maxX) dx = maxX - right;
    if (left + dx < minX) dx = minX - left;
    if (bottom > maxY) dy = maxY - bottom;
    if (top + dy < minY) dy = minY - top;
    if (dx !== 0 || dy !== 0) this.moveCamera(x + dx, y + dy, scale, true);
  }

  private markUserMoved(): void {
    this.userMoved = true;
    this.ctx.actions.viewMoved();
  }

  /**
   * Pixi tracks pointer moves on the whole document, so it would keep
   * hovering whatever lies underneath a menu or dialog. Moves are let
   * through only while the pointer is actually on the canvas. Events
   * without an element target are Pixi's own hover refreshes and keep
   * the last known answer.
   */
  private readonly gatePointerMove = (event: PointerEvent): void => {
    if (this.destroyed || !(event.target instanceof Element)) return;
    this.app.renderer.events.features.move = event.target === this.app.canvas;
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    const touch = this.touches.get(event.pointerId);
    if (touch) {
      touch.x = event.clientX;
      touch.y = event.clientY;
      if (this.pinch) {
        this.updatePinch();
        return;
      }
    }
    const pan = this.panning;
    if (!pan || event.pointerId !== pan.pointerId) return;
    this.camX.snap(this.camX.target + event.clientX - pan.lastX);
    this.camY.snap(this.camY.target + event.clientY - pan.lastY);
    pan.lastX = event.clientX;
    pan.lastY = event.clientY;
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.touches.delete(event.pointerId)) this.endTouch();
    if (!this.panning || event.pointerId !== this.panning.pointerId) return;
    this.panning = null;
    this.app.canvas.style.cursor = '';
  };

  /* ── Touch gestures ─────────────────────────────────────────────── */

  private readonly onTouchStart = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch' || this.destroyed) return;
    this.touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.touches.size === 2 && this.scene.config.interaction.zoom) this.startPinch();
  };

  private startPinch(): void {
    const [a, b] = [...this.touches.values()];
    const rect = this.app.canvas.getBoundingClientRect();
    const scale = this.camScale.target;
    const midX = (a.x + b.x) / 2 - rect.left;
    const midY = (a.y + b.y) / 2 - rect.top;
    this.pinch = {
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      scale,
      worldX: (midX - this.camX.target) / scale,
      worldY: (midY - this.camY.target) / scale,
    };
    this.panning = null;
    /**
     * Pixi would treat a finger that landed on a tile as a tap once it
     * lifts; with the children out of hit-testing it only reaches the stage.
     */
    this.app.stage.interactiveChildren = false;
    this.markUserMoved();
  }

  private updatePinch(): void {
    const pinch = this.pinch;
    if (!pinch || this.touches.size < 2) return;
    const [a, b] = [...this.touches.values()];
    const { minZoom, maxZoom } = this.scene.config.interaction;
    const rect = this.app.canvas.getBoundingClientRect();
    const distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    const scale = clamp((pinch.scale * distance) / pinch.distance, minZoom, maxZoom);
    const midX = (a.x + b.x) / 2 - rect.left;
    const midY = (a.y + b.y) / 2 - rect.top;
    this.camX.snap(midX - pinch.worldX * scale);
    this.camY.snap(midY - pinch.worldY * scale);
    this.camScale.snap(scale);
    this.scheduleTextResolution();
  }

  private endTouch(): void {
    if (this.pinch && this.touches.size >= 2) {
      /** A third finger lifted: re-anchor on the two that remain. */
      this.startPinch();
    } else if (this.pinch) {
      this.pinch = null;
      /** The finger left on the glass carries on panning. */
      const [rest] = [...this.touches.entries()];
      if (rest && this.scene.config.interaction.pan) {
        this.panning = { pointerId: rest[0], lastX: rest[1].x, lastY: rest[1].y };
      }
    }
    if (this.touches.size === 0) this.app.stage.interactiveChildren = true;
  }

  private readonly onWheel = (event: WheelEvent): void => {
    const { pan, zoom, minZoom, maxZoom } = this.scene.config.interaction;
    const unit = event.deltaMode === 1 ? 16 : 1;

    if (event.ctrlKey || event.metaKey) {
      /** Swallowed even when zoom is off, so the browser does not zoom the page instead. */
      event.preventDefault();
      if (!zoom) return;
      const rect = this.app.canvas.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const current = this.camScale.target;
      const next = clamp(current * Math.exp(-event.deltaY * unit * 0.0022), minZoom, maxZoom);
      if (next === current) return;
      /** Keep the point under the cursor where it is. */
      this.camX.snap(px - ((px - this.camX.target) * next) / current);
      this.camY.snap(py - ((py - this.camY.target) * next) / current);
      this.camScale.snap(next);
      this.markUserMoved();
      this.scheduleTextResolution();
      return;
    }

    if (!pan) return;
    event.preventDefault();
    this.camX.snap(this.camX.target - event.deltaX * unit);
    this.camY.snap(this.camY.target - event.deltaY * unit);
    this.markUserMoved();
  };

  /* ── Housekeeping ───────────────────────────────────────────────── */

  private resize(): void {
    if (this.destroyed) return;
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    /** Browser zoom or a move to another monitor changes the pixel ratio after init. */
    const resolution = Math.min(window.devicePixelRatio || 1, 2);
    const resolutionChanged = resolution !== this.app.renderer.resolution;
    this.app.renderer.resize(width, height, resolution);
    if (resolutionChanged) {
      this.ctx.textResolution = 0;
      this.scheduleTextResolution();
    }
    if (this.grid) {
      this.grid.width = width;
      this.grid.height = height;
    }
    if (!this.userMoved) this.fitView(false);
  }

  /**
   * Text is rasterised; re-rasterise it at the new zoom once the camera
   * has rested, so labels stay sharp without redrawing on every frame.
   */
  private scheduleTextResolution(): void {
    if (this.resolutionTimer) clearTimeout(this.resolutionTimer);
    this.resolutionTimer = setTimeout(() => {
      this.resolutionTimer = null;
      if (this.destroyed) return;
      const base = this.app.renderer.resolution;
      /**
       * Match the on-screen scale: oversampling when zoomed out looks mushy,
       * undersampling when zoomed in looks soft until the next pass.
       */
      const wanted = Math.round(clamp(base * this.camScale.target, 1, base * 2) * 4) / 4;
      if (wanted === this.ctx.textResolution) return;
      this.ctx.textResolution = wanted;
      for (const view of this.tiles.values()) view.setResolution(wanted);
      for (const header of this.headers.values()) header.setResolution(wanted);
      for (const edge of this.edges.values()) {
        edge.node?.setResolution(wanted);
        edge.chip?.setResolution(wanted);
      }
    }, 220);
  }

  /** A web font arrived after first paint: text was measured with a fallback. */
  private readonly onFontsLoaded = (): void => {
    if (this.destroyed) return;
    this.ctx.measure = buildMeasureStyles(this.ctx.fontFamily);
    this.rebuild();
  };

  private buildGrid(): void {
    const size = GRID_STEP * 2;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const g = canvas.getContext('2d');
    if (!g) return;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(size / 2, size / 2, 2, 0, Math.PI * 2);
    g.fill();
    this.gridTexture = Texture.from(canvas);
    this.grid = new TilingSprite({
      texture: this.gridTexture,
      width: this.app.screen.width,
      height: this.app.screen.height,
    });
    this.grid.tint = this.ctx.palette.grid;
    this.grid.eventMode = 'none';
    this.grid.visible = this.scene.config.background === 'dots';
    this.app.stage.addChild(this.grid);
  }
}
