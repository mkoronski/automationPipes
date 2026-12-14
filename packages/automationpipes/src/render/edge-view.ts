import { Circle, Container, SmoothGraphics, Sprite, type Text } from 'pixi.js';

import type { PipeSide } from '../layout/types';
import { PIPE_ICONS } from '../model/icons';
import { clamp, ColorSpring, mixColor, Spring } from './anim';
import { METRICS, createLabel, fontOptions, type AnchorRect, type RenderContext } from './context';
import { SIDE_VECTOR, type TileView } from './tile-view';

interface Point {
  x: number;
  y: number;
}

/** Shapes are drawn white and coloured with `tint`, so colour changes never rebuild geometry. */
const WHITE = 0xffffff;
const ARROW_LENGTH = 7;
const ARROW_HALF_WIDTH = 4.2;

function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function bezierPoint(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const a = lerp(p0, p1, t);
  const b = lerp(p1, p2, t);
  const c = lerp(p2, p3, t);
  return lerp(lerp(a, b, t), lerp(b, c, t), t);
}

function unit(x: number, y: number): Point {
  const length = Math.hypot(x, y);
  return length < 0.001 ? { x: 1, y: 0 } : { x: x / length, y: y / length };
}

/**
 * The round bump on a connection between two `when` tiles. Hovering it
 * makes it swell and asks the host to show the flow-control menu.
 */
export class FlowNodeView {
  readonly view = new Container();
  /** Keeps the node enlarged while its menu is open. */
  held = false;

  private readonly fill = new SmoothGraphics();
  private readonly ring = new SmoothGraphics();
  private readonly icon: Sprite;
  private readonly caption: Text;
  private readonly hover = new Spring(0, 15);
  private readonly appear = new Spring(0, 11);
  private pointerInside = false;
  private vertical = false;
  private color = -1;
  private dirty = true;

  constructor(private readonly ctx: RenderContext, connectionId: string) {
    this.icon = new Sprite({
      texture: ctx.icons.get(ctx.catalog.flowIcon ?? PIPE_ICONS.brain),
      roundPixels: true,
    });
    this.icon.anchor.set(0.5);
    this.icon.width = 15;
    this.icon.height = 15;
    this.caption = createLabel({
      text: '',
      style: { ...fontOptions('caption', ctx.fontFamily), fill: WHITE },
      resolution: ctx.textResolution,
    });
    this.caption.anchor.set(0.5, 0);
    this.caption.position.set(0, METRICS.flowRadius + 5);
    this.caption.visible = false;
    this.fill.circle(0, 0, METRICS.flowRadius).fill({ color: WHITE });
    this.ring.circle(0, 0, METRICS.flowRadius).stroke({ color: WHITE, width: 1.5 });
    this.view.addChild(this.fill, this.ring, this.icon, this.caption);
    this.appear.to(1);

    if (!ctx.readonly) {
      this.view.eventMode = 'static';
      this.view.cursor = 'pointer';
      this.view.hitArea = new Circle(0, 0, METRICS.flowRadius + 5);
      this.view.on('pointerover', () => {
        this.pointerInside = true;
        ctx.actions.hoverFlowNode(connectionId, this.anchor());
      });
      this.view.on('pointerout', () => {
        this.pointerInside = false;
        ctx.actions.hoverFlowNode(connectionId, null);
      });
      this.view.on('pointertap', (event) => {
        event.stopPropagation();
        ctx.actions.openFlowMenu(connectionId, this.anchor());
      });
    }
  }

  /** Show the active mode under the node; `null` hides it. */
  setCaption(text: string | null): void {
    this.caption.visible = !!text;
    if (text) this.caption.text = text;
  }

  /** Keep the caption off the line: beside the node on vertical connections, below it otherwise. */
  setVertical(vertical: boolean): void {
    if (vertical === this.vertical) return;
    this.vertical = vertical;
    if (vertical) {
      this.caption.anchor.set(0, 0.5);
      this.caption.position.set(METRICS.flowRadius + 7, 0);
    } else {
      this.caption.anchor.set(0.5, 0);
      this.caption.position.set(0, METRICS.flowRadius + 5);
    }
  }

  anchor(): AnchorRect {
    const zoom = this.ctx.zoom();
    const r = METRICS.flowRadius * zoom;
    const centre = this.view.toGlobal({ x: 0, y: 0 });
    return { x: centre.x - r, y: centre.y - r, width: r * 2, height: r * 2 };
  }

  setResolution(resolution: number): void {
    this.caption.resolution = resolution;
  }

  markDirty(): void {
    this.dirty = true;
  }

  tick(dt: number, at: Point, color: number, alpha: number): void {
    const { animate, palette: p } = this.ctx;
    this.hover.to(this.pointerInside || this.held ? 1 : 0);
    const hovered = this.hover.step(dt, animate);
    this.appear.step(dt, animate);

    this.view.position.set(at.x, at.y);
    this.view.alpha = alpha * this.appear.value;
    const scale = (0.6 + 0.4 * this.appear.value) * (1 + this.hover.value * 0.2);
    this.fill.scale.set(scale);
    this.ring.scale.set(scale);
    this.icon.scale.set((15 / 64) * scale);

    if (hovered || color !== this.color || this.dirty) {
      this.dirty = false;
      this.color = color;
      const h = this.hover.value;
      this.fill.tint = p.surface;
      this.ring.tint = mixColor(color, p.accent, h);
      this.icon.tint = mixColor(p.textMuted, p.accent, h);
      this.caption.tint = p.textMuted;
    }
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}

export interface EdgeState {
  /** Nothing flows through: an upstream tile is not configured. */
  broken: boolean;
  /** Draw the travelling pulse (healthy connection of an enabled pipeline). */
  flowing: boolean;
  hasFlowNode: boolean;
  /** Mode shown under the flow node, when it is not the default one. */
  flowCaption: string | null;
  /**
   * Compact chip near the start of the curve (e.g. `#12` for the latest
   * automation start, or `3` for items waiting on an aggregate
   * connection). Independent of the flow node.
   */
  chip: string | null;
}

/**
 * Small pill sitting beside a connection, near where it leaves its
 * parent tile. Used for live readouts the host fills in (start numbers).
 */
class EdgeChipView {
  readonly view = new Container();
  private readonly bg = new SmoothGraphics();
  private readonly label: Text;
  private text = '';
  private color = -1;
  private dirty = true;
  private readonly appear = new Spring(0, 12);

  constructor(private readonly ctx: RenderContext) {
    this.label = createLabel({
      text: '',
      style: { ...fontOptions('caption', ctx.fontFamily), fill: WHITE },
      resolution: ctx.textResolution,
    });
    this.label.anchor.set(0.5);
    this.view.addChild(this.bg, this.label);
    this.view.eventMode = 'none';
    this.appear.to(1);
  }

  setText(text: string): void {
    if (text === this.text) return;
    this.text = text;
    this.label.text = text;
    this.dirty = true;
  }

  setResolution(resolution: number): void {
    this.label.resolution = resolution;
  }

  markDirty(): void {
    this.dirty = true;
  }

  tick(dt: number, at: Point, along: Point, color: number, alpha: number): void {
    const { animate, palette: p } = this.ctx;
    this.appear.step(dt, animate);
    const a = alpha * this.appear.value;
    this.view.alpha = a;
    /** Sit beside the curve, not on it: offset along the normal. */
    const side = unit(-along.y, along.x);
    const pad = 14;
    this.view.position.set(at.x + side.x * pad, at.y + side.y * pad);

    if (this.dirty || color !== this.color) {
      this.dirty = false;
      this.color = color;
      const width = Math.max(22, this.label.width + 14);
      const height = 18;
      this.bg.clear().roundRect(-width / 2, -height / 2, width, height, 9).fill({ color: WHITE });
      this.bg.tint = p.surface;
      this.bg.alpha = 0.96;
      this.label.tint = color;
    }
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}

/**
 * A one-directional connection: a curve from the parent's port to the
 * child's, ending in an arrowhead. Green while the automation reaches
 * it, red from the first unconfigured tile onwards.
 */
export class EdgeView {
  readonly line = new SmoothGraphics();
  readonly dot = new SmoothGraphics();
  node: FlowNodeView | null = null;
  chip: EdgeChipView | null = null;
  removing = false;

  readonly alpha = new Spring(1, 13);
  /** How much of the curve is drawn; new connections grow out of their parent. */
  private readonly progress = new Spring(0, 6);
  private readonly color: ColorSpring;
  private readonly exitX = new Spring(1, 10);
  private readonly exitY = new Spring(0, 10);
  private readonly entryX = new Spring(-1, 10);
  private readonly entryY = new Spring(0, 10);
  private readonly phase = Math.random();

  private state: EdgeState;
  private curve: [Point, Point, Point, Point] | null = null;
  private dirty = true;

  constructor(
    private readonly ctx: RenderContext,
    readonly connectionId: string,
    state: EdgeState,
    private readonly nodeLayer: Container,
  ) {
    this.state = state;
    this.color = new ColorSpring(state.broken ? ctx.palette.danger : ctx.palette.success);
    this.dot.visible = false;
    this.dot.circle(0, 0, 5).fill({ color: WHITE, alpha: 0.18 }).circle(0, 0, 2.4).fill({ color: WHITE });
    this.progress.to(1);
    this.sync(state);
  }

  sync(state: EdgeState): void {
    this.state = state;
    const { ctx } = this;
    this.color.to(state.broken ? ctx.palette.danger : ctx.palette.success);
    if (state.hasFlowNode && !this.node) {
      this.node = new FlowNodeView(ctx, this.connectionId);
      this.nodeLayer.addChild(this.node.view);
    } else if (!state.hasFlowNode && this.node) {
      this.node.destroy();
      this.node = null;
    }
    this.node?.setCaption(state.flowCaption);

    if (state.chip && !this.chip) {
      this.chip = new EdgeChipView(ctx);
      this.nodeLayer.addChild(this.chip.view);
    } else if (!state.chip && this.chip) {
      this.chip.destroy();
      this.chip = null;
    }
    if (state.chip) this.chip?.setText(state.chip);
    this.dirty = true;
  }

  setSides(exit: PipeSide, entry: PipeSide, snap: boolean): void {
    const out = SIDE_VECTOR[exit];
    const into = SIDE_VECTOR[entry];
    if (snap) {
      this.exitX.snap(out.x);
      this.exitY.snap(out.y);
      this.entryX.snap(into.x);
      this.entryY.snap(into.y);
    } else {
      this.exitX.to(out.x);
      this.exitY.to(out.y);
      this.entryX.to(into.x);
      this.entryY.to(into.y);
    }
    this.dirty = true;
  }

  /** Skip the grow-in animation (first paint of an existing document). */
  settle(): void {
    this.progress.snap(1);
    this.dirty = true;
  }

  applyPalette(): void {
    const p = this.ctx.palette;
    this.color.snap(this.state.broken ? p.danger : p.success);
    this.node?.markDirty();
    this.chip?.markDirty();
  }

  leave(): void {
    this.removing = true;
    this.alpha.to(0);
  }

  tick(dt: number, time: number, from: TileView, to: TileView): void {
    const { animate } = this.ctx;
    const sidesMoved = [
      this.exitX.step(dt, animate),
      this.exitY.step(dt, animate),
      this.entryX.step(dt, animate),
      this.entryY.step(dt, animate),
    ].some(Boolean);
    const grew = this.progress.step(dt, animate);
    this.color.step(dt, animate);
    this.alpha.step(dt, animate);

    const alpha = Math.min(this.alpha.value, from.alpha.value, to.alpha.value);
    const color = this.color.value;
    this.line.tint = color;
    this.dot.tint = color;

    /** The curve is re-tessellated only when it changes shape; colour is just the tint. */
    if (this.dirty || sidesMoved || grew || from.moving || to.moving || !this.curve) {
      this.dirty = false;
      const start = from.port(this.exitX.value, this.exitY.value);
      const tip = to.port(this.entryX.value, this.entryY.value);
      const out = unit(this.exitX.value, this.exitY.value);
      const back = unit(this.entryX.value, this.entryY.value);
      /** The curve stops at the base of the arrowhead. */
      const end = { x: tip.x + back.x * ARROW_LENGTH, y: tip.y + back.y * ARROW_LENGTH };
      const reach = clamp(Math.hypot(end.x - start.x, end.y - start.y) * 0.5, 14, 130);
      this.curve = [
        start,
        { x: start.x + out.x * reach, y: start.y + out.y * reach },
        { x: end.x + back.x * reach, y: end.y + back.y * reach },
        end,
      ];
      this.draw(tip, back);
    }

    this.line.alpha = alpha;
    const [p0, p1, p2, p3] = this.curve as [Point, Point, Point, Point];

    if (this.node) {
      this.node.setVertical(Math.abs(p3.y - p0.y) > Math.abs(p3.x - p0.x));
      this.node.tick(dt, bezierPoint(p0, p1, p2, p3, 0.5), color, alpha * clamp(this.progress.value * 2 - 0.6, 0, 1));
    }

    if (this.chip) {
      /** Near the parent tile, before a mid-curve flow node. */
      const t = 0.22;
      const at = bezierPoint(p0, p1, p2, p3, t);
      const ahead = bezierPoint(p0, p1, p2, p3, Math.min(1, t + 0.04));
      this.chip.tick(
        dt,
        at,
        unit(ahead.x - at.x, ahead.y - at.y),
        color,
        alpha * clamp(this.progress.value * 2 - 0.4, 0, 1),
      );
    }

    const pulsing = this.state.flowing && animate && this.progress.settled && !this.removing;
    this.dot.visible = pulsing;
    if (pulsing) {
      const t = (time * 0.36 + this.phase) % 1;
      const at = bezierPoint(p0, p1, p2, p3, t);
      this.dot.position.set(at.x, at.y);
      this.dot.alpha = alpha * Math.sin(Math.PI * t);
    }
  }

  private draw(tip: Point, back: Point): void {
    const color = WHITE;
    const [p0, p1, p2, p3] = this.curve as [Point, Point, Point, Point];
    const t = this.progress.value;
    const lineAlpha = this.state.broken ? 0.8 : 0.6;
    this.line.clear();

    if (t >= 0.999) {
      this.line.moveTo(p0.x, p0.y).bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
    } else {
      /** De Casteljau split: draw only the first `t` of the curve. */
      const a = lerp(p0, p1, t);
      const b = lerp(p1, p2, t);
      const c = lerp(p2, p3, t);
      const ab = lerp(a, b, t);
      const bc = lerp(b, c, t);
      const end = lerp(ab, bc, t);
      this.line.moveTo(p0.x, p0.y).bezierCurveTo(a.x, a.y, ab.x, ab.y, end.x, end.y);
    }
    this.line.stroke({ color, width: 2, alpha: lineAlpha, cap: 'round' });

    const head = clamp((t - 0.85) / 0.15, 0, 1);
    if (head > 0) {
      const nx = -back.y;
      const ny = back.x;
      this.line
        .moveTo(tip.x + back.x * 0.5, tip.y + back.y * 0.5)
        .lineTo(p3.x + nx * ARROW_HALF_WIDTH, p3.y + ny * ARROW_HALF_WIDTH)
        .lineTo(p3.x - nx * ARROW_HALF_WIDTH, p3.y - ny * ARROW_HALF_WIDTH)
        .closePath()
        .fill({ color, alpha: lineAlpha * head + (1 - lineAlpha) * head * 0.5 });
    }
  }

  destroy(): void {
    this.node?.destroy();
    this.chip?.destroy();
    this.line.destroy();
    this.dot.destroy();
  }
}
