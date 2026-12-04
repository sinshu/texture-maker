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
// Base Substrate Operators
// ---------------------------------------------------------------------------

function execBaseBrick(s: Surface, op: OpBaseBrick): void {
  const w = s.width;
  const h = s.height;
  // Ensure even row count when stagger != 0 so vertical tiling wraps seamlessly
  const rows = op.stagger > 0.01 ? Math.max(2, Math.round(op.rows / 2) * 2) : Math.max(1, Math.round(op.rows));
  const cols = Math.max(1, Math.round(op.cols));
  const rowH = h / rows;
  const colW = w / cols;
  const halfMortar = Math.max(0.5, op.mortarPx * 0.5);
  const bevel = Math.max(0.5, op.bevelPx);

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

      // Subtle chipping noise along edges (strictly periodic)
      const chipNoise = periodicFbm(u, v, Math.max(4, cols * 2), Math.max(4, rows * 2), 3, 0.55, op.seed + 31);
      const chip = (chipNoise - 0.5) * op.chipStrength * 2.2;

      const distX = Math.min(lx, colW - lx) + chip;
      const distY = Math.min(ly, rowH - ly) + chip;
      const edgeDist = Math.min(distX, distY);

      const grain = periodicFbm(u, v, Math.max(6, cols * 3), Math.max(6, rows * 3), 3, 0.6, op.seed + 71);
      const micro = periodicValueNoise(u, v, Math.max(16, w >> 1), Math.max(16, h >> 1), op.seed + 113);

      const i = y * w + x;
      if (edgeDist < halfMortar) {
        const mt = clamp01(0.18 + grain * 0.25 + (micro - 0.5) * 0.12);
        const [mr, mg, mb] = sampleRamp(op.mortarRamp, mt);
        s.r[i] = mr;
        s.g[i] = mg;
        s.b[i] = mb;
        s.h[i] = clamp01(0.14 + grain * 0.08);
        s.rough[i] = 0.92;
      } else {
        const brickHash = hash2i(colIdx, rowIdx, op.seed);
        const brickHash2 = hash2i(colIdx, rowIdx, op.seed + 409);
        const bevelT = clamp01((edgeDist - halfMortar) / bevel);
        const bevelCurve = Math.sqrt(bevelT);

        // Slight individual brick tilt & height variation
        const tilt = ((brickHash2 - 0.5) * (lx / colW - 0.5) + (brickHash - 0.5) * (ly / rowH - 0.5)) * 0.12;
        const baseT = 0.44 + (brickHash - 0.5) * op.colorJitter + (grain - 0.5) * 0.28 + (micro - 0.5) * 0.14;
        const shadeT = clamp01(baseT * (0.8 + 0.2 * bevelCurve));
        const [br, bg, bb] = sampleRamp(op.ramp, shadeT);

        s.r[i] = br;
        s.g[i] = bg;
        s.b[i] = bb;
        const hVal = 0.45 + bevelCurve * 0.28 + (brickHash2 - 0.5) * op.heightJitter + tilt + (grain - 0.5) * 0.09;
        s.h[i] = clamp01(hVal);
        s.rough[i] = clamp01(op.roughness + (micro - 0.5) * 0.15);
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
  const halfMortar = Math.max(0.6, op.mortarPx * 0.5);

  // Build per-row variable block boundaries that sum cleanly to width w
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

      const wobble = (periodicFbm(u, v, Math.max(4, cols * 2), Math.max(4, rows * 2), 3, 0.55, op.seed + 19) - 0.5) * 1.4;
      const edgeDist = Math.min(lx, bw - lx, ly, rowH - ly) + wobble;

      const fbm = periodicFbm(u, v, 4, Math.max(4, Math.round((4 * h) / w)), 4, 0.55, op.seed + 59);
      const ridge = periodicRidgedFbm(u, v, 3, Math.max(3, Math.round((3 * h) / w)), 4, 0.52, op.seed + 97);
      const vein = Math.pow(ridge, 3.0) * op.veinStrength;

      const i = y * w + x;
      if (edgeDist < halfMortar) {
        const [mr, mg, mb] = sampleRamp(op.mortarRamp, clamp01(0.16 + fbm * 0.22));
        s.r[i] = mr;
        s.g[i] = mg;
        s.b[i] = mb;
        s.h[i] = clamp01(0.15 + fbm * 0.08);
        s.rough[i] = 0.9;
      } else {
        const bh = hash2i(colIdx, rowIdx, op.seed + 3);
        const bevelT = clamp01((edgeDist - halfMortar) / 3.0);
        const shadeT = clamp01(
          0.44 + (bh - 0.5) * op.colorJitter + (fbm - 0.5) * 0.25 + vein * 0.45 - (1 - bevelT) * 0.16,
        );
        const [sr, sg, sb] = sampleRamp(op.ramp, shadeT);
        s.r[i] = sr;
        s.g[i] = sg;
        s.b[i] = sb;
        s.h[i] = clamp01(0.46 + Math.sqrt(bevelT) * 0.28 + (bh - 0.5) * 0.08 + (fbm - 0.5) * 0.08 - vein * 0.06);
        s.rough[i] = clamp01(op.roughness - vein * 0.15);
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
      tone: 0.48 + rng.float(-op.panelJitter, op.panelJitter),
      useAccent: rng.chance(0.24),
      heightBias: rng.float(-0.04, 0.06),
    });
  };

  for (let ry = 0; ry < rows; ry++) {
    for (let rx = 0; rx < cols; rx++) {
      subdivide(rx * cellW, ry * cellH, (rx + 1) * cellW, (ry + 1) * cellH, 2);
    }
  }

  // Fill seam background first
  const [seamR, seamG, seamB] = sampleRamp(op.ramp, 0.1);
  for (let i = 0; i < s.size; i++) {
    s.r[i] = seamR;
    s.g[i] = seamG;
    s.b[i] = seamB;
    s.h[i] = 0.16;
    s.rough[i] = 0.8;
  }

  const seam = Math.max(1, Math.round(op.seamPx));
  const bevel = Math.max(1, op.bevelPx);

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
        // Subtle vertical brushed sheen
        const brush = periodicValueNoise(u, v, Math.max(12, w >> 1), Math.max(4, h >> 3), op.seed + 211);
        const wear = periodicFbm(u, v, 4, Math.max(4, Math.round((4 * h) / w)), 3, 0.55, op.seed + 307);
        // Edge wear brightens metallic edges slightly
        const edgeWear = distEdge === 1 ? 0.08 : 0;

        const shadeT = clamp01(p.tone + (brush - 0.5) * 0.1 + (wear - 0.5) * 0.16 + edgeWear);
        const [cr, cg, cb] = sampleRamp(ramp, shadeT);
        const hVal = clamp01(0.42 + bt * 0.24 + p.heightBias + (wear - 0.5) * 0.04);

        s.blendPixel(x, y, cr, cg, cb, 1, hVal, 'replace', clamp01(op.roughness + (wear - 0.5) * 0.2));
      }
    }

    // Optional corner bolts on large-enough panels
    if (op.cornerBolts && pw >= 14 && ph >= 14) {
      const inset = Math.min(3, Math.floor(Math.min(pw, ph) / 4));
      const [br, bg, bb] = sampleRamp(op.ramp, 0.72);
      const corners = [
        [px + inset, py + inset],
        [px + pw - 1 - inset, py + inset],
        [px + inset, py + ph - 1 - inset],
        [px + pw - 1 - inset, py + ph - 1 - inset],
      ];
      for (const [cx, cy] of corners) {
        s.drawRivet(cx, cy, 1.15, br, bg, bb, 0.14, 0.3);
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
      const ridge = Math.pow(wave, 0.85);
      const grime = periodicFbm(u, v, 6, Math.max(6, Math.round((6 * h) / w)), 3, 0.55, op.seed + 11);
      const micro = periodicValueNoise(u, v, Math.max(16, w >> 1), Math.max(16, h >> 1), op.seed + 43);

      const shadeT = clamp01(0.28 + ridge * 0.44 + (grime - 0.5) * 0.18 + (micro - 0.5) * 0.08);
      const [cr, cg, cb] = sampleRamp(op.ramp, shadeT);
      const i = y * w + x;
      s.r[i] = cr;
      s.g[i] = cg;
      s.b[i] = cb;
      s.h[i] = clamp01(0.28 + ridge * op.depth + (grime - 0.5) * 0.05);
      s.rough[i] = clamp01(op.roughness + (1 - ridge) * 0.18);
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

  // Knot positions in normalized coords
  const knots: { u: number; v: number; rad: number }[] = [];
  for (let k = 0; k < op.knots; k++) {
    knots.push({ u: rng.next(), v: rng.next(), rad: rng.float(0.03, 0.07) });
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

      // Elongated wood grain noise
      const gx = op.orientation === 'vertical' ? planks * 4 : 3;
      const gy = op.orientation === 'vertical' ? 3 : planks * 4;
      const grainBase = periodicFbm(
        modFloat(u + plankPhase[pIdx], 1),
        modFloat(v + plankPhase[pIdx] * 0.7, 1),
        gx,
        gy,
        4,
        0.58,
        op.seed + 77,
      );
      const ring = 0.5 + 0.5 * Math.sin((grainBase * 10 + along * 2) * Math.PI);

      // Knot darkening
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
      if (seamDistPx < 0.85) {
        const [sr, sg, sb] = sampleRamp(op.ramp, 0.08);
        s.r[i] = sr;
        s.g[i] = sg;
        s.b[i] = sb;
        s.h[i] = 0.14;
        s.rough[i] = 0.92;
      } else {
        const bevel = clamp01((seamDistPx - 0.85) / 2.2);
        const shadeT = clamp01(
          0.46 +
            plankTone[pIdx] +
            (ring - 0.5) * op.grainStrength * 0.34 +
            (grainBase - 0.5) * 0.22 -
            knotDark * 0.28,
        );
        const [cr, cg, cb] = sampleRamp(op.ramp, shadeT);
        s.r[i] = cr;
        s.g[i] = cg;
        s.b[i] = cb;
        s.h[i] = clamp01(0.45 + bevel * 0.22 + (ring - 0.5) * 0.07 - knotDark * 0.1);
        s.rough[i] = 0.84;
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

      const macro = periodicFbm(u, v, 3, Math.max(3, Math.round((3 * h) / w)), 4, 0.58, op.seed + 13);
      const fine = periodicValueNoise(u, v, Math.max(24, w), Math.max(24, h), op.seed + 79);
      const pits = periodicWorley(u, v, Math.max(6, w >> 3), Math.max(6, h >> 3), 0.9, op.seed + 149);
      const isPit = pits.f1 < 0.16 * op.pitDensity;

      const i = y * w + x;
      let hVal = 0.52 + (macro - 0.5) * 0.16 + (fine - 0.5) * 0.06;
      let shadeT = 0.48 + (macro - 0.5) * 0.28 + (fine - 0.5) * 0.12;

      if (seamDist < 0.9) {
        hVal -= 0.26;
        shadeT -= 0.22;
      } else if (seamDist < 2.2) {
        hVal -= 0.08 * (1 - (seamDist - 0.9) / 1.3);
      }

      if (isPit) {
        hVal -= 0.2;
        shadeT -= 0.22;
      }

      const [cr, cg, cb] = sampleRamp(op.ramp, clamp01(shadeT));
      s.r[i] = cr;
      s.g[i] = cg;
      s.b[i] = cb;
      s.h[i] = clamp01(hVal);
      s.rough[i] = clamp01(op.roughness + (fine - 0.5) * 0.12);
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
      const wear = periodicFbm(u, v, 4, Math.max(4, Math.round((4 * h) / w)), 3, 0.55, op.seed + 23);

      let hVal = 0.45;
      let shadeT = 0.45 + (wear - 0.5) * 0.2;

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
        const lug = Math.max(0, 1 - Math.hypot(rx * 2.2, ry * 6.0));
        hVal = 0.42 + lug * 0.34 + (wear - 0.5) * 0.05;
        shadeT = 0.4 + lug * 0.32 + (wear - 0.5) * 0.18;
      } else if (op.style === 'hex') {
        // Periodic staggered Voronoi approximates crisp interlocking hex plates
        const worley = periodicWorley(u, v, cx, cy, 0.12, op.seed + 5);
        const groove = clamp01((worley.edge - 0.07) / 0.08);
        hVal = 0.22 + groove * 0.48 + (worley.cellHash - 0.5) * 0.06;
        shadeT = 0.2 + groove * 0.42 + (worley.cellHash - 0.5) * 0.14 + (wear - 0.5) * 0.16;
      } else {
        // Octagonal industrial floor grid
        const fx = Math.abs(modFloat(u * cx, 1) - 0.5) * 2;
        const fy = Math.abs(modFloat(v * cy, 1) - 0.5) * 2;
        const oct = Math.max(fx, fy, (fx + fy) * 0.72);
        const plate = oct < 0.84 ? 1 : 0;
        const bevel = clamp01((0.88 - oct) / 0.12);
        const centerDimple = Math.hypot(fx, fy) < 0.25 ? -0.14 : 0;
        hVal = 0.2 + plate * 0.3 + bevel * 0.22 + centerDimple;
        shadeT = 0.22 + bevel * 0.42 + (wear - 0.5) * 0.18 + centerDimple * 0.4;
      }

      const [cr, cg, cb] = sampleRamp(op.ramp, clamp01(shadeT));
      const i = y * w + x;
      s.r[i] = cr;
      s.g[i] = cg;
      s.b[i] = cb;
      s.h[i] = clamp01(hVal);
      s.rough[i] = clamp01(op.roughness + (wear - 0.5) * 0.2);
    }
  }
}

function execBaseFlesh(s: Surface, op: OpBaseFlesh): void {
  const w = s.width;
  const h = s.height;
  const cx = Math.max(2, Math.round(op.cellsX));
  const cy = Math.max(2, Math.round(op.cellsY));

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const warpX = (periodicFbm(u, v, 3, Math.max(3, Math.round((3 * h) / w)), 3, 0.55, op.seed + 17) - 0.5) * 0.08;
      const warpY = (periodicFbm(u, v, 3, Math.max(3, Math.round((3 * h) / w)), 3, 0.55, op.seed + 53) - 0.5) * 0.08;
      const wu = modFloat(u + warpX, 1);
      const wv = modFloat(v + warpY, 1);

      const cell = periodicWorley(wu, wv, cx, cy, 0.85, op.seed + 7);
      const ridge = periodicRidgedFbm(wu, wv, cx, cy, 4, 0.55, op.seed + 109);
      const bulge = clamp01(1 - cell.f1 * 1.25);
      const veinMask = Math.pow(ridge, 3.2) * op.veinStrength;

      const [fr, fg, fb] = sampleRamp(op.ramp, clamp01(0.2 + bulge * 0.58 + (cell.cellHash - 0.5) * 0.16));
      const [vr, vg, vb] = sampleRamp(op.veinRamp, clamp01(0.35 + ridge * 0.5));
      const vm = clamp01(veinMask);

      const i = y * w + x;
      s.r[i] = fr * (1 - vm) + vr * vm;
      s.g[i] = fg * (1 - vm) + vg * vm;
      s.b[i] = fb * (1 - vm) + vb * vm;
      s.h[i] = clamp01(0.22 + Math.sqrt(bulge) * 0.54 + vm * 0.18);
      s.rough[i] = clamp01(0.28 + (1 - bulge) * 0.35);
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

  // Drop shadow underneath/right of trim band
  for (let d = 0; d < 3; d++) {
    const shAlpha = 0.38 - d * 0.11;
    for (let l = 0; l < length; l++) {
      const x = isHoriz ? l : start + thickPx + d;
      const y = isHoriz ? start + thickPx + d : l;
      s.multiplyColor(x, y, 1 - shAlpha, 1 - shAlpha, 1 - shAlpha);
    }
  }

  const hazardRamp = op.hazardRamp ?? 'hazard_yellow';

  for (let t = 0; t < thickPx; t++) {
    const edgeDist = Math.min(t, thickPx - 1 - t);
    const bevelT = clamp01((edgeDist + 0.5) / Math.min(3, thickPx * 0.35));

    for (let l = 0; l < length; l++) {
      const x = isHoriz ? l : start + t;
      const y = isHoriz ? start + t : l;
      const u = s.wrapX(x) / w;
      const v = s.wrapY(y) / h;

      const noise = periodicFbm(u, v, 8, Math.max(8, Math.round((8 * h) / w)), 2, 0.5, op.seed + 17);
      let hVal = 0.66 + bevelT * 0.16;
      let shadeT = 0.45 + bevelT * 0.16 + (noise - 0.5) * 0.14;
      let ramp = op.ramp;

      if (op.style === 'ridged') {
        const groove = (t === Math.floor(thickPx * 0.3) || t === Math.floor(thickPx * 0.7)) ? -0.18 : 0;
        hVal += groove;
        shadeT += groove * 0.8;
      } else if (op.style === 'hazard') {
        // Diagonal warning stripes (period divides length cleanly for seamless wrap!)
        const stripePeriod = Math.max(8, Math.round(length / Math.max(4, Math.round(length / 10))));
        const diag = ((l + t) % stripePeriod + stripePeriod) % stripePeriod;
        const isBlack = diag < stripePeriod * 0.5;
        if (edgeDist >= 1) {
          if (isBlack) {
            ramp = 'metal_dark';
            shadeT = 0.16 + (noise - 0.5) * 0.1;
          } else {
            ramp = hazardRamp;
            shadeT = 0.62 + (noise - 0.5) * 0.14;
          }
        }
      }

      if (edgeDist === 0) {
        shadeT -= 0.22;
        hVal -= 0.16;
      }

      const [cr, cg, cb] = sampleRamp(ramp, clamp01(shadeT));
      s.blendPixel(x, y, cr, cg, cb, 0.98, clamp01(hVal), 'replace', 0.42);
      s.dampenEmissive(x, y, 0.05);
    }
  }

  if (op.style === 'riveted' || op.rivetCount > 0) {
    const count = Math.max(2, op.rivetCount);
    const step = length / count;
    const centerT = start + Math.floor(thickPx * 0.5);
    const [rr, rg, rb] = sampleRamp(op.ramp, 0.78);
    for (let k = 0; k < count; k++) {
      const posL = Math.round((k + 0.5) * step);
      const rx = isHoriz ? posL : centerT;
      const ry = isHoriz ? centerT : posL;
      s.drawRivet(rx, ry, Math.min(2, Math.max(1.1, thickPx * 0.18)), rr, rg, rb, 0.14, 0.3);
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
  // oct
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

  // 1. Subtle ambient shadow halo around outer frame
  for (let dy = -Math.ceil(outerHh) - 2; dy <= Math.ceil(outerHh) + 3; dy++) {
    for (let dx = -Math.ceil(outerHw) - 2; dx <= Math.ceil(outerHw) + 3; dx++) {
      const inOuter = isInsideWindowShape(dx, dy, outerHw + 1.5, outerHh + 1.5, op.shape);
      const inExact = isInsideWindowShape(dx, dy, outerHw, outerHh, op.shape);
      if (inOuter && !inExact) {
        const sh = dy > 0 || dx > 0 ? 0.58 : 0.76;
        s.multiplyColor(cx + dx, cy + dy, sh, sh, sh);
      }
    }
  }

  // 2. Frame + Recessed Interior
  for (let dy = -Math.ceil(outerHh); dy <= Math.ceil(outerHh); dy++) {
    for (let dx = -Math.ceil(outerHw); dx <= Math.ceil(outerHw); dx++) {
      const inOuter = isInsideWindowShape(dx, dy, outerHw, outerHh, op.shape);
      if (!inOuter) continue;

      const x = cx + dx;
      const y = cy + dy;
      const u = s.wrapX(x) / w;
      const v = s.wrapY(y) / h;
      const inInner = isInsideWindowShape(dx, dy, innerHw, innerHh, op.shape);

      if (!inInner) {
        // Heavy architectural frame
        const fNoise = periodicFbm(u, v, 8, Math.max(8, Math.round((8 * h) / w)), 2, 0.5, op.seed + 31);
        // Bevel: higher in center of frame
        const nearOuter = !isInsideWindowShape(dx, dy, outerHw - 1.2, outerHh - 1.2, op.shape);
        const nearInner = isInsideWindowShape(dx, dy, innerHw + 1.2, innerHh + 1.2, op.shape);
        let hVal = 0.76;
        let shadeT = 0.52 + (fNoise - 0.5) * 0.2;
        if (nearOuter) {
          hVal = 0.62;
          shadeT -= 0.1;
        }
        if (nearInner) {
          hVal = 0.56;
          shadeT -= 0.16;
        }
        const [fr, fg, fb] = sampleRamp(op.frameRamp, clamp01(shadeT));
        s.blendPixel(x, y, fr, fg, fb, 1, hVal, 'replace', 0.65);
        s.dampenEmissive(x, y, 0);
      } else {
        // Recessed interior cavity
        const nx = dx / innerHw; // -1..1
        const ny = dy / innerHh; // -1..1
        const depthAO = clamp01(1 - Math.max(Math.abs(nx), Math.abs(ny)) * 0.55);
        const topShadow = ny < -0.55 ? clamp01((ny + 1) / 0.45) : 1;

        if (op.interior === 'dark_void') {
          const glow = 0.08 + depthAO * 0.12 * topShadow;
          const [ir, ig, ib] = sampleRamp('metal_dark', glow);
          s.blendPixel(x, y, ir, ig, ib, 1, 0.08, 'replace', 0.95);
          s.dampenEmissive(x, y, 0);
        } else if (op.interior === 'stained') {
          const cell = periodicWorley(u, v, 10, Math.max(10, Math.round((10 * h) / w)), 0.7, op.seed + 83);
          const lead = cell.edge < 0.12;
          if (lead) {
            s.blendPixel(x, y, 18, 16, 18, 1, 0.22, 'replace', 0.7);
            s.dampenEmissive(x, y, 0);
          } else {
            const palettePick = cell.cellHash < 0.35 ? 'lava_orange' : cell.cellHash < 0.7 ? 'flesh_red' : 'tech_blue';
            const [gr, gg, gb] = sampleRamp(palettePick, clamp01(0.42 + depthAO * 0.4));
            s.blendPixel(x, y, gr, gg, gb, 1, 0.12, 'replace', 0.4);
            s.addEmissive(x, y, gr, gg, gb, 0.45 * depthAO);
          }
        } else {
          const glowRamp =
            op.interior === 'glow_amber'
              ? 'lava_orange'
              : op.interior === 'glow_green'
                ? 'slime_green'
                : op.interior === 'glow_blue'
                  ? 'tech_blue'
                  : 'flesh_red';
          const flicker = periodicFbm(u, v, 6, Math.max(6, Math.round((6 * h) / w)), 2, 0.5, op.seed + 51);
          const intensity = clamp01((0.35 + depthAO * 0.55) * (0.75 + flicker * 0.35) * (0.6 + 0.4 * topShadow));
          const [gr, gg, gb] = sampleRamp(glowRamp, intensity);
          s.blendPixel(x, y, gr, gg, gb, 1, 0.1, 'replace', 0.3);
          s.addEmissive(x, y, gr, gg, gb, 0.65 * intensity);
        }
      }
    }
  }

  // 3. Iron grate bars across the interior
  const [barR, barG, barB] = sampleRamp(op.barRamp, 0.52);
  const [barHiR, barHiG, barHiB] = sampleRamp(op.barRamp, 0.74);
  const barHalf = Math.max(0.7, Math.min(1.6, Math.min(innerHw, innerHh) * 0.08));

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
      const inBarShadow = !onBar && (minDistX <= barHalf + 1.6 || minDistY <= barHalf + 1.6);

      if (onBar) {
        const x = cx + dx;
        const y = cy + dy;
        const isCross = minDistX <= barHalf + 0.6 && minDistY <= barHalf + 0.6;
        const dist = Math.min(minDistX, minDistY);
        const cyl = Math.sqrt(Math.max(0, 1 - (dist / (barHalf + 0.3)) ** 2));
        const cr = isCross ? barHiR : barR * (0.72 + 0.4 * cyl);
        const cg = isCross ? barHiG : barG * (0.72 + 0.4 * cyl);
        const cb = isCross ? barHiB : barB * (0.72 + 0.4 * cyl);
        s.blendPixel(x, y, cr, cg, cb, 1, clamp01(0.56 + cyl * 0.14 + (isCross ? 0.06 : 0)), 'replace', 0.42);
        s.dampenEmissive(x, y, 0.05);
      } else if (inBarShadow) {
        s.multiplyColor(cx + dx, cy + dy, 0.55, 0.55, 0.55);
      }
    }
  }

  // 4. Optional projecting stone/metal windowsill with drop shadow
  if (op.sill) {
    const sillW = winW + 4;
    const sillH = Math.max(3, Math.round(framePx * 1.1));
    const sillX = Math.round(cx - sillW * 0.5);
    const sillY = Math.round(cy + outerHh - 1);
    const [sr, sg, sb] = sampleRamp(op.frameRamp, 0.62);
    s.drawBeveledRect(sillX, sillY, sillW, sillH, sr, sg, sb, 0.84, 1.5, 0.18, 0.68, 1);
    // Drop shadow below sill
    for (let sy = 0; sy < 3; sy++) {
      const f = 0.55 + sy * 0.14;
      for (let sx = 0; sx < sillW; sx++) {
        s.multiplyColor(sillX + sx, sillY + sillH + sy, f, f, f);
      }
    }
  }

  // Optional subtle corner rivets on metal frames
  if (op.shape === 'rect' && rng.chance(0.45) && framePx >= 3) {
    const [rr, rg, rb] = sampleRamp(op.frameRamp, 0.78);
    const rxOff = Math.round(outerHw - framePx * 0.5);
    const ryOff = Math.round(outerHh - framePx * 0.5);
    s.drawRivet(cx - rxOff, cy - ryOff, 1.1, rr, rg, rb, 0.12);
    s.drawRivet(cx + rxOff, cy - ryOff, 1.1, rr, rg, rb, 0.12);
    s.drawRivet(cx - rxOff, cy + ryOff, 1.1, rr, rg, rb, 0.12);
    s.drawRivet(cx + rxOff, cy + ryOff, 1.1, rr, rg, rb, 0.12);
  }
}

function execVentGrate(s: Surface, op: OpVentGrate): void {
  const w = s.width;
  const h = s.height;
  const vw = Math.max(12, Math.round(op.w * w));
  const vh = Math.max(10, Math.round(op.h * h));
  const x0 = Math.round(op.cx * w - vw * 0.5);
  const y0 = Math.round(op.cy * h - vh * 0.5);
  const border = Math.max(2, Math.round(Math.min(vw, vh) * 0.12));

  // Outer frame
  const [fr, fg, fb] = sampleRamp(op.frameRamp, 0.52);
  s.drawBeveledRect(x0, y0, vw, vh, fr, fg, fb, 0.72, 1.5, 0.15, 0.45, 1);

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
        slat = m === 0 ? 0.25 : m === 1 ? 0.95 : 0.0;
      } else if (op.style === 'louvers_v') {
        const m = dx % spacing;
        slat = m === 0 ? 0.25 : m === 1 ? 0.95 : 0.0;
      } else if (op.style === 'mesh') {
        const mx = dx % spacing === 0;
        const my = dy % spacing === 0;
        slat = mx && my ? 1.0 : mx || my ? 0.72 : 0.0;
      } else {
        // Industrial oval slots
        const m = dy % spacing;
        const margin = Math.max(2, Math.round(iw * 0.1));
        const inSlot = m >= 1 && m < spacing - 1 && dx >= margin && dx < iw - margin;
        slat = inSlot ? 0.0 : 0.85;
      }

      if (slat <= 0.05) {
        s.blendPixel(x, y, 10, 11, 12, 1, 0.06, 'replace', 0.95);
        s.dampenEmissive(x, y, 0);
      } else {
        const [sr, sg, sb] = sampleRamp(op.slatRamp, clamp01(0.28 + slat * 0.36));
        s.blendPixel(x, y, sr, sg, sb, 1, clamp01(0.32 + slat * 0.34), 'replace', 0.4);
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
  const rad = Math.max(2.5, op.radiusPx);
  const radI = Math.ceil(rad);

  // Drop shadow behind pipe
  const shOff = Math.max(1, Math.round(op.shadowPx));
  for (let d = -radI; d <= radI; d++) {
    const shStrength = clamp01(1 - Math.abs(d) / (rad + 1.5)) * 0.52;
    for (let l = 0; l < length; l++) {
      const x = isHoriz ? l : center + d + shOff;
      const y = isHoriz ? center + d + shOff : l;
      s.multiplyColor(x, y, 1 - shStrength, 1 - shStrength, 1 - shStrength);
    }
  }

  // Pipe cylindrical body
  for (let d = -radI; d <= radI; d++) {
    const norm = d / rad;
    if (Math.abs(norm) > 1) continue;
    const cylH = Math.sqrt(Math.max(0, 1 - norm * norm));
    // Specular highlight band slightly offset toward light source (-0.35)
    const spec = Math.exp(-Math.pow((norm + 0.35) * 2.8, 2));

    for (let l = 0; l < length; l++) {
      const x = isHoriz ? l : center + d;
      const y = isHoriz ? center + d : l;
      const u = s.wrapX(x) / w;
      const v = s.wrapY(y) / h;
      const grime = periodicFbm(u, v, 6, Math.max(6, Math.round((6 * h) / w)), 2, 0.5, op.seed + 19);

      const shadeT = clamp01(0.22 + cylH * 0.45 + spec * 0.28 + (grime - 0.5) * 0.14);
      const [pr, pg, pb] = sampleRamp(op.ramp, shadeT);
      s.blendPixel(x, y, pr, pg, pb, 1, clamp01(0.54 + cylH * 0.36), 'replace', 0.34);
      s.dampenEmissive(x, y, 0);
    }
  }

  // Pipe flanges / joint rings evenly spaced along length
  const rings = Math.max(1, Math.round(op.rings));
  const ringStep = length / rings;
  const ringRad = rad + 1.4;
  const ringRadI = Math.ceil(ringRad);

  for (let k = 0; k < rings; k++) {
    const posL = Math.round((k + 0.5) * ringStep);
    for (let dl = -2; dl <= 2; dl++) {
      const edgeRing = Math.abs(dl) === 2;
      for (let d = -ringRadI; d <= ringRadI; d++) {
        const norm = d / ringRad;
        if (Math.abs(norm) > 1) continue;
        const cylH = Math.sqrt(Math.max(0, 1 - norm * norm));
        const shadeT = clamp01((edgeRing ? 0.26 : 0.42) + cylH * 0.42);
        const [rr, rg, rb] = sampleRamp(op.ringRamp, shadeT);
        const x = isHoriz ? posL + dl : center + d;
        const y = isHoriz ? center + d : posL + dl;
        s.blendPixel(x, y, rr, rg, rb, 1, clamp01(0.62 + cylH * 0.34 - (edgeRing ? 0.08 : 0)), 'replace', 0.32);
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

  // Outer metal housing
  const [cr, cg, cb] = sampleRamp(op.casingRamp, 0.48);
  s.drawBeveledRect(x0, y0, cw, ch, cr, cg, cb, 0.72, 2, 0.16, 0.44, 1);

  // CRT screen inset occupies top ~62% of console
  const pad = Math.max(2, Math.round(Math.min(cw, ch) * 0.1));
  const sx0 = x0 + pad;
  const sy0 = y0 + pad;
  const sw = Math.max(8, cw - pad * 2);
  const sh = Math.max(8, Math.round((ch - pad * 3) * 0.66));

  // Bezel depression
  s.drawBeveledRect(sx0 - 1, sy0 - 1, sw + 2, sh + 2, 16, 18, 20, 0.28, 1, 0.1, 0.5, 1);

  const [bgR, bgG, bgB] = sampleRamp(op.screenRamp, 0.14);
  const [midR, midG, midB] = sampleRamp(op.screenRamp, 0.56);
  const [hiR, hiG, hiB] = sampleRamp(op.screenRamp, 0.92);

  // Precompute bar heights for 'bars' mode
  const barCount = Math.max(3, Math.floor(sw / 3));
  const barHeights: number[] = [];
  for (let b = 0; b < barCount; b++) barHeights.push(rng.float(0.2, 0.92));

  for (let dy = 0; dy < sh; dy++) {
    const scanline = (dy & 1) === 0 ? 1.0 : 0.78;
    const ny = dy / Math.max(1, sh - 1);
    for (let dx = 0; dx < sw; dx++) {
      const nx = dx / Math.max(1, sw - 1);
      const x = sx0 + dx;
      const y = sy0 + dy;

      let lit = 0.08;
      if (op.screenMode === 'waveform') {
        const waveY = 0.5 + 0.3 * Math.sin(nx * Math.PI * 4 + op.seed) * Math.cos(nx * Math.PI * 1.5);
        const dist = Math.abs(ny - waveY) * sh;
        if (dist < 1.1) lit = 1.0;
        else if (dist < 2.2) lit = 0.42;
        else if (dx % 4 === 0 || dy % 4 === 0) lit = 0.18;
      } else if (op.screenMode === 'radar') {
        const rdx = (nx - 0.5) * 2;
        const rdy = (ny - 0.5) * 2;
        const r = Math.hypot(rdx, rdy);
        if (Math.abs(r - 0.78) < 0.12 || Math.abs(r - 0.42) < 0.1) lit = 0.75;
        else if (Math.abs(rdx) < 0.08 || Math.abs(rdy) < 0.08) lit = 0.32;
        else if (Math.hypot(rdx - 0.3, rdy + 0.25) < 0.14) lit = 1.0;
      } else if (op.screenMode === 'bars') {
        const bIdx = Math.min(barCount - 1, Math.floor((dx / sw) * barCount));
        const inBarX = dx % 3 !== 2;
        if (inBarX && 1 - ny <= barHeights[bIdx]) {
          lit = 1 - ny > 0.7 ? 1.0 : 0.65;
        }
      } else if (op.screenMode === 'matrix') {
        const cellH = hash2i(dx >> 1, dy >> 1, op.seed + 13);
        const inRow = dy % 2 === 0;
        if (inRow && cellH > 0.58) lit = cellH > 0.86 ? 1.0 : 0.55;
      } else {
        // Tactical grid + blinking blip
        const onGrid = dx % 4 === 0 || dy % 4 === 0;
        const blip = Math.hypot(nx - 0.62, ny - 0.42) < 0.11;
        lit = blip ? 1.0 : onGrid ? 0.36 : 0.1;
      }

      const f = clamp01(lit * scanline);
      const pr = bgR + (midR - bgR) * Math.min(1, f * 1.5) + (hiR - midR) * Math.max(0, f * 2 - 1);
      const pg = bgG + (midG - bgG) * Math.min(1, f * 1.5) + (hiG - midG) * Math.max(0, f * 2 - 1);
      const pb = bgB + (midB - bgB) * Math.min(1, f * 1.5) + (hiB - midB) * Math.max(0, f * 2 - 1);

      s.blendPixel(x, y, pr, pg, pb, 1, 0.22, 'replace', 0.2);
      s.addEmissive(x, y, pr, pg, pb, 0.72 * f);
    }
  }

  // Control strip below CRT: LEDs + tactile switches
  const ctrlY = sy0 + sh + Math.max(2, Math.floor((ch - pad * 2 - sh) * 0.45));
  if (ctrlY < y0 + ch - 2) {
    const leds = Math.max(2, Math.min(op.ledCount, Math.floor(sw / 4)));
    const ledRamps = ['lava_orange', 'slime_green', 'flesh_red', 'hazard_yellow', 'tech_blue'] as const;
    for (let k = 0; k < leds; k++) {
      const lx = sx0 + 2 + Math.round((k * (sw - 4)) / Math.max(1, leds - 1));
      const lit = rng.chance(0.75);
      const lramp = rng.pick(ledRamps);
      const [lr, lg, lb] = sampleRamp(lramp, lit ? 0.92 : 0.2);
      for (let oy = 0; oy <= 1; oy++) {
        for (let ox = 0; ox <= 1; ox++) {
          s.blendPixel(lx + ox, ctrlY + oy, lr, lg, lb, 1, 0.78, 'replace', 0.25);
          if (lit) s.addEmissive(lx + ox, ctrlY + oy, lr, lg, lb, 0.9);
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

  const [fr, fg, fb] = sampleRamp(op.frameRamp, 0.48);
  s.drawBeveledRect(x0, y0, lw, lh, fr, fg, fb, 0.78, 1, 0.14, 0.4, 1);

  const gx0 = x0 + frame;
  const gy0 = y0 + frame;
  const gw = Math.max(2, lw - frame * 2);
  const gh = Math.max(2, lh - frame * 2);

  for (let dy = 0; dy < gh; dy++) {
    const ny = gh <= 1 ? 0 : (dy / (gh - 1)) * 2 - 1;
    for (let dx = 0; dx < gw; dx++) {
      const nx = gw <= 1 ? 0 : (dx / (gw - 1)) * 2 - 1;
      const core = clamp01(1 - (nx * nx * 0.35 + ny * ny * 0.35));
      const [lr, lg, lb] = sampleRamp(op.glowRamp, clamp01(0.55 + core * 0.45));
      const x = gx0 + dx;
      const y = gy0 + dy;

      const onCage =
        op.caged &&
        ((gw > gh && dx % 4 === 0) || (gh >= gw && dy % 4 === 0) || (gw >= 10 && gh >= 10 && dx === Math.floor(gw / 2)));

      if (onCage) {
        s.blendPixel(x, y, fr * 0.8, fg * 0.8, fb * 0.8, 1, 0.86, 'replace', 0.35);
        s.dampenEmissive(x, y, 0.15);
      } else {
        s.blendPixel(x, y, lr, lg, lb, 1, 0.62, 'replace', 0.15);
        s.addEmissive(x, y, lr, lg, lb, op.intensity * (0.7 + 0.3 * core));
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
  const halfT = Math.max(1.2, op.thicknessPx * 0.5);

  const [mr, mg, mb] = sampleRamp(op.ramp, 0.52);

  for (let y = y0 - 2; y <= y1 + 2; y++) {
    for (let x = x0 - 2; x <= x1 + 2; x++) {
      const d1 = distToSegment(x, y, x0, y0, x1, y1);
      const d2 = distToSegment(x, y, x0, y1, x1, y0);
      const d = Math.min(d1, d2);

      if (d <= halfT) {
        const bevel = clamp01(1 - d / (halfT + 0.4));
        const shade = 0.8 + 0.32 * bevel;
        s.blendPixel(x, y, mr * shade, mg * shade, mb * shade, 1, clamp01(0.68 + bevel * 0.16), 'replace', 0.4);
        s.dampenEmissive(x, y, 0.05);
      } else if (d <= halfT + 1.8) {
        s.multiplyColor(x, y, 0.64, 0.64, 0.64);
      }
    }
  }

  if (op.rivets) {
    const [rr, rg, rb] = sampleRamp(op.ramp, 0.8);
    s.drawRivet(Math.round((x0 + x1) * 0.5), Math.round((y0 + y1) * 0.5), 1.6, rr, rg, rb, 0.16);
    s.drawRivet(x0 + 2, y0 + 2, 1.2, rr, rg, rb, 0.12);
    s.drawRivet(x1 - 2, y0 + 2, 1.2, rr, rg, rb, 0.12);
    s.drawRivet(x0 + 2, y1 - 2, 1.2, rr, rg, rb, 0.12);
    s.drawRivet(x1 - 2, y1 - 2, 1.2, rr, rg, rb, 0.12);
  }
}

function execEmblemRelief(s: Surface, op: OpEmblemRelief): void {
  const w = s.width;
  const h = s.height;
  const cx = Math.round(op.cx * w);
  const cy = Math.round(op.cy * h);
  const rad = Math.max(7, Math.round(op.radius * Math.min(w, h)));
  const radI = rad + 3;

  const [er, eg, eb] = sampleRamp(op.ramp, op.carved ? 0.22 : 0.64);
  const glowColor = op.glowRamp ? sampleRamp(op.glowRamp, 0.86) : null;

  // Precompute 5-point star vertices for occult_star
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
        // Outer circle + pentagram lines
        if (Math.abs(r - rad * 0.9) < 1.35) mask = 1;
        for (let i = 0; i < 5; i++) {
          const a = starPts[i];
          const b = starPts[(i + 2) % 5];
          const d = distToSegment(dx, dy, a[0], a[1], b[0], b[1]);
          if (d < 1.25) mask = Math.max(mask, 1 - d / 1.4);
        }
      } else if (op.style === 'gothic_cross') {
        const armW = Math.max(1.8, rad * 0.2);
        const onV = Math.abs(dx) <= armW && Math.abs(dy) <= rad;
        const onH = Math.abs(dy + rad * 0.22) <= armW && Math.abs(dx) <= rad * 0.72;
        const onRing = Math.abs(r - rad * 0.45) < 1.4;
        if (onV || onH || onRing) mask = 1;
      } else if (op.style === 'tech_chevron') {
        const bar1 = Math.abs(Math.abs(dx) - (dy + rad * 0.55)) < 1.9 && dy > -rad * 0.65 && dy < rad * 0.25;
        const bar2 = Math.abs(Math.abs(dx) - (dy - rad * 0.05)) < 1.9 && dy > -rad * 0.05 && dy < rad * 0.75;
        const frame = Math.abs(Math.max(Math.abs(dx), Math.abs(dy)) - rad * 0.92) < 1.3;
        if (bar1 || bar2 || frame) mask = 1;
      } else if (op.style === 'hazard_diamond') {
        const man = Math.abs(dx) + Math.abs(dy);
        if (Math.abs(man - rad) < 1.6) mask = 1;
        else if (Math.abs(dx) <= 1.2 && dy >= -rad * 0.5 && dy <= rad * 0.15) mask = 1;
        else if (Math.hypot(dx, dy - rad * 0.42) <= 1.6) mask = 1;
      } else {
        // Stylized skull relief
        const cranium = Math.hypot(dx, dy + rad * 0.15) < rad * 0.78;
        const jaw = Math.abs(dx) < rad * 0.42 && dy >= 0 && dy < rad * 0.78;
        const eyeL = Math.hypot(dx + rad * 0.28, dy + rad * 0.05) < rad * 0.22;
        const eyeR = Math.hypot(dx - rad * 0.28, dy + rad * 0.05) < rad * 0.22;
        const nose = Math.abs(dx) < rad * 0.11 && dy > rad * 0.14 && dy < rad * 0.34;
        const tooth = dy > rad * 0.45 && dy < rad * 0.74 && Math.abs(dx) < rad * 0.34 && (Math.round(dx) & 1) === 0;
        if ((cranium || jaw) && !eyeL && !eyeR && !nose && !tooth) {
          mask = 0.9;
        } else if (eyeL || eyeR) {
          // Deep dark or glowing eyes
          const x = cx + dx;
          const y = cy + dy;
          if (glowColor) {
            s.blendPixel(x, y, glowColor[0], glowColor[1], glowColor[2], 0.95, 0.2, 'replace', 0.2);
            s.addEmissive(x, y, glowColor[0], glowColor[1], glowColor[2], 0.85);
          } else {
            s.blendPixel(x, y, 12, 8, 8, 0.92, 0.12, 'replace', 0.9);
          }
          continue;
        }
      }

      if (mask > 0.1) {
        const x = cx + dx;
        const y = cy + dy;
        if (op.carved) {
          s.blendPixel(x, y, er, eg, eb, 0.78 * mask, -0.24 * mask, 'add', 0.85);
          if (glowColor) {
            s.addEmissive(x, y, glowColor[0], glowColor[1], glowColor[2], 0.72 * mask);
          }
        } else {
          s.blendPixel(x, y, er, eg, eb, 0.9 * mask, 0.22 * mask, 'add', 0.55);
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
    const yBasePx = op.yBase * h + (c - (count - 1) * 0.5) * (op.thicknessPx + 1.5);
    const sagPx = op.sag * h * rng.float(0.75, 1.3);
    const phase = rng.float(0, Math.PI * 2);
    const freq = rng.pick([1, 2]);
    const halfT = Math.max(0.8, op.thicknessPx * 0.5);
    const tone = rng.float(0.28, 0.56);
    const [cr, cg, cb] = sampleRamp(op.ramp, tone);

    for (let x = 0; x < w; x++) {
      const u = x / w;
      // Strictly periodic droop curve: matches seamlessly at x=0 and x=w
      const yc = yBasePx + sagPx * (0.5 - 0.5 * Math.cos(u * Math.PI * 2 * freq + phase));
      const yMin = Math.floor(yc - halfT - 1);
      const yMax = Math.ceil(yc + halfT + 3);

      for (let y = yMin; y <= yMax; y++) {
        const dy = y - yc;
        if (Math.abs(dy) <= halfT) {
          const cyl = Math.sqrt(Math.max(0, 1 - (dy / (halfT + 0.2)) ** 2));
          const shade = 0.65 + 0.5 * cyl;
          s.blendPixel(x, y, cr * shade, cg * shade, cb * shade, 1, clamp01(0.68 + cyl * 0.18), 'replace', 0.45);
          s.dampenEmissive(x, y, 0.1);
        } else if (dy > halfT && dy <= halfT + 2.5) {
          s.multiplyColor(x, y, 0.62, 0.62, 0.62);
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
  const [rr, rg, rb] = sampleRamp(op.ramp, 0.72);

  for (let k = 0; k < count; k++) {
    const l = Math.round((k + 0.5) * step);
    const x = isHoriz ? l : posPx;
    const y = isHoriz ? posPx : l;
    s.drawRivet(x, y, op.radiusPx, rr, rg, rb, 0.15, 0.32);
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
      const n = periodicFbm(u, v, op.scaleX, op.scaleY, op.octaves, 0.55, op.seed);
      const delta = (n - 0.5) * 2;
      const i = y * w + x;
      const mul = 1 + delta * op.colorStrength;
      s.r[i] = clamp255(s.r[i] * mul);
      s.g[i] = clamp255(s.g[i] * mul);
      s.b[i] = clamp255(s.b[i] * mul);
      s.h[i] = clamp01(s.h[i] + delta * op.heightStrength);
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
      // Mask cracks to localized clusters so they feel architectural rather than uniform webbing
      const cluster = periodicFbm(u, v, 2, Math.max(2, Math.round((2 * h) / w)), 2, 0.5, op.seed + 101);
      const threshold = 0.045 * op.density * (0.4 + cluster * 1.1);

      if (cell.edge < threshold) {
        const strength = clamp01(1 - cell.edge / Math.max(1e-4, threshold));
        const i = y * w + x;
        s.h[i] = clamp01(s.h[i] - strength * op.depth);
        const dark = 1 - strength * 0.65;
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
    const baseRadius = rng.float(0.8, 2.3);
    const wobbleFreq = rng.float(0.08, 0.22);
    const wobblePhase = rng.float(0, Math.PI * 2);

    for (let step = 0; step < lenPx; step++) {
      const t = step / lenPx;
      const rad = Math.max(0.5, baseRadius * (1 - t * 0.65));
      const xCenter = startX + Math.sin(step * wobbleFreq + wobblePhase) * 0.9;
      const y = Math.round(startY + step);
      const fade = (1 - t * t) * op.opacity;

      for (let dx = -Math.ceil(rad); dx <= Math.ceil(rad); dx++) {
        const x = Math.round(xCenter + dx);
        const dist = Math.abs(dx) / (rad + 0.5);
        if (dist > 1) continue;
        const a = fade * (1 - dist * 0.7);
        const [gr, gg, gb] = sampleRamp(op.ramp, clamp01(0.28 + (1 - t) * 0.38));
        s.blendPixel(x, y, gr, gg, gb, a, op.emissive ? 0.04 : -0.02, 'add', op.emissive ? 0.25 : 0.75);
        if (op.emissive) {
          s.addEmissive(x, y, gr, gg, gb, a * 0.65);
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
      const n = periodicFbm(u, v, op.scaleX, op.scaleY, 4, 0.58, op.seed);
      const detail = periodicValueNoise(u, v, op.scaleX * 4, op.scaleY * 4, op.seed + 83);
      const vMask = n * 0.82 + detail * 0.18;
      if (vMask > threshold) {
        const t = clamp01((vMask - threshold) / Math.max(0.05, 1 - threshold));
        const a = Math.pow(t, 0.75) * op.opacity;
        const [sr, sg, sb] = sampleRamp(op.ramp, clamp01(0.25 + detail * 0.45 + t * 0.2));
        s.blendPixel(x, y, sr, sg, sb, a, op.heightOffset * t, 'add', op.emissive ? 0.28 : 0.88);
        if (op.emissive) {
          s.addEmissive(x, y, sr, sg, sb, a * 0.65);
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
      const fade = Math.sin((step / len) * Math.PI) * op.intensity;
      const i = s.idx(Math.round(x), Math.round(y));
      // Scratches expose slightly brighter metal/stone below and carve a micro-groove
      s.r[i] = clamp255(s.r[i] + 54 * fade);
      s.g[i] = clamp255(s.g[i] + 54 * fade);
      s.b[i] = clamp255(s.b[i] + 54 * fade);
      s.h[i] = clamp01(s.h[i] - 0.08 * fade);
      s.rough[i] = Math.max(0.2, s.rough[i] - 0.25 * fade);

      angle += rng.float(-0.22, 0.22);
      x += Math.cos(angle);
      y += Math.sin(angle);
    }
  }
}

/**
 * Bakes directional lighting, crevice ambient occlusion, specular highlights,
 * and toroidal emissive bloom from the surface height & emissive buffers.
 */
function execBakeLighting(s: Surface, op: OpBakeLighting): void {
  const w = s.width;
  const h = s.height;

  // Compute light direction vector (screen space: +x right, +y down, +z out of wall)
  const rad = (op.lightAngleDeg * Math.PI) / 180;
  const elev = clamp01(op.lightElevation);
  const horiz = Math.sqrt(Math.max(0.05, 1 - elev * elev));
  const lx = Math.cos(rad) * horiz;
  const ly = Math.sin(rad) * horiz;
  const lz = elev;

  // Half-vector for Blinn-Phong specular (viewer straight ahead: 0, 0, 1)
  const hx = lx;
  const hy = ly;
  const hz = lz + 1;
  const hLen = Math.hypot(hx, hy, hz) || 1;
  const nhx = hx / hLen;
  const nhy = hy / hLen;
  const nhz = hz / hLen;

  // Separable wrapped bloom pass on emissive channel
  const bloomR = new Float32Array(s.size);
  const bloomG = new Float32Array(s.size);
  const bloomB = new Float32Array(s.size);

  if (op.bloomStrength > 0.01) {
    const tmpR = new Float32Array(s.size);
    const tmpG = new Float32Array(s.size);
    const tmpB = new Float32Array(s.size);
    const kernel = [0.06, 0.12, 0.18, 0.28, 0.18, 0.12, 0.06];
    const halfK = 3;

    // Horizontal blur (wrapped)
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
    // Vertical blur (wrapped)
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

      // Toroidal Sobel gradient of heightmap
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

      // Diffuse Lambertian lighting
      const ndl = Math.max(0, nx * lx + ny * ly + nz * lz);

      // Crevice ambient occlusion: compare center height to local neighborhood average
      const avgNear = (hTL + hT + hTR + hL + hR + hBL + hB + hBR) * 0.125;
      const xm2 = s.wrapX(x - 2);
      const xp2 = s.wrapX(x + 2);
      const ym2 = s.wrapY(y - 2) * w;
      const yp2 = s.wrapY(y + 2) * w;
      const avgFar = (s.h[ym2 + x] + s.h[yp2 + x] + s.h[y0 + xm2] + s.h[y0 + xp2]) * 0.25;
      const cavity = Math.max(0, (avgNear * 0.65 + avgFar * 0.35) - hC);
      const ao = clamp01(1 - cavity * op.aoStrength * 4.5);

      // Blinn-Phong specular modulated by roughness
      const rough = clamp01(s.rough[i]);
      const shininess = 4 + (1 - rough) * 28;
      const ndh = Math.max(0, nx * nhx + ny * nhy + nz * nhz);
      const spec = Math.pow(ndh, shininess) * (1 - rough) * 0.55 * ao;

      const light = (op.ambient + (1 - op.ambient) * (0.35 + ndl * 0.92)) * ao;

      // Apply contrast curve + lighting + specular + emissive + bloom
      const applyChannel = (base: number, em: number, bl: number): number => {
        const lit = base * light + spec * 190;
        const contrasted = (lit - 128) * op.contrast + 128;
        return clamp255(contrasted + em * 0.95 + bl * op.bloomStrength);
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
