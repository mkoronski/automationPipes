import { describe, expect, it } from 'vitest';
import { PIPES_LAYOUTS } from './layout/registry';
import type { PipesLayoutInput } from './layout/types';
import { createDefaultPipesCatalog } from './model/catalog';
import { createDefaultPipesConfig, resolvePipesConfig } from './config';
import { DARK_PIPES_PALETTE, LIGHT_PIPES_PALETTE } from './theme/palette';

describe('resolvePipesConfig', () => {
  it('starts from the built-in defaults', () => {
    const config = createDefaultPipesConfig();
    expect(config.spacing).toEqual({ flow: 76, sibling: 28, pipeline: 44 });
    expect(config.scopeOptions).toEqual([]);
    expect(config.background).toBe('dots');
    expect(config.pipelineHeader).toBe(true);
    expect(config.layouts).toBe(PIPES_LAYOUTS);
    expect(config.palettes.light).toEqual(LIGHT_PIPES_PALETTE);
    expect(config.palettes.dark).toEqual(DARK_PIPES_PALETTE);
  });

  it('merges nested objects and lets a later layer win', () => {
    const resolved = resolvePipesConfig(
      { spacing: { flow: 10 }, labels: { save: 'Zapisz' }, interaction: { minZoom: 0.5 } },
      { spacing: { sibling: 4 }, labels: { cancel: 'Anuluj' } },
      null,
      undefined,
    );

    expect(resolved.spacing).toEqual({ flow: 10, sibling: 4, pipeline: 44 });
    expect(resolved.labels.save).toBe('Zapisz');
    expect(resolved.labels.cancel).toBe('Anuluj');
    expect(resolved.labels.close).toBe('Close');
    expect(resolved.interaction).toMatchObject({ pan: true, zoom: true, minZoom: 0.5, maxZoom: 1.75 });
  });

  it('replaces catalog, layouts, and scope options as a whole', () => {
    const customCatalog = createDefaultPipesCatalog();
    customCatalog.defaultKind = 'then';
    const customLayout = {
      id: 'custom',
      label: 'Custom',
      compute: (input: PipesLayoutInput) => PIPES_LAYOUTS[0].compute(input),
    };
    const scope = [{ id: 'browser', label: 'Browser', group: 'tools' as const, icon: '' }];

    const resolved = resolvePipesConfig({
      catalog: customCatalog,
      layouts: [customLayout],
      scopeOptions: scope,
      palettes: { dark: { surface: '#111111' } },
    });

    expect(resolved.catalog).toBe(customCatalog);
    expect(resolved.layouts).toEqual([customLayout]);
    expect(resolved.scopeOptions).toBe(scope);
    expect(resolved.palettes.dark.surface).toBe('#111111');
    expect(resolved.palettes.dark.field).toBe(DARK_PIPES_PALETTE.field);
    expect(resolved.palettes.light).toEqual(LIGHT_PIPES_PALETTE);
  });

  it('keeps the built-in layouts when the override list is empty, and applies an explicit null font', () => {
    const resolved = resolvePipesConfig({
      layouts: [],
      fontFamily: null,
      pipelineHeader: false,
      background: 'none',
    });

    expect(resolved.layouts).toBe(PIPES_LAYOUTS);
    expect(resolved.fontFamily).toBeNull();
    expect(resolved.pipelineHeader).toBe(false);
    expect(resolved.background).toBe('none');
  });

  it('does not mutate the layer it was given', () => {
    const layer = { labels: { save: 'Zapisz' }, palettes: { light: { surface: '#fafafa' } } };
    const snapshot = structuredClone(layer);
    resolvePipesConfig(layer);
    expect(layer).toEqual(snapshot);
  });
});
