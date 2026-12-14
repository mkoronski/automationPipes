import { PIPES_LAYOUTS } from './layout/registry';
import type { ThenScopeOption } from './model/then-scope';
import type { PipesLayout, PipesLayoutSpacing } from './layout/types';
import { createDefaultPipesCatalog, type PipesCatalog } from './model/catalog';
import { defaultPipeIdFactory, type PipeIdFactory } from './model/mutations';
import {
  DARK_PIPES_PALETTE,
  LIGHT_PIPES_PALETTE,
  type PipesPalette,
} from './theme/palette';

/** Every piece of text the renderer shows on its own. */
export interface PipesLabels {
  chooseSource: string;
  untitledPipeline: string;
  renamePipeline: string;
  enablePipeline: string;
  deletePipeline: string;
  removeStep: string;
  removeStepAndFollowing: string;
  flowMenuTitle: string;
  search: string;
  noOptions: string;
  noMatches: string;
  clear: string;
  cancel: string;
  save: string;
  close: string;
  hours: string;
  minutes: string;
}

export const DEFAULT_PIPES_LABELS: PipesLabels = {
  chooseSource: 'Choose source…',
  untitledPipeline: 'Untitled automation',
  renamePipeline: 'Rename',
  enablePipeline: 'Enabled',
  deletePipeline: 'Delete automation',
  removeStep: 'Remove step',
  removeStepAndFollowing: 'Remove step and everything after it',
  flowMenuTitle: 'Flow control',
  search: 'Search…',
  noOptions: 'Nothing to choose from',
  noMatches: 'No matches',
  clear: 'Clear',
  cancel: 'Cancel',
  save: 'Save',
  close: 'Close',
  hours: 'Hours',
  minutes: 'Minutes',
};

export interface PipesInteraction {
  /** Drag the background / scroll to move around. */
  pan: boolean;
  /** Ctrl/⌘ + wheel (or trackpad pinch) to zoom. */
  zoom: boolean;
  minZoom: number;
  maxZoom: number;
}

/**
 * Screen pixels on each edge of the canvas that the host covers with its
 * own UI (floating toolbars and the like). Fitting and revealing keep
 * the pipelines clear of them; the canvas itself still fills the host.
 */
export interface PipesViewInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * - `auto`: animate unless the user asked the OS for reduced motion.
 * - `on` / `off`: force either way.
 */
export type PipesMotion = 'auto' | 'on' | 'off';

export interface AutomationPipesConfig {
  /** What tiles can be. Defaults to `createDefaultPipesCatalog()`. */
  catalog: PipesCatalog;
  /** Colours per theme. */
  palettes: { light: PipesPalette; dark: PipesPalette };
  /** Layouts selectable through `mountPipes` / `setLayout`. */
  layouts: readonly PipesLayout[];
  spacing: PipesLayoutSpacing;
  labels: PipesLabels;
  interaction: PipesInteraction;
  viewInsets: PipesViewInsets;
  motion: PipesMotion;
  /** Subtle dot grid behind the pipelines. */
  background: 'dots' | 'none';
  /** Per-pipeline header with name, on/off switch and delete. */
  pipelineHeader: boolean;
  /** Font of everything drawn on the canvas. Defaults to the host element's font. */
  fontFamily: string | null;
  /** Generates ids for tiles and connections created by the renderer. */
  idFactory: PipeIdFactory;
  /**
   * Wraps offered on a `then` tile. Empty draws no gear and no shells.
   * Replaced as a whole, like `catalog`.
   */
  scopeOptions: readonly ThenScopeOption[];
}

/**
 * Partial configuration. Nested objects are merged key by key, so a
 * host can override a single colour or label; `catalog` and `layouts`
 * are replaced as a whole.
 */
export interface AutomationPipesConfigInput {
  catalog?: PipesCatalog;
  palettes?: { light?: Partial<PipesPalette>; dark?: Partial<PipesPalette> };
  layouts?: readonly PipesLayout[];
  spacing?: Partial<PipesLayoutSpacing>;
  labels?: Partial<PipesLabels>;
  interaction?: Partial<PipesInteraction>;
  viewInsets?: Partial<PipesViewInsets>;
  motion?: PipesMotion;
  background?: 'dots' | 'none';
  pipelineHeader?: boolean;
  fontFamily?: string | null;
  idFactory?: PipeIdFactory;
  scopeOptions?: readonly ThenScopeOption[];
}

export function createDefaultPipesConfig(): AutomationPipesConfig {
  return {
    catalog: createDefaultPipesCatalog(),
    palettes: { light: { ...LIGHT_PIPES_PALETTE }, dark: { ...DARK_PIPES_PALETTE } },
    layouts: PIPES_LAYOUTS,
    spacing: { flow: 76, sibling: 28, pipeline: 44 },
    labels: { ...DEFAULT_PIPES_LABELS },
    interaction: { pan: true, zoom: true, minZoom: 0.35, maxZoom: 1.75 },
    viewInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    motion: 'auto',
    background: 'dots',
    pipelineHeader: true,
    fontFamily: null,
    idFactory: defaultPipeIdFactory,
    scopeOptions: [],
  };
}

/** Layer partial configurations on top of the defaults; later ones win. */
export function resolvePipesConfig(
  ...layers: Array<AutomationPipesConfigInput | null | undefined>
): AutomationPipesConfig {
  const config = createDefaultPipesConfig();
  for (const layer of layers) {
    if (!layer) continue;
    if (layer.catalog) config.catalog = layer.catalog;
    if (layer.layouts?.length) config.layouts = layer.layouts;
    if (layer.palettes?.light) config.palettes.light = { ...config.palettes.light, ...layer.palettes.light };
    if (layer.palettes?.dark) config.palettes.dark = { ...config.palettes.dark, ...layer.palettes.dark };
    if (layer.spacing) config.spacing = { ...config.spacing, ...layer.spacing };
    if (layer.labels) config.labels = { ...config.labels, ...layer.labels };
    if (layer.interaction) config.interaction = { ...config.interaction, ...layer.interaction };
    if (layer.viewInsets) config.viewInsets = { ...config.viewInsets, ...layer.viewInsets };
    if (layer.motion) config.motion = layer.motion;
    if (layer.background) config.background = layer.background;
    if (layer.pipelineHeader !== undefined) config.pipelineHeader = layer.pipelineHeader;
    if (layer.fontFamily !== undefined) config.fontFamily = layer.fontFamily;
    if (layer.idFactory) config.idFactory = layer.idFactory;
    if (layer.scopeOptions) config.scopeOptions = layer.scopeOptions;
  }
  return config;
}

