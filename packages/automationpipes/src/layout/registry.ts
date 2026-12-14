import { leftToRightLayout, topToBottomLayout } from './layered';
import { radialLayout } from './radial';
import type { PipesLayout } from './types';

/** The built-in layouts, in the order hosts usually offer them. */
export const PIPES_LAYOUTS: readonly PipesLayout[] = [
  leftToRightLayout,
  radialLayout,
  topToBottomLayout,
];

export type BuiltInPipesLayoutId = 'left-to-right' | 'center-out' | 'top-to-bottom';

export const DEFAULT_PIPES_LAYOUT: BuiltInPipesLayoutId = 'left-to-right';

export function resolveLayout(layouts: readonly PipesLayout[], id: string | null | undefined): PipesLayout {
  return layouts.find((l) => l.id === id) ?? layouts[0] ?? leftToRightLayout;
}
