/**
 * DOS Doom (1993) PLAYPAL-inspired 256-color palette, material color ramps,
 * and fast RGB555 LUT Bayer-dithered quantization.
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
 * Curated material ramps modeled after classic Doom WAD wall/flat palettes.
 * Each ramp goes from dark shadow (0.0) to highlight (1.0).
 */
export const MATERIAL_RAMPS: Record<MaterialRampId, readonly RampStop[]> = {
  brick_red: [
    { t: 0.0, rgb: [28, 12, 10] },
    { t: 0.25, rgb: [68, 28, 22] },
    { t: 0.55, rgb: [118, 48, 36] },
    { t: 0.82, rgb: [158, 74, 52] },
    { t: 1.0, rgb: [196, 114, 86] },
  ],
  brick_tan: [
    { t: 0.0, rgb: [32, 24, 16] },
    { t: 0.28, rgb: [78, 58, 38] },
    { t: 0.6, rgb: [130, 100, 68] },
    { t: 0.85, rgb: [168, 134, 96] },
    { t: 1.0, rgb: [208, 178, 136] },
  ],
  brick_soot: [
    { t: 0.0, rgb: [18, 18, 18] },
    { t: 0.3, rgb: [46, 44, 42] },
    { t: 0.65, rgb: [82, 78, 74] },
    { t: 1.0, rgb: [128, 122, 114] },
  ],
  stone_gray: [
    { t: 0.0, rgb: [22, 22, 24] },
    { t: 0.28, rgb: [62, 62, 64] },
    { t: 0.58, rgb: [106, 106, 108] },
    { t: 0.84, rgb: [148, 148, 150] },
    { t: 1.0, rgb: [194, 194, 194] },
  ],
  stone_warm: [
    { t: 0.0, rgb: [28, 24, 20] },
    { t: 0.3, rgb: [76, 68, 58] },
    { t: 0.6, rgb: [126, 116, 100] },
    { t: 0.85, rgb: [168, 156, 136] },
    { t: 1.0, rgb: [206, 194, 174] },
  ],
  marble_green: [
    { t: 0.0, rgb: [14, 26, 14] },
    { t: 0.28, rgb: [36, 62, 34] },
    { t: 0.58, rgb: [66, 98, 58] },
    { t: 0.82, rgb: [102, 134, 88] },
    { t: 1.0, rgb: [152, 178, 134] },
  ],
  marble_bone: [
    { t: 0.0, rgb: [34, 30, 24] },
    { t: 0.3, rgb: [88, 78, 62] },
    { t: 0.62, rgb: [146, 134, 108] },
    { t: 0.88, rgb: [194, 182, 154] },
    { t: 1.0, rgb: [228, 218, 194] },
  ],
  metal_steel: [
    { t: 0.0, rgb: [18, 20, 24] },
    { t: 0.25, rgb: [52, 56, 62] },
    { t: 0.55, rgb: [96, 102, 110] },
    { t: 0.82, rgb: [146, 152, 160] },
    { t: 1.0, rgb: [208, 212, 218] },
  ],
  metal_dark: [
    { t: 0.0, rgb: [12, 12, 14] },
    { t: 0.3, rgb: [34, 36, 40] },
    { t: 0.65, rgb: [68, 70, 76] },
    { t: 1.0, rgb: [118, 120, 126] },
  ],
  metal_rust: [
    { t: 0.0, rgb: [24, 12, 8] },
    { t: 0.3, rgb: [68, 34, 20] },
    { t: 0.6, rgb: [118, 60, 32] },
    { t: 0.85, rgb: [164, 92, 46] },
    { t: 1.0, rgb: [204, 132, 74] },
  ],
  metal_olive: [
    { t: 0.0, rgb: [20, 24, 16] },
    { t: 0.3, rgb: [54, 62, 42] },
    { t: 0.6, rgb: [92, 102, 70] },
    { t: 0.85, rgb: [130, 142, 102] },
    { t: 1.0, rgb: [172, 182, 142] },
  ],
  metal_tan: [
    { t: 0.0, rgb: [34, 26, 18] },
    { t: 0.28, rgb: [86, 68, 48] },
    { t: 0.58, rgb: [136, 112, 82] },
    { t: 0.84, rgb: [178, 150, 114] },
    { t: 1.0, rgb: [216, 192, 156] },
  ],
  metal_bronze: [
    { t: 0.0, rgb: [28, 18, 10] },
    { t: 0.3, rgb: [78, 52, 28] },
    { t: 0.62, rgb: [134, 94, 50] },
    { t: 0.86, rgb: [182, 138, 78] },
    { t: 1.0, rgb: [224, 188, 124] },
  ],
  wood_dark: [
    { t: 0.0, rgb: [20, 12, 8] },
    { t: 0.3, rgb: [54, 34, 20] },
    { t: 0.62, rgb: [92, 60, 36] },
    { t: 0.88, rgb: [128, 88, 54] },
    { t: 1.0, rgb: [162, 118, 76] },
  ],
  wood_warm: [
    { t: 0.0, rgb: [30, 18, 10] },
    { t: 0.3, rgb: [78, 48, 24] },
    { t: 0.62, rgb: [126, 82, 42] },
    { t: 0.88, rgb: [166, 116, 66] },
    { t: 1.0, rgb: [198, 152, 98] },
  ],
  flesh_red: [
    { t: 0.0, rgb: [26, 6, 6] },
    { t: 0.28, rgb: [78, 18, 16] },
    { t: 0.58, rgb: [136, 38, 34] },
    { t: 0.82, rgb: [182, 74, 66] },
    { t: 1.0, rgb: [222, 128, 114] },
  ],
  tech_blue: [
    { t: 0.0, rgb: [8, 14, 34] },
    { t: 0.3, rgb: [24, 44, 98] },
    { t: 0.6, rgb: [46, 86, 166] },
    { t: 0.85, rgb: [84, 142, 224] },
    { t: 1.0, rgb: [152, 206, 252] },
  ],
  slime_green: [
    { t: 0.0, rgb: [12, 34, 8] },
    { t: 0.32, rgb: [34, 96, 20] },
    { t: 0.64, rgb: [74, 174, 36] },
    { t: 0.88, rgb: [132, 224, 62] },
    { t: 1.0, rgb: [198, 250, 128] },
  ],
  lava_orange: [
    { t: 0.0, rgb: [40, 8, 4] },
    { t: 0.3, rgb: [134, 28, 8] },
    { t: 0.6, rgb: [216, 84, 16] },
    { t: 0.85, rgb: [248, 166, 36] },
    { t: 1.0, rgb: [255, 236, 138] },
  ],
  hazard_yellow: [
    { t: 0.0, rgb: [42, 32, 8] },
    { t: 0.32, rgb: [118, 92, 18] },
    { t: 0.65, rgb: [192, 152, 28] },
    { t: 0.9, rgb: [236, 198, 52] },
    { t: 1.0, rgb: [252, 232, 120] },
  ],
};

export function sampleRamp(rampId: MaterialRampId, t: number): [number, number, number] {
  return sampleStops(MATERIAL_RAMPS[rampId], t);
}

/**
 * Builds a 256-color Doom PLAYPAL-compatible palette.
 * Structure follows the iconic Doom VGA palette ramps (grays, tans, bricks,
 * olive greens, industrial blues, blood reds, amber lights, nukage greens).
 */
function buildDoomPalette(): RGB[] {
  const pal: RGB[] = [];
  // 0-3: pure black / dark anchors
  pal.push([0, 0, 0], [10, 10, 10], [20, 18, 16], [252, 252, 252]);

  // 4-15 (12): dusty rose / flesh highlights
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [232, 192, 176] },
        { t: 0.5, rgb: [184, 128, 108] },
        { t: 1, rgb: [116, 68, 54] },
      ],
      12,
    ),
  );

  // 16-47 (32): skin / brick / rust / warm terracotta
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [218, 154, 118] },
        { t: 0.35, rgb: [164, 86, 56] },
        { t: 0.7, rgb: [104, 42, 28] },
        { t: 1, rgb: [34, 12, 10] },
      ],
      32,
    ),
  );

  // 48-79 (32): STARTAN tan / khaki / bone / sandstone
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [234, 214, 182] },
        { t: 0.35, rgb: [178, 148, 108] },
        { t: 0.7, rgb: [112, 86, 56] },
        { t: 1, rgb: [36, 26, 18] },
      ],
      32,
    ),
  );

  // 80-111 (32): concrete / steel neutral grays
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [232, 232, 232] },
        { t: 0.35, rgb: [164, 164, 166] },
        { t: 0.7, rgb: [92, 92, 96] },
        { t: 1, rgb: [22, 22, 24] },
      ],
      32,
    ),
  );

  // 112-127 (16): Doom MARBLE & SLADWALL military olive-green
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [158, 182, 134] },
        { t: 0.45, rgb: [86, 114, 68] },
        { t: 0.8, rgb: [42, 64, 34] },
        { t: 1, rgb: [14, 24, 12] },
      ],
      16,
    ),
  );

  // 128-159 (32): wood / bronze / mud brown
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [204, 160, 102] },
        { t: 0.35, rgb: [142, 98, 52] },
        { t: 0.7, rgb: [82, 52, 26] },
        { t: 1, rgb: [24, 14, 8] },
      ],
      32,
    ),
  );

  // 160-167 (8): hazard yellow / amber lamps
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [252, 236, 120] },
        { t: 0.45, rgb: [228, 184, 40] },
        { t: 1, rgb: [118, 86, 16] },
      ],
      8,
    ),
  );

  // 168-191 (24): blood / hell red
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [246, 98, 78] },
        { t: 0.35, rgb: [198, 32, 24] },
        { t: 0.7, rgb: [118, 16, 14] },
        { t: 1, rgb: [36, 4, 4] },
      ],
      24,
    ),
  );

  // 192-207 (16): COMPBLUE / LITEBLU industrial blue
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [164, 212, 252] },
        { t: 0.4, rgb: [72, 124, 216] },
        { t: 0.75, rgb: [28, 54, 134] },
        { t: 1, rgb: [8, 16, 44] },
      ],
      16,
    ),
  );

  // 208-223 (16): lava orange / bright rust
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [254, 198, 84] },
        { t: 0.45, rgb: [222, 102, 24] },
        { t: 0.8, rgb: [134, 48, 14] },
        { t: 1, rgb: [48, 16, 6] },
      ],
      16,
    ),
  );

  // 224-239 (16): cool steel-blue grays (for tech walls & vents)
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [196, 206, 218] },
        { t: 0.45, rgb: [112, 124, 138] },
        { t: 0.8, rgb: [54, 62, 72] },
        { t: 1, rgb: [18, 22, 28] },
      ],
      16,
    ),
  );

  // 240-255 (16): nukage toxic green (10) + cyan CRT glow (6)
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [204, 252, 128] },
        { t: 0.4, rgb: [104, 212, 42] },
        { t: 0.75, rgb: [38, 118, 18] },
        { t: 1, rgb: [12, 42, 8] },
      ],
      10,
    ),
  );
  pal.push(
    ...buildRampEntries(
      [
        { t: 0, rgb: [152, 246, 238] },
        { t: 0.5, rgb: [52, 164, 158] },
        { t: 1, rgb: [14, 62, 66] },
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
  quake: tintPalette(DOOM_PALETTE, 1.03, 0.94, 0.80, 0.24),
  heretic: tintPalette(DOOM_PALETTE, 0.92, 0.98, 1.08, 0.10),
  crt_industrial: tintPalette(DOOM_PALETTE, 0.95, 1.02, 0.96, 0.14),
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
  const dither = BAYER_4X4[((y & 3) << 2) | (x & 3)] * ditherStrength;
  const qr = Math.max(0, Math.min(255, Math.round(r + dither)));
  const qg = Math.max(0, Math.min(255, Math.round(g + dither)));
  const qb = Math.max(0, Math.min(255, Math.round(b + dither)));
  const lutIdx = ((qr >> 3) << 10) | ((qg >> 3) << 5) | (qb >> 3);
  return pal[lut[lutIdx]];
}
