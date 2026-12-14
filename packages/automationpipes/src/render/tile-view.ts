import { Circle, Container, Rectangle, SmoothGraphics, Sprite, type Text } from 'pixi.js';

import type { PipeSide, PipesLayoutPlacement } from '../layout/types';
import {
  resolveFieldOptions,
  type PipeField,
  type PipeKindDefinition,
  type PipeSourceDefinition,
} from '../model/catalog';
import type { PipeTile } from '../model/document';
import { PIPE_ICONS } from '../model/icons';
import {
  emptyThenScope,
  normalizeThenScope,
  type ThenScopeOption,
  type ThenScopeSelection,
} from '../model/then-scope';
import type { PipeTileValidation } from '../model/validation';
import { ColorSpring, cssColorToNumber, easeOutCubic, mixColor, Spring } from './anim';
import { ChipView } from './chip-view';
import { METRICS, createLabel, fontOptions, type AnchorRect, type RenderContext } from './context';
import { clampLines } from './text-fit';

export interface TileState {
  tile: PipeTile;
  kind: PipeKindDefinition | null;
  source: PipeSourceDefinition | null;
  validation: PipeTileValidation;
}

const W = METRICS.tileWidth;
const INNER = W - METRICS.pad * 2;
/** Shapes are drawn white and coloured with `tint`, so colour changes never rebuild geometry. */
const WHITE = 0xffffff;

/** Gap each wrap keeps around what it encloses, on the sides without icons. */
const SCOPE_MARGIN = 10;
/** Space between a wrap's icon column and the borders on either side of it. */
const SCOPE_BAND_PAD = 8;
const SCOPE_ICON = 14;
const SCOPE_ICON_GAP = 7;
/** Top band of the network wrap that holds its caption. */
const SCOPE_CAPTION_BAND = 24;

export interface ScopeInsets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const NO_INSETS: ScopeInsets = { left: 0, top: 0, right: 0, bottom: 0 };

/** One wrap around the card, measured from the card's edges outwards. */
interface ScopeLayer {
  ids: readonly string[];
  insets: ScopeInsets;
  /** Left edge of the icon column, relative to the card. */
  iconX: number;
  rows: number;
  fill: number;
}

/** Unit vector pointing out of a tile through the given side. */
export const SIDE_VECTOR: Record<PipeSide, { x: number; y: number }> = {
  right: { x: 1, y: 0 },
  left: { x: -1, y: 0 },
  bottom: { x: 0, y: 1 },
  top: { x: 0, y: -1 },
};

/**
 * The "+" bump on a tile's border. It sits on the side the pipeline
 * continues through and slides towards the corner once connections
 * leave from that side, so lines and button never share a spot.
 */
class PlusButton {
  readonly view = new Container();
  private readonly fill = new SmoothGraphics();
  private readonly ring = new SmoothGraphics();
  private readonly cross = new SmoothGraphics();
  private readonly hover = new Spring(0, 16);
  private readonly press = new Spring(0, 22);
  readonly x = new Spring(W, 12);
  readonly y = new Spring(0, 12);
  private dirty = true;
  private color = 0;

  constructor(private readonly ctx: RenderContext, onTap: () => void) {
    const r = METRICS.plusRadius;
    const arm = 4.2;
    this.fill.circle(0, 0, r).fill({ color: WHITE });
    this.ring.circle(0, 0, r).stroke({ color: WHITE, width: 1.5 });
    this.cross
      .moveTo(-arm, 0)
      .lineTo(arm, 0)
      .moveTo(0, -arm)
      .lineTo(0, arm)
      .stroke({ color: WHITE, width: 1.7, cap: 'round' });
    this.view.addChild(this.fill, this.ring, this.cross);
    this.view.eventMode = 'static';
    this.view.cursor = 'pointer';
    this.view.hitArea = new Circle(0, 0, METRICS.plusRadius + 4);
    this.view.on('pointerover', () => this.hover.to(1));
    this.view.on('pointerout', () => {
      this.hover.to(0);
      this.press.to(0);
    });
    this.view.on('pointerdown', (event) => {
      event.stopPropagation();
      this.press.to(1);
    });
    this.view.on('pointerup', () => this.press.to(0));
    this.view.on('pointertap', (event) => {
      event.stopPropagation();
      onTap();
    });
  }

  setColor(color: number): void {
    if (color !== this.color) {
      this.color = color;
      this.dirty = true;
    }
  }

  markDirty(): void {
    this.dirty = true;
  }

  tick(dt: number): void {
    const { animate, palette: p } = this.ctx;
    this.x.step(dt, animate);
    this.y.step(dt, animate);
    const a = this.hover.step(dt, animate);
    const b = this.press.step(dt, animate);
    this.view.position.set(this.x.value, this.y.value);
    this.view.scale.set(1 + this.hover.value * 0.2 - this.press.value * 0.14);
    this.cross.rotation = this.hover.value * (Math.PI / 2);
    if (a || b || this.dirty) {
      this.dirty = false;
      const h = this.hover.value;
      this.fill.tint = mixColor(p.surface, this.color, h);
      this.ring.tint = this.color;
      this.cross.tint = mixColor(p.textMuted, p.onColor, h);
    }
  }
}

/** The small "×" that appears in a tile's corner while it is hovered. */
class RemoveButton {
  readonly view = new Container();
  private readonly bg = new SmoothGraphics();
  private readonly cross = new SmoothGraphics();
  private readonly hover = new Spring(0, 18);
  private dirty = true;

  constructor(private readonly ctx: RenderContext, onTap: () => void) {
    const arm = 3.4;
    this.bg.circle(0, 0, 10).fill({ color: WHITE });
    this.cross
      .moveTo(-arm, -arm)
      .lineTo(arm, arm)
      .moveTo(arm, -arm)
      .lineTo(-arm, arm)
      .stroke({ color: WHITE, width: 1.6, cap: 'round' });
    this.view.addChild(this.bg, this.cross);
    this.view.eventMode = 'static';
    this.view.cursor = 'pointer';
    this.view.hitArea = new Circle(0, 0, 12);
    this.view.on('pointerover', () => this.hover.to(1));
    this.view.on('pointerout', () => this.hover.to(0));
    this.view.on('pointertap', (event) => {
      event.stopPropagation();
      onTap();
    });
  }

  markDirty(): void {
    this.dirty = true;
  }

  anchor(): AnchorRect {
    const origin = this.view.toGlobal({ x: -10, y: -10 });
    const zoom = this.ctx.zoom();
    return { x: origin.x, y: origin.y, width: 20 * zoom, height: 20 * zoom };
  }

  tick(dt: number): void {
    if (!this.hover.step(dt, this.ctx.animate) && !this.dirty) return;
    this.dirty = false;
    const p = this.ctx.palette;
    const h = this.hover.value;
    this.bg.tint = p.danger;
    this.bg.alpha = h * 0.14;
    this.cross.tint = mixColor(p.textFaint, p.danger, h);
  }
}

/**
 * Small gear next to a `then` kind chip. Opens the tools / isolation
 * menu; purely visual — it never writes into the pipeline document.
 */
class ScopeGearButton {
  readonly view = new Container();
  private readonly fill = new SmoothGraphics();
  private readonly ring = new SmoothGraphics();
  private readonly icon: Sprite;
  private readonly hover = new Spring(0, 18);
  private dirty = true;
  private readonly size = METRICS.kindHeight;

  constructor(private readonly ctx: RenderContext, onTap: () => void) {
    this.fill.roundRect(0, 0, this.size, this.size, this.size / 2).fill({ color: WHITE });
    this.ring.roundRect(0, 0, this.size, this.size, this.size / 2).stroke({ color: WHITE, width: 1.2 });
    this.icon = new Sprite({ texture: ctx.icons.get(PIPE_ICONS.gear), roundPixels: true });
    this.icon.anchor.set(0.5);
    this.icon.width = 12;
    this.icon.height = 12;
    this.icon.position.set(this.size / 2, this.size / 2);
    this.view.addChild(this.fill, this.ring, this.icon);
    this.view.eventMode = 'static';
    this.view.cursor = 'pointer';
    this.view.hitArea = new Rectangle(0, 0, this.size, this.size);
    this.view.on('pointerover', () => this.hover.to(1));
    this.view.on('pointerout', () => this.hover.to(0));
    this.view.on('pointertap', (event) => {
      event.stopPropagation();
      onTap();
    });
  }

  anchor(): AnchorRect {
    const origin = this.view.toGlobal({ x: 0, y: 0 });
    const zoom = this.ctx.zoom();
    return { x: origin.x, y: origin.y, width: this.size * zoom, height: this.size * zoom };
  }

  markDirty(): void {
    this.dirty = true;
  }

  tick(dt: number): void {
    if (!this.hover.step(dt, this.ctx.animate) && !this.dirty) return;
    this.dirty = false;
    const p = this.ctx.palette;
    const h = this.hover.value;
    this.fill.tint = mixColor(p.field, p.accent, h * 0.12);
    this.ring.tint = mixColor(p.border, p.accent, h);
    this.ring.alpha = 0.55 + h * 0.45;
    this.icon.tint = mixColor(p.textMuted, p.text, h);
  }
}

/** Draw a dashed rounded rectangle into a SmoothGraphics (white stroke). */
function dashedRoundRect(
  g: SmoothGraphics,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  dash = 5,
  gap = 4,
  width = 1.25,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  const segments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

  const pushLine = (x1: number, y1: number, x2: number, y2: number): void => {
    segments.push({ x1, y1, x2, y2 });
  };

  pushLine(x + radius, y, x + w - radius, y);
  pushLine(x + w, y + radius, x + w, y + h - radius);
  pushLine(x + w - radius, y + h, x + radius, y + h);
  pushLine(x, y + h - radius, x, y + radius);

  const corners: Array<{ cx: number; cy: number; a0: number; a1: number }> = [
    { cx: x + w - radius, cy: y + radius, a0: -Math.PI / 2, a1: 0 },
    { cx: x + w - radius, cy: y + h - radius, a0: 0, a1: Math.PI / 2 },
    { cx: x + radius, cy: y + h - radius, a0: Math.PI / 2, a1: Math.PI },
    { cx: x + radius, cy: y + radius, a0: Math.PI, a1: (Math.PI * 3) / 2 },
  ];

  for (const { x1, y1, x2, y2 } of segments) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 0.5) continue;
    const ux = dx / len;
    const uy = dy / len;
    let pos = 0;
    let draw = true;
    while (pos < len) {
      const step = Math.min(draw ? dash : gap, len - pos);
      if (draw) {
        g.moveTo(x1 + ux * pos, y1 + uy * pos).lineTo(x1 + ux * (pos + step), y1 + uy * (pos + step));
      }
      pos += step;
      draw = !draw;
    }
  }

  for (const { cx, cy, a0, a1 } of corners) {
    const arcLen = Math.abs(a1 - a0) * radius;
    let pos = 0;
    let draw = true;
    while (pos < arcLen) {
      const step = Math.min(draw ? dash : gap, arcLen - pos);
      if (draw) {
        const t0 = a0 + pos / radius;
        const t1 = a0 + (pos + step) / radius;
        const steps = Math.max(2, Math.ceil(step / 2));
        for (let i = 0; i <= steps; i++) {
          const t = t0 + ((t1 - t0) * i) / steps;
          const px = cx + Math.cos(t) * radius;
          const py = cy + Math.sin(t) * radius;
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
      }
      pos += step;
      draw = !draw;
    }
  }

  g.stroke({ color: WHITE, width, alpha: 0.42, cap: 'round', join: 'round' });
}

/**
 * A tile: rounded card with a kind selector, a source selector and the
 * fields of the chosen source. Its border is red until the tile is
 * fully configured and animates to green once it is.
 */
export class TileView {
  readonly view = new Container();

  /** Top-left corner and height, animated. */
  readonly x = new Spring(0, 11);
  readonly y = new Spring(0, 11);
  readonly height = new Spring(0, 15);
  readonly alpha = new Spring(0, 13);
  private readonly scale = new Spring(0.9, 13);
  private readonly hover = new Spring(0, 14);
  readonly border: ColorSpring;

  /** Height the tile is heading for; what layouts measure. */
  targetHeight = 0;
  placement: PipesLayoutPlacement | null = null;
  /** True once connections leave through the side the "+" sits on. */
  plusCrowded = false;
  removing = false;

  private readonly wraps = new SmoothGraphics();
  private readonly shadow = new SmoothGraphics();
  private readonly body = new SmoothGraphics();
  private readonly outline = new SmoothGraphics();
  private readonly glow = new SmoothGraphics();
  private readonly scopeIcons = new Container();
  private readonly networkLabel: Text;
  /** Height the shapes were last built for. */
  private builtHeight = -1;
  private readonly kindChip: ChipView;
  private readonly sourceChip: ChipView;
  private fieldChips: Array<{ field: PipeField; chip: ChipView }> = [];
  private readonly issue: Text;
  private readonly plus: PlusButton | null;
  private readonly remove: RemoveButton | null;
  private readonly scopeGear: ScopeGearButton | null;

  /** Visual-only tools / isolation wraps for `then` tiles. */
  private scope: ThenScopeSelection = emptyThenScope();
  private scopeIconSprites: Array<{
    option: ThenScopeOption;
    sprite: Sprite;
    strike: SmoothGraphics;
  }> = [];

  private state: TileState;
  private signature = '';
  private glowT = 1;
  private wasValid: boolean | null = null;
  private dirty = true;
  private mounted = false;

  constructor(private readonly ctx: RenderContext, state: TileState) {
    this.state = state;
    const id = state.tile.id;
    const { actions } = ctx;
    const editable = !ctx.readonly;

    this.border = new ColorSpring(state.validation.valid ? ctx.palette.success : ctx.palette.danger);

    this.kindChip = new ChipView(
      ctx,
      'pill',
      editable ? () => actions.openKindMenu(id, this.kindChip.anchor()) : null,
    );
    this.sourceChip = new ChipView(
      ctx,
      'field',
      editable ? () => actions.openSourceMenu(id, this.sourceChip.anchor()) : null,
    );
    this.issue = createLabel({
      text: '',
      style: { ...fontOptions('info', ctx.fontFamily), fill: WHITE },
      resolution: ctx.textResolution,
    });
    this.issue.tint = ctx.palette.danger;
    this.issue.visible = false;
    this.glow.visible = false;
    this.wraps.eventMode = 'none';
    this.scopeIcons.eventMode = 'none';
    this.networkLabel = createLabel({
      text: '',
      style: { ...fontOptions('caption', ctx.fontFamily), fill: WHITE, letterSpacing: 0.8 },
      resolution: ctx.textResolution,
    });
    this.networkLabel.anchor.set(1, 0);
    this.networkLabel.visible = false;
    this.scopeIcons.addChild(this.networkLabel);

    this.view.addChild(
      this.wraps,
      this.shadow,
      this.glow,
      this.body,
      this.outline,
      this.kindChip.view,
      this.sourceChip.view,
      this.issue,
      this.scopeIcons,
    );

    if (editable) {
      this.remove = new RemoveButton(ctx, () => actions.openTileMenu(id, this.remove!.anchor()));
      this.remove.view.position.set(W - METRICS.pad - 8, METRICS.pad + METRICS.kindHeight / 2);
      this.remove.view.alpha = 0;
      this.plus = new PlusButton(ctx, () => actions.addTile(id));
      this.scopeGear = new ScopeGearButton(ctx, () => actions.openThenScopeMenu(id, this.scopeGear!.anchor()));
      this.scopeGear.view.visible = false;
      this.view.addChild(this.remove.view, this.plus.view, this.scopeGear.view);
    } else {
      this.remove = null;
      this.plus = null;
      this.scopeGear = null;
    }

    this.view.eventMode = 'static';
    this.view.on('pointerenter', () => this.hover.to(1));
    this.view.on('pointerleave', () => this.hover.to(0));

    this.sync(state);
    this.height.snap(this.targetHeight);
    this.mounted = true;
  }

  /** Current visual tools / isolation selection (not persisted). */
  getThenScope(): ThenScopeSelection {
    return this.scope;
  }

  /** Replace the scope and redraw wraps / icons. */
  setThenScope(scope: ThenScopeSelection): void {
    this.scope = {
      tools: [...scope.tools],
      isolation: [...scope.isolation],
    };
    this.builtHeight = -1;
    this.refreshScopeVisuals();
  }

  get id(): string {
    return this.state.tile.id;
  }

  /** Apply a new model state. Cheap when nothing visible changed. */
  sync(state: TileState): void {
    this.state = state;
    const { ctx } = this;
    const { tile, kind, source, validation } = state;
    const fields = source?.fields ?? [];

    const signature = `${tile.kind}|${tile.source ?? ''}|${fields.map((f) => `${f.key}:${f.type}`).join(',')}`;
    if (signature !== this.signature) {
      this.signature = signature;
      for (const { chip } of this.fieldChips) chip.destroy();
      this.fieldChips = fields.map((field) => {
        const interactive = field.type !== 'info' && (!ctx.readonly || field.type === 'text');
        const chip: ChipView = new ChipView(
          ctx,
          field.type === 'text' ? 'text' : field.type === 'info' ? 'info' : 'field',
          interactive ? () => ctx.actions.openField(tile.id, field.key, chip.anchor()) : null,
        );
        if (this.mounted) chip.fadeIn();
        this.view.addChildAt(chip.view, this.view.getChildIndex(this.issue));
        return { field, chip };
      });
    }

    this.kindChip.set({ text: kind?.label ?? tile.kind }, INNER);
    this.sourceChip.set(
      source
        ? {
            text: source.label,
            icon: source.icon ?? null,
            iconColor: source.color ? cssColorToNumber(source.color) : null,
          }
        : { text: ctx.labels.chooseSource, placeholder: true },
      INNER,
    );
    for (const { field, chip } of this.fieldChips) chip.set(this.fieldContent(field), INNER);

    /** Rules that no field explains get spelled out; empty fields speak for themselves. */
    const rule = validation.issues.find((i) => i.code === 'rule' || i.code.startsWith('unknown'));
    if (rule) {
      this.issue.text = clampLines(rule.message, ctx.measure.info, INNER - 4, 2).text;
      this.issue.visible = true;
    } else {
      this.issue.visible = false;
    }

    const isThen = tile.kind === 'then' && this.ctx.scopeOptions.length > 0;
    if (this.scopeGear) this.scopeGear.view.visible = isThen;
    this.scope = isThen
      ? (normalizeThenScope(tile.scope) ?? emptyThenScope())
      : emptyThenScope();

    this.arrange();
    this.refreshScopeVisuals();

    this.border.to(validation.valid ? ctx.palette.success : ctx.palette.danger);
    if (this.wasValid === false && validation.valid) this.glowT = 0;
    this.wasValid = validation.valid;
    this.dirty = true;
  }

  private fieldContent(field: PipeField) {
    const { tile } = this.state;
    if (field.type === 'info') return { text: field.text };
    const raw = tile.config?.[field.key];
    const empty = raw === undefined || raw === null || raw === '';
    if (empty) return { text: field.placeholder, placeholder: true };
    if (field.type === 'select') {
      const option = resolveFieldOptions(field, this.ctx.optionSets).find((o) => o.value === raw);
      return { text: option?.label ?? tile.labels?.[field.key] ?? String(raw) };
    }
    if (field.type === 'text') return { text: String(raw), maxLines: field.maxPreviewLines ?? 4 };
    return { text: String(raw) };
  }

  /** Stack the rows and derive the tile's target height. */
  private arrange(): void {
    const { pad, gap } = METRICS;
    let y = pad;
    this.kindChip.view.position.set(pad, y);
    if (this.scopeGear?.view.visible) {
      this.scopeGear.view.position.set(pad + this.kindChip.width + 6, y);
    }
    y += this.kindChip.height + gap;
    this.sourceChip.view.position.set(pad, y);
    y += this.sourceChip.height;
    for (const { chip } of this.fieldChips) {
      y += gap;
      chip.view.position.set(pad, y);
      y += chip.height;
    }
    if (this.issue.visible) {
      y += gap - 1;
      this.issue.position.set(pad + 2, y);
      y += this.issue.text.split('\n').length * 15;
    }
    this.targetHeight = y + pad;
    this.height.to(this.targetHeight);
  }

  /**
   * Rebuild the transparent wrap spheres and the selected-option icons
   * along the right edge. Visual only — never touches the document.
   */
  private refreshScopeVisuals(): void {
    const selected = new Set([...this.scope.tools, ...this.scope.isolation]);
    const options = this.ctx.scopeOptions.filter((option) => selected.has(option.id));
    const byId = new Map(this.scopeIconSprites.map((s) => [s.option.id, s]));

    for (const entry of this.scopeIconSprites) {
      if (!selected.has(entry.option.id)) {
        entry.sprite.destroy();
        entry.strike.destroy();
      }
    }

    this.scopeIconSprites = options.map((option) => {
      const existing = byId.get(option.id);
      if (existing) return existing;
      const sprite = new Sprite({ texture: this.ctx.icons.get(option.icon), roundPixels: true });
      sprite.anchor.set(0.5);
      sprite.width = SCOPE_ICON;
      sprite.height = SCOPE_ICON;
      const strike = new SmoothGraphics();
      this.scopeIcons.addChild(sprite, strike);
      return { option, sprite, strike };
    });

    this.builtHeight = -1;
    this.dirty = true;
  }

  /** Called when the option sets changed: labels may resolve differently now. */
  refreshLabels(): void {
    this.sync(this.state);
  }

  applyPalette(): void {
    const p = this.ctx.palette;
    this.border.snap(this.state.validation.valid ? p.success : p.danger);
    this.issue.tint = p.danger;
    this.kindChip.markDirty();
    this.sourceChip.markDirty();
    for (const { chip } of this.fieldChips) chip.markDirty();
    this.plus?.markDirty();
    this.remove?.markDirty();
    this.scopeGear?.markDirty();
    this.dirty = true;
  }

  setResolution(resolution: number): void {
    this.issue.resolution = resolution;
    this.networkLabel.resolution = resolution;
    this.kindChip.setResolution(resolution);
    this.sourceChip.setResolution(resolution);
    for (const { chip } of this.fieldChips) chip.setResolution(resolution);
  }

  /** Fade and shrink away; the stage destroys the view once it is invisible. */
  leave(): void {
    this.removing = true;
    this.alpha.to(0);
    this.scale.to(0.9);
    this.view.eventMode = 'none';
  }

  /** Fade and grow in, or with `instant` simply be there. */
  enter(instant = false): void {
    if (instant) {
      this.alpha.snap(1);
      this.scale.snap(1);
    } else {
      this.alpha.to(1);
      this.scale.to(1);
    }
  }

  /** Port on the given side, in world coordinates (using animated geometry). */
  port(sideX: number, sideY: number): { x: number; y: number } {
    const h = this.height.value;
    return {
      x: this.x.value + W / 2 + (sideX * W) / 2,
      y: this.y.value + h / 2 + (sideY * h) / 2,
    };
  }

  get moving(): boolean {
    return !this.x.settled || !this.y.settled || !this.height.settled;
  }

  tick(dt: number): void {
    const { animate } = this.ctx;
    this.x.step(dt, animate);
    this.y.step(dt, animate);
    this.scale.step(dt, animate);
    this.alpha.step(dt, animate);
    const resized = this.height.step(dt, animate);
    const hovered = this.hover.step(dt, animate);
    const recoloured = this.border.step(dt, animate);
    const h = this.height.value;

    /** Scale around the centre, so entering and leaving tiles grow and shrink in place. */
    this.view.pivot.set(W / 2, h / 2);
    this.view.position.set(this.x.value + W / 2, this.y.value + h / 2);
    this.view.scale.set(this.scale.value);
    this.view.alpha = this.alpha.value;

    /** Geometry only follows the height; everything else is tint, alpha and transforms. */
    const rounded = Math.round(h * 2) / 2;
    if (rounded !== this.builtHeight) {
      this.builtHeight = rounded;
      this.build(rounded);
    }

    let glowing = false;
    if (this.glowT < 1) {
      this.glowT = animate ? Math.min(1, this.glowT + dt / 0.7) : 1;
      glowing = true;
    }

    if (resized || hovered || recoloured || glowing || this.dirty) {
      this.dirty = false;
      this.paint(rounded);
    }

    this.kindChip.tick(dt);
    this.sourceChip.tick(dt);
    for (const { chip } of this.fieldChips) chip.tick(dt);
    this.scopeGear?.tick(dt);

    if (this.remove) {
      if (hovered) this.remove.view.alpha = this.hover.value;
      this.remove.tick(dt);
    }
    if (this.plus) {
      const side = this.placement?.plusSide ?? 'right';
      const v = SIDE_VECTOR[side];
      /** Slide along the border, away from where connections leave. */
      const slide = this.plusCrowded ? 1 : 0;
      const along = v.x !== 0 ? Math.max(0, h / 2 - 22) * slide : Math.max(0, W / 2 - 26) * slide;
      this.plus.x.to(W / 2 + (v.x * W) / 2 + (v.x === 0 ? along : 0));
      this.plus.y.to(h / 2 + (v.y * h) / 2 + (v.y === 0 ? along : 0));
      this.plus.setColor(this.border.value);
      this.plus.tick(dt);
    }
  }

  /** Put the "+" where it belongs without animating (first paint). */
  settlePlus(): void {
    if (!this.plus) return;
    const side = this.placement?.plusSide ?? 'right';
    const v = SIDE_VECTOR[side];
    const h = this.targetHeight;
    const slide = this.plusCrowded ? 1 : 0;
    const along = v.x !== 0 ? Math.max(0, h / 2 - 22) * slide : Math.max(0, W / 2 - 26) * slide;
    this.plus.x.snap(W / 2 + (v.x * W) / 2 + (v.x === 0 ? along : 0));
    this.plus.y.snap(h / 2 + (v.y * h) / 2 + (v.y === 0 ? along : 0));
    this.plus.view.position.set(this.plus.x.value, this.plus.y.value);
  }

  /** Build the card's shapes for a height, in white. */
  private build(h: number): void {
    const r = METRICS.tileRadius;
    const o = this.scopeInsetsFor(h);
    /** Generous margin so the "+" bump and wrap spheres stay reachable. */
    this.view.hitArea = new Rectangle(
      -16 - o.left,
      -16 - o.top,
      W + 32 + o.left + o.right,
      h + 32 + o.top + o.bottom,
    );

    this.shadow.clear();
    for (let i = 3; i >= 1; i--) {
      const spread = i * 3 + 1;
      this.shadow
        .roundRect(-spread / 2, i * 2 - spread / 2 + 1, W + spread, h + spread, r + spread / 2)
        .fill({ color: WHITE, alpha: 0.034 });
    }
    this.body.clear().roundRect(0, 0, W, h, r).fill({ color: WHITE });
    this.outline.clear().roundRect(0, 0, W, h, r).stroke({ color: WHITE, width: 1.5 });
    this.glow.clear().roundRect(0, 0, W, h, r).stroke({ color: WHITE, width: 2 });
    this.glow.pivot.set(W / 2, h / 2);
    this.glow.position.set(W / 2, h / 2);
    this.buildWraps(h);
  }

  /**
   * Space the wraps take around the card. Layouts reserve it, so wrapped
   * tiles keep their distance from their neighbours.
   */
  get scopeInsets(): ScopeInsets {
    return this.scopeInsetsFor(this.targetHeight);
  }

  private scopeInsetsFor(h: number): ScopeInsets {
    const layers = this.scopeLayers(h);
    return layers.length ? layers[layers.length - 1].insets : NO_INSETS;
  }

  /**
   * Nested wraps, inner first: isolation, then tools, then any option
   * marked `captioned` as the outer shell. Each layer keeps an icon
   * column on the right; a captioned layer also keeps a band on top.
   */
  private scopeLayers(h: number): ScopeLayer[] {
    const { tools, isolation } = this.scope;
    const captioned = new Set(
      this.ctx.scopeOptions.filter((option) => option.captioned).map((option) => option.id),
    );
    const groups: Array<{ ids: readonly string[]; fill: number; captioned: boolean }> = [];
    const innerIsolation = isolation.filter((id) => !captioned.has(id));
    const outer = isolation.filter((id) => captioned.has(id));
    if (innerIsolation.length) groups.push({ ids: innerIsolation, fill: 0.06, captioned: false });
    if (tools.length) groups.push({ ids: tools, fill: 0.045, captioned: false });
    if (outer.length) groups.push({ ids: outer, fill: 0.035, captioned: true });

    const maxRows = Math.max(1, Math.floor((h - 8 + SCOPE_ICON_GAP) / (SCOPE_ICON + SCOPE_ICON_GAP)));
    const layers: ScopeLayer[] = [];
    let inner = NO_INSETS;
    for (const group of groups) {
      const rows = Math.min(group.ids.length, maxRows);
      const cols = Math.ceil(group.ids.length / rows);
      const band = cols * SCOPE_ICON + (cols - 1) * SCOPE_ICON_GAP + SCOPE_BAND_PAD * 2;
      const insets: ScopeInsets = {
        left: inner.left + SCOPE_MARGIN,
        top: inner.top + (group.captioned ? SCOPE_CAPTION_BAND : SCOPE_MARGIN),
        right: inner.right + band,
        bottom: inner.bottom + SCOPE_MARGIN,
      };
      layers.push({ ids: group.ids, insets, iconX: W + inner.right + SCOPE_BAND_PAD, rows, fill: group.fill });
      inner = insets;
    }
    return layers;
  }

  private buildWraps(h: number): void {
    this.wraps.clear();
    const r = METRICS.tileRadius;
    const layers = this.scopeLayers(h);
    /** Outermost first, so the inner, denser fills sit on top. */
    for (const { insets: o, fill } of [...layers].reverse()) {
      const x = -o.left;
      const y = -o.top;
      const w = W + o.left + o.right;
      const hh = h + o.top + o.bottom;
      const rr = r + o.left * 0.6;
      this.wraps.roundRect(x, y, w, hh, rr).fill({ color: WHITE, alpha: fill });
      dashedRoundRect(this.wraps, x, y, w, hh, rr, 5, 4, 1.2);
    }
    this.wraps.visible = layers.length > 0;
  }

  private paint(h: number): void {
    const p = this.ctx.palette;
    const lift = this.hover.value;
    const border = this.border.value;

    /** Hovered tiles lift: the shadow drops a little and darkens. */
    this.shadow.tint = p.shadow;
    this.shadow.y = lift * 2.5;
    this.shadow.alpha = 0.72 + lift * 0.28;
    this.body.tint = p.surface;
    this.outline.tint = border;

    this.glow.visible = this.glowT < 1;
    if (this.glow.visible) {
      const grow = easeOutCubic(this.glowT) * 10;
      this.glow.scale.set((W + grow * 2) / W, (h + grow * 2) / Math.max(1, h));
      this.glow.tint = border;
      this.glow.alpha = (1 - this.glowT) * 0.6;
    }

    /** Soft grey wrap shells; fill/stroke alphas live in the geometry. */
    this.wraps.tint = mixColor(p.border, p.textMuted, 0.35);

    const caption = this.ctx.scopeOptions.find(
      (option) => option.captioned && this.scope.isolation.includes(option.id),
    );
    const strikeTools = caption != null;
    this.networkLabel.text = caption ? caption.label.toUpperCase() : '';
    this.networkLabel.visible = strikeTools;
    if (strikeTools) {
      const o = this.scopeInsetsFor(h);
      /** Clear of the rounded corner, vertically centred in the caption band. */
      const rr = METRICS.tileRadius + o.left * 0.6;
      this.networkLabel.position.set(W + o.right - (rr * 0.5 + 8), -o.top + (SCOPE_CAPTION_BAND - 10) / 2);
      this.networkLabel.tint = p.textMuted;
      this.networkLabel.alpha = 0.85;
    }
    const sprites = new Map(this.scopeIconSprites.map((s) => [s.option.id as string, s]));
    const step = SCOPE_ICON + SCOPE_ICON_GAP;

    for (const layer of this.scopeLayers(h)) {
      const top = (h - (layer.rows * step - SCOPE_ICON_GAP)) / 2;
      layer.ids.forEach((id, i) => {
        const entry = sprites.get(id);
        if (!entry) return;
        const { option, sprite, strike } = entry;
        const cx = layer.iconX + Math.floor(i / layer.rows) * step + SCOPE_ICON / 2;
        const cy = top + (i % layer.rows) * step + SCOPE_ICON / 2;
        const struck = option.group === 'tools' && strikeTools;
        sprite.position.set(cx, cy);
        sprite.tint = p.textMuted;
        sprite.alpha = struck ? 0.45 : 0.85;
        strike.clear();
        if (struck) {
          const arm = SCOPE_ICON / 2 + 1;
          strike
            .moveTo(cx - arm, cy + arm)
            .lineTo(cx + arm, cy - arm)
            .stroke({ color: WHITE, width: 1.5, cap: 'round' });
          strike.tint = p.danger;
          strike.alpha = 0.8;
        }
      });
    }
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}
