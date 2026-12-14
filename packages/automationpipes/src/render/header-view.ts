import { Container, Rectangle, SmoothGraphics, Sprite, type Text } from 'pixi.js';

import { PIPE_ICONS } from '../model/icons';
import { mixColor, Spring } from './anim';
import { METRICS, createLabel, fontOptions, type AnchorRect, type RenderContext } from './context';
import { truncate } from './text-fit';
import type { TileView } from './tile-view';

export interface HeaderState {
  name: string;
  enabled: boolean;
}

const W = METRICS.tileWidth;
const H = METRICS.headerHeight;
const SWITCH_W = 26;
const SWITCH_H = 15;
const NAME_X = SWITCH_W + 10;
const TRASH = 22;
const KNOB_R = SWITCH_H / 2 - 2.2;

/**
 * The strip above a pipeline's first tile: on/off switch, name (click
 * to rename) and a delete button.
 */
export class HeaderView {
  readonly view = new Container();

  private readonly toggle = new Container();
  private readonly track = new SmoothGraphics();
  private readonly knob = new SmoothGraphics();
  private readonly nameHit = new Container();
  private readonly name: Text;
  private readonly trash = new Container();
  private readonly trashG = new SmoothGraphics();
  private readonly trashIcon: Sprite;

  private readonly on: Spring;
  private readonly toggleHover = new Spring(0, 16);
  private readonly nameHover = new Spring(0, 16);
  private readonly trashHover = new Spring(0, 16);
  private state: HeaderState;
  private dirty = true;

  constructor(private readonly ctx: RenderContext, readonly pipelineId: string, state: HeaderState) {
    this.state = state;
    this.on = new Spring(state.enabled ? 1 : 0, 16);
    const editable = !ctx.readonly;
    const { actions } = ctx;

    this.name = createLabel({
      text: '',
      style: { ...fontOptions('header', ctx.fontFamily), fill: 0xffffff },
      resolution: ctx.textResolution,
    });
    this.name.position.set(NAME_X, Math.round((H - 16) / 2));

    /** White shapes coloured through `tint`: animating them never rebuilds geometry. */
    this.track.roundRect(0, 0, SWITCH_W, SWITCH_H, SWITCH_H / 2).fill({ color: 0xffffff });
    this.knob.circle(0, 0, KNOB_R).fill({ color: 0xffffff });
    this.knob.y = SWITCH_H / 2;
    this.trashG.roundRect(-TRASH / 2, -TRASH / 2, TRASH, TRASH, 7).fill({ color: 0xffffff });

    this.trashIcon = new Sprite({ texture: ctx.icons.get(PIPE_ICONS.trash), roundPixels: true });
    this.trashIcon.anchor.set(0.5);
    this.trashIcon.width = 13;
    this.trashIcon.height = 13;
    this.trash.position.set(W - TRASH / 2, H / 2);
    this.trash.addChild(this.trashG, this.trashIcon);
    this.trash.visible = editable;

    this.toggle.position.set(0, (H - SWITCH_H) / 2);
    this.toggle.addChild(this.track, this.knob);
    this.view.addChild(this.toggle, this.name, this.nameHit, this.trash);

    if (editable) {
      this.toggle.eventMode = 'static';
      this.toggle.cursor = 'pointer';
      this.toggle.hitArea = new Rectangle(-4, -5, SWITCH_W + 8, SWITCH_H + 10);
      this.toggle.on('pointerover', () => this.toggleHover.to(1));
      this.toggle.on('pointerout', () => this.toggleHover.to(0));
      this.toggle.on('pointertap', (event) => {
        event.stopPropagation();
        actions.togglePipeline(pipelineId);
      });

      this.nameHit.eventMode = 'static';
      this.nameHit.cursor = 'text';
      this.nameHit.hitArea = new Rectangle(NAME_X - 4, 0, W - NAME_X - TRASH - 2, H);
      this.nameHit.on('pointerover', () => this.nameHover.to(1));
      this.nameHit.on('pointerout', () => this.nameHover.to(0));
      this.nameHit.on('pointertap', (event) => {
        event.stopPropagation();
        actions.renamePipeline(pipelineId, this.nameAnchor(), ctx.zoom());
      });

      this.trash.eventMode = 'static';
      this.trash.cursor = 'pointer';
      this.trash.hitArea = new Rectangle(-TRASH / 2, -TRASH / 2, TRASH, TRASH);
      this.trash.on('pointerover', () => this.trashHover.to(1));
      this.trash.on('pointerout', () => this.trashHover.to(0));
      this.trash.on('pointertap', (event) => {
        event.stopPropagation();
        actions.openPipelineMenu(pipelineId, this.trashAnchor());
      });
    }

    this.sync(state);
  }

  sync(state: HeaderState): void {
    this.state = state;
    this.on.to(state.enabled ? 1 : 0);
    const text = state.name.trim() || this.ctx.labels.untitledPipeline;
    this.name.text = truncate(text, this.ctx.measure.header, W - NAME_X - TRASH - 8);
    this.dirty = true;
  }

  private rect(x: number, y: number, width: number, height: number): AnchorRect {
    const origin = this.view.toGlobal({ x, y });
    const zoom = this.ctx.zoom();
    return { x: origin.x, y: origin.y, width: width * zoom, height: height * zoom };
  }

  private nameAnchor(): AnchorRect {
    return this.rect(NAME_X - 6, 0, W - NAME_X - TRASH + 2, H);
  }

  private trashAnchor(): AnchorRect {
    return this.rect(W - TRASH, 0, TRASH, H);
  }

  setResolution(resolution: number): void {
    this.name.resolution = resolution;
  }

  /** Hide the canvas name while the rename input sits on top of it. */
  setRenaming(renaming: boolean): void {
    this.name.visible = !renaming;
  }

  markDirty(): void {
    this.dirty = true;
  }

  tick(dt: number, root: TileView): void {
    const { animate, palette: p } = this.ctx;
    const insets = root.scopeInsets;
    this.view.position.set(root.x.value - insets.left, root.y.value - insets.top - METRICS.headroom);
    this.view.alpha = root.alpha.value;

    const changed = [
      this.on.step(dt, animate),
      this.toggleHover.step(dt, animate),
      this.nameHover.step(dt, animate),
      this.trashHover.step(dt, animate),
    ].some(Boolean);
    if (!changed && !this.dirty) return;
    this.dirty = false;

    const on = this.on.value;
    this.track.tint = mixColor(mixColor(p.border, p.textFaint, 0.35 + this.toggleHover.value * 0.25), p.success, on);
    this.knob.x = SWITCH_H / 2 + on * (SWITCH_W - SWITCH_H);
    this.knob.scale.set((KNOB_R + this.toggleHover.value * 0.4) / KNOB_R);

    const named = this.state.name.trim().length > 0;
    this.name.tint = mixColor(named ? p.text : p.textFaint, p.accent, this.nameHover.value);

    const th = this.trashHover.value;
    this.trashG.tint = p.danger;
    this.trashG.alpha = th * 0.14;
    this.trashIcon.tint = mixColor(p.textFaint, p.danger, th);
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}
