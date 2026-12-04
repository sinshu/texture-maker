import {
  hash2i,
  periodicFbm,
  periodicRidgedFbm,
  periodicValueNoise,
  periodicWorley,
} from './noise.ts';
import type {
  OpArmoredDoor,
  OpBaseCircuitWall,
  OpBaseCobble,
  OpBaseLavaRock,
  OpBulletHoles,
  OpChainFence,
  OpStencilMark,
  OpVerticalRibs,
  OpWallSwitch,
} from './ops.ts';
import { sampleRamp } from './palette.ts';
import { SeededRng } from './rng.ts';
import type { Surface } from './surface.ts';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function modFloat(a: number, n: number): number {
  return ((a % n) + n) % n;
}

function fineGrit(x: number, y: number, w: number, h: number, seed: number): number {
  const wx = ((x % w) + w) % w;
  const wy = ((y % h) + h) % h;
  return hash2i(wx, wy, seed) - 0.5;
}

// Compact 3x5 industrial military stencil glyph bitmaps (each row is 3 bits)
const STENCIL_GLYPHS: Record<string, readonly number[]> = {
  '0': [0b111, 0b101, 0b101, 0b101, 0b111],
  '1': [0b010, 0b110, 0b010, 0b010, 0b111],
  '2': [0b111, 0b001, 0b111, 0b100, 0b111],
  '3': [0b111, 0b001, 0b111, 0b001, 0b111],
  '4': [0b101, 0b101, 0b111, 0b001, 0b001],
  '5': [0b111, 0b100, 0b111, 0b001, 0b111],
  '6': [0b111, 0b100, 0b111, 0b101, 0b111],
  '7': [0b111, 0b001, 0b010, 0b010, 0b010],
  '8': [0b111, 0b101, 0b111, 0b101, 0b111],
  '9': [0b111, 0b101, 0b111, 0b001, 0b111],
  A: [0b010, 0b101, 0b111, 0b101, 0b101],
  B: [0b110, 0b101, 0b110, 0b101, 0b110],
  C: [0b111, 0b100, 0b100, 0b100, 0b111],
  D: [0b110, 0b101, 0b101, 0b101, 0b110],
  E: [0b111, 0b100, 0b110, 0b100, 0b111],
  F: [0b111, 0b100, 0b110, 0b100, 0b100],
  G: [0b111, 0b100, 0b101, 0b101, 0b111],
  H: [0b101, 0b101, 0b111, 0b101, 0b101],
  I: [0b111, 0b010, 0b010, 0b010, 0b111],
  K: [0b101, 0b101, 0b110, 0b101, 0b101],
  L: [0b100, 0b100, 0b100, 0b100, 0b111],
  M: [0b101, 0b111, 0b111, 0b101, 0b101],
  N: [0b111, 0b101, 0b101, 0b101, 0b101],
  O: [0b111, 0b101, 0b101, 0b101, 0b111],
  P: [0b111, 0b101, 0b111, 0b100, 0b100],
  R: [0b110, 0b101, 0b110, 0b101, 0b101],
  S: [0b111, 0b100, 0b111, 0b001, 0b111],
  T: [0b111, 0b010, 0b010, 0b010, 0b010],
  U: [0b101, 0b101, 0b101, 0b101, 0b111],
  V: [0b101, 0b101, 0b101, 0b101, 0b010],
  W: [0b101, 0b101, 0b111, 0b111, 0b101],
  X: [0b101, 0b101, 0b010, 0b101, 0b101],
  '-': [0b000, 0b000, 0b111, 0b000, 0b000],
  ' ': [0b000, 0b000, 0b000, 0b000, 0b000],
};

/**
 * Scorched obsidian basalt plates split by deep glowing magma fissures (ROCKRED / SP_HOT).
 */
export function execBaseLavaRock(s: Surface, op: OpBaseLavaRock): void {
  const w = s.width;
  const h = s.height;
  const cx = Math.max(2, Math.round(op.cellsX));
  const cy = Math.max(2, Math.round(op.cellsY));

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const warpX = (periodicFbm(u, v, 3, Math.max(3, Math.round((3 * h) / w)), 4, 0.58, op.seed + 11) - 0.5) * 0.14;
      const warpY = (periodicFbm(u, v, 3, Math.max(3, Math.round((3 * h) / w)), 4, 0.58, op.seed + 37) - 0.5) * 0.14;
      const wu = modFloat(u + warpX, 1);
      const wv = modFloat(v + warpY, 1);

      const cell = periodicWorley(wu, wv, cx, cy, 0.9, op.seed + 5);
      const crag = periodicRidgedFbm(wu, wv, cx * 2, cy * 2, 4, 0.56, op.seed + 71);
      const ash = periodicFbm(u, v, 4, Math.max(4, Math.round((4 * h) / w)), 3, 0.55, op.seed + 109);
      const grit = fineGrit(x, y, w, h, op.seed + 193);

      const i = y * w + x;
      const fissureT = clamp01(1 - cell.edge / Math.max(0.03, op.fissureWidth));
      if (fissureT > 0.02) {
        // Smoldering crust cools at edges, hot magma core inside narrow fissure center
        const heat = Math.pow(fissureT, 1.35) * (0.65 + 0.35 * crag);
        const [mr, mg, mb] = sampleRamp(op.magmaRamp, clamp01(0.18 + heat * 0.78));
        const [rr, rg, rb] = sampleRamp(op.rockRamp, clamp01(0.2 + ash * 0.25));
        const mix = clamp01(fissureT * 1.15);
        s.r[i] = rr * (1 - mix) + mr * mix;
        s.g[i] = rg * (1 - mix) + mg * mix;
        s.b[i] = rb * (1 - mix) + mb * mix;
        s.h[i] = clamp01(0.42 - fissureT * 0.28 + crag * 0.08);
        s.rough[i] = 0.75;
        s.addEmissive(x, y, mr, mg, mb, heat * op.glowIntensity * 0.85);
      } else {
        const rockT = clamp01(
          0.16 +
            (cell.cellHash - 0.5) * 0.18 +
            crag * 0.26 +
            (ash - 0.5) * 0.2 +
            grit * 0.16,
        );
        const [rr, rg, rb] = sampleRamp(op.rockRamp, rockT);
        s.r[i] = rr;
        s.g[i] = rg;
        s.b[i] = rb;
        s.h[i] = clamp01(0.46 + crag * 0.24 + (cell.cellHash - 0.5) * 0.08 + grit * 0.05);
        s.rough[i] = 0.94;
      }
    }
  }
}

/**
 * Irregular medieval cobble / dungeon fieldstone wall (SP_ROCK / ASHWALL).
 */
export function execBaseCobble(s: Surface, op: OpBaseCobble): void {
  const w = s.width;
  const h = s.height;
  const cx = Math.max(2, Math.round(op.cellsX));
  const cy = Math.max(2, Math.round(op.cellsY));

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const warpX = (periodicFbm(u, v, cx, cy, 3, 0.55, op.seed + 13) - 0.5) * 0.06;
      const warpY = (periodicFbm(u, v, cx, cy, 3, 0.55, op.seed + 41) - 0.5) * 0.06;
      const wu = modFloat(u + warpX, 1);
      const wv = modFloat(v + warpY, 1);

      const cell = periodicWorley(wu, wv, cx, cy, 0.82, op.seed + 3);
      const macro = periodicFbm(u, v, 2, Math.max(2, Math.round((2 * h) / w)), 3, 0.58, op.seed + 79);
      const stoneGrain = periodicFbm(u, v, cx * 2, cy * 2, 3, 0.6, op.seed + 127);
      const grit = fineGrit(x, y, w, h, op.seed + 211);

      const i = y * w + x;
      if (cell.edge < op.mortarWidth) {
        const [mr, mg, mb] = sampleRamp(op.mortarRamp, clamp01(0.18 + stoneGrain * 0.18 + grit * 0.14));
        s.r[i] = mr;
        s.g[i] = mg;
        s.b[i] = mb;
        s.h[i] = clamp01(0.24 + stoneGrain * 0.08);
        s.rough[i] = 0.96;
      } else {
        const bevel = clamp01((cell.edge - op.mortarWidth) / 0.14);
        const dome = clamp01(1 - cell.f1 * 0.85);
        const shadeT = clamp01(
          0.36 +
            (cell.cellHash - 0.5) * op.colorJitter +
            (macro - 0.5) * 0.24 +
            (stoneGrain - 0.5) * 0.26 +
            dome * 0.14 +
            grit * 0.18,
        );
        const [sr, sg, sb] = sampleRamp(op.ramp, shadeT);
        s.r[i] = sr;
        s.g[i] = sg;
        s.b[i] = sb;
        s.h[i] = clamp01(0.4 + Math.sqrt(bevel) * 0.2 + dome * 0.14 + (stoneGrain - 0.5) * 0.1 + grit * 0.045);
        s.rough[i] = clamp01(Math.max(0.84, op.roughness + grit * 0.1));
      }
    }
  }
}

/**
 * Dense retro DOS electronic circuit backplane & server rack wall (TEKWALL4 / COMPWERD).
 */
export function execBaseCircuitWall(s: Surface, op: OpBaseCircuitWall): void {
  const w = s.width;
  const h = s.height;
  const rng = new SeededRng(op.seed);

  // 1. Dark brushed substrate + fine bus grid
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const wear = periodicFbm(u, v, 3, Math.max(3, Math.round((3 * h) / w)), 3, 0.55, op.seed + 17);
      const grit = fineGrit(x, y, w, h, op.seed + 59);
      const busLine = (x % 4 === 0 || y % 6 === 0) ? 0.06 : 0;
      const shadeT = clamp01(0.24 + (wear - 0.5) * 0.22 + busLine + grit * 0.12);
      const [br, bg, bb] = sampleRamp(op.boardRamp, shadeT);
      const i = y * w + x;
      s.r[i] = br;
      s.g[i] = bg;
      s.b[i] = bb;
      s.h[i] = clamp01(0.36 + busLine * 0.6 + grit * 0.025);
      s.rough[i] = 0.72;
    }
  }

  // 2. Orthogonal metallic PCB bus traces (wrapped cleanly)
  const traceCount = Math.max(6, Math.round(((w + h) / 16) * op.density));
  const [tr, tg, tb] = sampleRamp(op.traceRamp, 0.52);
  for (let t = 0; t < traceCount; t++) {
    const horiz = rng.chance(0.5);
    let x = rng.int(0, w - 1);
    let y = rng.int(0, h - 1);
    const len = rng.int(10, Math.round(Math.max(w, h) * 0.6));
    let dx = horiz ? 1 : 0;
    let dy = horiz ? 0 : 1;

    for (let step = 0; step < len; step++) {
      s.blendPixel(x, y, tr, tg, tb, 0.82, 0.48, 'max', 0.52);
      if (step === Math.floor(len * 0.5) && rng.chance(0.55)) {
        // 90-degree dogleg turn
        const tmp = dx;
        dx = dy;
        dy = tmp;
      }
      x += dx;
      y += dy;
    }
    // Via solder pad at trace end
    s.blendPixel(x, y, tr * 1.15, tg * 1.15, tb * 1.15, 0.9, 0.54, 'max', 0.45);
  }

  // 3. IC chips, heat-sink modules & rack cards
  const chipCount = Math.max(8, Math.round(((w * h) / 512) * op.density));
  for (let c = 0; c < chipCount; c++) {
    const cw = rng.pick([6, 8, 10, 14, 18]);
    const ch = rng.pick([6, 8, 12, 16]);
    const x0 = rng.int(0, w - 1);
    const y0 = rng.int(0, h - 1);
    const isHeatsink = rng.chance(0.32);

    const [cr, cg, cb] = sampleRamp(isHeatsink ? op.traceRamp : 'metal_dark', rng.float(0.32, 0.5));
    s.drawBeveledRect(x0, y0, cw, ch, cr, cg, cb, 0.62, 1, 0.1, 0.62, 0.96, 0.05);

    if (isHeatsink) {
      // Cooling fins
      for (let fy = 1; fy < ch - 1; fy += 2) {
        for (let fx = 1; fx < cw - 1; fx++) {
          s.multiplyColor(x0 + fx, y0 + fy, 0.62, 0.62, 0.62);
          s.h[s.idx(x0 + fx, y0 + fy)] = 0.42;
        }
      }
    } else {
      // IC pins along left/right edges
      const [pr, pg, pb] = sampleRamp(op.traceRamp, 0.68);
      for (let py = 1; py < ch - 1; py += 2) {
        s.blendPixel(x0 - 1, y0 + py, pr, pg, pb, 0.85, 0.5, 'max', 0.45);
        s.blendPixel(x0 + cw, y0 + py, pr, pg, pb, 0.85, 0.5, 'max', 0.45);
      }
      // Occasional tiny status LED on rack module
      if (rng.chance(0.34)) {
        const [lr, lg, lb] = sampleRamp(op.ledRamp, 0.86);
        const lx = x0 + 2;
        const ly = y0 + 2;
        s.blendPixel(lx, ly, lr, lg, lb, 1, 0.66, 'replace', 0.3);
        s.addEmissive(lx, ly, lr, lg, lb, 0.65);
      }
    }
  }
}

/**
 * Heavy armored bulkhead door / sliding blast gate (BIGDOOR2 / BIGDOOR4 / DOOR3).
 */
export function execArmoredDoor(s: Surface, op: OpArmoredDoor): void {
  const w = s.width;
  const h = s.height;
  const frameX = Math.max(4, Math.round(w * 0.11));
  const frameY = Math.max(4, Math.round(h * 0.065));

  // Outer heavy door casing
  const [tr, tg, tb] = sampleRamp(op.trimRamp, 0.42);
  s.drawBeveledRect(0, 0, w, frameY, tr, tg, tb, 0.72, 1.5, 0.12, 0.68, 0.98, 0.05);
  s.drawBeveledRect(0, h - frameY, w, frameY, tr, tg, tb, 0.72, 1.5, 0.12, 0.68, 0.98, 0.05);
  s.drawBeveledRect(0, 0, frameX, h, tr, tg, tb, 0.74, 1.5, 0.12, 0.68, 0.98, 0.05);
  s.drawBeveledRect(w - frameX, 0, frameX, h, tr, tg, tb, 0.74, 1.5, 0.12, 0.68, 0.98, 0.05);

  // Recessed armored door leaves
  const ix0 = frameX;
  const iy0 = frameY;
  const iw = Math.max(12, w - frameX * 2);
  const ih = Math.max(12, h - frameY * 2);
  const midX = ix0 + Math.floor(iw * 0.5);
  const midY = iy0 + Math.floor(ih * 0.5);

  for (let dy = 0; dy < ih; dy++) {
    for (let dx = 0; dx < iw; dx++) {
      const x = ix0 + dx;
      const y = iy0 + dy;
      const u = x / w;
      const v = y / h;

      const wear = periodicFbm(u, v, 4, Math.max(4, Math.round((4 * h) / w)), 3, 0.58, op.seed + 23);
      const grit = fineGrit(x, y, w, h, op.seed + 89);

      // Interlocking seam line (vertical or horizontal)
      let seamDist = 999;
      if (op.split === 'vertical') {
        const tooth = op.style === 'chevron_lock' && Math.abs(y - midY) < ih * 0.2 ? Math.round((ih * 0.12 - Math.abs(y - midY) * 0.6)) : 0;
        seamDist = Math.abs(x - (midX + (tooth > 0 ? tooth : 0)));
      } else {
        const tooth = op.style === 'chevron_lock' && Math.abs(x - midX) < iw * 0.22 ? Math.round((iw * 0.12 - Math.abs(x - midX) * 0.5)) : 0;
        seamDist = Math.abs(y - (midY + (tooth > 0 ? tooth : 0)));
      }

      const borderDist = Math.min(dx, dy, iw - 1 - dx, ih - 1 - dy);
      let hVal = 0.52 + (wear - 0.5) * 0.06 + grit * 0.03;
      let shadeT = 0.42 + (wear - 0.5) * 0.24 + grit * 0.15;

      // Inset armor coffers / horizontal structural ribs
      if (op.style === 'ribbed_gate') {
        const ribPhase = (dy % Math.max(6, Math.round(ih / 8)));
        if (ribPhase <= 1) {
          hVal += 0.1;
          shadeT += 0.08;
        } else if (ribPhase === 2) {
          hVal -= 0.08;
          shadeT -= 0.1;
        }
      } else {
        // Recessed upper/lower armor panels on each leaf
        const margin = Math.max(3, Math.round(Math.min(iw, ih) * 0.14));
        const inUpper = dy >= margin && dy < Math.floor(ih * 0.44) && dx >= margin && dx < iw - margin;
        const inLower = dy >= Math.floor(ih * 0.56) && dy < ih - margin && dx >= margin && dx < iw - margin;
        if (inUpper || inLower) {
          hVal -= 0.09;
          shadeT -= 0.07;
        }
      }

      if (borderDist <= 1) {
        hVal = 0.26;
        shadeT = 0.16;
      } else if (seamDist < 1.1) {
        hVal = 0.22;
        shadeT = 0.14;
      } else if (seamDist < 2.2) {
        shadeT += 0.07;
      }

      const [dr, dg, db] = sampleRamp(op.doorRamp, clamp01(shadeT));
      s.blendPixel(x, y, dr, dg, db, 1, clamp01(hVal), 'replace', 0.64);
      s.dampenEmissive(x, y, 0);
    }
  }

  // Heavy lock-bolts along door jambs
  const [br, bg, bb] = sampleRamp(op.trimRamp, 0.62);
  const boltRows = [0.22, 0.5, 0.78];
  for (const frac of boltRows) {
    const by = Math.round(h * frac);
    s.drawRivet(Math.floor(frameX * 0.5), by, 1.3, br, bg, bb, 0.1, 0.55);
    s.drawRivet(w - 1 - Math.floor(frameX * 0.5), by, 1.3, br, bg, bb, 0.1, 0.55);
  }

  // Small lock status indicator centered in top frame
  const [ar, ag, ab] = sampleRamp(op.accentRamp, 0.84);
  const indW = Math.max(4, Math.round(w * 0.14));
  const indX = Math.round((w - indW) * 0.5);
  const indY = Math.max(1, Math.floor(frameY * 0.5) - 1);
  for (let dy = 0; dy < 2; dy++) {
    for (let dx = 0; dx < indW; dx++) {
      s.blendPixel(indX + dx, indY + dy, ar, ag, ab, 1, 0.68, 'replace', 0.4);
      s.addEmissive(indX + dx, indY + dy, ar, ag, ab, 0.55);
    }
  }
}

/**
 * Classic Doom recessed wall switch / lever / keycard / demon eye panel (SW1* series).
 */
export function execWallSwitch(s: Surface, op: OpWallSwitch): void {
  const w = s.width;
  const h = s.height;
  const sw = Math.max(16, Math.round(op.w * w));
  const sh = Math.max(16, Math.round(op.h * h));
  const x0 = Math.round(op.cx * w - sw * 0.5);
  const y0 = Math.round(op.cy * h - sh * 0.5);

  // Outer mounting housing
  const [hr, hg, hb] = sampleRamp(op.housingRamp, 0.44);
  s.drawBeveledRect(x0, y0, sw, sh, hr, hg, hb, 0.7, 1.6, 0.12, 0.65, 1, 0.05);

  const pad = Math.max(3, Math.round(Math.min(sw, sh) * 0.16));
  const ix0 = x0 + pad;
  const iy0 = y0 + pad;
  const iw = Math.max(6, sw - pad * 2);
  const ih = Math.max(6, sh - pad * 2);

  // Dark recessed switch cavity
  s.drawBeveledRect(ix0, iy0, iw, ih, 18, 19, 20, 0.24, 1, 0.08, 0.86, 1, 0.03);

  const [indR, indG, indB] = sampleRamp(op.indicatorRamp, op.active ? 0.86 : 0.42);
  const cx = ix0 + Math.floor(iw * 0.5);
  const cy = iy0 + Math.floor(ih * 0.5);

  if (op.style === 'lever') {
    // Vertical mechanical slot
    const slotW = Math.max(2, Math.round(iw * 0.24));
    s.drawBeveledRect(cx - Math.floor(slotW * 0.5), iy0 + 2, slotW, Math.max(4, ih - 4), 10, 10, 11, 0.12, 0, 0, 0.95, 1, 0);
    // Lever arm & handle bar (up if active, down if inactive)
    const knobY = op.active ? iy0 + Math.round(ih * 0.3) : iy0 + Math.round(ih * 0.7);
    const armTop = Math.min(cy, knobY);
    const armH = Math.max(3, Math.abs(knobY - cy) + 2);
    const [mr, mg, mb] = sampleRamp('metal_steel', 0.56);
    s.drawBeveledRect(cx - 1, armTop, 3, armH, mr, mg, mb, 0.72, 1, 0.08, 0.48, 1, 0.06);
    const handleW = Math.max(6, Math.round(iw * 0.68));
    s.drawBeveledRect(cx - Math.floor(handleW * 0.5), knobY - 2, handleW, 4, indR, indG, indB, 0.84, 1, 0.1, 0.5, 1, 0.06);
  } else if (op.style === 'push_button') {
    const bw = Math.max(6, Math.round(iw * 0.62));
    const bh = Math.max(5, Math.round(ih * 0.48));
    s.drawBeveledRect(cx - Math.floor(bw * 0.5), cy - Math.floor(bh * 0.5), bw, bh, indR, indG, indB, 0.74, 1.2, 0.12, 0.55, 1, 0.06);
    if (op.active) {
      for (let dy = -Math.floor(bh * 0.35); dy <= Math.floor(bh * 0.35); dy++) {
        for (let dx = -Math.floor(bw * 0.35); dx <= Math.floor(bw * 0.35); dx++) {
          s.addEmissive(cx + dx, cy + dy, indR, indG, indB, 0.48);
        }
      }
    }
  } else if (op.style === 'keycard') {
    // Vertical magnetic stripe reader slot + status bar
    const slotX = ix0 + Math.round(iw * 0.65);
    s.drawBeveledRect(slotX, iy0 + 2, 2, Math.max(4, ih - 4), 8, 8, 9, 0.12, 0, 0, 0.95, 1, 0);
    const ledX = ix0 + Math.round(iw * 0.25);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        s.blendPixel(ledX + dx, cy + dy, indR, indG, indB, 1, 0.62, 'replace', 0.4);
        s.addEmissive(ledX + dx, cy + dy, indR, indG, indB, 0.58);
      }
    }
  } else {
    // Gothic demon eye switch (SW1SATYR / SW1LION vibe)
    const rx = Math.max(3, iw * 0.42);
    const ry = Math.max(3, ih * 0.34);
    for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) {
      for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx++) {
        const nx = dx / rx;
        const ny = dy / ry;
        // Almond eye contour
        const eyeDist = Math.abs(ny) + nx * nx * 0.85;
        if (eyeDist <= 0.95) {
          const isPupil = Math.abs(nx) < 0.18 && Math.abs(ny) < 0.72;
          const x = cx + dx;
          const y = cy + dy;
          if (isPupil) {
            s.blendPixel(x, y, 10, 6, 6, 1, 0.5, 'replace', 0.4);
          } else {
            const iris = clamp01(1 - eyeDist);
            s.blendPixel(x, y, indR * (0.55 + 0.45 * iris), indG * (0.55 + 0.45 * iris), indB * (0.55 + 0.45 * iris), 1, 0.64, 'replace', 0.4);
            s.addEmissive(x, y, indR, indG, indB, 0.48 * iris);
          }
        }
      }
    }
  }

  // Corner mounting rivets
  const [rr, rg, rb] = sampleRamp(op.housingRamp, 0.64);
  s.drawRivet(x0 + 2, y0 + 2, 0.95, rr, rg, rb, 0.08, 0.55);
  s.drawRivet(x0 + sw - 3, y0 + 2, 0.95, rr, rg, rb, 0.08, 0.55);
  s.drawRivet(x0 + 2, y0 + sh - 3, 0.95, rr, rg, rb, 0.08, 0.55);
  s.drawRivet(x0 + sw - 3, y0 + sh - 3, 0.95, rr, rg, rb, 0.08, 0.55);
}

/**
 * Architectural vertical support pillars / gothic pilasters / steel I-beams (SUPPORT2 / SUPPORT3).
 * Seamlessly wraps at x=0 so tiled walls exhibit rhythmic structural columns.
 */
export function execVerticalRibs(s: Surface, op: OpVerticalRibs): void {
  const w = s.width;
  const h = s.height;
  const count = Math.max(1, Math.round(op.count));
  const step = w / count;
  const ribW = Math.max(5, Math.round(op.widthPx));
  const halfW = ribW * 0.5;

  for (let k = 0; k < count; k++) {
    const center = Math.round((k + op.offset) * step);

    // Subtle side shadow on underlying wall
    for (let y = 0; y < h; y++) {
      s.multiplyColor(center + Math.ceil(halfW) + 1, y, 0.72, 0.72, 0.72);
      s.multiplyColor(center + Math.ceil(halfW) + 2, y, 0.86, 0.86, 0.86);
    }

    for (let y = 0; y < h; y++) {
      const v = y / h;
      for (let dx = -Math.floor(halfW); dx <= Math.ceil(halfW) - 1; dx++) {
        const x = center + dx;
        const u = s.wrapX(x) / w;
        const t = (dx + halfW) / Math.max(1, ribW - 1); // 0..1 across pillar width
        const distEdge = Math.min(t, 1 - t) * ribW;
        const wear = periodicFbm(u, v, 6, Math.max(6, Math.round((6 * h) / w)), 3, 0.55, op.seed + 19);
        const grit = fineGrit(x, y, w, h, op.seed + 71);

        let hVal = 0.68;
        let shadeT = 0.44 + (wear - 0.5) * 0.22 + grit * 0.14;

        if (op.style === 'fluted_stone') {
          // Classical vertical stone flutes
          const flutes = 0.5 + 0.5 * Math.cos(t * Math.PI * 4);
          hVal = 0.62 + flutes * 0.14;
          shadeT = 0.38 + flutes * 0.16 + (wear - 0.5) * 0.22 + grit * 0.16;
        } else if (op.style === 'i_beam') {
          // Raised flanges on left/right, recessed web in middle
          const isFlange = distEdge < Math.max(1.5, ribW * 0.24);
          hVal = isFlange ? 0.76 : 0.56;
          shadeT = (isFlange ? 0.48 : 0.34) + (wear - 0.5) * 0.2 + grit * 0.14;
        } else {
          // Bolted armor strut with subtle bevel
          const bev = clamp01(distEdge / 2);
          hVal = 0.6 + bev * 0.14;
          shadeT = 0.38 + bev * 0.14 + (wear - 0.5) * 0.2 + grit * 0.14;
        }

        const [cr, cg, cb] = sampleRamp(op.ramp, clamp01(shadeT));
        s.blendPixel(x, y, cr, cg, cb, 0.98, clamp01(hVal), 'replace', op.style === 'fluted_stone' ? 0.88 : 0.62);
        s.dampenEmissive(x, y, 0.05);
      }
    }

    if (op.style === 'bolted_strut' || op.style === 'i_beam') {
      const bolts = Math.max(4, Math.round(h / 16));
      const bStep = h / bolts;
      const [rr, rg, rb] = sampleRamp(op.ramp, 0.66);
      for (let b = 0; b < bolts; b++) {
        s.drawRivet(center, Math.round((b + 0.5) * bStep), 1.0, rr, rg, rb, 0.09, 0.55);
      }
    }
  }
}

/**
 * Vertically hanging heavy iron chains that wrap seamlessly from top to bottom.
 */
export function execChainFence(s: Surface, op: OpChainFence): void {
  const w = s.width;
  const h = s.height;
  // Choose even link count dividing height cleanly for seamless vertical wrap
  const rawLinks = Math.max(4, Math.round(h / Math.max(5, op.linkHeightPx)));
  const links = Math.max(4, Math.round(rawLinks / 2) * 2);
  const linkH = h / links;
  const linkW = Math.max(2.2, linkH * 0.42);

  for (const pos of op.positions) {
    const cx = Math.round(pos * w);

    for (let y = 0; y < h; y++) {
      const linkPos = y / linkH;
      const linkIdx = Math.floor(linkPos);
      const ly = (linkPos - linkIdx) * 2 - 1; // -1..1 within link
      const isFront = (linkIdx & 1) === 0;

      for (let dx = -Math.ceil(linkW) - 1; dx <= Math.ceil(linkW) + 2; dx++) {
        const x = cx + dx;
        let onChain = false;
        let shade = 0.42;

        if (isFront) {
          // Oval link outline
          const nx = dx / linkW;
          const ell = Math.hypot(nx, ly * 0.92);
          if (ell >= 0.48 && ell <= 1.05) {
            onChain = true;
            const ringMid = 1 - Math.abs(ell - 0.76) / 0.3;
            shade = 0.32 + clamp01(ringMid) * 0.3;
          }
        } else {
          // Edge-on perpendicular link
          if (Math.abs(dx) <= 1.15) {
            onChain = true;
            shade = 0.36 + (1 - Math.abs(dx) / 1.4) * 0.28;
          }
        }

        if (onChain) {
          const g = fineGrit(x, y, w, h, op.seed + 31) * 0.16;
          const [cr, cg, cb] = sampleRamp(op.ramp, clamp01(shade + g));
          s.blendPixel(x, y, cr, cg, cb, 0.96, clamp01(0.72 + (isFront ? 0.04 : 0.08)), 'replace', 0.62);
          s.dampenEmissive(x, y, 0.05);
        } else if (dx > 0 && Math.abs(dx - 1.5) <= linkW * 0.85) {
          // Soft wall shadow cast by chain
          s.multiplyColor(x, y, 0.76, 0.76, 0.76);
        }
      }
    }
  }
}

/**
 * Weathered industrial / military painted stencil markings (e.g., "SEC", "04", "UAC", "B-2").
 */
export function execStencilMark(s: Surface, op: OpStencilMark): void {
  const w = s.width;
  const h = s.height;
  const text = op.text.toUpperCase().slice(0, 6);
  const scale = Math.max(1, Math.min(3, Math.round(op.scale)));
  const charW = 3 * scale;
  const charH = 5 * scale;
  const gap = scale;
  const totalW = text.length * charW + Math.max(0, text.length - 1) * gap;

  const x0 = Math.round(op.cx * w - totalW * 0.5);
  const y0 = Math.round(op.cy * h - charH * 0.5);

  for (let ci = 0; ci < text.length; ci++) {
    const glyph = STENCIL_GLYPHS[text[ci]] ?? STENCIL_GLYPHS[' '];
    const gx0 = x0 + ci * (charW + gap);

    for (let gy = 0; gy < 5; gy++) {
      const rowBits = glyph[gy];
      for (let gx = 0; gx < 3; gx++) {
        if (((rowBits >> (2 - gx)) & 1) === 0) continue;

        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const x = gx0 + gx * scale + sx;
            const y = y0 + gy * scale + sy;
            const u = s.wrapX(x) / w;
            const v = s.wrapY(y) / h;

            // Paint chipping / wear mask so stencil looks genuinely aged on the wall
            const wearNoise = periodicFbm(u, v, 10, Math.max(10, Math.round((10 * h) / w)), 3, 0.55, op.seed + 43);
            const alpha = clamp01((wearNoise - op.wear * 0.45) * 2.2) * 0.78;
            if (alpha <= 0.08) continue;

            const grit = fineGrit(x, y, w, h, op.seed + 97) * 0.14;
            const [sr, sg, sb] = sampleRamp(op.ramp, clamp01(0.62 + grit));
            s.blendPixel(x, y, sr, sg, sb, alpha, undefined, 'mix', 0.82);
          }
        }
      }
    }
  }
}

/**
 * Post-combat bullet / shrapnel impact craters with chipped bright rim and deep dark core.
 */
export function execBulletHoles(s: Surface, op: OpBulletHoles): void {
  const w = s.width;
  const h = s.height;
  const rng = new SeededRng(op.seed);

  for (let k = 0; k < op.count; k++) {
    const cx = rng.int(0, w - 1);
    const cy = rng.int(0, h - 1);
    const rad = rng.float(1.1, Math.max(1.5, op.maxRadiusPx));
    const ri = Math.ceil(rad + 2);

    for (let dy = -ri; dy <= ri; dy++) {
      for (let dx = -ri; dx <= ri; dx++) {
        const ang = Math.atan2(dy, dx);
        const jag = 0.8 + 0.4 * periodicValueNoise(modFloat(ang / (Math.PI * 2), 1), k * 0.17, 6, 4, op.seed + k * 29);
        const dist = Math.hypot(dx, dy) / jag;
        const x = cx + dx;
        const y = cy + dy;
        const i = s.idx(x, y);

        if (dist <= rad * 0.65) {
          // Deep dark crater core
          s.r[i] *= 0.24;
          s.g[i] *= 0.24;
          s.b[i] *= 0.24;
          s.h[i] = Math.max(0.08, s.h[i] - 0.34);
          s.rough[i] = 0.96;
          s.dampenEmissive(x, y, 0.1);
        } else if (dist <= rad * 1.15) {
          // Exposed chipped concrete/metal crater rim
          s.r[i] = Math.min(255, s.r[i] * 1.18 + 14);
          s.g[i] = Math.min(255, s.g[i] * 1.18 + 14);
          s.b[i] = Math.min(255, s.b[i] * 1.18 + 12);
          s.h[i] = Math.max(0.16, s.h[i] - 0.12);
        }
      }
    }
  }
}
