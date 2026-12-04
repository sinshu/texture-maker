/**
 * Toroidal multi-channel texture surface.
 * All coordinate reads/writes wrap modulo (width, height), guaranteeing
 * seamless tiling for every operation drawn onto the surface.
 */

export type HeightBlendMode = 'replace' | 'add' | 'max' | 'min' | 'mix';

export class Surface {
  readonly width: number;
  readonly height: number;
  readonly size: number;

  readonly r: Float32Array;
  readonly g: Float32Array;
  readonly b: Float32Array;
  readonly h: Float32Array;
  readonly rough: Float32Array;
  readonly emR: Float32Array;
  readonly emG: Float32Array;
  readonly emB: Float32Array;

  constructor(width: number, height: number) {
    this.width = Math.max(8, Math.round(width));
    this.height = Math.max(8, Math.round(height));
    this.size = this.width * this.height;

    this.r = new Float32Array(this.size);
    this.g = new Float32Array(this.size);
    this.b = new Float32Array(this.size);
    this.h = new Float32Array(this.size);
    this.rough = new Float32Array(this.size);
    this.emR = new Float32Array(this.size);
    this.emG = new Float32Array(this.size);
    this.emB = new Float32Array(this.size);

    this.h.fill(0.5);
    this.rough.fill(0.75);
  }

  wrapX(x: number): number {
    const r = (x | 0) % this.width;
    return r < 0 ? r + this.width : r;
  }

  wrapY(y: number): number {
    const r = (y | 0) % this.height;
    return r < 0 ? r + this.height : r;
  }

  idx(x: number, y: number): number {
    return this.wrapY(y) * this.width + this.wrapX(x);
  }

  /** Blends color, optional height, and optional roughness into a wrapped pixel. */
  blendPixel(
    x: number,
    y: number,
    cr: number,
    cg: number,
    cb: number,
    alpha: number,
    heightVal?: number,
    heightMode: HeightBlendMode = 'mix',
    roughVal?: number,
  ): void {
    const a = Math.max(0, Math.min(1, alpha));
    if (a <= 0) return;
    const i = this.idx(x, y);
    const inv = 1 - a;

    this.r[i] = this.r[i] * inv + cr * a;
    this.g[i] = this.g[i] * inv + cg * a;
    this.b[i] = this.b[i] * inv + cb * a;

    if (heightVal !== undefined) {
      switch (heightMode) {
        case 'replace':
          this.h[i] = heightVal;
          break;
        case 'add':
          this.h[i] = Math.max(0, Math.min(1, this.h[i] + heightVal * a));
          break;
        case 'max':
          this.h[i] = Math.max(this.h[i], heightVal);
          break;
        case 'min':
          this.h[i] = Math.min(this.h[i], heightVal);
          break;
        case 'mix':
          this.h[i] = this.h[i] * inv + heightVal * a;
          break;
      }
    }

    if (roughVal !== undefined) {
      this.rough[i] = this.rough[i] * inv + roughVal * a;
    }
  }

  /** Adds self-illuminated emissive energy at a wrapped pixel. */
  addEmissive(x: number, y: number, er: number, eg: number, eb: number, strength = 1): void {
    const i = this.idx(x, y);
    this.emR[i] = Math.min(255, this.emR[i] + er * strength);
    this.emG[i] = Math.min(255, this.emG[i] + eg * strength);
    this.emB[i] = Math.min(255, this.emB[i] + eb * strength);
  }

  /** Clears emissive buffer under opaque overlaid geometry. */
  dampenEmissive(x: number, y: number, factor: number): void {
    const i = this.idx(x, y);
    this.emR[i] *= factor;
    this.emG[i] *= factor;
    this.emB[i] *= factor;
  }

  /** Multiplies albedo at wrapped coordinate (great for shadows, grime, cracks). */
  multiplyColor(x: number, y: number, mr: number, mg: number, mb: number): void {
    const i = this.idx(x, y);
    this.r[i] = Math.max(0, Math.min(255, this.r[i] * mr));
    this.g[i] = Math.max(0, Math.min(255, this.g[i] * mg));
    this.b[i] = Math.max(0, Math.min(255, this.b[i] * mb));
  }

  /** Draws a wrapped rectangle with optional height beveling and specular roughness. */
  drawBeveledRect(
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    cr: number,
    cg: number,
    cb: number,
    baseHeight: number,
    bevelPx: number,
    bevelDepth: number,
    roughVal: number,
    alpha = 1,
    edgeHighlight = 0.08,
  ): void {
    const bw = Math.max(1, Math.round(rw));
    const bh = Math.max(1, Math.round(rh));
    const bv = Math.max(0, bevelPx);

    for (let dy = 0; dy < bh; dy++) {
      for (let dx = 0; dx < bw; dx++) {
        const distEdge = Math.min(dx, dy, bw - 1 - dx, bh - 1 - dy);
        let h = baseHeight;
        let shade = 1;
        if (bv > 0 && distEdge < bv) {
          const t = (distEdge + 0.5) / bv;
          h = baseHeight - bevelDepth * (1 - t);
          // Subtle top-left bevel catchlight
          const isTopOrLeft = dy < bv || dx < bv;
          const isBotOrRight = dy >= bh - bv || dx >= bw - bv;
          if (isTopOrLeft && !isBotOrRight) shade += edgeHighlight * (1 - t);
          if (isBotOrRight && !isTopOrLeft) shade -= edgeHighlight * 1.4 * (1 - t);
        }
        const x = rx + dx;
        const y = ry + dy;
        this.blendPixel(
          x,
          y,
          Math.min(255, Math.max(0, cr * shade)),
          Math.min(255, Math.max(0, cg * shade)),
          Math.min(255, Math.max(0, cb * shade)),
          alpha,
          Math.max(0, Math.min(1, h)),
          'mix',
          roughVal,
        );
        if (alpha > 0.7) {
          this.dampenEmissive(x, y, 1 - alpha);
        }
      }
    }
  }

  /** Draws a soft wrapped circular bump/pit (rivets, bullet holes, bolts). */
  drawRivet(
    cx: number,
    cy: number,
    radius: number,
    cr: number,
    cg: number,
    cb: number,
    heightBoost: number,
    roughVal = 0.35,
  ): void {
    const r = Math.max(1, radius);
    const ri = Math.ceil(r + 1);
    for (let dy = -ri; dy <= ri; dy++) {
      for (let dx = -ri; dx <= ri; dx++) {
        const dist = Math.hypot(dx, dy);
        if (dist <= r) {
          const dome = Math.sqrt(Math.max(0, 1 - (dist / r) * (dist / r)));
          const x = cx + dx;
          const y = cy + dy;
          const i = this.idx(x, y);
          const newH = Math.max(0, Math.min(1, this.h[i] + heightBoost * dome));
          const shade = 0.85 + 0.35 * dome;
          this.blendPixel(x, y, cr * shade, cg * shade, cb * shade, 0.92, newH, 'replace', roughVal);
        } else if (dist <= r + 1.1) {
          // Dark AO ring around rivet base
          const x = cx + dx;
          const y = cy + dy;
          this.multiplyColor(x, y, 0.65, 0.65, 0.65);
          const i = this.idx(x, y);
          this.h[i] = Math.max(0, this.h[i] - 0.06);
        }
      }
    }
  }

  /** Produces a grayscale RGBA visualization of the heightmap for inspection. */
  toHeightImageData(): Uint8ClampedArray {
    const out = new Uint8ClampedArray(this.size * 4);
    for (let i = 0; i < this.size; i++) {
      const v = Math.max(0, Math.min(255, Math.round(this.h[i] * 255)));
      const p = i * 4;
      out[p] = v;
      out[p + 1] = v;
      out[p + 2] = v;
      out[p + 3] = 255;
    }
    return out;
  }
}
