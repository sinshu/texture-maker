/**
 * Deterministic PRNG (Mulberry32) with string hashing and forking support.
 * Ensures that any TextureProgram produces bit-identical output across runs.
 */

export function hashSeed(input: string | number): number {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return (input >>> 0) || 1;
  }
  const str = String(input);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

export class SeededRng {
  private state: number;

  constructor(seed: number | string) {
    this.state = hashSeed(seed);
  }

  /** Returns a float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns an integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }

  /** Returns a float in [min, max). */
  float(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Returns true with probability p in [0, 1]. */
  chance(p: number): boolean {
    return this.next() < p;
  }

  /** Picks a random element from a non-empty array. */
  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }

  /** Picks an element using relative weights. */
  weightedPick<T>(items: readonly { item: T; weight: number }[]): T {
    let total = 0;
    for (const entry of items) {
      total += Math.max(0, entry.weight);
    }
    if (total <= 0) return items[0].item;
    let r = this.next() * total;
    for (const entry of items) {
      r -= Math.max(0, entry.weight);
      if (r <= 0) return entry.item;
    }
    return items[items.length - 1].item;
  }

  /** Creates an independent child RNG derived from this RNG + optional salt. */
  fork(salt = 0): SeededRng {
    const childSeed = (Math.floor(this.next() * 0xffffffff) ^ Math.imul(salt | 0, 0x9e3779b1)) >>> 0;
    return new SeededRng(childSeed);
  }

  /** Returns a deterministic sub-seed integer suitable for embedding in TextureOp JSON. */
  nextSeed(): number {
    return (Math.floor(this.next() * 0x7fffffff) + 1) >>> 0;
  }
}
