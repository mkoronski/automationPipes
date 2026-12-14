import { Color } from 'pixi.js';

/**
 * Animation primitives.
 *
 * Everything that moves is a `Spring`: a value that eases towards a
 * target a fixed fraction per unit of time. Retargeting mid-flight is
 * free and never jumps, which is what makes hover states and layout
 * changes feel continuous.
 */
export class Spring {
  value: number;
  target: number;

  /** @param rate How fast the value closes in on its target, per second. */
  constructor(initial: number, private readonly rate = 14) {
    this.value = initial;
    this.target = initial;
  }

  to(target: number): void {
    this.target = target;
  }

  snap(value: number): void {
    this.value = value;
    this.target = value;
  }

  get settled(): boolean {
    return this.value === this.target;
  }

  /**
   * Advance by `dt` seconds. Returns true while the value is still
   * changing. With `animate` off the value lands immediately.
   */
  step(dt: number, animate: boolean): boolean {
    if (this.value === this.target) return false;
    if (!animate) {
      this.value = this.target;
      return true;
    }
    const diff = this.target - this.value;
    if (Math.abs(diff) < 0.0015) {
      this.value = this.target;
      return true;
    }
    this.value += diff * (1 - Math.exp(-this.rate * dt));
    return true;
  }
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Blend two `0xRRGGBB` colours. */
export function mixColor(a: number, b: number, t: number): number {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

/** A colour that cross-fades whenever it is given a new target. */
export class ColorSpring {
  private from: number;
  private goal: number;
  private readonly mix = new Spring(1, 9);

  constructor(initial: number) {
    this.from = initial;
    this.goal = initial;
  }

  get value(): number {
    return mixColor(this.from, this.goal, this.mix.value);
  }

  to(color: number): void {
    if (color === this.goal) return;
    this.from = this.value;
    this.goal = color;
    this.mix.snap(0);
    this.mix.to(1);
  }

  snap(color: number): void {
    this.from = color;
    this.goal = color;
    this.mix.snap(1);
  }

  step(dt: number, animate: boolean): boolean {
    return this.mix.step(dt, animate);
  }
}

/** Any CSS colour → `0xRRGGBB`. Unparseable input falls back to mid grey. */
export function cssColorToNumber(css: string): number {
  try {
    return new Color(css.trim()).toNumber();
  } catch {
    return 0x808080;
  }
}

/** Whether a `0xRRGGBB` colour reads as dark (by perceived brightness). */
export function isDarkColor(color: number): boolean {
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

export function easeOutCubic(t: number): number {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}
