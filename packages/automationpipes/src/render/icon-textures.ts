import { CanvasSource, Texture } from 'pixi.js';

import { pipeIconDataUrl } from '../model/icons';

/** Edge of the square icons are rasterised at; sprites scale it down. */
const SIZE = 64;

/**
 * Turns icon bodies (SVG markup) into white textures that sprites tint
 * to any colour.
 *
 * A texture is handed out immediately and filled in once the browser
 * has decoded the SVG, so callers never have to wait.
 */
export class IconTextures {
  private readonly cache = new Map<string, Texture>();
  private destroyed = false;

  get(body: string): Texture {
    const cached = this.cache.get(body);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const source = new CanvasSource({
      resource: canvas,
      autoGenerateMipmaps: true,
      scaleMode: 'linear',
    });
    const texture = new Texture({ source });
    this.cache.set(body, texture);

    const image = new Image();
    image.onload = () => {
      if (this.destroyed) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.drawImage(image, 0, 0, SIZE, SIZE);
      source.update();
    };
    image.src = pipeIconDataUrl(body, '#ffffff', SIZE);
    return texture;
  }

  destroy(): void {
    this.destroyed = true;
    for (const texture of this.cache.values()) texture.destroy(true);
    this.cache.clear();
  }
}
