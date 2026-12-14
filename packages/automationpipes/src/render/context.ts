import { Text, TextStyle, type TextOptions, type TextStyleOptions } from 'pixi.js';

import type { PipesLabels } from '../config';
import type { ThenScopeOption } from '../model/then-scope';
import type { PipesCatalog, PipeOptionSets } from '../model/catalog';
import type { PipesPalette } from '../theme/palette';
import { cssColorToNumber, mixColor } from './anim';
import type { IconTextures } from './icon-textures';

/** Sizes of everything drawn on the canvas, in world pixels. */
export const METRICS = {
  tileWidth: 212,
  tileRadius: 16,
  pad: 12,
  gap: 8,
  kindHeight: 24,
  fieldHeight: 34,
  fieldRadius: 9,
  lineHeight: 17,
  plusRadius: 11,
  flowRadius: 13,
  headerHeight: 24,
  /** Header height plus the gap between header and tile. */
  headroom: 34,
} as const;

/** A palette resolved to `0xRRGGBB` numbers. */
export type NumericPalette = Record<keyof PipesPalette, number>;

const PALETTE_KEYS: Array<keyof PipesPalette> = [
  'surface',
  'field',
  'border',
  'text',
  'textMuted',
  'textFaint',
  'success',
  'danger',
  'accent',
  'onColor',
  'shadow',
  'grid',
];

export function toNumericPalette(palette: PipesPalette): NumericPalette {
  const out = {} as NumericPalette;
  for (const key of PALETTE_KEYS) out[key] = cssColorToNumber(palette[key]);
  return out;
}

export function mixPalette(a: NumericPalette, b: NumericPalette, t: number): NumericPalette {
  const out = {} as NumericPalette;
  for (const key of PALETTE_KEYS) out[key] = mixColor(a[key], b[key], t);
  return out;
}

export function samePalette(a: NumericPalette, b: NumericPalette): boolean {
  return PALETTE_KEYS.every((key) => a[key] === b[key]);
}

/** A rectangle in CSS pixels, relative to the renderer's host element. */
export interface AnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Produces the anchor lazily, at the moment an overlay needs it. */
export type AnchorSource = () => AnchorRect;

/** What the canvas asks its host component to do. */
export interface StageActions {
  addTile(tileId: string): void;
  openKindMenu(tileId: string, anchor: AnchorRect): void;
  openSourceMenu(tileId: string, anchor: AnchorRect): void;
  openField(tileId: string, fieldKey: string, anchor: AnchorRect): void;
  openTileMenu(tileId: string, anchor: AnchorRect): void;
  /** Tools / isolation wraps on a `then` tile (visual only). */
  openThenScopeMenu(tileId: string, anchor: AnchorRect): void;
  /** Pointer entered (`anchor` set) or left (`null`) a flow node. */
  hoverFlowNode(connectionId: string, anchor: AnchorRect | null): void;
  openFlowMenu(connectionId: string, anchor: AnchorRect): void;
  togglePipeline(pipelineId: string): void;
  renamePipeline(pipelineId: string, anchor: AnchorRect, scale: number): void;
  openPipelineMenu(pipelineId: string, anchor: AnchorRect): void;
  /** The camera moved; anchored overlays are now stale. */
  viewMoved(): void;
}

export type FontRole = 'field' | 'prompt' | 'kind' | 'header' | 'info' | 'caption';

const FONT_SPECS: Record<FontRole, TextStyleOptions> = {
  /** Source / decision selectors. */
  field: { fontSize: 12.5, fontWeight: '500', lineHeight: METRICS.lineHeight },
  /** Multi-line text bodies — lighter than the selector above them. */
  prompt: { fontSize: 12.5, fontWeight: '300', lineHeight: METRICS.lineHeight },
  kind: { fontSize: 10, fontWeight: '600', letterSpacing: 0.8 },
  header: { fontSize: 13, fontWeight: '500' },
  info: { fontSize: 11.5, fontWeight: '400', lineHeight: 15 },
  caption: { fontSize: 10, fontWeight: '500', letterSpacing: 0.2 },
};

export function fontOptions(role: FontRole, fontFamily: string): TextStyleOptions {
  return { ...FONT_SPECS[role], fontFamily };
}

/**
 * Canvas-rasterised label snapped to device pixels. Shapes use SmoothGraphics
 * (no global roundPixels); text still needs the snap or it looks soft/harsh
 * on half-pixels.
 */
export function createLabel(options: TextOptions): Text {
  return new Text({ ...options, roundPixels: true });
}

/** Shared state every view draws from. Mutated in place by the stage. */
export interface RenderContext {
  palette: NumericPalette;
  catalog: PipesCatalog;
  optionSets: PipeOptionSets;
  labels: PipesLabels;
  fontFamily: string;
  /** Styles used only for measuring text. */
  measure: Record<FontRole, TextStyle>;
  icons: IconTextures;
  actions: StageActions;
  readonly: boolean;
  showHeaders: boolean;
  /** Wraps a host can hang on a `then` tile. Empty hides that control. */
  scopeOptions: readonly ThenScopeOption[];
  /** False when animations are disabled; springs then land instantly. */
  animate: boolean;
  /** Resolution new text is rasterised at; follows the zoom level. */
  textResolution: number;
  /** Camera zoom, for overlays that must match the canvas scale. */
  zoom(): number;
}

export function buildMeasureStyles(fontFamily: string): Record<FontRole, TextStyle> {
  return {
    field: new TextStyle(fontOptions('field', fontFamily)),
    prompt: new TextStyle(fontOptions('prompt', fontFamily)),
    kind: new TextStyle(fontOptions('kind', fontFamily)),
    header: new TextStyle(fontOptions('header', fontFamily)),
    info: new TextStyle(fontOptions('info', fontFamily)),
    caption: new TextStyle(fontOptions('caption', fontFamily)),
  };
}
