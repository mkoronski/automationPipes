import {
  resolvePipesConfig,
  type AutomationPipesConfig,
  type AutomationPipesConfigInput,
  type PipesLabels,
} from '../config';
import { DEFAULT_PIPES_LAYOUT } from '../layout/registry';
import {
  findKind,
  findSource,
  resolveFieldOptions,
  type PipeOptionSets,
  type PipeSelectField,
  type PipeTextField,
  type PipeTimeField,
} from '../model/catalog';
import {
  buildPipelineGraph,
  isPipesDocumentEmpty,
  type PipesDocument,
  type Pipeline,
} from '../model/document';
import { PIPE_ICONS } from '../model/icons';
import {
  addTileAfter,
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
} from '../model/mutations';
import { thenScopeSelectedIds, toggleThenScope } from '../model/then-scope';
import { validatePipes, type PipesValidation } from '../model/validation';
import type { AnchorRect, StageActions } from '../render/context';
import { PipesStage, type StageScene } from '../render/pipes-stage';
import type { PipesPalette, PipesThemeMode } from '../theme/palette';
import { mountMenu, mountTextDialog, mountTimePicker, type PipesMenuItem } from './chrome';
import { ensurePipesStyles } from './styles';

/** What a user edit did, so a host can persist just the affected part. */
export type PipesChange =
  | { type: 'tile-added'; pipelineId: string; tileId: string }
  | { type: 'tile-updated'; pipelineId: string; tileId: string }
  | { type: 'tile-removed'; pipelineId: string; tileIds: string[] }
  | { type: 'connection-updated'; pipelineId: string; connectionId: string }
  | { type: 'pipeline-updated'; pipelineId: string }
  | { type: 'pipeline-removed'; pipelineId: string };

export type PipesChangeEvent = PipesChange & {
  /** The document after the edit. */
  document: PipesDocument;
  /** The affected pipeline after the edit; `null` once it is removed. */
  pipeline: Pipeline | null;
};

export interface PipesMountOptions {
  /** Pipelines to draw. `null` or an empty document draws nothing. */
  document?: PipesDocument | null;
  theme?: PipesThemeMode;
  /** Id of a registered layout. Defaults to `left-to-right`. */
  layout?: string;
  /** Overrides layered on top of `createDefaultPipesConfig()`. */
  config?: AutomationPipesConfigInput | null;
  /** Runtime option lists for select fields, keyed by option-set name. */
  optionSets?: PipeOptionSets;
  /** Show the document without editing affordances. */
  readonly?: boolean;
  onDocumentChange?: (document: PipesDocument) => void;
  onChange?: (event: PipesChangeEvent) => void;
  onValidationChange?: (validation: PipesValidation) => void;
}

export interface PipesHandle {
  setDocument(document: PipesDocument | null | undefined): void;
  setTheme(theme: PipesThemeMode): void;
  setLayout(layout: string): void;
  setConfig(config: AutomationPipesConfigInput | null): void;
  setOptionSets(optionSets: PipeOptionSets): void;
  setReadonly(readonly: boolean): void;
  getDocument(): PipesDocument | null;
  /** Bring every pipeline into view. */
  fitView(): void;
  destroy(): void;
}

interface Placement {
  x: number;
  y: number;
  width: number;
  /** Open upwards because there is no room below the anchor. */
  up: boolean;
}

type Popover =
  | {
      kind: 'menu';
      at: Placement;
      items: readonly PipesMenuItem[];
      selected: string | readonly string[] | null;
      searchable: boolean;
      title: string | null;
      emptyText: string;
      hoverFor: string | null;
      flowFor: string | null;
      pick: (item: PipesMenuItem) => void;
    }
  | {
      kind: 'time';
      at: Placement;
      value: string | null;
      minuteStep: number;
      change: (value: string | null) => void;
    };

interface RenameState {
  pipelineId: string;
  rect: AnchorRect;
  scale: number;
  value: string;
}

interface DialogState {
  title: string;
  hint: string | null;
  placeholder: string;
  value: string;
  save: (value: string) => void;
}

const FLOW_OPEN_DELAY = 90;
const FLOW_CLOSE_DELAY = 260;

function fingerprintValidation(validation: PipesValidation): string {
  const tiles = [...validation.tiles].map(([id, tile]) => {
    const issues = tile.issues.map((issue) => `${issue.code}:${issue.field ?? ''}`).join(',');
    return `${id}:${tile.valid ? 1 : 0}:${tile.live ? 1 : 0}:${issues}`;
  });
  const pipelines = [...validation.pipelines].map(
    ([id, pipeline]) => `${id}:${pipeline.valid ? 1 : 0}:${pipeline.liveTileIds.join('.')}`,
  );
  return `${validation.valid ? 1 : 0}|${tiles.join(';')}|${[...validation.brokenConnections].join(',')}|${pipelines.join(';')}`;
}

/**
 * Draw a pipes document into `host`. The host needs a real width and height;
 * the canvas fills it. Call `destroy()` when the host goes away.
 *
 * The editor is controlled: it renders the document you pass and reports
 * every edit. Edits are applied locally right away, so the canvas stays
 * responsive while the host persists them.
 */
export function mountPipes(host: HTMLElement, options: PipesMountOptions = {}): PipesHandle {
  ensurePipesStyles();
  const editor = new PipesEditor(host, options);
  return editor.handle();
}

class PipesEditor {
  private local: PipesDocument | null;
  private theme: PipesThemeMode;
  private layout: string;
  private configInput: AutomationPipesConfigInput | null;
  private optionSets: PipeOptionSets;
  private readonlyMode: boolean;

  private root: HTMLElement | null = null;
  private canvasHost: HTMLElement | null = null;
  private stage: PipesStage | null = null;
  private stageToken = 0;

  private popover: Popover | null = null;
  private rename: RenameState | null = null;
  private dialog: DialogState | null = null;
  private overlayNodes: HTMLElement[] = [];

  private flowOpenTimer: ReturnType<typeof setTimeout> | null = null;
  private flowCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private validationKey = '';
  private destroyed = false;

  private readonly abort = new AbortController();

  constructor(
    private readonly host: HTMLElement,
    private readonly options: PipesMountOptions,
  ) {
    const doc = options.document;
    this.local = doc && Array.isArray(doc.pipelines) ? doc : null;
    this.theme = options.theme ?? 'light';
    this.layout = options.layout ?? DEFAULT_PIPES_LAYOUT;
    this.configInput = options.config ?? null;
    this.optionSets = options.optionSets ?? {};
    this.readonlyMode = options.readonly ?? false;

    host.classList.add('ap-host');
    document.addEventListener('pointerdown', this.onDocumentPointerDown, {
      capture: true,
      signal: this.abort.signal,
    });
    document.addEventListener('keydown', this.onDocumentKeyDown, { signal: this.abort.signal });
    this.emitValidation();
    this.syncScene();
  }

  handle(): PipesHandle {
    return {
      setDocument: (document) => this.setDocument(document),
      setTheme: (theme) => this.setTheme(theme),
      setLayout: (layout) => this.setLayout(layout),
      setConfig: (config) => this.setConfig(config),
      setOptionSets: (optionSets) => this.setOptionSets(optionSets),
      setReadonly: (readonly) => this.setReadonly(readonly),
      getDocument: () => this.local,
      fitView: () => this.stage?.fitView(true),
      destroy: () => this.destroy(),
    };
  }

  private setDocument(document: PipesDocument | null | undefined): void {
    const next = document && Array.isArray(document.pipelines) ? document : null;
    if (next === this.local) return;
    this.local = next;
    if (this.isEmpty()) this.closeOverlays();
    this.emitValidation();
    this.syncScene();
  }

  private setTheme(theme: PipesThemeMode): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.applyCssVars();
    this.syncScene();
  }

  private setLayout(layout: string): void {
    if (layout === this.layout) return;
    this.layout = layout;
    this.syncScene();
  }

  private setConfig(config: AutomationPipesConfigInput | null): void {
    this.configInput = config;
    this.applyCssVars();
    this.emitValidation();
    this.syncScene();
    this.renderOverlays();
  }

  private setOptionSets(optionSets: PipeOptionSets): void {
    this.optionSets = optionSets;
    this.syncScene();
  }

  private setReadonly(readonly: boolean): void {
    if (readonly === this.readonlyMode) return;
    this.readonlyMode = readonly;
    if (readonly) this.closeOverlays();
    this.syncScene();
  }

  private destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.abort.abort();
    this.clearFlowTimers();
    this.destroyStage();
    this.root?.remove();
    this.root = null;
    this.host.classList.remove('ap-host');
  }

  private resolved(): AutomationPipesConfig {
    return resolvePipesConfig(this.configInput);
  }

  private labels(): PipesLabels {
    return this.resolved().labels;
  }

  private isEmpty(): boolean {
    return isPipesDocumentEmpty(this.local);
  }

  private scene(): StageScene | null {
    const document = this.local;
    if (!document || isPipesDocumentEmpty(document)) return null;
    const config = this.resolved();
    return {
      document,
      validation: validatePipes(document, config.catalog),
      config,
      optionSets: this.optionSets,
      palette: config.palettes[this.theme],
      layout: this.layout,
      readonly: this.readonlyMode,
    };
  }

  private emitValidation(): void {
    const validation = validatePipes(this.local, this.resolved().catalog);
    const key = fingerprintValidation(validation);
    if (key === this.validationKey) return;
    this.validationKey = key;
    this.options.onValidationChange?.(validation);
  }

  private ensureRoot(): HTMLElement {
    if (this.root && this.canvasHost) return this.root;
    const root = document.createElement('div');
    root.className = 'ap-root';
    const canvas = document.createElement('div');
    canvas.className = 'ap-canvas';
    root.append(canvas);
    this.host.append(root);
    this.root = root;
    this.canvasHost = canvas;
    this.applyCssVars();
    return root;
  }

  private applyCssVars(): void {
    const root = this.root;
    if (!root) return;
    const dark = this.theme === 'dark';
    const palette: PipesPalette = this.resolved().palettes[this.theme];
    const style = root.style;
    style.setProperty('--ap-surface', palette.surface);
    style.setProperty('--ap-field', palette.field);
    style.setProperty('--ap-border', palette.border);
    style.setProperty('--ap-text', palette.text);
    style.setProperty('--ap-text-muted', palette.textMuted);
    style.setProperty('--ap-text-faint', palette.textFaint);
    style.setProperty('--ap-success', palette.success);
    style.setProperty('--ap-danger', palette.danger);
    style.setProperty('--ap-accent', palette.accent);
    style.setProperty('--ap-on-color', palette.onColor);
    style.setProperty('--ap-shadow-strong', dark ? 'rgba(0, 0, 0, 0.6)' : 'rgba(15, 23, 42, 0.28)');
    style.setProperty('--ap-shadow-soft', dark ? 'rgba(0, 0, 0, 0.3)' : 'rgba(15, 23, 42, 0.08)');
    style.colorScheme = dark ? 'dark' : 'light';
  }

  private syncScene(): void {
    if (this.destroyed) return;
    const scene = this.scene();
    if (!scene) {
      this.destroyStage();
      this.overlayNodes.forEach((node) => node.remove());
      this.overlayNodes = [];
      this.root?.remove();
      this.root = null;
      this.canvasHost = null;
      return;
    }

    this.ensureRoot();
    this.applyCssVars();
    const canvas = this.canvasHost;
    if (!canvas) return;

    if (!this.stage) {
      const token = ++this.stageToken;
      PipesStage.create(canvas, this.actions, scene)
        .then((stage) => {
          if (this.destroyed || token !== this.stageToken) {
            stage.destroy();
            return;
          }
          this.stage = stage;
          const latest = this.scene();
          if (latest) stage.setScene(latest);
          stage.holdFlowNode(this.popover?.kind === 'menu' ? this.popover.flowFor : null);
          stage.setRenaming(this.rename?.pipelineId ?? null);
        })
        .catch((error: unknown) => console.error('[automationpipes] could not start the renderer', error));
      return;
    }

    this.stage.setScene(scene);
    this.stage.holdFlowNode(this.popover?.kind === 'menu' ? this.popover.flowFor : null);
    this.stage.setRenaming(this.rename?.pipelineId ?? null);
  }

  private destroyStage(): void {
    this.stageToken += 1;
    this.stage?.destroy();
    this.stage = null;
  }

  private commit(next: PipesDocument, change: PipesChange): void {
    if (next === this.local) return;
    this.local = next;
    this.options.onDocumentChange?.(next);
    this.options.onChange?.({
      ...change,
      document: next,
      pipeline: next.pipelines.find((pipeline) => pipeline.id === change.pipelineId) ?? null,
    });
    this.emitValidation();
    this.syncScene();
  }

  private readonly actions: StageActions = {
    addTile: (tileId) => this.addTile(tileId),
    openKindMenu: (tileId, anchor) => this.openKindMenu(tileId, anchor),
    openSourceMenu: (tileId, anchor) => this.openSourceMenu(tileId, anchor),
    openField: (tileId, key, anchor) => this.openField(tileId, key, anchor),
    openTileMenu: (tileId, anchor) => this.openTileMenu(tileId, anchor),
    openThenScopeMenu: (tileId, anchor) => this.openThenScopeMenu(tileId, anchor),
    hoverFlowNode: (id, anchor) => this.hoverFlowNode(id, anchor),
    openFlowMenu: (id, anchor) => this.openFlowMenu(id, anchor, false),
    togglePipeline: (id) => this.togglePipeline(id),
    renamePipeline: (id, anchor, scale) => this.startRename(id, anchor, scale),
    openPipelineMenu: (id, anchor) => this.openPipelineMenu(id, anchor),
    viewMoved: () => {
      if (this.popover || this.rename) this.closeAnchored();
    },
  };

  private addTile(parentId: string): void {
    const doc = this.local;
    if (!doc || this.readonlyMode) return;
    this.closeAnchored();
    const config = this.resolved();
    const result = addTileAfter(doc, parentId, config.catalog, config.idFactory);
    const pipeline = findTile(doc, parentId)?.pipeline;
    if (!result.tile || !pipeline) return;
    this.commit(result.document, { type: 'tile-added', pipelineId: pipeline.id, tileId: result.tile.id });
  }

  private openKindMenu(tileId: string, anchor: AnchorRect): void {
    const found = this.locate(tileId);
    if (!found) return;
    const { catalog } = this.resolved();
    this.showMenu(anchor, {
      items: catalog.kinds.map((kind) => ({ id: kind.id, label: kind.label })),
      selected: found.tile.kind,
      minWidth: 132,
      pick: (item) => {
        const doc = this.local;
        if (!doc) return;
        this.setPopover(null);
        this.commit(setTileKind(doc, tileId, item.id, catalog), {
          type: 'tile-updated',
          pipelineId: found.pipeline.id,
          tileId,
        });
      },
    });
  }

  private openSourceMenu(tileId: string, anchor: AnchorRect): void {
    const found = this.locate(tileId);
    if (!found) return;
    const { catalog } = this.resolved();
    const kind = findKind(catalog, found.tile.kind);
    this.showMenu(anchor, {
      items: (kind?.sources ?? []).map((source) => ({
        id: source.id,
        label: source.label,
        icon: source.icon ?? null,
        iconColor: source.color ?? null,
      })),
      selected: found.tile.source,
      pick: (item) => {
        const doc = this.local;
        if (!doc) return;
        this.setPopover(null);
        this.commit(setTileSource(doc, tileId, item.id, catalog), {
          type: 'tile-updated',
          pipelineId: found.pipeline.id,
          tileId,
        });
      },
    });
  }

  private openField(tileId: string, key: string, anchor: AnchorRect): void {
    const found = this.locate(tileId);
    if (!found) return;
    const source = findSource(this.resolved().catalog, found.tile.kind, found.tile.source);
    const field = source?.fields?.find((candidate) => candidate.key === key);
    if (!field || field.type === 'info') return;
    const pipelineId = found.pipeline.id;
    const current = found.tile.config?.[key];

    const write = (value: string | null, label?: string): void => {
      const doc = this.local;
      if (!doc) return;
      this.commit(setTileField(doc, tileId, key, value, label), { type: 'tile-updated', pipelineId, tileId });
    };

    if (field.type === 'select') this.openSelect(field, anchor, current, write);
    else if (field.type === 'time') this.openTime(field, anchor, current, write);
    else this.openText(field, source?.label ?? '', current, write);
  }

  private openSelect(
    field: PipeSelectField,
    anchor: AnchorRect,
    current: unknown,
    write: (value: string | null, label?: string) => void,
  ): void {
    const options = resolveFieldOptions(field, this.optionSets);
    this.showMenu(anchor, {
      items: options.map((option) => ({
        id: option.value,
        label: option.label,
        description: option.description,
        icon: option.icon,
      })),
      selected: typeof current === 'string' ? current : null,
      searchable: options.length > 7,
      emptyText: field.emptyText ?? this.labels().noOptions,
      pick: (item) => {
        this.setPopover(null);
        write(item.id, item.label);
      },
    });
  }

  private openTime(
    field: PipeTimeField,
    anchor: AnchorRect,
    current: unknown,
    write: (value: string | null) => void,
  ): void {
    this.closeAnchored();
    this.setPopover({
      kind: 'time',
      at: this.place(anchor, 244, 330),
      value: typeof current === 'string' ? current : null,
      minuteStep: field.minuteStep ?? 5,
      change: (value) => {
        const pop = this.popover;
        if (pop?.kind === 'time') this.popover = { ...pop, value };
        write(value);
      },
    });
  }

  private openText(
    field: PipeTextField,
    fallbackTitle: string,
    current: unknown,
    write: (value: string | null) => void,
  ): void {
    this.closeAnchored();
    this.setDialog({
      title: field.dialogTitle ?? fallbackTitle,
      hint: field.dialogHint ?? null,
      placeholder: field.placeholder,
      value: typeof current === 'string' ? current : '',
      save: (value) => {
        this.setDialog(null);
        write(value.trim() ? value : null);
      },
    });
  }

  private openThenScopeMenu(tileId: string, anchor: AnchorRect): void {
    const found = this.locate(tileId);
    const view = this.stage?.getTile(tileId);
    if (!found || !view || this.readonlyMode) return;
    const { pipeline } = found;
    const scopeOptions = this.resolved().scopeOptions;
    const items: PipesMenuItem[] = [
      { id: 'section-tools', label: 'Tools', section: true },
      ...scopeOptions
        .filter((option) => option.group === 'tools')
        .map((option) => ({
          id: option.id,
          label: option.label,
          icon: option.icon,
        })),
      { id: 'section-isolation', label: 'Isolation', section: true },
      ...scopeOptions
        .filter((option) => option.group === 'isolation')
        .map((option) => ({
          id: option.id,
          label: option.label,
          icon: option.icon,
        })),
    ];
    this.showMenu(anchor, {
      items,
      selected: thenScopeSelectedIds(view.getThenScope()),
      minWidth: 220,
      pick: (item) => {
        if (item.section) return;
        const current = this.stage?.getTile(tileId)?.getThenScope();
        if (!current) return;
        const group = scopeOptions.find((option) => option.id === item.id)?.group;
        if (!group) return;
        const next = toggleThenScope(current, item.id, group);
        const doc = this.local;
        if (!doc) return;
        this.commit(setTileThenScope(doc, tileId, next), {
          type: 'tile-updated',
          pipelineId: pipeline.id,
          tileId,
        });
        const pop = this.popover;
        if (pop?.kind === 'menu') {
          this.setPopover({ ...pop, selected: thenScopeSelectedIds(next) });
        }
      },
    });
  }

  private openTileMenu(tileId: string, anchor: AnchorRect): void {
    const found = this.locate(tileId);
    if (!found) return;
    const labels = this.labels();
    const graph = buildPipelineGraph(found.pipeline);
    const isRoot = !graph.incoming.has(tileId);
    const hasChildren = (graph.outgoing.get(tileId)?.length ?? 0) > 0;
    const { idFactory } = this.resolved();

    const items: PipesMenuItem[] = [];
    if (isRoot && graph.roots.length === 1) {
      items.push({ id: 'pipeline', label: labels.deletePipeline, icon: PIPE_ICONS.trash, danger: true });
    } else {
      items.push({ id: 'splice', label: labels.removeStep, icon: PIPE_ICONS.trash, danger: true });
      if (hasChildren && !isRoot) {
        items.push({ id: 'subtree', label: labels.removeStepAndFollowing, danger: true });
      }
    }

    this.showMenu(anchor, {
      items,
      minWidth: items.length > 1 ? 268 : 196,
      pick: (item) => {
        const doc = this.local;
        if (!doc) return;
        this.setPopover(null);
        if (item.id === 'pipeline') {
          this.deletePipeline(found.pipeline.id);
          return;
        }
        const result = removeTile(doc, tileId, item.id === 'subtree' ? 'subtree' : 'splice', idFactory);
        this.commit(
          result.document,
          result.removedPipelineId
            ? { type: 'pipeline-removed', pipelineId: result.removedPipelineId }
            : { type: 'tile-removed', pipelineId: found.pipeline.id, tileIds: result.removedTileIds },
        );
      },
    });
  }

  private openPipelineMenu(pipelineId: string, anchor: AnchorRect): void {
    this.showMenu(anchor, {
      items: [{ id: 'delete', label: this.labels().deletePipeline, icon: PIPE_ICONS.trash, danger: true }],
      minWidth: 196,
      alignEnd: true,
      pick: () => {
        this.setPopover(null);
        this.deletePipeline(pipelineId);
      },
    });
  }

  private deletePipeline(pipelineId: string): void {
    const doc = this.local;
    if (!doc) return;
    this.commit(removePipeline(doc, pipelineId), { type: 'pipeline-removed', pipelineId });
  }

  private togglePipeline(pipelineId: string): void {
    const doc = this.local;
    const pipeline = doc?.pipelines.find((candidate) => candidate.id === pipelineId);
    if (!doc || !pipeline || this.readonlyMode) return;
    this.commit(updatePipeline(doc, pipelineId, { enabled: !pipeline.enabled }), {
      type: 'pipeline-updated',
      pipelineId,
    });
  }

  private startRename(pipelineId: string, rect: AnchorRect, scale: number): void {
    const pipeline = this.local?.pipelines.find((candidate) => candidate.id === pipelineId);
    if (!pipeline || this.readonlyMode) return;
    this.setPopover(null);
    this.setRename({ pipelineId, rect, scale, value: pipeline.name });
  }

  private finishRename(value: string): void {
    const state = this.rename;
    if (!state) return;
    this.setRename(null);
    const doc = this.local;
    const pipeline = doc?.pipelines.find((candidate) => candidate.id === state.pipelineId);
    const name = value.trim();
    if (!doc || !pipeline || pipeline.name === name) return;
    this.commit(updatePipeline(doc, state.pipelineId, { name }), {
      type: 'pipeline-updated',
      pipelineId: state.pipelineId,
    });
  }

  private hoverFlowNode(connectionId: string, anchor: AnchorRect | null): void {
    if (this.readonlyMode) return;
    const pop = this.popover;
    if (anchor) {
      this.clearFlowTimers();
      if (pop?.kind === 'menu' && pop.flowFor === connectionId) return;
      if (pop && !(pop.kind === 'menu' && pop.hoverFor)) return;
      if (this.rename || this.dialog) return;
      this.flowOpenTimer = setTimeout(() => {
        this.flowOpenTimer = null;
        this.openFlowMenu(connectionId, anchor, true);
      }, FLOW_OPEN_DELAY);
    } else {
      if (this.flowOpenTimer) {
        clearTimeout(this.flowOpenTimer);
        this.flowOpenTimer = null;
      }
      if (pop?.kind === 'menu' && pop.hoverFor === connectionId) this.scheduleFlowClose();
    }
  }

  private openFlowMenu(connectionId: string, anchor: AnchorRect, viaHover: boolean): void {
    const doc = this.local;
    const found = doc ? findConnection(doc, connectionId) : null;
    if (!found || this.readonlyMode) return;
    this.clearFlowTimers();
    const { catalog } = this.resolved();
    this.showMenu(anchor, {
      items: catalog.flowModes.map((mode) => ({ id: mode.id, label: mode.label, description: mode.description })),
      selected: found.connection.flow ?? catalog.defaultFlowMode,
      title: this.labels().flowMenuTitle,
      minWidth: 208,
      center: true,
      hoverFor: viaHover ? connectionId : null,
      flowFor: connectionId,
      pick: (item) => {
        const current = this.local;
        if (!current) return;
        this.setPopover(null);
        this.commit(setConnectionFlow(current, connectionId, item.id), {
          type: 'connection-updated',
          pipelineId: found.pipeline.id,
          connectionId,
        });
      },
    });
  }

  private onPopoverEnter = (): void => {
    if (this.flowCloseTimer) {
      clearTimeout(this.flowCloseTimer);
      this.flowCloseTimer = null;
    }
  };

  private onPopoverLeave = (): void => {
    const pop = this.popover;
    if (pop?.kind === 'menu' && pop.hoverFor) this.scheduleFlowClose();
  };

  private scheduleFlowClose(): void {
    if (this.flowCloseTimer) clearTimeout(this.flowCloseTimer);
    this.flowCloseTimer = setTimeout(() => {
      this.flowCloseTimer = null;
      const pop = this.popover;
      if (pop?.kind === 'menu' && pop.hoverFor) this.setPopover(null);
    }, FLOW_CLOSE_DELAY);
  }

  private clearFlowTimers(): void {
    if (this.flowOpenTimer) clearTimeout(this.flowOpenTimer);
    if (this.flowCloseTimer) clearTimeout(this.flowCloseTimer);
    this.flowOpenTimer = null;
    this.flowCloseTimer = null;
  }

  private locate(tileId: string) {
    const doc = this.local;
    if (!doc || this.readonlyMode) return null;
    return findTile(doc, tileId);
  }

  private showMenu(
    anchor: AnchorRect,
    options: {
      items: readonly PipesMenuItem[];
      pick: (item: PipesMenuItem) => void;
      selected?: string | readonly string[] | null;
      searchable?: boolean;
      title?: string | null;
      emptyText?: string;
      minWidth?: number;
      center?: boolean;
      alignEnd?: boolean;
      hoverFor?: string | null;
      flowFor?: string | null;
    },
  ): void {
    this.setRename(null);
    this.clearFlowTimers();
    const width = Math.max(options.minWidth ?? 190, Math.round(anchor.width));
    const rows = Math.max(1, options.items.filter((item) => !item.section).length);
    const sections = options.items.filter((item) => item.section).length;
    const estimated =
      12 +
      Math.min(296, rows * 34 + sections * 28) +
      (options.searchable ? 44 : 0) +
      (options.title ? 26 : 0);
    this.setPopover({
      kind: 'menu',
      at: this.place(anchor, width, estimated, options.center ? 'center' : options.alignEnd ? 'end' : 'start'),
      items: options.items,
      selected: options.selected ?? null,
      searchable: options.searchable ?? false,
      title: options.title ?? null,
      emptyText: options.emptyText ?? this.labels().noOptions,
      hoverFor: options.hoverFor ?? null,
      flowFor: options.flowFor ?? null,
      pick: options.pick,
    });
  }

  private place(
    anchor: AnchorRect,
    width: number,
    estimatedHeight: number,
    align: 'start' | 'center' | 'end' = 'start',
  ): Placement {
    const host = this.root?.getBoundingClientRect();
    const hostLeft = host?.left ?? 0;
    const hostTop = host?.top ?? 0;
    const gap = 6;

    let x =
      align === 'center'
        ? anchor.x + anchor.width / 2 - width / 2
        : align === 'end'
          ? anchor.x + anchor.width - width
          : anchor.x;
    const min = 8 - hostLeft;
    const max = window.innerWidth - 8 - width - hostLeft;
    x = Math.max(min, Math.min(x, Math.max(min, max)));

    const below = anchor.y + anchor.height + gap;
    const overflows = hostTop + below + estimatedHeight > window.innerHeight - 8;
    const fitsAbove = hostTop + anchor.y - gap - estimatedHeight > 8;
    const up = overflows && fitsAbove;
    return { x: Math.round(x), y: Math.round(up ? anchor.y - gap : below), width, up };
  }

  private closeAnchored(): void {
    this.clearFlowTimers();
    this.popover = null;
    this.rename = null;
    this.stage?.holdFlowNode(null);
    this.stage?.setRenaming(null);
    this.renderOverlays();
  }

  private closeOverlays(): void {
    this.dialog = null;
    this.closeAnchored();
  }

  private setPopover(popover: Popover | null): void {
    this.popover = popover;
    this.stage?.holdFlowNode(popover?.kind === 'menu' ? popover.flowFor : null);
    this.renderOverlays();
  }

  private setRename(rename: RenameState | null): void {
    this.rename = rename;
    this.stage?.setRenaming(rename?.pipelineId ?? null);
    this.renderOverlays();
  }

  private setDialog(dialog: DialogState | null): void {
    this.dialog = dialog;
    this.renderOverlays();
  }

  private renderOverlays(): void {
    const root = this.root;
    for (const node of this.overlayNodes) node.remove();
    this.overlayNodes = [];
    if (!root) return;

    const pop = this.popover;
    if (pop) {
      const wrap = document.createElement('div');
      wrap.className = pop.at.up ? 'ap-pop ap-pop--up' : 'ap-pop';
      wrap.style.left = `${pop.at.x}px`;
      wrap.style.top = `${pop.at.y}px`;
      if (pop.kind === 'menu') wrap.style.width = `${pop.at.width}px`;
      wrap.addEventListener('pointerenter', this.onPopoverEnter);
      wrap.addEventListener('pointerleave', this.onPopoverLeave);
      const body = document.createElement('div');
      body.className = 'ap-pop__body';
      const labels = this.labels();
      body.append(
        pop.kind === 'menu'
          ? mountMenu({
              items: pop.items,
              selected: pop.selected,
              searchable: pop.searchable,
              title: pop.title,
              emptyText: pop.emptyText,
              noMatchesText: labels.noMatches,
              searchPlaceholder: labels.search,
              onPick: pop.pick,
            })
          : mountTimePicker({
              value: pop.value,
              minuteStep: pop.minuteStep,
              clearLabel: labels.clear,
              hoursLabel: labels.hours,
              minutesLabel: labels.minutes,
              onChange: pop.change,
            }),
      );
      wrap.append(body);
      root.append(wrap);
      this.overlayNodes.push(wrap);
    }

    const renaming = this.rename;
    if (renaming) {
      const input = document.createElement('input');
      input.className = 'ap-rename';
      input.type = 'text';
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.setAttribute('aria-label', this.labels().renamePipeline);
      input.placeholder = this.labels().untitledPipeline;
      input.value = renaming.value;
      input.style.left = `${renaming.rect.x}px`;
      input.style.top = `${renaming.rect.y}px`;
      input.style.width = `${renaming.rect.width}px`;
      input.style.height = `${renaming.rect.height}px`;
      input.style.fontSize = `${13 * renaming.scale}px`;
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') this.finishRename(input.value);
        if (event.key === 'Escape') this.setRename(null);
      });
      input.addEventListener('blur', () => this.finishRename(input.value));
      root.append(input);
      this.overlayNodes.push(input);
      queueMicrotask(() => {
        if (this.rename !== renaming) return;
        input.focus({ preventScroll: true });
        input.select();
      });
    }

    const dialog = this.dialog;
    if (dialog) {
      const labels = this.labels();
      const node = mountTextDialog({
        title: dialog.title,
        hint: dialog.hint,
        placeholder: dialog.placeholder,
        value: dialog.value,
        readonly: this.readonlyMode,
        saveLabel: labels.save,
        cancelLabel: labels.cancel,
        closeLabel: labels.close,
        onSave: dialog.save,
        onCancel: () => this.setDialog(null),
      });
      root.append(node);
      this.overlayNodes.push(node);
    }
  }

  private readonly onDocumentPointerDown = (event: PointerEvent): void => {
    if (!this.popover) return;
    const target = event.target;
    if (target instanceof Element && target.closest('.ap-pop')) return;
    this.clearFlowTimers();
    this.setPopover(null);
  };

  private readonly onDocumentKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.popover) return;
    this.setPopover(null);
  };
}
