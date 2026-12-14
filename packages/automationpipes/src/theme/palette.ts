export type PipesThemeMode = 'light' | 'dark';

/**
 * Colours of one theme. Every value is a CSS colour string, so a host
 * can feed its own design tokens (including values read from CSS
 * variables at runtime).
 */
export interface PipesPalette {
  /** Tile, node and popover background. */
  surface: string;
  /** Background of fields inside a tile. */
  field: string;
  /** Hairlines: field outlines, popover borders. */
  border: string;
  text: string;
  textMuted: string;
  /** Placeholders and the faintest glyphs. */
  textFaint: string;
  /** Fully configured tiles and healthy connections. */
  success: string;
  /** Unconfigured tiles and connections that carry nothing. */
  danger: string;
  /** Hover and focus accent of neutral controls. */
  accent: string;
  /** Text and glyphs on top of `success` / `danger` / `accent`. */
  onColor: string;
  /** Drop shadow under tiles. */
  shadow: string;
  /** Background dot grid. */
  grid: string;
}

export const LIGHT_PIPES_PALETTE: PipesPalette = {
  surface: '#ffffff',
  field: '#f1f5f9',
  border: '#e2e8f0',
  text: '#0f172a',
  textMuted: '#64748b',
  textFaint: '#94a3b8',
  success: '#10b981',
  danger: '#ef4444',
  accent: '#6366f1',
  onColor: '#ffffff',
  shadow: '#0f172a',
  grid: '#cbd5e1',
};

export const DARK_PIPES_PALETTE: PipesPalette = {
  surface: '#1e293b',
  field: '#273449',
  border: '#334155',
  text: '#f1f5f9',
  textMuted: '#94a3b8',
  textFaint: '#64748b',
  success: '#34d399',
  danger: '#f87171',
  accent: '#818cf8',
  onColor: '#0f172a',
  shadow: '#000000',
  grid: '#334155',
};
