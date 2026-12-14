import { CanvasTextMetrics, type TextStyle } from 'pixi.js';

const ELLIPSIS = '…';

export function textWidth(text: string, style: TextStyle): number {
  return CanvasTextMetrics.measureText(text, style, undefined, false).width;
}

/** Cut a single line so that it fits `maxWidth`, ending in an ellipsis. */
export function truncate(text: string, style: TextStyle, maxWidth: number): string {
  const single = text.replace(/\s+/g, ' ').trim();
  if (textWidth(single, style) <= maxWidth) return single;
  let low = 0;
  let high = single.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (textWidth(single.slice(0, mid).trimEnd() + ELLIPSIS, style) <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return single.slice(0, low).trimEnd() + ELLIPSIS;
}

export interface ClampedText {
  /** Lines joined with `\n`, ready for a non-wrapping text object. */
  text: string;
  lines: number;
  truncated: boolean;
}

/**
 * Wrap text to `width` and keep at most `maxLines` lines; when more
 * would be needed the last kept line ends in an ellipsis.
 */
export function clampLines(
  text: string,
  style: TextStyle,
  width: number,
  maxLines: number,
): ClampedText {
  const wrapStyle = style.clone();
  wrapStyle.wordWrap = true;
  wrapStyle.wordWrapWidth = width;
  wrapStyle.breakWords = true;
  const lines = CanvasTextMetrics.measureText(text.trim(), wrapStyle, undefined, true).lines.map((l) =>
    l.trimEnd(),
  );
  if (lines.length <= maxLines) {
    return { text: lines.join('\n'), lines: Math.max(1, lines.length), truncated: false };
  }
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last.length > 0 && textWidth(last + ELLIPSIS, style) > width) last = last.slice(0, -1).trimEnd();
  kept[maxLines - 1] = last + ELLIPSIS;
  return { text: kept.join('\n'), lines: maxLines, truncated: true };
}
