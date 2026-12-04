/**
 * Gritty, desaturated DOS Doom (1993) PLAYPAL-inspired 256-color palette,
 * realistic weathered material ramps, and fast RGB555 LUT quantization
 * with organic micro-grain + Bayer dithering.
 */

export type RGB = readonly [number, number, number];

export type MaterialRampId =
  | 'brick_red'
  | 'brick_tan'
  | 'brick_soot'
  | 'stone_gray'
  | 'stone_warm'
  | 'marble_green'
  | 'marble_bone'
  | 'metal_steel'
  | 'metal_dark'
  | 'metal_rust'
  | 'metal_olive'
  | 'metal_tan'
  | 'metal_bronze'
  | 'wood_dark'
  | 'wood_warm'
  | 'flesh_red'
  | 'tech_blue'
  | 'slime_green'
  | 'lava_orange'
  | 'hazard_yellow';

export type PalettePreset = 'doom' | 'quake' | 'heretic' | 'crt_industrial';

interface RampStop {
  t: number;
  rgb: RGB;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function sampleStops(stops: readonly RampStop[], t: number): [number, number, number] {
  const ct = Math.max(0, Math.min(1, t));
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (ct >= a.t && ct <= b.t) {
      const f = (ct - a.t) / Math.max(1e-6, b.t - a.t);
      return [
        Math.round(lerp(a.rgb[0], b.rgb[0], f)),
        Math.round(lerp(a.rgb[1], b.rgb[1], f)),
        Math.round(lerp(a.rgb[2], b.rgb[2], f)),
      ];
    }
  }
  const last = stops[stops.length - 1].rgb;
  return [last[0], last[1], last[2]];
}

function buildRampEntries(stops: readonly RampStop[], count: number): RGB[] {
  const out: RGB[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1);
    out.push(sampleStops(stops, t));
  }
  return out;
}

/**
 * Photorealistic, weathered, low-saturation material ramps modeled after
 * scanned-photo classic Doom / Quake industrial & gothic textures.
 * Highlights are intentionally restrained to avoid cartoon/comic sheen.
 */
export const MATERIAL_RAMPS: Record<MaterialRampId, readonly RampStop[]> = {
  brick_red: [
    { t: 0.0, rgb: [18, 11, 10] },
    { t: 0.28, rgb: [46, 26, 22] },
    { t: 0.58, rgb: [82, 46, 38] },
    { t: 0.84, rgb: [112, 68, 56] },
    { t: 1.0, rgb: [142, 96, 80] },
  ],
  brick_tan: [
    { t: 0.0, rgb: [20, 17, 13] },
    { t: 0.3, rgb: [54, 46, 35] },
    { t: 0.62, rgb: [92, 78, 58] },
    { t: 0.86, rgb: [124, 108, 84] },
    { t: 1.0, rgb: [152, 136, 110] },
  ],
  brick_soot: [
    { t: 0.0, rgb: [12, 12, 12] },
    { t: 0.3, rgb: [32, 31, 30] },
    { t: 0.62, rgb: [60, 58, 55] },
    { t: 0.88, rgb: [88, 84, 79] },
    { t: 1.0, rgb: [114, 110, 104] },
  ],
  stone_gray: [
    { t: 0.0, rgb: [14, 15, 16] },
    { t: 0.28, rgb: [44, 45, 46] },
    { t: 0.6, rgb: [80, 81, 82] },
    { t: 0.85, rgb: [114, 115, 116] },
    { t: 1.0, rgb: [148, 149, 148] },
  ],
  stone_warm: [
    { t: 0.0, rgb: [18, 16, 14] },
    { t: 0.3, rgb: [52, 48, 42] },
    { t: 0.6, rgb: [90, 84, 74] },
    { t: 0.86, rgb: [124, 116, 104] },
    { t: 1.0, rgb: [156, 148, 134] },
  ],
  marble_green: [
    { t: 0.0, rgb: [10, 16, 10] },
    { t: 0.3, rgb: [28, 42, 27] },
    { t: 0.6, rgb: [52, 70, 48] },
    { t: 0.85, rgb: [78, 98, 72] },
    { t: 1.0, rgb: [112, 132, 104] },
  ],
  marble_bone: [
    { t: 0.0, rgb: [22, 20, 16] },
    { t: 0.3, rgb: [60, 54, 45] },
    { t: 0.62, rgb: [102, 94, 78] },
    { t: 0.88, rgb: [138, 130, 112] },
    { t: 1.0, rgb: [168, 160, 142] },
  ],
  metal_steel: [
    { t: 0.0, rgb: [13, 15, 17] },
    { t: 0.28, rgb: [38, 41, 45] },
    { t: 0.6, rgb: [72, 77, 82] },
    { t: 0.86, rgb: [108, 114, 120] },
    { t: 1.0, rgb: [148, 154, 160] },
  ],
  metal_dark: [
    { t: 0.0, rgb: [9, 10, 11] },
    { t: 0.32, rgb: [24, 26, 28] },
    { t: 0.66, rgb: [46, 49, 53] },
    { t: 1.0, rgb: [78, 82, 86] },
  ],
  metal_rust: [
    { t: 0.0, rgb: [16, 10, 7] },
    { t: 0.3, rgb: [48, 28, 18] },
    { t: 0.62, rgb: [84, 48, 28] },
    { t: 0.86, rgb: [114, 68, 40] },
    { t: 1.0, rgb: [140, 92, 58] },
  ],
  metal_olive: [
    { t: 0.0, rgb: [14, 16, 12] },
    { t: 0.3, rgb: [38, 44, 32] },
    { t: 0.62, rgb: [68, 76, 56] },
    { t: 0.86, rgb: [96, 104, 80] },
    { t: 1.0, rgb: [126, 134, 108] },
  ],
  metal_tan: [
    { t: 0.0, rgb: [20, 17, 13] },
    { t: 0.3, rgb: [56, 48, 36] },
    { t: 0.62, rgb: [94, 82, 64] },
    { t: 0.86, rgb: [128, 114, 92] },
    { t: 1.0, rgb: [158, 144, 120] },
  ],
  metal_bronze: [
    { t: 0.0, rgb: [18, 14, 9] },
    { t: 0.3, rgb: [52, 38, 24] },
    { t: 0.62, rgb: [90, 68, 42] },
    { t: 0.86, rgb: [124, 98, 64] },
    { t: 1.0, rgb: [154, 128, 88] },
  ],
  wood_dark: [
    { t: 0.0, rgb: [14, 10, 7] },
    { t: 0.3, rgb: [38, 26, 17] },
    { t: 0.62, rgb: [66, 46, 30] },
    { t: 0.88, rgb: [92, 68, 46] },
    { t: 1.0, rgb: [118, 90, 64] },
  ],
  wood_warm: [
    { t: 0.0, rgb: [18, 12, 8] },
    { t: 0.3, rgb: [50, 34, 21] },
    { t: 0.62, rgb: [84, 58, 36] },
    { t: 0.88, rgb: [112, 82, 54] },
    { t: 1.0, rgb: [138, 106, 74] },
  ],
  flesh_red: [
    { t: 0.0, rgb: [18, 6, 6] },
    { t: 0.3, rgb: [52, 16, 14] },
    { t: 0.6, rgb: [90, 32, 28] },
    { t: 0.85, rgb: [124, 54, 46] },
    { t: 1.0, rgb: [156, 86, 74] },
  ],
  tech_blue: [
    { t: 0.0, rgb: [8, 12, 22] },
    { t: 0.32, rgb: [22, 36, 66] },
    { t: 0.64, rgb: [42, 68, 118] },
    { t: 0.88, rgb: [76, 110, 168] },
    { t: 1.0, rgb: [126, 162, 212] },
  ],
  slime_green: [
    { t: 0.0, rgb: [10, 20, 8] },
    { t: 0.34, rgb: [26, 58, 18] },
    { t: 0.68, rgb: [52, 108, 30] },
    { t: 0.9, rgb: [92, 152, 50] },
    { t: 1.0, rgb: [142, 194, 92] },
  ],
  lava_orange: [
    { t: 0.0, rgb: [24, 8, 4] },
    { t: 0.32, rgb: [84, 26, 10] },
    { t: 0.64, rgb: [148, 56, 18] },
    { t: 0.88, rgb: [194, 104, 34] },
    { t: 1.0, rgb: [228, 164, 84] },
  ],
  hazard_yellow: [
    { t: 0.0, rgb: [26, 22, 10] },
    { t: 0.34, rgb: [74, 62, 24] },
    { t: 0.68, rgb: [126, 104, 38] },
    { t: 0.9, rgb: [164, 138, 56] },
    { t: 1.0, rgb: [192, 168, 86] },
  ],
};

export function sampleRamp(rampId: MaterialRampId, t: number): [number, number, number] {
  return sampleStops(MATERIAL_RAMPS[rampId], t);
}

/**
 * Builds a grounded, realistic 256-color Doom PLAYPAL-inspired palette with
 * dense shadow & midtone steps in neutral gray, khaki/tan, rust/brown, olive,
 * dried blood, and muted industrial accent hues.
 */
function buildDoomPalette(): RGB[] {
  const pal: RGB[] = [];
  // 0-3: deep shadow anchors + highlight
  pal.push([0, 0, 0], [8, 8, 8], [16, 15, 14], [228, 224, 216]);

  // 4-15 (12): dusty flesh / dried terracotta
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [188, 146, 130] },
        { t: 0.5, rgb: [132, 88, 74] },
        { t: 1, rgb: [68, 38, 32] },
      ],
      12,
    ),
  );

  // 16-47 (32): weathered brick / clay / rust-brown
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [176, 120, 92] },
        { t: 0.35, rgb: [124, 68, 48] },
        { t: 0.7, rgb: [74, 34, 24] },
        { t: 1, rgb: [22, 10, 8] },
      ],
      32,
    ),
  );

  // 48-79 (32): STARTAN / sandstone / dusty khaki & bone
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [196, 180, 152] },
        { t: 0.35, rgb: [140, 120, 92] },
        { t: 0.7, rgb: [82, 68, 48] },
        { t: 1, rgb: [24, 19, 14] },
      ],
      32,
    ),
  );

  // 80-111 (32): dense concrete / stone / iron grays
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [196, 196, 194] },
        { t: 0.35, rgb: [132, 132, 130] },
        { t: 0.7, rgb: [68, 69, 70] },
        { t: 1, rgb: [15, 16, 17] },
      ],
      32,
    ),
  );

  // 112-127 (16): MARBLE / SLADWALL muted military olive
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [134, 148, 116] },
        { t: 0.45, rgb: [74, 88, 60] },
        { t: 0.8, rgb: [36, 48, 29] },
        { t: 1, rgb: [12, 18, 10] },
      ],
      16,
    ),
  );

  // 128-159 (32): dark timber / mud / bronze brown
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [168, 134, 88] },
        { t: 0.35, rgb: [112, 82, 48] },
        { t: 0.7, rgb: [60, 40, 22] },
        { t: 1, rgb: [18, 12, 7] },
      ],
      32,
    ),
  );

  // 160-167 (8): faded hazard ochre / dim tungsten
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [214, 188, 96] },
        { t: 0.45, rgb: [158, 128, 46] },
        { t: 1, rgb: [68, 52, 18] },
      ],
      8,
    ),
  );

  // 168-191 (24): dark arterial blood / hell crimson
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [188, 72, 56] },
        { t: 0.35, rgb: [138, 28, 22] },
        { t: 0.7, rgb: [78, 14, 12] },
        { t: 1, rgb: [22, 4, 4] },
      ],
      24,
    ),
  );

  // 192-207 (16): cold industrial blue / CRT steel-blue
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [136, 174, 214] },
        { t: 0.4, rgb: [58, 92, 152] },
        { t: 0.75, rgb: [24, 42, 84] },
        { t: 1, rgb: [8, 14, 30] },
      ],
      16,
    ),
  );

  // 208-223 (16): smoldering ember / deep oxide orange
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [228, 162, 76] },
        { t: 0.45, rgb: [168, 74, 24] },
        { t: 0.8, rgb: [96, 36, 12] },
        { t: 1, rgb: [32, 12, 6] },
      ],
      16,
    ),
  );

  // 224-239 (16): cold slate / weathered gunmetal
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [164, 172, 180] },
        { t: 0.45, rgb: [92, 100, 110] },
        { t: 0.8, rgb: [44, 49, 56] },
        { t: 1, rgb: [14, 17, 20] },
      ],
      16,
    ),
  );

  // 240-255 (16): murky toxic nukage (10) + dim phosphor cyan (6)
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [152, 198, 92] },
        { t: 0.4, rgb: [78, 138, 38] },
        { t: 0.75, rgb: [30, 74, 18] },
        { t: 1, rgb: [10, 26, 8] },
      ],
      10,
    ),
  );
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [122, 192, 184] },
        { t: 0.5, rgb: [44, 112, 108] },
        { t: 1, rgb: [12, 40, 42] },
      ],
      6,
    ),
  );

  return pal;
}

function tintPalette(base: readonly RGB[], rMul: number, gMul: number, bMul: number, desat = 0): RGB[] {
  return base.map(([r, g, b]) => {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const dr = lerp(r, lum, desat) * rMul;
    const dg = lerp(g, lum, desat) * gMul;
    const db = lerp(b, lum, desat) * bMul;
    return [
      Math.max(0, Math.min(255, Math.round(dr))),
      Math.max(0, Math.min(255, Math.round(dg))),
      Math.max(0, Math.min(255, Math.round(db))),
    ] as const;
  });
}

const DOOM_PALETTE = buildDoomPalette();

const PALETTES: Record<PalettePreset, readonly RGB[]> = {
  doom: DOOM_PALETTE,
  quake: tintPalette(DOOM_PALETTE, 1.0, 0.91, 0.78, 0.28),
  heretic: tintPalette(DOOM_PALETTE, 0.88, 0.94, 1.04, 0.16),
  crt_industrial: tintPalette(DOOM_PALETTE, 0.92, 0.98, 0.93, 0.2),
};

export function getPalette(preset: PalettePreset): readonly RGB[] {
  return PALETTES[preset];
}

// Fast RGB555 -> palette index LUT cache per preset
const lutCache = new Map<PalettePreset, Uint8Array>();

function colorDistSq(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return (((512 + rMean) * dr * dr) >> 8) + 4 * dg * dg + (((767 - rMean) * db * db) >> 8);
}

export function getPaletteLut(preset: PalettePreset): Uint8Array {
  const cached = lutCache.get(preset);
  if (cached) return cached;

  const pal = PALETTES[preset];
  const lut = new Uint8Array(32 * 32 * 32);
  let idx = 0;
  for (let r5 = 0; r5 < 32; r5++) {
    const r = (r5 << 3) | (r5 >> 2);
    for (let g5 = 0; g5 < 32; g5++) {
      const g = (g5 << 3) | (g5 >> 2);
      for (let b5 = 0; b5 < 32; b5++) {
        const b = (b5 << 3) | (b5 >> 2);
        let best = 0;
        let bestDist = Infinity;
        for (let p = 0; p < pal.length; p++) {
          const c = pal[p];
          const d = colorDistSq(r, g, b, c[0], c[1], c[2]);
          if (d < bestDist) {
            bestDist = d;
            best = p;
          }
        }
        lut[idx++] = best;
      }
    }
  }
  lutCache.set(preset, lut);
  return lut;
}

// Classic 4x4 Bayer matrix normalized to [-0.5, +0.5]
export const BAYER_4X4 = [
  0 / 16 - 0.5, 8 / 16 - 0.5, 2 / 16 - 0.5, 10 / 16 - 0.5,
  12 / 16 - 0.5, 4 / 16 - 0.5, 14 / 16 - 0.5, 6 / 16 - 0.5,
  3 / 16 - 0.5, 11 / 16 - 0.5, 1 / 16 - 0.5, 9 / 16 - 0.5,
  15 / 16 - 0.5, 7 / 16 - 0.5, 13 / 16 - 0.5, 5 / 16 - 0.5,
] as const;

function pixelGrainHash(x: number, y: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return (((h ^ (h >>> 16)) >>> 0) / 4294967296) - 0.5;
}

export function quantizeRgb(
  r: number,
  g: number,
  b: number,
  x: number,
  y: number,
  preset: PalettePreset,
  ditherStrength: number,
): RGB {
  const lut = getPaletteLut(preset);
  const pal = PALETTES[preset];
  // Mix subtle Bayer ordering with organic per-pixel photo-scan grain so
  // surfaces feel gritty & photographed rather than cross-hatched cartoon art.
  const bayer = BAYER_4X4[((y & 3) << 2) | (x & 3)];
  const grain = pixelGrainHash(x, y);
  const dither = (bayer * 0.55 + grain * 0.65) * ditherStrength;
  const qr = Math.max(0, Math.min(255, Math.round(r + dither)));
  const qg = Math.max(0, Math.min(255, Math.round(g + dither)));
  const qb = Math.max(0, Math.min(255, Math.round(b + dither)));
  const lutIdx = ((qr >> 3) << 10) | ((qg >> 3) << 5) | (qb >> 3);
  return pal[lut[lutIdx]];
}
