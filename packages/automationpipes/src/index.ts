/**
 * Automation Pipes — a framework-agnostic PixiJS editor for automation pipelines.
 * Copyright (C) 2026 mkoronski
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, version 3.
 */

export {
  mountPipes,
  type PipesChange,
  type PipesChangeEvent,
  type PipesHandle,
  type PipesMountOptions,
} from './shell/mount';
export { parsePipeTime, type PipesMenuItem } from './shell/chrome';

export {
  createDefaultPipesConfig,
  DEFAULT_PIPES_LABELS,
  resolvePipesConfig,
  type AutomationPipesConfig,
  type AutomationPipesConfigInput,
  type PipesInteraction,
  type PipesLabels,
  type PipesMotion,
  type PipesViewInsets,
} from './config';
export {
  DARK_PIPES_PALETTE,
  LIGHT_PIPES_PALETTE,
  type PipesPalette,
  type PipesThemeMode,
} from './theme/palette';

export {
  ancestorsOf,
  buildPipelineGraph,
  isPipesDocumentEmpty,
  subtreeOf,
  type PipeConnection,
  type PipeFieldValue,
  type PipeTile,
  type Pipeline,
  type PipelineGraph,
  type PipelineLive,
  type PipesDocument,
} from './model/document';
export {
  PIPE_FLOW_MODES,
  PIPE_OPTION_SETS,
  PIPE_PERIOD_MAX_EVERY,
  PIPE_PERIOD_UNITS,
  PIPE_SOURCES,
  connectionHasFlowNode,
  createDefaultPipesCatalog,
  findKind,
  findSource,
  requireTriggerUpstream,
  resolveFieldOptions,
  type PipeField,
  type PipeFlowMode,
  type PipeInfoField,
  type PipeKindDefinition,
  type PipeOption,
  type PipeOptionSets,
  type PipeSelectField,
  type PipeSourceDefinition,
  type PipeTextField,
  type PipeTimeField,
  type PipeValidator,
  type PipeValidatorContext,
  type PipesCatalog,
} from './model/catalog';
export { PIPE_ICONS, pipeIconDataUrl, pipeIconSvg } from './model/icons';
export {
  THEN_ISOLATION_IDS,
  THEN_SCOPE_OPTIONS,
  THEN_TOOL_IDS,
  emptyThenScope,
  isThenIsolationId,
  isThenScopeEmpty,
  isThenToolId,
  normalizeThenScope,
  thenScopeSelectedIds,
  thenScopesEqual,
  toggleThenScope,
  type ThenIsolationId,
  type ThenScopeOption,
  type ThenScopeOptionId,
  type ThenScopeSelection,
  type ThenToolId,
} from './model/then-scope';
export {
  addPipeline,
  addTileAfter,
  createPipeline,
  createTile,
  defaultPipeIdFactory,
  findConnection,
  findTile,
  removePipeline,
  removeTile,
  setConnectionFlow,
  setTileField,
  setTileKind,
  setTileSource,
  setTileThenScope,
  updatePipeline,
  type AddTileResult,
  type PipeIdFactory,
  type RemoveTileMode,
  type RemoveTileResult,
  type TileLocation,
} from './model/mutations';
export {
  validatePipes,
  type PipeIssue,
  type PipeIssueCode,
  type PipeTileValidation,
  type PipelineValidation,
  type PipesValidation,
} from './model/validation';

export {
  DEFAULT_PIPES_LAYOUT,
  PIPES_LAYOUTS,
  resolveLayout,
  type BuiltInPipesLayoutId,
} from './layout/registry';
export { leftToRightLayout, topToBottomLayout } from './layout/layered';
export { radialLayout } from './layout/radial';
export {
  boundsOf,
  type PipeSide,
  type PipesLayout,
  type PipesLayoutBounds,
  type PipesLayoutInput,
  type PipesLayoutNode,
  type PipesLayoutPipeline,
  type PipesLayoutPlacement,
  type PipesLayoutResult,
  type PipesLayoutSpacing,
} from './layout/types';
