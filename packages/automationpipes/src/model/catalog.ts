import type { PipeTile, Pipeline } from './document';
import { PIPE_ICONS } from './icons';

/**
 * The catalog describes what a tile can be: its kinds (`when` / `then`),
 * the sources each kind offers, and the fields a source needs before a
 * tile counts as configured. It is supplied by the host, so the same
 * renderer can drive different products.
 */

export interface PipeOption {
  value: string;
  label: string;
  /** Secondary line shown in menus. */
  description?: string;
  /** Icon body, see `PIPE_ICONS`. */
  icon?: string;
}

/**
 * Option lists that change at runtime (channels, groups, …), keyed by
 * the `optionSet` name a select field refers to. Kept apart from the
 * catalog so the host can push fresh data without rebuilding it.
 */
export type PipeOptionSets = Record<string, readonly PipeOption[]>;

interface PipeFieldBase {
  /** Key under which the value is stored in `tile.config`. */
  key: string;
  /** Defaults to `true`: an empty required field leaves the tile unconfigured. */
  required?: boolean;
}

export interface PipeSelectField extends PipeFieldBase {
  type: 'select';
  placeholder: string;
  /** Fixed options. */
  options?: readonly PipeOption[];
  /** Name of a runtime option set, see `PipeOptionSets`. */
  optionSet?: string;
  /** Shown in the menu when there is nothing to pick. */
  emptyText?: string;
  /**
   * Written into `tile.config` when the source is first chosen and the
   * field is still empty. Lets required selects ship with a sensible
   * default (e.g. "each message") without an extra click.
   */
  defaultValue?: string;
}

export interface PipeTimeField extends PipeFieldBase {
  type: 'time';
  placeholder: string;
  /** Minute granularity offered by the picker. Defaults to 5. */
  minuteStep?: number;
}

export interface PipeTextField extends PipeFieldBase {
  type: 'text';
  placeholder: string;
  /** Title of the editing dialog. */
  dialogTitle?: string;
  dialogHint?: string;
  /** Lines shown on the tile before the text is cut with an ellipsis. Defaults to 4. */
  maxPreviewLines?: number;
}

/** Static explanatory text; holds no value. */
export interface PipeInfoField {
  key: string;
  type: 'info';
  text: string;
}

export type PipeField = PipeSelectField | PipeTimeField | PipeTextField | PipeInfoField;

export interface PipeValidatorContext {
  tile: PipeTile;
  pipeline: Pipeline;
  /** Upstream tiles, nearest first. */
  ancestors: PipeTile[];
  catalog: PipesCatalog;
}

/** Returns a message when the tile is not usable, otherwise nothing. */
export type PipeValidator = (ctx: PipeValidatorContext) => string | null | undefined;

export interface PipeSourceDefinition {
  id: string;
  label: string;
  /** Icon body, see `PIPE_ICONS`. */
  icon?: string;
  /** Accent colour of the source badge (any CSS colour). */
  color?: string;
  fields?: readonly PipeField[];
  /** Extra rule on top of "all required fields are filled". */
  validate?: PipeValidator;
}

export interface PipeKindDefinition {
  id: string;
  label: string;
  sources: readonly PipeSourceDefinition[];
  /** Rule applied to every tile of this kind. */
  validate?: PipeValidator;
}

export interface PipeFlowMode {
  id: string;
  label: string;
  description?: string;
}

export interface PipesCatalog {
  kinds: readonly PipeKindDefinition[];
  /** Kind a freshly added tile starts with. */
  defaultKind: string;
  /** Options of the flow node menu. */
  flowModes: readonly PipeFlowMode[];
  defaultFlowMode: string;
  /** Icon of the flow node. Defaults to a brain. */
  flowIcon?: string;
  /**
   * Whether a connection carries a flow node. Defaults to "both ends
   * are of the default kind", i.e. between two `when` tiles.
   */
  hasFlowNode?: (from: PipeTile, to: PipeTile) => boolean;
}

export function findKind(catalog: PipesCatalog, kindId: string): PipeKindDefinition | null {
  return catalog.kinds.find((k) => k.id === kindId) ?? null;
}

export function findSource(
  catalog: PipesCatalog,
  kindId: string,
  sourceId: string | null,
): PipeSourceDefinition | null {
  if (!sourceId) return null;
  return findKind(catalog, kindId)?.sources.find((s) => s.id === sourceId) ?? null;
}

export function connectionHasFlowNode(catalog: PipesCatalog, from: PipeTile, to: PipeTile): boolean {
  if (catalog.flowModes.length === 0) return false;
  if (catalog.hasFlowNode) return catalog.hasFlowNode(from, to);
  return from.kind === catalog.defaultKind && to.kind === catalog.defaultKind;
}

export function resolveFieldOptions(
  field: PipeSelectField,
  optionSets: PipeOptionSets,
): readonly PipeOption[] {
  if (field.optionSet) return optionSets[field.optionSet] ?? field.options ?? [];
  return field.options ?? [];
}

/* ── Default catalog ─────────────────────────────────────────────── */

/**
 * Option-set names used by the default catalog. A host replaces the
 * catalog, and these names with it, when the tiles mean something else.
 */
export const PIPE_OPTION_SETS = {
  events: 'events',
  outputs: 'outputs',
} as const;

/** Units an interval tile counts in; the values land in `tile.config.unit`. */
export const PIPE_PERIOD_UNITS: readonly PipeOption[] = [
  { value: 'minute', label: 'Minutes' },
  { value: 'hour', label: 'Hours' },
  { value: 'day', label: 'Days' },
];

/** Largest number of units an interval tile may wait between firings. */
export const PIPE_PERIOD_MAX_EVERY = 10;

const periodEveryOptions: readonly PipeOption[] = Array.from({ length: PIPE_PERIOD_MAX_EVERY }, (_, i) => ({
  value: String(i + 1),
  label: `Every ${i + 1}`,
}));

/**
 * Neutral sources so the canvas can be tried before a host supplies its
 * own catalog. Nothing here is a product integration.
 */
export const PIPE_SOURCES = {
  when: {
    schedule: {
      id: 'schedule',
      label: 'Schedule',
      icon: PIPE_ICONS.clock,
      color: '#6366f1',
      fields: [{ key: 'time', type: 'time', placeholder: 'Pick a time' }],
    },
    interval: {
      id: 'interval',
      label: 'Interval',
      icon: PIPE_ICONS.repeat,
      color: '#a855f7',
      fields: [
        { key: 'unit', type: 'select', placeholder: 'Minutes, hours or days…', options: PIPE_PERIOD_UNITS },
        { key: 'every', type: 'select', placeholder: 'How often…', options: periodEveryOptions },
      ],
    },
    event: {
      id: 'event',
      label: 'Event',
      icon: PIPE_ICONS.decision,
      color: '#0d9488',
      fields: [
        {
          key: 'event',
          type: 'select',
          placeholder: 'Choose an event…',
          optionSet: PIPE_OPTION_SETS.events,
          emptyText: 'No events',
        },
      ],
    },
  },
  then: {
    note: {
      id: 'note',
      label: 'Note',
      icon: PIPE_ICONS.check,
      color: '#8b5cf6',
      fields: [
        {
          key: 'note',
          type: 'text',
          placeholder: 'Write a note…',
          dialogTitle: 'Note',
          maxPreviewLines: 4,
        },
      ],
    },
    output: {
      id: 'output',
      label: 'Output',
      icon: PIPE_ICONS.gear,
      color: '#0ea5e9',
      fields: [
        {
          key: 'output',
          type: 'select',
          placeholder: 'Choose an output…',
          optionSet: PIPE_OPTION_SETS.outputs,
          emptyText: 'No outputs',
        },
      ],
    },
  },
} as const satisfies Record<string, Record<string, PipeSourceDefinition>>;

export const PIPE_FLOW_MODES: readonly PipeFlowMode[] = [
  { id: 'free-flow', label: 'Free flow', description: 'Each separately' },
  { id: 'aggregate', label: 'Aggregate' },
  { id: 'throttle', label: 'Throttle' },
  { id: 'debounce', label: 'Time debounce' },
  { id: 'newest-only', label: 'Newest only', description: 'Cancels previous' },
];

/** A `then` step does nothing unless some `when` tile leads to it. */
export const requireTriggerUpstream: PipeValidator = ({ ancestors }) =>
  ancestors.some((tile) => tile.kind === 'when') ? null : 'Add a "when" step before this one';

/**
 * A small generic catalog: schedule, interval and event into note and
 * output. Replace it wholesale through configuration.
 */
export function createDefaultPipesCatalog(): PipesCatalog {
  const when = PIPE_SOURCES.when;
  const then = PIPE_SOURCES.then;
  return {
    kinds: [
      {
        id: 'when',
        label: 'When',
        sources: [when.schedule, when.interval, when.event],
      },
      {
        id: 'then',
        label: 'Then',
        sources: [then.note, then.output],
        validate: requireTriggerUpstream,
      },
    ],
    defaultKind: 'when',
    flowModes: PIPE_FLOW_MODES,
    defaultFlowMode: 'free-flow',
    flowIcon: PIPE_ICONS.brain,
  };
}
