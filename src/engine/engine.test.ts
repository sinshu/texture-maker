import { describe, expect, it } from 'vitest';
import {
  ALL_ARCHETYPES,
  composeBatch,
  composeProgram,
  renderProgram,
} from './index.ts';
import { periodicFbm, periodicRidgedFbm, periodicValueNoise, periodicWorley } from './noise.ts';

describe('Periodic seamless noise primitives', () => {
  it('wraps identically across u=0/1 and v=0/1 boundaries', () => {
    for (let i = 0; i < 10; i++) {
      const t = i / 10;
      expect(periodicValueNoise(0, t, 4, 8, 42)).toBeCloseTo(periodicValueNoise(1, t, 4, 8, 42), 10);
      expect(periodicValueNoise(t, 0, 4, 8, 42)).toBeCloseTo(periodicValueNoise(t, 1, 4, 8, 42), 10);
      expect(periodicFbm(0, t, 3, 6, 4, 0.55, 99)).toBeCloseTo(periodicFbm(1, t, 3, 6, 4, 0.55, 99), 10);
      expect(periodicRidgedFbm(t, 0, 3, 6, 4, 0.5, 77)).toBeCloseTo(periodicRidgedFbm(t, 1, 3, 6, 4, 0.5, 77), 10);

      const w0 = periodicWorley(0, t, 5, 5, 0.85, 123);
      const w1 = periodicWorley(1, t, 5, 5, 0.85, 123);
      expect(w0.f1).toBeCloseTo(w1.f1, 10);
      expect(w0.edge).toBeCloseTo(w1.edge, 10);
      expect(w0.cellHash).toBe(w1.cellHash);
    }
  });
});

describe('Procedural TextureProgram engine', () => {
  it('reproduces bit-identical pixels from serialized JSON TextureProgram', () => {
    const program = composeProgram({
      width: 64,
      height: 128,
      seed: 19931210,
      archetype: 'brick_fortress',
    });

    const json = JSON.stringify(program);
    const parsed = JSON.parse(json);

    const resA = renderProgram(program);
    const resB = renderProgram(parsed);

    expect(resA.width).toBe(64);
    expect(resA.height).toBe(128);
    expect(resA.rgba.length).toBe(64 * 128 * 4);
    expect(resA.rgba).toEqual(resB.rgba);
  });

  it('renders every archetype across 64x128, 64x64, 128x128, and custom sizes without errors', () => {
    const sizes: readonly [number, number][] = [
      [64, 128],
      [64, 64],
      [128, 128],
      [96, 80],
    ];

    for (const archetype of ALL_ARCHETYPES) {
      for (const [w, h] of sizes) {
        const prog = composeProgram({ width: w, height: h, seed: 4242, archetype });
        const result = renderProgram(prog);
        expect(result.rgba.length).toBe(w * h * 4);

        // Verify non-trivial visual variance (not blank or solid color)
        let minLum = 255;
        let maxLum = 0;
        for (let i = 0; i < result.rgba.length; i += 4) {
          const lum = 0.299 * result.rgba[i] + 0.587 * result.rgba[i + 1] + 0.114 * result.rgba[i + 2];
          if (lum < minLum) minLum = lum;
          if (lum > maxLum) maxLum = lum;
        }
        expect(maxLum - minLum).toBeGreaterThan(35);
      }
    }
  });

  it('generates diverse batches deterministically when batchSeed is provided', () => {
    const batch1 = composeBatch(ALL_ARCHETYPES.length, { sizeMode: 'mixed', batchSeed: 777 });
    const batch2 = composeBatch(ALL_ARCHETYPES.length, { sizeMode: 'mixed', batchSeed: 777 });

    expect(JSON.stringify(batch1)).toBe(JSON.stringify(batch2));
    // All distinct archetypes should appear in a full-size batch
    const uniqueArchetypes = new Set(batch1.map((p) => p.archetype));
    expect(uniqueArchetypes.size).toBe(ALL_ARCHETYPES.length);
  });
});
