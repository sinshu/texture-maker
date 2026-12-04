/**
 * Strictly periodic (torus-seamless) 2D noise primitives.
 * Every function wraps seamlessly at u=0..1 and v=0..1 for any integer period,
 * guaranteeing zero edge discontinuities when textures are tiled.
 */

function modInt(n: number, m: number): number {
  const r = n % m;
  return r < 0 ? r + m : r;
}

export function hash2i(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Periodic 2D value noise in [0, 1].
 * u, v are normalized coordinates in [0, 1).
 */
export function periodicValueNoise(
  u: number,
  v: number,
  periodX: number,
  periodY: number,
  seed: number,
): number {
  const px = Math.max(1, Math.round(periodX));
  const py = Math.max(1, Math.round(periodY));
  const x = u * px;
  const y = v * py;
  const ix0 = Math.floor(x);
  const iy0 = Math.floor(y);
  const fx = smoothstep(x - ix0);
  const fy = smoothstep(y - iy0);

  const x0 = modInt(ix0, px);
  const x1 = modInt(ix0 + 1, px);
  const y0 = modInt(iy0, py);
  const y1 = modInt(iy0 + 1, py);

  const v00 = hash2i(x0, y0, seed);
  const v10 = hash2i(x1, y0, seed);
  const v01 = hash2i(x0, y1, seed);
  const v11 = hash2i(x1, y1, seed);

  const top = v00 + (v10 - v00) * fx;
  const bot = v01 + (v11 - v01) * fx;
  return top + (bot - top) * fy;
}

/**
 * Periodic multi-octave Fractal Brownian Motion in [0, 1].
 */
export function periodicFbm(
  u: number,
  v: number,
  basePeriodX: number,
  basePeriodY: number,
  octaves: number,
  persistence: number,
  seed: number,
): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let px = Math.max(1, Math.round(basePeriodX));
  let py = Math.max(1, Math.round(basePeriodY));

  for (let o = 0; o < octaves; o++) {
    sum += periodicValueNoise(u, v, px, py, seed + o * 1013) * amp;
    norm += amp;
    amp *= persistence;
    px *= 2;
    py *= 2;
  }
  return sum / norm;
}

/**
 * Periodic ridged FBM in [0, 1]. Sharp creases great for marble veins, stone cracks, and flesh.
 */
export function periodicRidgedFbm(
  u: number,
  v: number,
  basePeriodX: number,
  basePeriodY: number,
  octaves: number,
  persistence: number,
  seed: number,
): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let px = Math.max(1, Math.round(basePeriodX));
  let py = Math.max(1, Math.round(basePeriodY));

  for (let o = 0; o < octaves; o++) {
    const n = periodicValueNoise(u, v, px, py, seed + o * 1619);
    const r = 1 - Math.abs(n * 2 - 1);
    sum += r * r * amp;
    norm += amp;
    amp *= persistence;
    px *= 2;
    py *= 2;
  }
  return sum / norm;
}

export interface WorleySample {
  /** Distance to closest feature point (approx 0..1). */
  f1: number;
  /** Distance to second closest feature point. */
  f2: number;
  /** Distance to Voronoi cell border (f2 - f1). */
  edge: number;
  /** Deterministic per-cell hash in [0, 1). */
  cellHash: number;
}

/**
 * Periodic 2D Worley (cellular / Voronoi) noise.
 * Wraps seamlessly across u=0..1 and v=0..1.
 */
export function periodicWorley(
  u: number,
  v: number,
  cellsX: number,
  cellsY: number,
  jitter: number,
  seed: number,
): WorleySample {
  const cxCount = Math.max(1, Math.round(cellsX));
  const cyCount = Math.max(1, Math.round(cellsY));
  const x = u * cxCount;
  const y = v * cyCount;
  const baseIx = Math.floor(x);
  const baseIy = Math.floor(y);

  let f1 = 1e9;
  let f2 = 1e9;
  let bestHash = 0;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const ix = baseIx + dx;
      const iy = baseIy + dy;
      const wx = modInt(ix, cxCount);
      const wy = modInt(iy, cyCount);

      const rx = 0.5 + (hash2i(wx, wy, seed + 17) - 0.5) * jitter;
      const ry = 0.5 + (hash2i(wx, wy, seed + 53) - 0.5) * jitter;

      const px = ix + rx;
      const py = iy + ry;
      const ddx = px - x;
      const ddy = py - y;
      const d = Math.hypot(ddx, ddy);

      if (d < f1) {
        f2 = f1;
        f1 = d;
        bestHash = hash2i(wx, wy, seed + 97);
      } else if (d < f2) {
        f2 = d;
      }
    }
  }

  return {
    f1,
    f2,
    edge: f2 - f1,
    cellHash: bestHash,
  };
}
