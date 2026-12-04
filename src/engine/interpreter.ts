import {
  hash2i,
  periodicFbm,
  periodicRidgedFbm,
  periodicValueNoise,
  periodicWorley,
} from './noise.ts';
import type {
  OpBakeLighting,
  OpBaseAshlar,
  OpBaseBrick,
  OpBaseConcrete,
  OpBaseCorrugated,
  OpBaseFlesh,
  OpBaseHexPlate,
  OpBaseTechPanels,
  OpBaseWoodPlanks,
  OpCableDroop,
  OpComputerConsole,
  OpCorrosionStain,
  OpCracks,
  OpCrossBrace,
  OpEmblemRelief,
  OpGrimeDrips,
  OpLightFixture,
  OpPipeRun,
  OpQuantizePalette,
  OpRecessedWindow,
  OpRivetLine,
  OpScratches,
  OpSurfaceGrain,
  OpTrimBand,
  OpVentGrate,
  TextureOp,
  TextureProgram,
} from './ops.ts';
import {
  execArmoredDoor,
  execBaseCircuitWall,
  execBaseCobble,
  execBaseLavaRock,
  execBulletHoles,
  execChainFence,
  execStencilMark,
  execVerticalRibs,
  execWallSwitch,
} from './ops_extended.ts';
import { quantizeRgb, sampleRamp } from './palette.ts';
import { SeededRng } from './rng.ts';
import { Surface } from './surface.ts';

export interface RenderResult {
  width: number;
  height: number;
  /** Final RGBA pixel buffer (width * height * 4). */
  rgba: Uint8ClampedArray;
  /** Grayscale RGBA heightmap buffer for inspection. */
  heightRgba: Uint8ClampedArray;
  /** Render duration in milliseconds. */
  renderMs: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function modFloat(a: number, n: number): number {
  return ((a % n) + n) % n;
}

/** Deterministic per-pixel fine grit in [-0.5, 0.5], wrapped cleanly at surface size. */
function fineGrit(x: number, y: number, w: number, h: number, seed: number): number {
  const wx = ((x % w) + w) % w;
  const wy = ((y % h) + h) % h;
  return hash2i(wx, wy, seed) - 0.5;
}

/** Distance from point (px, py) to segment (x1,y1)-(x2,y2). */
function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = clamp01(((px - x1) * dx + (py - y1) * dy) / lenSq);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// ---------------------------------------------------------------------------
// Base Substrate Operators (Photorealistic Gritty DOS Doom Treatment)
// ---------------------------------------------------------------------------

function execBaseBrick(s: Surface, op: OpBaseBrick): void {
  const w = s.width;
  const h = s.height;
  // Ensure even row count when stagger != 0 so vertical tiling wraps seamlessly
  const rows = op.stagger > 0.01 ? Math.max(2, Math.round(op.rows / 2) * 2) : Math.max(1, Math.round(op.rows));
  const cols = Math.max(1, Math.round(op.cols));
  const rowH = h / rows;
  const colW = w / cols;
  const halfMortar = Math.max(0.45, op.mortarPx * 0.45);
  const bevel = Math.max(0.6, Math.min(1.6, op.bevelPx));

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const rowIdx = Math.floor(y / rowH) % rows;
    const ly = y - rowIdx * rowH;
    const xOffset = (rowIdx & 1) === 1 ? colW * op.stagger : 0;

    for (let x = 0; x < w; x++) {
      const u = x / w;
      const sx = modFloat(x + xOffset, w);
      const colIdx = Math.floor(sx / colW) % cols;
      const lx = sx - colIdx * colW;

      // Multi-scale realistic weathering: macro soot cloud + mid roughness + pixel sand grit
      const macroWeather = periodicFbm(u, v, 2, Math.max(2, Math.round((2 * h) / w)), 3, 0.58, op.seed + 7);
      const chipNoise = periodicFbm(u, v, Math.max(4, cols * 2), Math.max(4, rows * 2), 3, 0.55, op.seed + 31);
      const chip = (chipNoise - 0.5) * op.chipStrength * 1.9;

      const distX = Math.min(lx, colW - lx) + chip;
      const distY = Math.min(ly, rowH - ly) + chip;
      const edgeDist = Math.min(distX, distY);

      const grain = periodicFbm(u, v, Math.max(8, cols * 3), Math.max(8, rows * 3), 3, 0.62, op.seed + 71);
      const grit = fineGrit(x, y, w, h, op.seed + 193);

      const i = y * w + x;
      if (edgeDist < halfMortar) {
        // Gritty dusty mortar rather than solid black cartoon outlines
        const mt = clamp01(0.22 + grain * 0.22 + grit * 0.16 - (1 - macroWeather) * 0.08);
        const [mr, mg, mb] = sampleRamp(op.mortarRamp, mt);
        s.r[i] = mr;
        s.g[i] = mg;
        s.b[i] = mb;
        s.h[i] = clamp01(0.28 + grain * 0.08 + grit * 0.04);
        s.rough[i] = 0.96;
      } else {
        const brickHash = hash2i(colIdx, rowIdx, op.seed);
        const brickHash2 = hash2i(colIdx, rowIdx, op.seed + 409);
        const bevelT = clamp01((edgeDist - halfMortar) / bevel);

        // Subtle weathering gradient across each individual brick
        const tilt = ((brickHash2 - 0.5) * (lx / colW - 0.5) + (brickHash - 0.5) * (ly / rowH - 0.5)) * 0.14;
        const pock = periodicValueNoise(u, v, Math.max(16, w >> 1), Math.max(16, h >> 1), op.seed + 257);
        const pockDip = pock < 0.2 ? -0.1 : 0;

        const baseT =
          0.44 +
          (brickHash - 0.5) * op.colorJitter +
          (macroWeather - 0.5) * 0.26 +
          (grain - 0.5) * 0.3 +
          grit * 0.2 +
          pockDip;
        const shadeT = clamp01(baseT * (0.86 + 0.14 * bevelT));
        const [br, bg, bb] = sampleRamp(op.ramp, shadeT);

        s.r[i] = br;
        s.g[i] = bg;
        s.b[i] = bb;
        const hVal =
          0.48 +
          bevelT * 0.16 +
          (brickHash2 - 0.5) * op.heightJitter +
          tilt +
          (grain - 0.5) * 0.11 +
          grit * 0.05 +
          pockDip * 0.5;
        s.h[i] = clamp01(hVal);
        s.rough[i] = clamp01(Math.max(0.82, op.roughness + grit * 0.12));
      }
    }
  }
}

function execBaseAshlar(s: Surface, op: OpBaseAshlar): void {
  const w = s.width;
  const h = s.height;
  const rows = Math.max(2, Math.round(op.rows));
  const cols = Math.max(1, Math.round(op.cols));
  const rowH = h / rows;
  const halfMortar = Math.max(0.5, op.mortarPx * 0.45);

  const rng = new SeededRng(op.seed);
  const rowEdges: number[][] = [];
  for (let r = 0; r < rows; r++) {
    const weights: number[] = [];
    let sum = 0;
    for (let c = 0; c < cols; c++) {
      const wt = rng.float(0.65, 1.45);
      weights.push(wt);
      sum += wt;
    }
    const edges: number[] = [0];
    let acc = 0;
    for (let c = 0; c < cols; c++) {
      acc += (weights[c] / sum) * w;
      edges.push(acc);
    }
    rowEdges.push(edges);
  }
  const rowOffsets: number[] = [];
  for (let r = 0; r < rows; r++) {
    rowOffsets.push(((r & 1) === 1 ? 0.5 / cols : 0) * w + rng.float(-0.08, 0.08) * w);
  }

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const rowIdx = Math.floor(y / rowH) % rows;
    const ly = y - rowIdx * rowH;
    const edges = rowEdges[rowIdx];
    const xOff = rowOffsets[rowIdx];

    for (let x = 0; x < w; x++) {
      const u = x / w;
      const sx = modFloat(x + xOff, w);
      let colIdx = 0;
      while (colIdx < cols - 1 && sx >= edges[colIdx + 1]) colIdx++;
      const blockStart = edges[colIdx];
      const blockEnd = edges[colIdx + 1];
      const lx = sx - blockStart;
      const bw = blockEnd - blockStart;

      const wobble = (periodicFbm(u, v, Math.max(4, cols * 2), Math.max(4, rows * 2), 3, 0.55, op.seed + 19) - 0.5) * 1.2;
      const edgeDist = Math.min(lx, bw - lx, ly, rowH - ly) + wobble;

      const macro = periodicFbm(u, v, 2, Math.max(2, Math.round((2 * h) / w)), 3, 0.55, op.seed + 29);
      const fbm = periodicFbm(u, v, 4, Math.max(4, Math.round((4 * h) / w)), 4, 0.58, op.seed + 59);
      const ridge = periodicRidgedFbm(u, v, 3, Math.max(3, Math.round((3 * h) / w)), 4, 0.54, op.seed + 97);
      const vein = Math.pow(ridge, 3.2) * op.veinStrength;
      const grit = fineGrit(x, y, w, h, op.seed + 173);

      const i = y * w + x;
      if (edgeDist < halfMortar) {
        const [mr, mg, mb] = sampleRamp(op.mortarRamp, clamp01(0.2 + fbm * 0.2 + grit * 0.14));
        s.r[i] = mr;
        s.g[i] = mg;
        s.b[i] = mb;
        s.h[i] = clamp01(0.28 + fbm * 0.06);
        s.rough[i] = 0.94;
      } else {
        const bh = hash2i(colIdx, rowIdx, op.seed + 3);
        const bevelT = clamp01((edgeDist - halfMortar) / 2.0);
        const shadeT = clamp01(
          0.44 +
            (bh - 0.5) * op.colorJitter +
            (macro - 0.5) * 0.24 +
            (fbm - 0.5) * 0.26 +
            vein * 0.34 +
            grit * 0.18 -
            (1 - bevelT) * 0.12,
        );
        const [sr, sg, sb] = sampleRamp(op.ramp, shadeT);
        s.r[i] = sr;
        s.g[i] = sg;
        s.b[i] = sb;
        s.h[i] = clamp01(
          0.48 + bevelT * 0.16 + (bh - 0.5) * 0.06 + (fbm - 0.5) * 0.1 + grit * 0.045 - vein * 0.05,
        );
        s.rough[i] = clamp01(Math.max(0.68, op.roughness - vein * 0.1));
      }
    }
  }
}

interface PanelBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  tone: number;
  useAccent: boolean;
  heightBias: number;
}

function execBaseTechPanels(s: Surface, op: OpBaseTechPanels): void {
  const w = s.width;
  const h = s.height;
  const cols = Math.max(1, Math.round(op.cols));
  const rows = Math.max(1, Math.round(op.rows));
  const rng = new SeededRng(op.seed);

  const panels: PanelBox[] = [];
  const cellW = w / cols;
  const cellH = h / rows;

  const subdivide = (x0: number, y0: number, x1: number, y1: number, depth: number): void => {
    const pw = x1 - x0;
    const ph = y1 - y0;
    if (depth > 0 && rng.chance(op.subdivideChance) && (pw >= 20 || ph >= 20)) {
      const splitH = pw > ph * 1.25 ? false : ph > pw * 1.25 ? true : rng.chance(0.5);
      if (splitH && ph >= 20) {
        const splitY = Math.round(y0 + ph * rng.pick([0.33, 0.5, 0.67]));
        if (splitY - y0 >= 8 && y1 - splitY >= 8) {
          subdivide(x0, y0, x1, splitY, depth - 1);
          subdivide(x0, splitY, x1, y1, depth - 1);
          return;
        }
      } else if (!splitH && pw >= 20) {
        const splitX = Math.round(x0 + pw * rng.pick([0.33, 0.5, 0.67]));
        if (splitX - x0 >= 8 && x1 - splitX >= 8) {
          subdivide(x0, y0, splitX, y1, depth - 1);
          subdivide(splitX, y0, x1, y1, depth - 1);
          return;
        }
      }
    }
    panels.push({
      x0: Math.round(x0),
      y0: Math.round(y0),
      x1: Math.round(x1),
      y1: Math.round(y1),
      tone: 0.45 + rng.float(-op.panelJitter, op.panelJitter),
      useAccent: rng.chance(0.22),
      heightBias: rng.float(-0.03, 0.04),
    });
  };

  for (let ry = 0; ry < rows; ry++) {
    for (let rx = 0; rx < cols; rx++) {
      subdivide(rx * cellW, ry * cellH, (rx + 1) * cellW, (ry + 1) * cellH, 2);
    }
  }

  // Fill realistic dark-steel seam trough (not pure black)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const g = fineGrit(x, y, w, h, op.seed + 5);
      const [sr, sg, sb] = sampleRamp(op.ramp, clamp01(0.16 + g * 0.08));
      s.r[i] = sr;
      s.g[i] = sg;
      s.b[i] = sb;
      s.h[i] = 0.28;
      s.rough[i] = 0.85;
    }
  }

  const seam = Math.max(1, Math.min(2, Math.round(op.seamPx)));
  const bevel = Math.max(1, Math.min(1.8, op.bevelPx));

  for (const p of panels) {
    const px = p.x0 + Math.floor(seam / 2);
    const py = p.y0 + Math.floor(seam / 2);
    const pw = p.x1 - p.x0 - seam;
    const ph = p.y1 - p.y0 - seam;
    if (pw < 3 || ph < 3) continue;

    const ramp = p.useAccent ? op.accentRamp : op.ramp;

    for (let dy = 0; dy < ph; dy++) {
      for (let dx = 0; dx < pw; dx++) {
        const x = px + dx;
        const y = py + dy;
        const u = s.wrapX(x) / w;
        const v = s.wrapY(y) / h;

        const distEdge = Math.min(dx, dy, pw - 1 - dx, ph - 1 - dy);
        const bt = clamp01((distEdge + 0.5) / bevel);
        const brush = periodicValueNoise(u, v, Math.max(12, w >> 1), Math.max(4, h >> 3), op.seed + 211);
        const wear = periodicFbm(u, v, 3, Math.max(3, Math.round((3 * h) / w)), 4, 0.58, op.seed + 307);
        const grit = fineGrit(x, y, w, h, op.seed + 353);

        // Chipped paint along metallic panel rim (realistic edge wear)
        const chippedEdge = distEdge <= 1 && wear > 0.52 ? 0.1 : 0;
        const topRimCatch = dy === 0 ? 0.07 : dy === ph - 1 ? -0.08 : 0;

        const shadeT = clamp01(
          p.tone + (brush - 0.5) * 0.11 + (wear - 0.5) * 0.24 + grit * 0.14 + chippedEdge + topRimCatch,
        );
        const [cr, cg, cb] = sampleRamp(ramp, shadeT);
        const hVal = clamp01(0.46 + bt * 0.14 + p.heightBias + (wear - 0.5) * 0.06 + grit * 0.03);

        s.blendPixel(x, y, cr, cg, cb, 1, hVal, 'replace', clamp01(Math.max(0.55, op.roughness + (wear - 0.5) * 0.25)));
      }
    }

    if (op.cornerBolts && pw >= 14 && ph >= 14) {
      const inset = Math.min(3, Math.floor(Math.min(pw, ph) / 4));
      const [br, bg, bb] = sampleRamp(op.ramp, 0.64);
      const corners = [
        [px + inset, py + inset],
        [px + pw - 1 - inset, py + inset],
        [px + inset, py + ph - 1 - inset],
        [px + pw - 1 - inset, py + ph - 1 - inset],
      ];
      for (const [cx, cy] of corners) {
        s.drawRivet(cx, cy, 1.0, br, bg, bb, 0.08, 0.55);
      }
    }
  }
}

function execBaseCorrugated(s: Surface, op: OpBaseCorrugated): void {
  const w = s.width;
  const h = s.height;
  const ribs = Math.max(4, Math.round(op.ribs));

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const coord = op.orientation === 'vertical' ? u : v;
      const wave = 0.5 + 0.5 * Math.sin(coord * ribs * Math.PI * 2);
      const ridge = Math.pow(wave, 0.9);
      const grime = periodicFbm(u, v, 4, Math.max(4, Math.round((4 * h) / w)), 4, 0.58, op.seed + 11);
      const grit = fineGrit(x, y, w, h, op.seed + 43);

      const shadeT = clamp01(0.28 + ridge * 0.38 + (grime - 0.5) * 0.28 + grit * 0.15);
      const [cr, cg, cb] = sampleRamp(op.ramp, shadeT);
      const i = y * w + x;
      s.r[i] = cr;
      s.g[i] = cg;
      s.b[i] = cb;
      s.h[i] = clamp01(0.36 + ridge * op.depth * 0.7 + (grime - 0.5) * 0.07 + grit * 0.03);
      s.rough[i] = clamp01(Math.max(0.62, op.roughness + (1 - ridge) * 0.2));
    }
  }
}

function execBaseWoodPlanks(s: Surface, op: OpBaseWoodPlanks): void {
  const w = s.width;
  const h = s.height;
  const planks = Math.max(2, Math.round(op.planks));
  const rng = new SeededRng(op.seed);

  const plankTone: number[] = [];
  const plankPhase: number[] = [];
  for (let p = 0; p < planks; p++) {
    plankTone.push(rng.float(-0.1, 0.1));
    plankPhase.push(rng.float(0, 1));
  }

  const knots: { u: number; v: number; rad: number }[] = [];
  for (let k = 0; k < op.knots; k++) {
    knots.push({ u: rng.next(), v: rng.next(), rad: rng.float(0.025, 0.06) });
  }

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const across = op.orientation === 'vertical' ? u : v;
      const along = op.orientation === 'vertical' ? v : u;
      const pPos = across * planks;
      const pIdx = Math.floor(pPos) % planks;
      const pFrac = pPos - Math.floor(pPos);
      const seamDistPx = Math.min(pFrac, 1 - pFrac) * ((op.orientation === 'vertical' ? w : h) / planks);

      const gx = op.orientation === 'vertical' ? planks * 4 : 3;
      const gy = op.orientation === 'vertical' ? 3 : planks * 4;
      const grainBase = periodicFbm(
        modFloat(u + plankPhase[pIdx], 1),
        modFloat(v + plankPhase[pIdx] * 0.7, 1),
        gx,
        gy,
        4,
        0.6,
        op.seed + 77,
      );
      const streak = periodicValueNoise(
        u,
        v,
        op.orientation === 'vertical' ? w : Math.max(6, w >> 3),
        op.orientation === 'vertical' ? Math.max(6, h >> 3) : h,
        op.seed + 131,
      );
      const ring = 0.5 + 0.5 * Math.sin((grainBase * 9 + along * 2) * Math.PI);
      const macroDamp = periodicFbm(u, v, 2, Math.max(2, Math.round((2 * h) / w)), 3, 0.55, op.seed + 199);
      const grit = fineGrit(x, y, w, h, op.seed + 223);

      let knotDark = 0;
      for (const kn of knots) {
        let du = Math.abs(u - kn.u);
        du = Math.min(du, 1 - du);
        let dv = Math.abs(v - kn.v);
        dv = Math.min(dv, 1 - dv);
        const dist = Math.hypot(
          du * (op.orientation === 'vertical' ? 2.2 : 0.7),
          dv * (op.orientation === 'vertical' ? 0.7 : 2.2),
        );
        if (dist < kn.rad) {
          knotDark = Math.max(knotDark, 1 - dist / kn.rad);
        }
      }

      const i = y * w + x;
      if (seamDistPx < 0.7) {
        const [sr, sg, sb] = sampleRamp(op.ramp, 0.14);
        s.r[i] = sr;
        s.g[i] = sg;
        s.b[i] = sb;
        s.h[i] = 0.26;
        s.rough[i] = 0.96;
      } else {
        const bevel = clamp01((seamDistPx - 0.7) / 1.6);
        const shadeT = clamp01(
          0.44 +
            plankTone[pIdx] +
            (macroDamp - 0.5) * 0.24 +
            (ring - 0.5) * op.grainStrength * 0.24 +
            (streak - 0.5) * 0.22 +
            grit * 0.14 -
            knotDark * 0.25,
        );
        const [cr, cg, cb] = sampleRamp(op.ramp, shadeT);
        s.r[i] = cr;
        s.g[i] = cg;
        s.b[i] = cb;
        s.h[i] = clamp01(0.46 + bevel * 0.14 + (streak - 0.5) * 0.08 + grit * 0.03 - knotDark * 0.08);
        s.rough[i] = 0.92;
      }
    }
  }
}

function execBaseConcrete(s: Surface, op: OpBaseConcrete): void {
  const w = s.width;
  const h = s.height;
  const px = Math.max(1, Math.round(op.panelsX));
  const py = Math.max(1, Math.round(op.panelsY));
  const cellW = w / px;
  const cellH = h / py;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const ly = modFloat(y, cellH);
    const edgeY = Math.min(ly, cellH - ly);

    for (let x = 0; x < w; x++) {
      const u = x / w;
      const lx = modFloat(x, cellW);
      const edgeX = Math.min(lx, cellW - lx);
      const seamDist = Math.min(edgeX, edgeY);

      const macro = periodicFbm(u, v, 2, Math.max(2, Math.round((2 * h) / w)), 4, 0.6, op.seed + 13);
      const mid = periodicFbm(u, v, 8, Math.max(8, Math.round((8 * h) / w)), 3, 0.58, op.seed + 61);
      const grit = fineGrit(x, y, w, h, op.seed + 79);
      const pits = periodicWorley(u, v, Math.max(6, w >> 3), Math.max(6, h >> 3), 0.92, op.seed + 149);
      const isPit = pits.f1 < 0.13 * op.pitDensity;

      const i = y * w + x;
      let hVal = 0.5 + (macro - 0.5) * 0.12 + (mid - 0.5) * 0.1 + grit * 0.055;
      let shadeT = 0.45 + (macro - 0.5) * 0.3 + (mid - 0.5) * 0.22 + grit * 0.18;

      if (seamDist < 0.8) {
        hVal -= 0.18;
        shadeT -= 0.18;
      } else if (seamDist < 1.8) {
        hVal -= 0.05 * (1 - (seamDist - 0.8));
      }

      if (isPit) {
        hVal -= 0.14;
        shadeT -= 0.16;
      }

      const [cr, cg, cb] = sampleRamp(op.ramp, clamp01(shadeT));
      s.r[i] = cr;
      s.g[i] = cg;
      s.b[i] = cb;
      s.h[i] = clamp01(hVal);
      s.rough[i] = clamp01(Math.max(0.86, op.roughness + grit * 0.1));
    }
  }
}

function execBaseHexPlate(s: Surface, op: OpBaseHexPlate): void {
  const w = s.width;
  const h = s.height;
  const cx = Math.max(2, Math.round(op.cellsX));
  const cy = Math.max(2, Math.round(op.cellsY));

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const wear = periodicFbm(u, v, 3, Math.max(3, Math.round((3 * h) / w)), 4, 0.58, op.seed + 23);
      const grit = fineGrit(x, y, w, h, op.seed + 67);

      let hVal = 0.46;
      let shadeT = 0.42 + (wear - 0.5) * 0.26 + grit * 0.14;

      if (op.style === 'diamond_plate') {
        const gx = u * cx;
        const gy = v * cy;
        const ix = Math.floor(gx);
        const iy = Math.floor(gy);
        const fx = gx - ix - 0.5;
        const fy = gy - iy - 0.5;
        const diag = ((ix + iy) & 1) === 0 ? 1 : -1;
        const rx = fx * 0.7071 + fy * diag * 0.7071;
        const ry = -fx * diag * 0.7071 + fy * 0.7071;
        const lug = Math.max(0, 1 - Math.hypot(rx * 2.3, ry * 6.2));
        hVal = 0.44 + lug * 0.22 + (wear - 0.5) * 0.06 + grit * 0.03;
        shadeT = 0.38 + lug * 0.26 + (wear - 0.5) * 0.24 + grit * 0.14;
      } else if (op.style === 'hex') {
        const worley = periodicWorley(u, v, cx, cy, 0.12, op.seed + 5);
        const groove = clamp01((worley.edge - 0.05) / 0.07);
        hVal = 0.3 + groove * 0.28 + (worley.cellHash - 0.5) * 0.05 + grit * 0.03;
        shadeT = 0.24 + groove * 0.34 + (worley.cellHash - 0.5) * 0.14 + (wear - 0.5) * 0.24 + grit * 0.14;
      } else {
        const fx = Math.abs(modFloat(u * cx, 1) - 0.5) * 2;
        const fy = Math.abs(modFloat(v * cy, 1) - 0.5) * 2;
        const oct = Math.max(fx, fy, (fx + fy) * 0.72);
        const bevel = clamp01((0.88 - oct) / 0.1);
        const centerDimple = Math.hypot(fx, fy) < 0.22 ? -0.1 : 0;
        hVal = 0.32 + bevel * 0.26 + centerDimple + grit * 0.03;
        shadeT = 0.26 + bevel * 0.32 + (wear - 0.5) * 0.24 + centerDimple * 0.35 + grit * 0.14;
      }

      const [cr, cg, cb] = sampleRamp(op.ramp, clamp01(shadeT));
      const i = y * w + x;
      s.r[i] = cr;
      s.g[i] = cg;
      s.b[i] = cb;
      s.h[i] = clamp01(hVal);
      s.rough[i] = clamp01(Math.max(0.55, op.roughness + (wear - 0.5) * 0.24));
    }
  }
}

/**
 * Gritty sinewy bio-horror flesh wall (torn muscle fibers, tangled tendons,
 * dark cavities, dried blood) — avoids glossy/bubbly cartoon look.
 */
function execBaseFlesh(s: Surface, op: OpBaseFlesh): void {
  const w = s.width;
  const h = s.height;
  const cx = Math.max(2, Math.round(op.cellsX));
  const cy = Math.max(2, Math.round(op.cellsY));

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const warpX = (periodicFbm(u, v, 3, Math.max(3, Math.round((3 * h) / w)), 4, 0.58, op.seed + 17) - 0.5) * 0.14;
      const warpY = (periodicFbm(u, v, 3, Math.max(3, Math.round((3 * h) / w)), 4, 0.58, op.seed + 53) - 0.5) * 0.14;
      const wu = modFloat(u + warpX, 1);
      const wv = modFloat(v + warpY, 1);

      // Elongated striated sinew/tendon ridges rather than round spheres
      const sinew1 = periodicRidgedFbm(wu, wv, cx * 2, Math.max(2, cy), 4, 0.58, op.seed + 7);
      const sinew2 = periodicRidgedFbm(wu, wv, Math.max(2, cx), cy * 2, 4, 0.56, op.seed + 71);
      const fibers = sinew1 * 0.6 + sinew2 * 0.4;
      const tissue = periodicFbm(wu, wv, cx, cy, 4, 0.6, op.seed + 131);
      const cavity = periodicWorley(wu, wv, cx, cy, 0.9, op.seed + 191);
      const deepCrevice = cavity.edge < 0.12 ? (0.12 - cavity.edge) / 0.12 : 0;
      const veinMask = Math.pow(sinew1, 3.8) * op.veinStrength;
      const grit = fineGrit(x, y, w, h, op.seed + 251);

      const fleshTone = clamp01(0.18 + fibers * 0.46 + (tissue - 0.5) * 0.24 - deepCrevice * 0.28 + grit * 0.16);
      const [fr, fg, fb] = sampleRamp(op.ramp, fleshTone);
      const [vr, vg, vb] = sampleRamp(op.veinRamp, clamp01(0.24 + sinew2 * 0.45));
      const vm = clamp01(veinMask * 0.72);

      const i = y * w + x;
      s.r[i] = fr * (1 - vm) + vr * vm;
      s.g[i] = fg * (1 - vm) + vg * vm;
      s.b[i] = fb * (1 - vm) + vb * vm;
      s.h[i] = clamp01(0.32 + fibers * 0.34 + (tissue - 0.5) * 0.12 - deepCrevice * 0.22 + grit * 0.04);
      s.rough[i] = clamp01(0.58 + (1 - fibers) * 0.32);
    }
  }
}

// ---------------------------------------------------------------------------
// Structural & Architectural Overlay Operators
// ---------------------------------------------------------------------------

function execTrimBand(s: Surface, op: OpTrimBand): void {
  const w = s.width;
  const h = s.height;
  const isHoriz = op.orientation === 'horizontal';
  const span = isHoriz ? h : w;
  const length = isHoriz ? w : h;
  const thickPx = Math.max(4, Math.round(op.thickness * span));
  const start = Math.round(op.pos * span - thickPx * 0.5);

  // Subtle realistic contact shadow beneath/beside trim
  for (let d = 0; d < 2; d++) {
    const shAlpha = 0.26 - d * 0.11;
    for (let l = 0; l < length; l++) {
      const x = isHoriz ? l : start + thickPx + d;
      const y = isHoriz ? start + thickPx + d : l;
      s.multiplyColor(x, y, 1 - shAlpha, 1 - shAlpha, 1 - shAlpha);
    }
  }

  const hazardRamp = op.hazardRamp ?? 'hazard_yellow';

  for (let t = 0; t < thickPx; t++) {
    const edgeDist = Math.min(t, thickPx - 1 - t);
    const bevelT = clamp01((edgeDist + 0.5) / Math.min(2.2, thickPx * 0.3));

    for (let l = 0; l < length; l++) {
      const x = isHoriz ? l : start + t;
      const y = isHoriz ? start + t : l;
      const u = s.wrapX(x) / w;
      const v = s.wrapY(y) / h;

      const noise = periodicFbm(u, v, 6, Math.max(6, Math.round((6 * h) / w)), 3, 0.58, op.seed + 17);
      const grit = fineGrit(x, y, w, h, op.seed + 83);
      let hVal = 0.6 + bevelT * 0.1;
      let shadeT = 0.4 + bevelT * 0.12 + (noise - 0.5) * 0.24 + grit * 0.14;
      let ramp = op.ramp;

      if (op.style === 'ridged') {
        const groove = (t === Math.floor(thickPx * 0.32) || t === Math.floor(thickPx * 0.68)) ? -0.14 : 0;
        hVal += groove;
        shadeT += groove * 0.7;
      } else if (op.style === 'hazard') {
        const stripePeriod = Math.max(8, Math.round(length / Math.max(4, Math.round(length / 10))));
        const diag = ((l + t) % stripePeriod + stripePeriod) % stripePeriod;
        const isBlack = diag < stripePeriod * 0.5;
        // Chipped, dirty industrial paint wear on hazard stripes
        const paintWorn = noise < 0.34;
        if (edgeDist >= 1 && !paintWorn) {
          if (isBlack) {
            ramp = 'metal_dark';
            shadeT = 0.22 + (noise - 0.5) * 0.14 + grit * 0.12;
          } else {
            ramp = hazardRamp;
            shadeT = 0.48 + (noise - 0.5) * 0.22 + grit * 0.14;
          }
        } else if (paintWorn) {
          ramp = 'metal_rust';
          shadeT = 0.32 + grit * 0.14;
        }
      }

      // Soft top highlight / bottom shade without cartoon black outlines
      if (t === 0) shadeT += 0.06;
      if (t === thickPx - 1) shadeT -= 0.1;

      const [cr, cg, cb] = sampleRamp(ramp, clamp01(shadeT));
      s.blendPixel(x, y, cr, cg, cb, 0.96, clamp01(hVal), 'replace', 0.66);
      s.dampenEmissive(x, y, 0.05);
    }
  }

  if (op.style === 'riveted' || op.rivetCount > 0) {
    const count = Math.max(2, op.rivetCount);
    const step = length / count;
    const centerT = start + Math.floor(thickPx * 0.5);
    const [rr, rg, rb] = sampleRamp(op.ramp, 0.66);
    for (let k = 0; k < count; k++) {
      const posL = Math.round((k + 0.5) * step);
      const rx = isHoriz ? posL : centerT;
      const ry = isHoriz ? centerT : posL;
      s.drawRivet(rx, ry, Math.min(1.5, Math.max(1.0, thickPx * 0.15)), rr, rg, rb, 0.09, 0.55);
    }
  }
}

function isInsideWindowShape(
  dx: number,
  dy: number,
  hw: number,
  hh: number,
  shape: OpRecessedWindow['shape'],
): boolean {
  if (Math.abs(dx) > hw || Math.abs(dy) > hh) return false;
  if (shape === 'rect') return true;
  if (shape === 'arch') {
    const archStart = -hh + hw;
    if (dy < archStart) {
      const ady = dy - archStart;
      return dx * dx + ady * ady <= hw * hw;
    }
    return true;
  }
  const corner = Math.min(hw, hh) * 0.42;
  return Math.abs(dx) + Math.abs(dy) <= hw + hh - corner;
}

function execRecessedWindow(s: Surface, op: OpRecessedWindow): void {
  const w = s.width;
  const h = s.height;
  const cx = Math.round(op.cx * w);
  const cy = Math.round(op.cy * h);
  const winW = Math.max(14, Math.round(op.w * w));
  const winH = Math.max(16, Math.round(op.h * h));
  const framePx = Math.max(2, Math.round(op.framePx));

  const outerHw = winW * 0.5;
  const outerHh = winH * 0.5;
  const innerHw = Math.max(4, outerHw - framePx);
  const innerHh = Math.max(5, outerHh - framePx);

  const rng = new SeededRng(op.seed);

  // Subtle recessed shadow around frame edge (no heavy black comic outline)
  for (let dy = -Math.ceil(outerHh) - 1; dy <= Math.ceil(outerHh) + 2; dy++) {
    for (let dx = -Math.ceil(outerHw) - 1; dx <= Math.ceil(outerHw) + 2; dx++) {
      const inOuter = isInsideWindowShape(dx, dy, outerHw + 1.2, outerHh + 1.2, op.shape);
      const inExact = isInsideWindowShape(dx, dy, outerHw, outerHh, op.shape);
      if (inOuter && !inExact) {
        const sh = dy > 0 || dx > 0 ? 0.72 : 0.85;
        s.multiplyColor(cx + dx, cy + dy, sh, sh, sh);
      }
    }
  }

  // Frame + Recessed Gritty Interior
  for (let dy = -Math.ceil(outerHh); dy <= Math.ceil(outerHh); dy++) {
    for (let dx = -Math.ceil(outerHw); dx <= Math.ceil(outerHw); dx++) {
      const inOuter = isInsideWindowShape(dx, dy, outerHw, outerHh, op.shape);
      if (!inOuter) continue;

      const x = cx + dx;
      const y = cy + dy;
      const u = s.wrapX(x) / w;
      const v = s.wrapY(y) / h;
      const inInner = isInsideWindowShape(dx, dy, innerHw, innerHh, op.shape);
      const grit = fineGrit(x, y, w, h, op.seed + 137);

      if (!inInner) {
        const fNoise = periodicFbm(u, v, 8, Math.max(8, Math.round((8 * h) / w)), 3, 0.55, op.seed + 31);
        const nearInner = isInsideWindowShape(dx, dy, innerHw + 1.2, innerHh + 1.2, op.shape);
        let hVal = 0.68 + (fNoise - 0.5) * 0.06;
        let shadeT = 0.44 + (fNoise - 0.5) * 0.24 + grit * 0.16;
        if (nearInner) {
          hVal = 0.52;
          shadeT -= 0.1;
        }
        const [fr, fg, fb] = sampleRamp(op.frameRamp, clamp01(shadeT));
        s.blendPixel(x, y, fr, fg, fb, 1, clamp01(hVal), 'replace', 0.82);
        s.dampenEmissive(x, y, 0);
      } else {
        const nx = dx / innerHw;
        const ny = dy / innerHh;
        const depthAO = clamp01(1 - Math.max(Math.abs(nx), Math.abs(ny)) * 0.68);
        const topShadow = ny < -0.45 ? clamp01((ny + 1) / 0.55) : 1;
        const grime = periodicFbm(u, v, 6, Math.max(6, Math.round((6 * h) / w)), 3, 0.58, op.seed + 51);

        if (op.interior === 'dark_void') {
          // Deep atmospheric dark interior with faint cold ambient falloff
          const cavityShade = clamp01(0.06 + depthAO * 0.14 * topShadow + (grime - 0.5) * 0.08 + grit * 0.06);
          const [ir, ig, ib] = sampleRamp('metal_steel', cavityShade);
          s.blendPixel(x, y, ir, ig, ib, 1, 0.16, 'replace', 0.96);
          s.dampenEmissive(x, y, 0);
        } else if (op.interior === 'stained') {
          const cell = periodicWorley(u, v, 8, Math.max(8, Math.round((8 * h) / w)), 0.7, op.seed + 83);
          const lead = cell.edge < 0.13;
          if (lead) {
            s.blendPixel(x, y, 16, 15, 16, 1, 0.26, 'replace', 0.85);
            s.dampenEmissive(x, y, 0);
          } else {
            const palettePick = cell.cellHash < 0.4 ? 'lava_orange' : cell.cellHash < 0.75 ? 'flesh_red' : 'tech_blue';
            const [gr, gg, gb] = sampleRamp(palettePick, clamp01(0.24 + depthAO * 0.36 * grime));
            s.blendPixel(x, y, gr, gg, gb, 1, 0.18, 'replace', 0.65);
            s.addEmissive(x, y, gr, gg, gb, 0.24 * depthAO);
          }
        } else {
          // Dirty frosted glass with restrained, eerie dim glow behind grime
          const glowRamp =
            op.interior === 'glow_amber'
              ? 'lava_orange'
              : op.interior === 'glow_green'
                ? 'slime_green'
                : op.interior === 'glow_blue'
                  ? 'tech_blue'
                  : 'flesh_red';
          const dirtAtten = 0.45 + grime * 0.55;
          const intensity = clamp01((0.18 + depthAO * 0.5) * dirtAtten * (0.45 + 0.55 * topShadow) + grit * 0.08);
          const [gr, gg, gb] = sampleRamp(glowRamp, intensity);
          s.blendPixel(x, y, gr, gg, gb, 1, 0.18, 'replace', 0.6);
          s.addEmissive(x, y, gr, gg, gb, 0.36 * intensity);
        }
      }
    }
  }

  // Thin weathered iron bars
  const [barR, barG, barB] = sampleRamp(op.barRamp, 0.46);
  const [barHiR, barHiG, barHiB] = sampleRamp(op.barRamp, 0.64);
  const barHalf = Math.max(0.55, Math.min(1.15, Math.min(innerHw, innerHh) * 0.065));

  const barXs: number[] = [];
  for (let i = 1; i <= op.barsX; i++) {
    barXs.push(-innerHw + (2 * innerHw * i) / (op.barsX + 1));
  }
  const barYs: number[] = [];
  for (let j = 1; j <= op.barsY; j++) {
    barYs.push(-innerHh + (2 * innerHh * j) / (op.barsY + 1));
  }

  for (let dy = -Math.ceil(innerHh); dy <= Math.ceil(innerHh); dy++) {
    for (let dx = -Math.ceil(innerHw); dx <= Math.ceil(innerHw); dx++) {
      if (!isInsideWindowShape(dx, dy, innerHw, innerHh, op.shape)) continue;

      let minDistX = 1e9;
      for (const bx of barXs) minDistX = Math.min(minDistX, Math.abs(dx - bx));
      let minDistY = 1e9;
      for (const by of barYs) minDistY = Math.min(minDistY, Math.abs(dy - by));

      const onBar = minDistX <= barHalf || minDistY <= barHalf;
      const inBarShadow = !onBar && (minDistX <= barHalf + 1.3 || minDistY <= barHalf + 1.3);

      if (onBar) {
        const x = cx + dx;
        const y = cy + dy;
        const isCross = minDistX <= barHalf + 0.5 && minDistY <= barHalf + 0.5;
        const dist = Math.min(minDistX, minDistY);
        const cyl = Math.sqrt(Math.max(0, 1 - (dist / (barHalf + 0.25)) ** 2));
        const g = 1 + fineGrit(x, y, w, h, op.seed + 293) * 0.2;
        const cr = (isCross ? barHiR : barR * (0.76 + 0.3 * cyl)) * g;
        const cg = (isCross ? barHiG : barG * (0.76 + 0.3 * cyl)) * g;
        const cb = (isCross ? barHiB : barB * (0.76 + 0.3 * cyl)) * g;
        s.blendPixel(x, y, cr, cg, cb, 1, clamp01(0.54 + cyl * 0.1 + (isCross ? 0.04 : 0)), 'replace', 0.72);
        s.dampenEmissive(x, y, 0.05);
      } else if (inBarShadow) {
        s.multiplyColor(cx + dx, cy + dy, 0.65, 0.65, 0.65);
      }
    }
  }

  // Projecting weathered sill with soft drop shadow
  if (op.sill) {
    const sillW = winW + 4;
    const sillH = Math.max(3, Math.round(framePx * 1.0));
    const sillX = Math.round(cx - sillW * 0.5);
    const sillY = Math.round(cy + outerHh - 1);
    const [sr, sg, sb] = sampleRamp(op.frameRamp, 0.54);
    s.drawBeveledRect(sillX, sillY, sillW, sillH, sr, sg, sb, 0.74, 1.2, 0.12, 0.84, 0.96, 0.05);
    for (let sy = 0; sy < 3; sy++) {
      const f = 0.68 + sy * 0.1;
      for (let sx = 0; sx < sillW; sx++) {
        s.multiplyColor(sillX + sx, sillY + sillH + sy, f, f, f);
      }
    }
  }

  if (op.shape === 'rect' && rng.chance(0.4) && framePx >= 3) {
    const [rr, rg, rb] = sampleRamp(op.frameRamp, 0.66);
    const rxOff = Math.round(outerHw - framePx * 0.5);
    const ryOff = Math.round(outerHh - framePx * 0.5);
    s.drawRivet(cx - rxOff, cy - ryOff, 0.95, rr, rg, rb, 0.08, 0.6);
    s.drawRivet(cx + rxOff, cy - ryOff, 0.95, rr, rg, rb, 0.08, 0.6);
    s.drawRivet(cx - rxOff, cy + ryOff, 0.95, rr, rg, rb, 0.08, 0.6);
    s.drawRivet(cx + rxOff, cy + ryOff, 0.95, rr, rg, rb, 0.08, 0.6);
  }
}

function execVentGrate(s: Surface, op: OpVentGrate): void {
  const w = s.width;
  const h = s.height;
  const vw = Math.max(12, Math.round(op.w * w));
  const vh = Math.max(10, Math.round(op.h * h));
  const x0 = Math.round(op.cx * w - vw * 0.5);
  const y0 = Math.round(op.cy * h - vh * 0.5);
  const border = Math.max(2, Math.round(Math.min(vw, vh) * 0.11));

  const [fr, fg, fb] = sampleRamp(op.frameRamp, 0.45);
  s.drawBeveledRect(x0, y0, vw, vh, fr, fg, fb, 0.64, 1.2, 0.1, 0.72, 1, 0.05);

  const ix0 = x0 + border;
  const iy0 = y0 + border;
  const iw = Math.max(4, vw - border * 2);
  const ih = Math.max(4, vh - border * 2);
  const spacing = Math.max(2, Math.round(op.slatSpacingPx));

  for (let dy = 0; dy < ih; dy++) {
    for (let dx = 0; dx < iw; dx++) {
      const x = ix0 + dx;
      const y = iy0 + dy;
      let slat = 0;

      if (op.style === 'louvers_h') {
        const m = dy % spacing;
        slat = m === 0 ? 0.3 : m === 1 ? 0.88 : 0.0;
      } else if (op.style === 'louvers_v') {
        const m = dx % spacing;
        slat = m === 0 ? 0.3 : m === 1 ? 0.88 : 0.0;
      } else if (op.style === 'mesh') {
        const mx = dx % spacing === 0;
        const my = dy % spacing === 0;
        slat = mx && my ? 0.95 : mx || my ? 0.68 : 0.0;
      } else {
        const m = dy % spacing;
        const margin = Math.max(2, Math.round(iw * 0.1));
        const inSlot = m >= 1 && m < spacing - 1 && dx >= margin && dx < iw - margin;
        slat = inSlot ? 0.0 : 0.82;
      }

      const grit = fineGrit(x, y, w, h, op.seed + 41);
      if (slat <= 0.05) {
        s.blendPixel(x, y, 10, 11, 12, 1, 0.14, 'replace', 0.96);
        s.dampenEmissive(x, y, 0);
      } else {
        const [sr, sg, sb] = sampleRamp(op.slatRamp, clamp01(0.26 + slat * 0.3 + grit * 0.14));
        s.blendPixel(x, y, sr, sg, sb, 1, clamp01(0.36 + slat * 0.22), 'replace', 0.68);
        s.dampenEmissive(x, y, 0);
      }
    }
  }
}

function execPipeRun(s: Surface, op: OpPipeRun): void {
  const w = s.width;
  const h = s.height;
  const isHoriz = op.orientation === 'horizontal';
  const span = isHoriz ? h : w;
  const length = isHoriz ? w : h;
  const center = Math.round(op.pos * span);
  const rad = Math.max(2.2, op.radiusPx);
  const radI = Math.ceil(rad);

  // Soft realistic drop shadow
  const shOff = Math.max(1, Math.round(op.shadowPx));
  for (let d = -radI; d <= radI; d++) {
    const shStrength = clamp01(1 - Math.abs(d) / (rad + 1.4)) * 0.38;
    for (let l = 0; l < length; l++) {
      const x = isHoriz ? l : center + d + shOff;
      const y = isHoriz ? center + d + shOff : l;
      s.multiplyColor(x, y, 1 - shStrength, 1 - shStrength, 1 - shStrength);
    }
  }

  for (let d = -radI; d <= radI; d++) {
    const norm = d / rad;
    if (Math.abs(norm) > 1) continue;
    const cylH = Math.sqrt(Math.max(0, 1 - norm * norm));
    const spec = Math.exp(-Math.pow((norm + 0.34) * 3.0, 2));

    for (let l = 0; l < length; l++) {
      const x = isHoriz ? l : center + d;
      const y = isHoriz ? center + d : l;
      const u = s.wrapX(x) / w;
      const v = s.wrapY(y) / h;
      const grime = periodicFbm(u, v, 6, Math.max(6, Math.round((6 * h) / w)), 3, 0.56, op.seed + 19);
      const grit = fineGrit(x, y, w, h, op.seed + 73);

      const shadeT = clamp01(0.2 + cylH * 0.38 + spec * 0.22 + (grime - 0.5) * 0.24 + grit * 0.14);
      const [pr, pg, pb] = sampleRamp(op.ramp, shadeT);
      s.blendPixel(x, y, pr, pg, pb, 1, clamp01(0.54 + cylH * 0.26), 'replace', 0.54);
      s.dampenEmissive(x, y, 0);
    }
  }

  const rings = Math.max(1, Math.round(op.rings));
  const ringStep = length / rings;
  const ringRad = rad + 1.1;
  const ringRadI = Math.ceil(ringRad);

  for (let k = 0; k < rings; k++) {
    const posL = Math.round((k + 0.5) * ringStep);
    for (let dl = -2; dl <= 2; dl++) {
      const edgeRing = Math.abs(dl) === 2;
      for (let d = -ringRadI; d <= ringRadI; d++) {
        const norm = d / ringRad;
        if (Math.abs(norm) > 1) continue;
        const cylH = Math.sqrt(Math.max(0, 1 - norm * norm));
        const x = isHoriz ? posL + dl : center + d;
        const y = isHoriz ? center + d : posL + dl;
        const grit = fineGrit(x, y, w, h, op.seed + 111);
        const shadeT = clamp01((edgeRing ? 0.24 : 0.38) + cylH * 0.34 + grit * 0.14);
        const [rr, rg, rb] = sampleRamp(op.ringRamp, shadeT);
        s.blendPixel(x, y, rr, rg, rb, 1, clamp01(0.6 + cylH * 0.24 - (edgeRing ? 0.06 : 0)), 'replace', 0.58);
      }
    }
  }
}

function execComputerConsole(s: Surface, op: OpComputerConsole): void {
  const w = s.width;
  const h = s.height;
  const cw = Math.max(18, Math.round(op.w * w));
  const ch = Math.max(18, Math.round(op.h * h));
  const x0 = Math.round(op.cx * w - cw * 0.5);
  const y0 = Math.round(op.cy * h - ch * 0.5);
  const rng = new SeededRng(op.seed);

  const [cr, cg, cb] = sampleRamp(op.casingRamp, 0.42);
  s.drawBeveledRect(x0, y0, cw, ch, cr, cg, cb, 0.66, 1.5, 0.12, 0.65, 1, 0.05);

  const pad = Math.max(2, Math.round(Math.min(cw, ch) * 0.1));
  const sx0 = x0 + pad;
  const sy0 = y0 + pad;
  const sw = Math.max(8, cw - pad * 2);
  const sh = Math.max(8, Math.round((ch - pad * 3) * 0.66));

  s.drawBeveledRect(sx0 - 1, sy0 - 1, sw + 2, sh + 2, 14, 16, 18, 0.32, 1, 0.08, 0.7, 1, 0.04);

  const [bgR, bgG, bgB] = sampleRamp(op.screenRamp, 0.12);
  const [midR, midG, midB] = sampleRamp(op.screenRamp, 0.5);
  const [hiR, hiG, hiB] = sampleRamp(op.screenRamp, 0.84);

  const barCount = Math.max(3, Math.floor(sw / 3));
  const barHeights: number[] = [];
  for (let b = 0; b < barCount; b++) barHeights.push(rng.float(0.2, 0.88));

  for (let dy = 0; dy < sh; dy++) {
    const scanline = (dy & 1) === 0 ? 1.0 : 0.72;
    const ny = dy / Math.max(1, sh - 1);
    for (let dx = 0; dx < sw; dx++) {
      const nx = dx / Math.max(1, sw - 1);
      const x = sx0 + dx;
      const y = sy0 + dy;

      let lit = 0.08;
      if (op.screenMode === 'waveform') {
        const waveY = 0.5 + 0.28 * Math.sin(nx * Math.PI * 4 + op.seed) * Math.cos(nx * Math.PI * 1.5);
        const dist = Math.abs(ny - waveY) * sh;
        if (dist < 1.0) lit = 0.92;
        else if (dist < 2.0) lit = 0.36;
        else if (dx % 4 === 0 || dy % 4 === 0) lit = 0.16;
      } else if (op.screenMode === 'radar') {
        const rdx = (nx - 0.5) * 2;
        const rdy = (ny - 0.5) * 2;
        const r = Math.hypot(rdx, rdy);
        if (Math.abs(r - 0.78) < 0.11 || Math.abs(r - 0.42) < 0.1) lit = 0.65;
        else if (Math.abs(rdx) < 0.08 || Math.abs(rdy) < 0.08) lit = 0.26;
        else if (Math.hypot(rdx - 0.3, rdy + 0.25) < 0.12) lit = 0.95;
      } else if (op.screenMode === 'bars') {
        const bIdx = Math.min(barCount - 1, Math.floor((dx / sw) * barCount));
        const inBarX = dx % 3 !== 2;
        if (inBarX && 1 - ny <= barHeights[bIdx]) {
          lit = 1 - ny > 0.7 ? 0.9 : 0.56;
        }
      } else if (op.screenMode === 'matrix') {
        const cellH = hash2i(dx >> 1, dy >> 1, op.seed + 13);
        const inRow = dy % 2 === 0;
        if (inRow && cellH > 0.6) lit = cellH > 0.88 ? 0.92 : 0.48;
      } else {
        const onGrid = dx % 4 === 0 || dy % 4 === 0;
        const blip = Math.hypot(nx - 0.62, ny - 0.42) < 0.1;
        lit = blip ? 0.95 : onGrid ? 0.32 : 0.09;
      }

      // CRT corner vignette + phosphor grain
      const vig = clamp01(1 - ((nx - 0.5) ** 2 + (ny - 0.5) ** 2) * 0.9);
      const f = clamp01(lit * scanline * (0.65 + 0.35 * vig));
      const pr = bgR + (midR - bgR) * Math.min(1, f * 1.4) + (hiR - midR) * Math.max(0, f * 1.9 - 1);
      const pg = bgG + (midG - bgG) * Math.min(1, f * 1.4) + (hiG - midG) * Math.max(0, f * 1.9 - 1);
      const pb = bgB + (midB - bgB) * Math.min(1, f * 1.4) + (hiB - midB) * Math.max(0, f * 1.9 - 1);

      s.blendPixel(x, y, pr, pg, pb, 1, 0.28, 'replace', 0.45);
      s.addEmissive(x, y, pr, pg, pb, 0.5 * f);
    }
  }

  const ctrlY = sy0 + sh + Math.max(2, Math.floor((ch - pad * 2 - sh) * 0.45));
  if (ctrlY < y0 + ch - 2) {
    const leds = Math.max(2, Math.min(op.ledCount, Math.floor(sw / 4)));
    const ledRamps = ['lava_orange', 'slime_green', 'flesh_red', 'hazard_yellow', 'tech_blue'] as const;
    for (let k = 0; k < leds; k++) {
      const lx = sx0 + 2 + Math.round((k * (sw - 4)) / Math.max(1, leds - 1));
      const lit = rng.chance(0.65);
      const lramp = rng.pick(ledRamps);
      const [lr, lg, lb] = sampleRamp(lramp, lit ? 0.82 : 0.2);
      for (let oy = 0; oy <= 1; oy++) {
        for (let ox = 0; ox <= 1; ox++) {
          s.blendPixel(lx + ox, ctrlY + oy, lr, lg, lb, 1, 0.68, 'replace', 0.5);
          if (lit) s.addEmissive(lx + ox, ctrlY + oy, lr, lg, lb, 0.55);
        }
      }
    }
  }
}

function execLightFixture(s: Surface, op: OpLightFixture): void {
  const w = s.width;
  const h = s.height;
  const lw = Math.max(6, Math.round(op.w * w));
  const lh = Math.max(6, Math.round(op.h * h));
  const x0 = Math.round(op.cx * w - lw * 0.5);
  const y0 = Math.round(op.cy * h - lh * 0.5);
  const frame = Math.max(1, Math.min(3, Math.floor(Math.min(lw, lh) * 0.22)));

  const [fr, fg, fb] = sampleRamp(op.frameRamp, 0.42);
  s.drawBeveledRect(x0, y0, lw, lh, fr, fg, fb, 0.68, 1, 0.1, 0.65, 1, 0.05);

  const gx0 = x0 + frame;
  const gy0 = y0 + frame;
  const gw = Math.max(2, lw - frame * 2);
  const gh = Math.max(2, lh - frame * 2);

  for (let dy = 0; dy < gh; dy++) {
    const ny = gh <= 1 ? 0 : (dy / (gh - 1)) * 2 - 1;
    for (let dx = 0; dx < gw; dx++) {
      const nx = gw <= 1 ? 0 : (dx / (gw - 1)) * 2 - 1;
      const x = gx0 + dx;
      const y = gy0 + dy;
      const grime = periodicFbm(s.wrapX(x) / w, s.wrapY(y) / h, 10, 10, 2, 0.5, op.seed + 7);
      const core = clamp01((1 - (nx * nx * 0.45 + ny * ny * 0.45)) * (0.68 + grime * 0.35));
      const [lr, lg, lb] = sampleRamp(op.glowRamp, clamp01(0.45 + core * 0.48));

      const onCage =
        op.caged &&
        ((gw > gh && dx % 4 === 0) || (gh >= gw && dy % 4 === 0) || (gw >= 10 && gh >= 10 && dx === Math.floor(gw / 2)));

      if (onCage) {
        s.blendPixel(x, y, fr * 0.78, fg * 0.78, fb * 0.78, 1, 0.74, 'replace', 0.6);
        s.dampenEmissive(x, y, 0.1);
      } else {
        s.blendPixel(x, y, lr, lg, lb, 1, 0.56, 'replace', 0.35);
        s.addEmissive(x, y, lr, lg, lb, op.intensity * 0.65 * (0.65 + 0.35 * core));
      }
    }
  }
}

function execCrossBrace(s: Surface, op: OpCrossBrace): void {
  const w = s.width;
  const h = s.height;
  const bw = Math.max(12, Math.round(op.w * w));
  const bh = Math.max(12, Math.round(op.h * h));
  const x0 = Math.round(op.cx * w - bw * 0.5);
  const y0 = Math.round(op.cy * h - bh * 0.5);
  const x1 = x0 + bw - 1;
  const y1 = y0 + bh - 1;
  const halfT = Math.max(1.1, op.thicknessPx * 0.48);

  const [mr, mg, mb] = sampleRamp(op.ramp, 0.45);

  for (let y = y0 - 2; y <= y1 + 2; y++) {
    for (let x = x0 - 2; x <= x1 + 2; x++) {
      const d1 = distToSegment(x, y, x0, y0, x1, y1);
      const d2 = distToSegment(x, y, x0, y1, x1, y0);
      const d = Math.min(d1, d2);

      if (d <= halfT) {
        const bevel = clamp01(1 - d / (halfT + 0.4));
        const g = 1 + fineGrit(x, y, w, h, op.seed + 13) * 0.22;
        const shade = (0.82 + 0.24 * bevel) * g;
        s.blendPixel(x, y, mr * shade, mg * shade, mb * shade, 0.96, clamp01(0.62 + bevel * 0.1), 'replace', 0.68);
        s.dampenEmissive(x, y, 0.05);
      } else if (d <= halfT + 1.4) {
        s.multiplyColor(x, y, 0.74, 0.74, 0.74);
      }
    }
  }

  if (op.rivets) {
    const [rr, rg, rb] = sampleRamp(op.ramp, 0.66);
    s.drawRivet(Math.round((x0 + x1) * 0.5), Math.round((y0 + y1) * 0.5), 1.3, rr, rg, rb, 0.1, 0.58);
    s.drawRivet(x0 + 2, y0 + 2, 1.0, rr, rg, rb, 0.08, 0.58);
    s.drawRivet(x1 - 2, y0 + 2, 1.0, rr, rg, rb, 0.08, 0.58);
    s.drawRivet(x0 + 2, y1 - 2, 1.0, rr, rg, rb, 0.08, 0.58);
    s.drawRivet(x1 - 2, y1 - 2, 1.0, rr, rg, rb, 0.08, 0.58);
  }
}

function execEmblemRelief(s: Surface, op: OpEmblemRelief): void {
  const w = s.width;
  const h = s.height;
  const cx = Math.round(op.cx * w);
  const cy = Math.round(op.cy * h);
  const rad = Math.max(7, Math.round(op.radius * Math.min(w, h)));
  const radI = rad + 3;

  const [er, eg, eb] = sampleRamp(op.ramp, op.carved ? 0.24 : 0.56);
  const glowColor = op.glowRamp ? sampleRamp(op.glowRamp, 0.76) : null;

  const starPts: [number, number][] = [];
  for (let i = 0; i < 5; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI * 2) / 5;
    starPts.push([Math.cos(ang) * rad * 0.88, Math.sin(ang) * rad * 0.88]);
  }

  for (let dy = -radI; dy <= radI; dy++) {
    for (let dx = -radI; dx <= radI; dx++) {
      const r = Math.hypot(dx, dy);
      let mask = 0;

      if (op.style === 'occult_star') {
        if (Math.abs(r - rad * 0.9) < 1.25) mask = 1;
        for (let i = 0; i < 5; i++) {
          const a = starPts[i];
          const b = starPts[(i + 2) % 5];
          const d = distToSegment(dx, dy, a[0], a[1], b[0], b[1]);
          if (d < 1.15) mask = Math.max(mask, 1 - d / 1.3);
        }
      } else if (op.style === 'gothic_cross') {
        const armW = Math.max(1.6, rad * 0.18);
        const onV = Math.abs(dx) <= armW && Math.abs(dy) <= rad;
        const onH = Math.abs(dy + rad * 0.22) <= armW && Math.abs(dx) <= rad * 0.7;
        const onRing = Math.abs(r - rad * 0.45) < 1.25;
        if (onV || onH || onRing) mask = 1;
      } else if (op.style === 'tech_chevron') {
        const bar1 = Math.abs(Math.abs(dx) - (dy + rad * 0.55)) < 1.7 && dy > -rad * 0.65 && dy < rad * 0.25;
        const bar2 = Math.abs(Math.abs(dx) - (dy - rad * 0.05)) < 1.7 && dy > -rad * 0.05 && dy < rad * 0.75;
        const frame = Math.abs(Math.max(Math.abs(dx), Math.abs(dy)) - rad * 0.92) < 1.2;
        if (bar1 || bar2 || frame) mask = 1;
      } else if (op.style === 'hazard_diamond') {
        const man = Math.abs(dx) + Math.abs(dy);
        if (Math.abs(man - rad) < 1.4) mask = 1;
        else if (Math.abs(dx) <= 1.1 && dy >= -rad * 0.5 && dy <= rad * 0.15) mask = 1;
        else if (Math.hypot(dx, dy - rad * 0.42) <= 1.4) mask = 1;
      } else {
        const cranium = Math.hypot(dx, dy + rad * 0.15) < rad * 0.78;
        const jaw = Math.abs(dx) < rad * 0.42 && dy >= 0 && dy < rad * 0.78;
        const eyeL = Math.hypot(dx + rad * 0.28, dy + rad * 0.05) < rad * 0.21;
        const eyeR = Math.hypot(dx - rad * 0.28, dy + rad * 0.05) < rad * 0.21;
        const nose = Math.abs(dx) < rad * 0.11 && dy > rad * 0.14 && dy < rad * 0.34;
        const tooth = dy > rad * 0.45 && dy < rad * 0.74 && Math.abs(dx) < rad * 0.34 && (Math.round(dx) & 1) === 0;
        if ((cranium || jaw) && !eyeL && !eyeR && !nose && !tooth) {
          mask = 0.85;
        } else if (eyeL || eyeR) {
          const x = cx + dx;
          const y = cy + dy;
          if (glowColor) {
            s.blendPixel(x, y, glowColor[0], glowColor[1], glowColor[2], 0.9, 0.24, 'replace', 0.5);
            s.addEmissive(x, y, glowColor[0], glowColor[1], glowColor[2], 0.55);
          } else {
            s.blendPixel(x, y, 12, 10, 10, 0.9, 0.2, 'replace', 0.95);
          }
          continue;
        }
      }

      if (mask > 0.1) {
        const x = cx + dx;
        const y = cy + dy;
        // Weathering erosion breaks up carved stencils/reliefs so they look ancient
        const erode = periodicFbm(s.wrapX(x) / w, s.wrapY(y) / h, 10, 10, 2, 0.5, op.seed + 31);
        const eff = mask * clamp01((erode - 0.18) * 1.45);
        if (eff <= 0.05) continue;

        if (op.carved) {
          s.blendPixel(x, y, er, eg, eb, 0.68 * eff, -0.16 * eff, 'add', 0.9);
          if (glowColor) {
            s.addEmissive(x, y, glowColor[0], glowColor[1], glowColor[2], 0.42 * eff);
          }
        } else {
          s.blendPixel(x, y, er, eg, eb, 0.78 * eff, 0.14 * eff, 'add', 0.75);
        }
      }
    }
  }
}

function execCableDroop(s: Surface, op: OpCableDroop): void {
  const w = s.width;
  const h = s.height;
  const rng = new SeededRng(op.seed);
  const count = Math.max(1, op.count);

  for (let c = 0; c < count; c++) {
    const yBasePx = op.yBase * h + (c - (count - 1) * 0.5) * (op.thicknessPx + 1.4);
    const sagPx = op.sag * h * rng.float(0.75, 1.3);
    const phase = rng.float(0, Math.PI * 2);
    const freq = rng.pick([1, 2]);
    const halfT = Math.max(0.7, op.thicknessPx * 0.45);
    const tone = rng.float(0.24, 0.48);
    const [cr, cg, cb] = sampleRamp(op.ramp, tone);

    for (let x = 0; x < w; x++) {
      const u = x / w;
      const yc = yBasePx + sagPx * (0.5 - 0.5 * Math.cos(u * Math.PI * 2 * freq + phase));
      const yMin = Math.floor(yc - halfT - 1);
      const yMax = Math.ceil(yc + halfT + 2);

      for (let y = yMin; y <= yMax; y++) {
        const dy = y - yc;
        if (Math.abs(dy) <= halfT) {
          const cyl = Math.sqrt(Math.max(0, 1 - (dy / (halfT + 0.2)) ** 2));
          const shade = 0.72 + 0.36 * cyl;
          s.blendPixel(x, y, cr * shade, cg * shade, cb * shade, 1, clamp01(0.62 + cyl * 0.12), 'replace', 0.65);
          s.dampenEmissive(x, y, 0.1);
        } else if (dy > halfT && dy <= halfT + 2.0) {
          s.multiplyColor(x, y, 0.72, 0.72, 0.72);
        }
      }
    }
  }
}

function execRivetLine(s: Surface, op: OpRivetLine): void {
  const w = s.width;
  const h = s.height;
  const isHoriz = op.orientation === 'horizontal';
  const length = isHoriz ? w : h;
  const span = isHoriz ? h : w;
  const count = Math.max(2, Math.round(op.count));
  const step = length / count;
  const posPx = Math.round(op.pos * span);
  const [rr, rg, rb] = sampleRamp(op.ramp, 0.62);

  for (let k = 0; k < count; k++) {
    const l = Math.round((k + 0.5) * step);
    const x = isHoriz ? l : posPx;
    const y = isHoriz ? posPx : l;
    s.drawRivet(x, y, Math.min(1.4, op.radiusPx), rr, rg, rb, 0.09, 0.58);
  }
}

// ---------------------------------------------------------------------------
// Weathering, Surface & Post-Processing Operators
// ---------------------------------------------------------------------------

function execSurfaceGrain(s: Surface, op: OpSurfaceGrain): void {
  const w = s.width;
  const h = s.height;
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const macro = periodicFbm(u, v, 2, Math.max(2, Math.round((2 * h) / w)), 3, 0.55, op.seed + 37);
      const n = periodicFbm(u, v, op.scaleX, op.scaleY, op.octaves, 0.58, op.seed);
      const grit = fineGrit(x, y, w, h, op.seed + 109);
      const delta = (n - 0.5) * 1.4 + (macro - 0.5) * 0.9 + grit * 0.85;
      const i = y * w + x;
      const mul = 1 + delta * op.colorStrength;
      s.r[i] = clamp255(s.r[i] * mul);
      s.g[i] = clamp255(s.g[i] * mul);
      s.b[i] = clamp255(s.b[i] * mul);
      s.h[i] = clamp01(s.h[i] + ((n - 0.5) * 1.5 + grit * 0.7) * op.heightStrength);
    }
  }
}

function execCracks(s: Surface, op: OpCracks): void {
  const w = s.width;
  const h = s.height;
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const warpX = (periodicFbm(u, v, op.scaleX, op.scaleY, 3, 0.55, op.seed + 11) - 0.5) * 0.09;
      const warpY = (periodicFbm(u, v, op.scaleX, op.scaleY, 3, 0.55, op.seed + 29) - 0.5) * 0.09;
      const wu = modFloat(u + warpX, 1);
      const wv = modFloat(v + warpY, 1);

      const cell = periodicWorley(wu, wv, op.scaleX, op.scaleY, 0.92, op.seed + 53);
      const cluster = periodicFbm(u, v, 2, Math.max(2, Math.round((2 * h) / w)), 2, 0.5, op.seed + 101);
      const threshold = 0.036 * op.density * (0.35 + cluster * 1.1);

      if (cell.edge < threshold) {
        const strength = clamp01(1 - cell.edge / Math.max(1e-4, threshold));
        const i = y * w + x;
        s.h[i] = clamp01(s.h[i] - strength * op.depth * 0.72);
        const dark = 1 - strength * 0.52;
        s.r[i] *= dark;
        s.g[i] *= dark;
        s.b[i] *= dark;
        s.rough[i] = Math.min(1, s.rough[i] + strength * 0.25);
      }
    }
  }
}

function execGrimeDrips(s: Surface, op: OpGrimeDrips): void {
  const w = s.width;
  const h = s.height;
  const rng = new SeededRng(op.seed);
  const count = Math.max(2, op.count);

  for (let k = 0; k < count; k++) {
    const startX = rng.float(0, w);
    const startY =
      op.origin === 'top'
        ? rng.float(0, h * 0.08)
        : op.origin === 'band'
          ? op.originY * h + rng.float(-2, 3)
          : rng.float(0, h);
    const lenPx = Math.max(6, op.maxLength * h * rng.float(0.3, 1.0));
    // Thinner, more realistic weeping streaks rather than thick painted drips
    const baseRadius = rng.float(0.55, 1.55);
    const wobbleFreq = rng.float(0.09, 0.24);
    const wobblePhase = rng.float(0, Math.PI * 2);

    for (let step = 0; step < lenPx; step++) {
      const t = step / lenPx;
      const rad = Math.max(0.45, baseRadius * (1 - t * 0.72));
      const xCenter = startX + Math.sin(step * wobbleFreq + wobblePhase) * 0.85;
      const y = Math.round(startY + step);
      const fade = Math.pow(1 - t, 1.35) * op.opacity * 0.85;

      for (let dx = -Math.ceil(rad); dx <= Math.ceil(rad); dx++) {
        const x = Math.round(xCenter + dx);
        const dist = Math.abs(dx) / (rad + 0.45);
        if (dist > 1) continue;
        const grit = 0.75 + 0.5 * hash2i(s.wrapX(x), s.wrapY(y), op.seed + k * 17);
        const a = clamp01(fade * (1 - dist * 0.75) * grit);
        const [gr, gg, gb] = sampleRamp(op.ramp, clamp01(0.2 + (1 - t) * 0.34));
        s.blendPixel(x, y, gr, gg, gb, a, op.emissive ? 0.015 : -0.01, 'add', op.emissive ? 0.5 : 0.85);
        if (op.emissive) {
          // Restrained eerie seepage rather than neon highlighter streaks
          s.addEmissive(x, y, gr, gg, gb, a * 0.32);
        }
      }
    }
  }
}

function execCorrosionStain(s: Surface, op: OpCorrosionStain): void {
  const w = s.width;
  const h = s.height;
  const threshold = clamp01(1 - op.coverage);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const n = periodicFbm(u, v, op.scaleX, op.scaleY, 4, 0.6, op.seed);
      const detail = periodicValueNoise(u, v, op.scaleX * 4, op.scaleY * 4, op.seed + 83);
      const grit = fineGrit(x, y, w, h, op.seed + 157);
      const vMask = n * 0.78 + detail * 0.22;
      if (vMask > threshold) {
        const t = clamp01((vMask - threshold) / Math.max(0.05, 1 - threshold));
        const a = Math.pow(t, 0.85) * op.opacity * 0.85;
        const [sr, sg, sb] = sampleRamp(op.ramp, clamp01(0.2 + detail * 0.38 + t * 0.16 + grit * 0.14));
        s.blendPixel(x, y, sr, sg, sb, a, op.heightOffset * t * 0.6, 'add', op.emissive ? 0.5 : 0.92);
        if (op.emissive) {
          s.addEmissive(x, y, sr, sg, sb, a * 0.28);
        }
      }
    }
  }
}

function execScratches(s: Surface, op: OpScratches): void {
  const w = s.width;
  const h = s.height;
  const rng = new SeededRng(op.seed);

  for (let k = 0; k < op.count; k++) {
    let x = rng.float(0, w);
    let y = rng.float(0, h);
    let angle = rng.float(0, Math.PI * 2);
    const len = Math.max(3, Math.round(op.lengthPx * rng.float(0.4, 1.3)));

    for (let step = 0; step < len; step++) {
      const fade = Math.sin((step / len) * Math.PI) * op.intensity * 0.75;
      const i = s.idx(Math.round(x), Math.round(y));
      s.r[i] = clamp255(s.r[i] + 34 * fade);
      s.g[i] = clamp255(s.g[i] + 34 * fade);
      s.b[i] = clamp255(s.b[i] + 34 * fade);
      s.h[i] = clamp01(s.h[i] - 0.05 * fade);
      s.rough[i] = Math.max(0.35, s.rough[i] - 0.18 * fade);

      angle += rng.float(-0.22, 0.22);
      x += Math.cos(angle);
      y += Math.sin(angle);
    }
  }
}

/**
 * Gritty, photographic directional lighting pass:
 * subtle relief shading, restrained crevice AO (no heavy black outlines),
 * dampened matte specular, and soft emissive bloom.
 */
function execBakeLighting(s: Surface, op: OpBakeLighting): void {
  const w = s.width;
  const h = s.height;

  const rad = (op.lightAngleDeg * Math.PI) / 180;
  const elev = clamp01(op.lightElevation);
  const horiz = Math.sqrt(Math.max(0.05, 1 - elev * elev));
  const lx = Math.cos(rad) * horiz;
  const ly = Math.sin(rad) * horiz;
  const lz = elev;

  const hx = lx;
  const hy = ly;
  const hz = lz + 1;
  const hLen = Math.hypot(hx, hy, hz) || 1;
  const nhx = hx / hLen;
  const nhy = hy / hLen;
  const nhz = hz / hLen;

  const bloomR = new Float32Array(s.size);
  const bloomG = new Float32Array(s.size);
  const bloomB = new Float32Array(s.size);

  if (op.bloomStrength > 0.01) {
    const tmpR = new Float32Array(s.size);
    const tmpG = new Float32Array(s.size);
    const tmpB = new Float32Array(s.size);
    const kernel = [0.06, 0.12, 0.18, 0.28, 0.18, 0.12, 0.06];
    const halfK = 3;

    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        for (let k = -halfK; k <= halfK; k++) {
          const idx = rowOff + s.wrapX(x + k);
          const wt = kernel[k + halfK];
          sr += s.emR[idx] * wt;
          sg += s.emG[idx] * wt;
          sb += s.emB[idx] * wt;
        }
        tmpR[rowOff + x] = sr;
        tmpG[rowOff + x] = sg;
        tmpB[rowOff + x] = sb;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        for (let k = -halfK; k <= halfK; k++) {
          const idx = s.wrapY(y + k) * w + x;
          const wt = kernel[k + halfK];
          sr += tmpR[idx] * wt;
          sg += tmpG[idx] * wt;
          sb += tmpB[idx] * wt;
        }
        const i = y * w + x;
        bloomR[i] = sr;
        bloomG[i] = sg;
        bloomB[i] = sb;
      }
    }
  }

  for (let y = 0; y < h; y++) {
    const ym1 = s.wrapY(y - 1) * w;
    const y0 = y * w;
    const yp1 = s.wrapY(y + 1) * w;

    for (let x = 0; x < w; x++) {
      const xm1 = s.wrapX(x - 1);
      const xp1 = s.wrapX(x + 1);
      const i = y0 + x;

      const hTL = s.h[ym1 + xm1];
      const hT = s.h[ym1 + x];
      const hTR = s.h[ym1 + xp1];
      const hL = s.h[y0 + xm1];
      const hC = s.h[i];
      const hR = s.h[y0 + xp1];
      const hBL = s.h[yp1 + xm1];
      const hB = s.h[yp1 + x];
      const hBR = s.h[yp1 + xp1];

      const gx = (hTR + 2 * hR + hBR) - (hTL + 2 * hL + hBL);
      const gy = (hBL + 2 * hB + hBR) - (hTL + 2 * hT + hTR);

      let nx = -gx * op.bumpStrength;
      let ny = -gy * op.bumpStrength;
      let nz = 1.0;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      const ndl = Math.max(0, nx * lx + ny * ly + nz * lz);

      // Gentle crevice darkening without comic-book black halos
      const avgNear = (hTL + hT + hTR + hL + hR + hBL + hB + hBR) * 0.125;
      const xm2 = s.wrapX(x - 2);
      const xp2 = s.wrapX(x + 2);
      const ym2 = s.wrapY(y - 2) * w;
      const yp2 = s.wrapY(y + 2) * w;
      const avgFar = (s.h[ym2 + x] + s.h[yp2 + x] + s.h[y0 + xm2] + s.h[y0 + xp2]) * 0.25;
      const cavity = Math.max(0, (avgNear * 0.65 + avgFar * 0.35) - hC);
      const ao = clamp01(1 - cavity * op.aoStrength * 2.8);

      // Matte industrial specular: only worn metal catches a subtle glint
      const rough = clamp01(s.rough[i]);
      const shininess = 8 + (1 - rough) * 26;
      const ndh = Math.max(0, nx * nhx + ny * nhy + nz * nhz);
      const spec = Math.pow(ndh, shininess) * Math.max(0, 0.72 - rough) * 0.42 * ao;

      // Grounded dark exposure curve
      const light = (op.ambient + (1 - op.ambient) * (0.34 + ndl * 0.76)) * ao;

      const applyChannel = (base: number, em: number, bl: number): number => {
        const lit = base * light + spec * 78;
        // Pivoted slightly below mid-gray (96) to keep moody Doom shadows deep without clipping highlights
        const contrasted = (lit - 96) * op.contrast + 92;
        return clamp255(contrasted + em * 0.8 + bl * op.bloomStrength);
      };

      s.r[i] = applyChannel(s.r[i], s.emR[i], bloomR[i]);
      s.g[i] = applyChannel(s.g[i], s.emG[i], bloomG[i]);
      s.b[i] = applyChannel(s.b[i], s.emB[i], bloomB[i]);
    }
  }
}

function execQuantizePalette(s: Surface, op: OpQuantizePalette): void {
  const w = s.width;
  const h = s.height;
  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const i = rowOff + x;
      const [qr, qg, qb] = quantizeRgb(s.r[i], s.g[i], s.b[i], x, y, op.preset, op.ditherStrength);
      s.r[i] = qr;
      s.g[i] = qg;
      s.b[i] = qb;
    }
  }
}

// ---------------------------------------------------------------------------
// Main Program Interpreter
// ---------------------------------------------------------------------------

export function executeOp(surface: Surface, op: TextureOp): void {
  switch (op.op) {
    case 'base_brick':
      execBaseBrick(surface, op);
      break;
    case 'base_ashlar':
      execBaseAshlar(surface, op);
      break;
    case 'base_tech_panels':
      execBaseTechPanels(surface, op);
      break;
    case 'base_corrugated':
      execBaseCorrugated(surface, op);
      break;
    case 'base_wood_planks':
      execBaseWoodPlanks(surface, op);
      break;
    case 'base_concrete':
      execBaseConcrete(surface, op);
      break;
    case 'base_hex_plate':
      execBaseHexPlate(surface, op);
      break;
    case 'base_flesh':
      execBaseFlesh(surface, op);
      break;
    case 'base_lava_rock':
      execBaseLavaRock(surface, op);
      break;
    case 'base_cobble':
      execBaseCobble(surface, op);
      break;
    case 'base_circuit_wall':
      execBaseCircuitWall(surface, op);
      break;
    case 'trim_band':
      execTrimBand(surface, op);
      break;
    case 'recessed_window':
      execRecessedWindow(surface, op);
      break;
    case 'vent_grate':
      execVentGrate(surface, op);
      break;
    case 'pipe_run':
      execPipeRun(surface, op);
      break;
    case 'computer_console':
      execComputerConsole(surface, op);
      break;
    case 'light_fixture':
      execLightFixture(surface, op);
      break;
    case 'cross_brace':
      execCrossBrace(surface, op);
      break;
    case 'emblem_relief':
      execEmblemRelief(surface, op);
      break;
    case 'cable_droop':
      execCableDroop(surface, op);
      break;
    case 'rivet_line':
      execRivetLine(surface, op);
      break;
    case 'armored_door':
      execArmoredDoor(surface, op);
      break;
    case 'wall_switch':
      execWallSwitch(surface, op);
      break;
    case 'vertical_ribs':
      execVerticalRibs(surface, op);
      break;
    case 'chain_fence':
      execChainFence(surface, op);
      break;
    case 'stencil_mark':
      execStencilMark(surface, op);
      break;
    case 'bullet_holes':
      execBulletHoles(surface, op);
      break;
    case 'surface_grain':
      execSurfaceGrain(surface, op);
      break;
    case 'cracks':
      execCracks(surface, op);
      break;
    case 'grime_drips':
      execGrimeDrips(surface, op);
      break;
    case 'corrosion_stain':
      execCorrosionStain(surface, op);
      break;
    case 'scratches':
      execScratches(surface, op);
      break;
    case 'bake_lighting':
      execBakeLighting(surface, op);
      break;
    case 'quantize_palette':
      execQuantizePalette(surface, op);
      break;
  }
}

/**
 * Executes a TextureProgram deterministically and returns the rendered RGBA image
 * and heightmap visualization.
 */
export function renderProgram(program: TextureProgram): RenderResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const surface = new Surface(program.width, program.height);

  for (const op of program.ops) {
    executeOp(surface, op);
  }

  const rgba = new Uint8ClampedArray(surface.size * 4);
  for (let i = 0; i < surface.size; i++) {
    const p = i * 4;
    rgba[p] = clamp255(Math.round(surface.r[i]));
    rgba[p + 1] = clamp255(Math.round(surface.g[i]));
    rgba[p + 2] = clamp255(Math.round(surface.b[i]));
    rgba[p + 3] = 255;
  }

  const heightRgba = surface.toHeightImageData();
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    width: surface.width,
    height: surface.height,
    rgba,
    heightRgba,
    renderMs: Math.max(0, t1 - t0),
  };
}
