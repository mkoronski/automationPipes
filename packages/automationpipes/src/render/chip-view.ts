import { Container, Rectangle, SmoothGraphics, Sprite, type Text } from 'pixi.js';

import { isDarkColor, mixColor, Spring } from './anim';
import { METRICS, createLabel, fontOptions, type AnchorRect, type RenderContext } from './context';
import { clampLines, textWidth, truncate } from './text-fit';

export type ChipVariant =
  /** Compact pill holding the tile kind ("WHEN"). */
  | 'pill'
  /** One-line dropdown-like field. */
  | 'field'
  /** Long text preview that grows with its content. */
  | 'text'
  /** Static explanatory text, not interactive. */
  | 'info';

export interface ChipContent {
  text: string;
  /** Render as a placeholder. */
  placeholder?: boolean;
  /** Leading icon body. */
  icon?: string | null;
  /** Icon accent; when set the icon sits on a tinted badge. */
  iconColor?: number | null;
  /** For `text` chips: most lines shown before an ellipsis. */
  maxLines?: number;
}

const BADGE = 22;
const ICON = 14;
const WHITE = 0xffffff;

/**
 * One control inside a tile. Chips look like form fields but hold no
 * editing logic: a tap reports back to the host, which opens the real
 * editor as an overlay.
 *
 * Shapes and text are white and coloured through `tint`, so hovering
 * or a theme change only touches tints and alphas: no geometry is
 * rebuilt and no text is rasterised again.
 */
export class ChipView {
  readonly view = new Container();
  width = 0;
  height = 0;

  private readonly bg = new SmoothGraphics();
  private readonly outline = new SmoothGraphics();
  private readonly badge = new SmoothGraphics();
  private readonly trailing = new SmoothGraphics();
  private readonly label: Text;
  private icon: Sprite | null = null;

  private readonly hover = new Spring(0, 18);
  private readonly appear = new Spring(1, 12);
  private content: ChipContent = { text: '' };
  private shape = '';
  /** Tints and alphas are stale. */
  private dirty = true;

  constructor(
    private readonly ctx: RenderContext,
    private readonly variant: ChipVariant,
    private readonly onTap: (() => void) | null,
  ) {
    const role =
      variant === 'pill' ? 'kind' : variant === 'info' ? 'info' : variant === 'text' ? 'prompt' : 'field';
    this.label = createLabel({
      text: '',
      style: { ...fontOptions(role, ctx.fontFamily), fill: WHITE },
      resolution: ctx.textResolution,
    });
    this.outline.visible = false;
    this.view.addChild(this.bg, this.outline, this.badge, this.label, this.trailing);

    if (onTap) {
      this.view.eventMode = 'static';
      this.view.cursor = 'pointer';
      this.view.on('pointerover', () => this.hover.to(1));
      this.view.on('pointerout', () => this.hover.to(0));
      this.view.on('pointertap', (event) => {
        event.stopPropagation();
        onTap();
      });
    }
  }

  /** Start invisible and fade in; used for chips added to a tile already on screen. */
  fadeIn(): void {
    this.appear.snap(0);
    this.appear.to(1);
    this.view.alpha = 0;
  }

  /** Update what the chip shows and recompute its size for the given width. */
  set(content: ChipContent, width: number): void {
    this.content = content;
    const { ctx, variant } = this;
    const m = ctx.measure;

    if (variant === 'pill') {
      const text = content.text.toUpperCase();
      this.label.text = text;
      this.width = Math.ceil(textWidth(text, m.kind)) + 34;
      this.height = METRICS.kindHeight;
      this.label.position.set(11, Math.round((this.height - 12) / 2));
    } else if (variant === 'field') {
      this.width = width;
      this.height = METRICS.fieldHeight;
      const left = content.icon ? 6 + BADGE + 8 : 12;
      this.label.text = truncate(content.text, m.field, width - left - 26);
      this.label.position.set(left, Math.round((this.height - METRICS.lineHeight) / 2));
    } else if (variant === 'text') {
      this.width = width;
      if (content.placeholder) {
        this.label.text = truncate(content.text, m.prompt, width - 24);
        this.height = METRICS.fieldHeight;
        this.label.position.set(12, Math.round((this.height - METRICS.lineHeight) / 2));
      } else {
        const clamped = clampLines(content.text, m.prompt, width - 24, content.maxLines ?? 4);
        this.label.text = clamped.text;
        /** Filled multi-line text is always visibly larger than the empty field. */
        this.height = Math.max(2, clamped.lines) * METRICS.lineHeight + 18;
        this.label.position.set(12, 9);
      }
    } else {
      this.width = width;
      const clamped = clampLines(content.text, m.info, width - 4, 3);
      this.label.text = clamped.text;
      this.height = clamped.lines * 15 + 2;
      this.label.position.set(2, 0);
    }

    this.syncIcon();
    this.build();
    this.dirty = true;
  }

  private syncIcon(): void {
    const body = this.variant === 'field' ? this.content.icon : null;
    if (!body) {
      if (this.icon) this.icon.visible = false;
      return;
    }
    if (!this.icon) {
      this.icon = new Sprite({ roundPixels: true });
      this.icon.anchor.set(0.5);
      this.view.addChild(this.icon);
    }
    this.icon.texture = this.ctx.icons.get(body);
    this.icon.visible = true;
    this.icon.width = ICON;
    this.icon.height = ICON;
    this.icon.position.set(6 + BADGE / 2, this.height / 2);
  }

  /** Rebuild the shapes, only when the chip's outline actually changed. */
  private build(): void {
    const { variant, width, height, content } = this;
    const badge = variant === 'field' && !!content.icon && content.iconColor != null;
    const shape = `${variant}|${width}|${height}|${badge}`;
    if (shape === this.shape) return;
    this.shape = shape;

    if (this.onTap) this.view.hitArea = new Rectangle(0, 0, width, height);
    this.bg.clear();
    this.outline.clear();
    this.badge.clear();
    this.trailing.clear();
    if (variant === 'info') return;

    const radius = variant === 'pill' ? height / 2 : METRICS.fieldRadius;
    this.bg.roundRect(0, 0, width, height, radius).fill({ color: WHITE });
    this.outline.roundRect(0, 0, width, height, radius).stroke({ color: WHITE, width: 1, alignment: 1 });
    if (badge) this.badge.roundRect(6, (height - BADGE) / 2, BADGE, BADGE, 6).fill({ color: WHITE });

    if (variant === 'pill' || variant === 'field') {
      /** Chevron, drawn around its own centre so hovering can nudge it. */
      this.trailing
        .moveTo(-3.5, -1.8)
        .lineTo(0, 1.8)
        .lineTo(3.5, -1.8)
        .stroke({ color: WHITE, width: 1.5, cap: 'round', join: 'round' });
      this.trailing.position.set(width - (variant === 'pill' ? 13 : 15), height / 2);
    } else {
      /** Two corner marks hinting that the field expands into a dialog. */
      const s = 4;
      this.trailing
        .moveTo(-s, 0)
        .lineTo(0, 0)
        .lineTo(0, s)
        .moveTo(-1, 1)
        .lineTo(-s - 1, s + 1)
        .stroke({ color: WHITE, width: 1.4, cap: 'round', join: 'round' });
      this.trailing.position.set(width - 9, 9);
    }
  }

  /** Where the chip currently is, in host CSS pixels. */
  anchor(): AnchorRect {
    const origin = this.view.toGlobal({ x: 0, y: 0 });
    const zoom = this.ctx.zoom();
    return { x: origin.x, y: origin.y, width: this.width * zoom, height: this.height * zoom };
  }

  setResolution(resolution: number): void {
    this.label.resolution = resolution;
  }

  markDirty(): void {
    this.dirty = true;
  }

  tick(dt: number): void {
    const { animate } = this.ctx;
    if (this.hover.step(dt, animate)) this.dirty = true;
    if (this.appear.step(dt, animate)) this.view.alpha = this.appear.value;
    if (this.dirty) {
      this.dirty = false;
      this.paint();
    }
  }

  private paint(): void {
    const p = this.ctx.palette;
    const h = this.hover.value;
    const { variant, height, content } = this;

    if (variant === 'info') {
      this.label.tint = p.textMuted;
      return;
    }

    this.bg.tint = mixColor(p.field, p.accent, h * 0.1);
    this.outline.visible = h > 0.01;
    this.outline.tint = p.accent;
    this.outline.alpha = h * 0.55;

    this.label.tint =
      variant === 'pill' ? mixColor(p.textMuted, p.text, h) : content.placeholder ? p.textFaint : p.text;

    if (variant === 'field' && content.icon) {
      const accent = content.iconColor ?? null;
      /** Brand colours are picked for light backgrounds; lift them on dark ones. */
      const dark = isDarkColor(p.surface);
      if (accent !== null) {
        this.badge.tint = accent;
        this.badge.alpha = dark ? 0.26 : 0.16;
      }
      if (this.icon) {
        this.icon.tint = accent === null ? p.textMuted : dark ? mixColor(accent, WHITE, 0.4) : accent;
      }
    }

    if (variant === 'pill' || variant === 'field') {
      /** The chevron dips slightly on hover. */
      this.trailing.y = height / 2 + h * 1.2;
      this.trailing.tint = mixColor(p.textFaint, p.textMuted, h);
    } else {
      this.trailing.scale.set(1 + h * 0.25);
      this.trailing.tint = mixColor(p.textFaint, p.accent, h);
    }
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}
