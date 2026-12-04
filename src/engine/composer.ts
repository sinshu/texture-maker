import type {
  OpBakeLighting,
  OpQuantizePalette,
  TextureArchetype,
  TextureOp,
  TextureProgram,
} from './ops.ts';
import type { MaterialRampId, PalettePreset } from './palette.ts';
import { hashSeed, SeededRng } from './rng.ts';

export const ALL_ARCHETYPES: readonly TextureArchetype[] = [
  'brick_fortress',
  'tech_base',
  'gothic_marble',
  'industrial_pipe',
  'hell_flesh',
  'bunker_concrete',
  'rust_catwalk',
  'wood_crypt',
  'nukage_sewer',
] as const;

export interface ComposeOptions {
  width: number;
  height: number;
  seed?: number | string;
  archetype?: TextureArchetype;
  palette?: PalettePreset;
}

const ARCHETYPE_PREFIX: Record<TextureArchetype, readonly string[]> = {
  brick_fortress: ['BRK', 'BST', 'WLL', 'KRP'],
  tech_base: ['TEK', 'STA', 'CMP', 'SHW'],
  gothic_marble: ['MRB', 'GST', 'TEM', 'ALT'],
  industrial_pipe: ['PIP', 'IND', 'BOI', 'VNT'],
  hell_flesh: ['SKN', 'HEL', 'BLD', 'FLS'],
  bunker_concrete: ['CEM', 'BNK', 'CON', 'SLB'],
  rust_catwalk: ['RST', 'MET', 'FLT', 'PLT'],
  wood_crypt: ['WOD', 'WMT', 'CRP', 'DRK'],
  nukage_sewer: ['NUK', 'SLD', 'SWR', 'TOX'],
};

function makeWadName(rng: SeededRng, archetype: TextureArchetype, tag: string): string {
  const pre = rng.pick(ARCHETYPE_PREFIX[archetype]);
  const num = rng.int(1, 99).toString().padStart(2, '0');
  const cleanTag = tag.replace(/[^A-Z0-9]/g, '').slice(0, 3).padEnd(3, 'X');
  return `${pre}${cleanTag}${num}`.slice(0, 8);
}

function defaultLighting(rng: SeededRng, overrides: Partial<OpBakeLighting> = {}): OpBakeLighting {
  return {
    op: 'bake_lighting',
    lightAngleDeg: rng.float(-132, -108), // Classic Doom top-left illumination
    lightElevation: rng.float(0.56, 0.72),
    bumpStrength: rng.float(2.2, 3.3),
    aoStrength: rng.float(0.65, 1.05),
    ambient: rng.float(0.24, 0.34),
    contrast: rng.float(1.06, 1.22),
    bloomStrength: rng.float(0.42, 0.68),
    ...overrides,
  };
}

function defaultQuantize(rng: SeededRng, preset?: PalettePreset): OpQuantizePalette {
  return {
    op: 'quantize_palette',
    preset: preset ?? rng.weightedPick([
      { item: 'doom' as PalettePreset, weight: 72 },
      { item: 'quake' as PalettePreset, weight: 12 },
      { item: 'heretic' as PalettePreset, weight: 8 },
      { item: 'crt_industrial' as PalettePreset, weight: 8 },
    ]),
    ditherStrength: rng.float(14, 24),
  };
}

/**
 * Composes an interesting brick fortress / dungeon wall:
 * brick substrate + optional arched/rect barred windows, trims, vents, pipes, grime.
 */
function composeBrickFortress(
  rng: SeededRng,
  w: number,
  h: number,
  palette?: PalettePreset,
): { ops: TextureOp[]; tag: string; summary: string } {
  const ops: TextureOp[] = [];
  const tall = h > w * 1.25;
  const wide = w >= 112;
  const parts: string[] = [];

  const brickRamp = rng.pick<MaterialRampId>(['brick_red', 'brick_tan', 'brick_soot', 'stone_warm']);
  const mortarRamp: MaterialRampId = brickRamp === 'brick_soot' ? 'metal_dark' : 'stone_gray';
  const rows = Math.max(4, Math.round(h / rng.pick([10, 12, 16])) * 1);
  const evenRows = Math.max(4, Math.round(rows / 2) * 2);
  const cols = Math.max(2, Math.round(w / rng.pick([16, 20, 24])));

  ops.push({
    op: 'base_brick',
    ramp: brickRamp,
    mortarRamp,
    rows: evenRows,
    cols,
    stagger: 0.5,
    mortarPx: rng.float(1.4, 2.2),
    bevelPx: rng.float(1.5, 2.5),
    colorJitter: rng.float(0.16, 0.32),
    heightJitter: rng.float(0.06, 0.14),
    chipStrength: rng.float(0.35, 0.9),
    roughness: rng.float(0.76, 0.9),
    seed: rng.nextSeed(),
  });
  parts.push(brickRamp.replace('_', ' '));

  // Optional top/bottom architectural stone or iron trim
  if (rng.chance(0.75)) {
    const trimRamp = rng.pick<MaterialRampId>(['stone_gray', 'metal_dark', 'metal_rust', 'stone_warm']);
    const thick = tall ? rng.float(0.06, 0.09) : rng.float(0.09, 0.13);
    const style = rng.pick<'bevel' | 'ridged' | 'riveted'>(['bevel', 'ridged', 'riveted']);
    ops.push({
      op: 'trim_band',
      orientation: 'horizontal',
      pos: thick * 0.5,
      thickness: thick,
      ramp: trimRamp,
      style,
      rivetCount: style === 'riveted' ? Math.max(4, Math.round(w / 14)) : 0,
      seed: rng.nextSeed(),
    });
    if (rng.chance(0.75)) {
      ops.push({
        op: 'trim_band',
        orientation: 'horizontal',
        pos: 1 - thick * 0.5,
        thickness: thick,
        ramp: trimRamp,
        style,
        rivetCount: style === 'riveted' ? Math.max(4, Math.round(w / 14)) : 0,
        seed: rng.nextSeed(),
      });
    }
    parts.push('trim');
  }

  let tag = 'WLL';
  // Primary feature: barred window(s) — signature Doom castle/prison look!
  const feature = rng.weightedPick([
    { item: 'window', weight: 58 },
    { item: 'vent_pipe', weight: 22 },
    { item: 'emblem_window', weight: 20 },
  ]);

  if (feature === 'window' || feature === 'emblem_window') {
    tag = 'WND';
    const shape = rng.weightedPick([
      { item: 'arch' as const, weight: 48 },
      { item: 'rect' as const, weight: 42 },
      { item: 'oct' as const, weight: 10 },
    ]);
    const interior = rng.weightedPick([
      { item: 'dark_void' as const, weight: 42 },
      { item: 'glow_amber' as const, weight: 24 },
      { item: 'glow_red' as const, weight: 12 },
      { item: 'glow_green' as const, weight: 10 },
      { item: 'stained' as const, weight: 12 },
    ]);
    const frameRamp = rng.pick<MaterialRampId>(['stone_gray', 'metal_dark', 'stone_warm', 'metal_rust']);
    const barRamp = rng.pick<MaterialRampId>(['metal_dark', 'metal_rust', 'metal_steel']);

    const winCount = wide && rng.chance(0.55) ? 2 : 1;
    const winW = winCount === 2 ? rng.float(0.28, 0.34) : rng.float(0.46, 0.62);
    const winH = tall ? rng.float(0.36, 0.48) : rng.float(0.48, 0.62);
    const cy = tall ? rng.float(0.36, 0.46) : 0.5;
    const barsX = rng.int(2, 4);
    const barsY = rng.int(1, 3);

    for (let i = 0; i < winCount; i++) {
      const cx = winCount === 2 ? (i === 0 ? 0.27 : 0.73) : 0.5;
      ops.push({
        op: 'recessed_window',
        cx,
        cy,
        w: winW,
        h: winH,
        shape,
        frameRamp,
        barRamp,
        framePx: Math.max(2, Math.round(Math.min(w, h) * 0.055)),
        barsX,
        barsY,
        interior,
        sill: rng.chance(0.75),
        seed: rng.nextSeed(),
      });
    }
    parts.push(`${shape} grated window`);

    // On tall walls, add a secondary lower architectural detail under the window
    if (tall && rng.chance(0.65)) {
      if (feature === 'emblem_window' || rng.chance(0.4)) {
        ops.push({
          op: 'vent_grate',
          cx: 0.5,
          cy: 0.79,
          w: rng.float(0.42, 0.6),
          h: rng.float(0.12, 0.17),
          frameRamp: 'metal_dark',
          slatRamp: 'metal_rust',
          style: rng.pick(['louvers_h', 'mesh', 'slots']),
          slatSpacingPx: rng.int(3, 4),
          seed: rng.nextSeed(),
        });
        parts.push('lower grate');
      } else {
        ops.push({
          op: 'pipe_run',
          orientation: 'horizontal',
          pos: rng.float(0.74, 0.84),
          radiusPx: rng.float(3, 4.8),
          ramp: rng.pick(['metal_rust', 'metal_steel', 'metal_bronze']),
          ringRamp: 'metal_dark',
          rings: Math.max(2, Math.round(w / 32)),
          shadowPx: 2,
          seed: rng.nextSeed(),
        });
        parts.push('lower pipe');
      }
    }
  } else {
    tag = 'GRT';
    ops.push({
      op: 'vent_grate',
      cx: 0.5,
      cy: tall ? 0.4 : 0.5,
      w: rng.float(0.5, 0.68),
      h: tall ? rng.float(0.24, 0.34) : rng.float(0.44, 0.58),
      frameRamp: rng.pick(['metal_dark', 'metal_rust', 'stone_gray']),
      slatRamp: rng.pick(['metal_steel', 'metal_rust']),
      style: rng.pick(['mesh', 'louvers_h', 'slots']),
      slatSpacingPx: rng.int(3, 4),
      seed: rng.nextSeed(),
    });
    ops.push({
      op: 'pipe_run',
      orientation: rng.pick(['horizontal', 'vertical']),
      pos: rng.pick([0.18, 0.82]),
      radiusPx: rng.float(3, 5),
      ramp: rng.pick(['metal_rust', 'metal_bronze', 'metal_steel']),
      ringRamp: 'metal_dark',
      rings: 2,
      shadowPx: 2,
      seed: rng.nextSeed(),
    });
    parts.push('grate & pipe');
  }

  // Optional drooping cables or chains
  if (rng.chance(0.28)) {
    ops.push({
      op: 'cable_droop',
      yBase: tall ? 0.14 : 0.2,
      sag: rng.float(0.06, 0.12),
      count: rng.int(1, 2),
      ramp: 'metal_dark',
      thicknessPx: rng.float(1.4, 2.2),
      seed: rng.nextSeed(),
    });
  }

  // Weathering: cracks + moss/grime/blood drips
  if (rng.chance(0.7)) {
    ops.push({
      op: 'cracks',
      density: rng.float(0.6, 1.2),
      depth: rng.float(0.2, 0.34),
      scaleX: Math.max(2, Math.round(w / 24)),
      scaleY: Math.max(2, Math.round(h / 24)),
      seed: rng.nextSeed(),
    });
  }

  const stainType = rng.weightedPick([
    { item: 'moss', weight: 36 },
    { item: 'soot', weight: 34 },
    { item: 'blood', weight: 16 },
    { item: 'slime', weight: 14 },
  ]);
  if (stainType === 'moss') {
    ops.push({
      op: 'corrosion_stain',
      ramp: 'marble_green',
      coverage: rng.float(0.24, 0.42),
      scaleX: 4,
      scaleY: Math.max(4, Math.round((4 * h) / w)),
      opacity: rng.float(0.45, 0.72),
      heightOffset: 0.04,
      emissive: false,
      seed: rng.nextSeed(),
    });
  } else if (stainType === 'blood') {
    ops.push({
      op: 'grime_drips',
      ramp: 'flesh_red',
      origin: 'band',
      originY: tall ? 0.6 : 0.72,
      count: rng.int(8, 16),
      maxLength: rng.float(0.22, 0.42),
      opacity: rng.float(0.55, 0.85),
      emissive: false,
      seed: rng.nextSeed(),
    });
    parts.push('blood drips');
  } else if (stainType === 'slime') {
    ops.push({
      op: 'grime_drips',
      ramp: 'slime_green',
      origin: 'band',
      originY: tall ? 0.62 : 0.72,
      count: rng.int(6, 12),
      maxLength: rng.float(0.22, 0.38),
      opacity: 0.7,
      emissive: true,
      seed: rng.nextSeed(),
    });
    parts.push('nukage leak');
  } else {
    ops.push({
      op: 'grime_drips',
      ramp: 'metal_dark',
      origin: 'top',
      originY: 0,
      count: rng.int(8, 18),
      maxLength: rng.float(0.2, 0.48),
      opacity: rng.float(0.3, 0.55),
      emissive: false,
      seed: rng.nextSeed(),
    });
  }

  ops.push({
    op: 'surface_grain',
    colorStrength: rng.float(0.08, 0.16),
    heightStrength: rng.float(0.03, 0.06),
    scaleX: Math.max(8, w >> 2),
    scaleY: Math.max(8, h >> 2),
    octaves: 3,
    seed: rng.nextSeed(),
  });
  ops.push(defaultLighting(rng));
  ops.push(defaultQuantize(rng, palette));

  return { ops, tag, summary: parts.join(' + ') };
}

/**
 * Composes a UAC sci-fi tech wall (STARTAN / TEKWALL / COMPSTA vibe):
 * subdivided metal panels + CRT consoles, caged lights, hazard stripes, vents, cables.
 */
function composeTechBase(
  rng: SeededRng,
  w: number,
  h: number,
  palette?: PalettePreset,
): { ops: TextureOp[]; tag: string; summary: string } {
  const ops: TextureOp[] = [];
  const tall = h > w * 1.25;
  const parts: string[] = [];

  const mainRamp = rng.pick<MaterialRampId>(['metal_tan', 'metal_olive', 'metal_steel', 'metal_dark']);
  const accentRamp = rng.pick<MaterialRampId>(['metal_steel', 'metal_dark', 'metal_bronze', 'tech_blue']);

  ops.push({
    op: 'base_tech_panels',
    ramp: mainRamp,
    accentRamp,
    cols: Math.max(2, Math.round(w / 32)),
    rows: Math.max(2, Math.round(h / 32)),
    subdivideChance: rng.float(0.45, 0.78),
    bevelPx: rng.float(1.5, 2.5),
    seamPx: rng.int(1, 2),
    panelJitter: rng.float(0.08, 0.18),
    cornerBolts: rng.chance(0.7),
    roughness: rng.float(0.36, 0.56),
    seed: rng.nextSeed(),
  });
  parts.push(`${mainRamp.replace('metal_', '')} tech panels`);

  // Optional hazard stripe or riveted industrial divider band
  if (rng.chance(0.72)) {
    const isHazard = rng.chance(0.55);
    ops.push({
      op: 'trim_band',
      orientation: 'horizontal',
      pos: tall ? rng.pick([0.1, 0.88, 0.62]) : rng.pick([0.12, 0.88]),
      thickness: tall ? rng.float(0.06, 0.09) : rng.float(0.11, 0.16),
      ramp: 'metal_dark',
      style: isHazard ? 'hazard' : 'riveted',
      hazardRamp: rng.pick(['hazard_yellow', 'lava_orange']),
      rivetCount: isHazard ? 0 : Math.max(4, Math.round(w / 12)),
      seed: rng.nextSeed(),
    });
    parts.push(isHazard ? 'hazard stripe' : 'riveted band');
  }

  const layout = rng.weightedPick([
    { item: 'console', weight: 44 },
    { item: 'light_vent', weight: 32 },
    { item: 'oct_window', weight: 24 },
  ]);

  let tag = 'PNL';
  if (layout === 'console') {
    tag = 'CMP';
    const screenRamp = rng.pick<MaterialRampId>(['tech_blue', 'slime_green', 'lava_orange', 'hazard_yellow']);
    const screenMode = rng.pick<'waveform' | 'radar' | 'bars' | 'matrix' | 'grid'>([
      'waveform',
      'radar',
      'bars',
      'matrix',
      'grid',
    ]);
    ops.push({
      op: 'computer_console',
      cx: 0.5,
      cy: tall ? 0.36 : 0.48,
      w: rng.float(0.54, 0.72),
      h: tall ? rng.float(0.32, 0.42) : rng.float(0.52, 0.66),
      casingRamp: 'metal_dark',
      screenRamp,
      screenMode,
      ledCount: rng.int(4, 7),
      seed: rng.nextSeed(),
    });
    parts.push(`CRT ${screenMode}`);

    if (tall) {
      if (rng.chance(0.6)) {
        ops.push({
          op: 'vent_grate',
          cx: 0.5,
          cy: 0.75,
          w: rng.float(0.48, 0.66),
          h: 0.14,
          frameRamp: 'metal_steel',
          slatRamp: 'metal_dark',
          style: rng.pick(['louvers_h', 'slots']),
          slatSpacingPx: 3,
          seed: rng.nextSeed(),
        });
      } else {
        ops.push({
          op: 'cable_droop',
          yBase: 0.72,
          sag: 0.08,
          count: rng.int(2, 3),
          ramp: rng.pick(['metal_dark', 'metal_rust']),
          thicknessPx: 1.6,
          seed: rng.nextSeed(),
        });
      }
    }
  } else if (layout === 'light_vent') {
    tag = 'LIT';
    const glowRamp = rng.pick<MaterialRampId>(['tech_blue', 'hazard_yellow', 'slime_green', 'lava_orange']);
    const verticalLight = tall && rng.chance(0.45);
    ops.push({
      op: 'light_fixture',
      cx: verticalLight ? rng.pick([0.24, 0.5, 0.76]) : 0.5,
      cy: tall ? (verticalLight ? 0.46 : 0.28) : 0.32,
      w: verticalLight ? rng.float(0.16, 0.24) : rng.float(0.52, 0.72),
      h: verticalLight ? rng.float(0.46, 0.64) : tall ? rng.float(0.1, 0.15) : rng.float(0.18, 0.24),
      frameRamp: 'metal_dark',
      glowRamp,
      caged: rng.chance(0.65),
      intensity: rng.float(0.85, 1.15),
      seed: rng.nextSeed(),
    });
    parts.push('caged light');

    if (!verticalLight) {
      ops.push({
        op: 'vent_grate',
        cx: 0.5,
        cy: tall ? 0.66 : 0.7,
        w: rng.float(0.48, 0.68),
        h: tall ? 0.2 : 0.28,
        frameRamp: 'metal_dark',
        slatRamp: 'metal_steel',
        style: rng.pick(['louvers_h', 'mesh', 'slots']),
        slatSpacingPx: 3,
        seed: rng.nextSeed(),
      });
      parts.push('vent');
    } else {
      ops.push({
        op: 'pipe_run',
        orientation: 'vertical',
        pos: 0.82,
        radiusPx: rng.float(3, 4.5),
        ramp: 'metal_steel',
        ringRamp: 'metal_dark',
        rings: 3,
        shadowPx: 2,
        seed: rng.nextSeed(),
      });
    }
  } else {
    tag = 'HTC';
    ops.push({
      op: 'recessed_window',
      cx: 0.5,
      cy: tall ? 0.42 : 0.5,
      w: rng.float(0.48, 0.64),
      h: tall ? rng.float(0.32, 0.42) : rng.float(0.52, 0.64),
      shape: 'oct',
      frameRamp: 'metal_steel',
      barRamp: 'metal_dark',
      framePx: Math.max(3, Math.round(Math.min(w, h) * 0.06)),
      barsX: rng.int(1, 3),
      barsY: rng.int(1, 2),
      interior: rng.pick(['glow_blue', 'glow_amber', 'dark_void', 'glow_green']),
      sill: false,
      seed: rng.nextSeed(),
    });
    if (tall && rng.chance(0.6)) {
      ops.push({
        op: 'emblem_relief',
        cx: 0.5,
        cy: 0.76,
        radius: 0.16,
        style: rng.pick(['tech_chevron', 'hazard_diamond']),
        ramp: rng.pick(['hazard_yellow', 'metal_steel']),
        carved: false,
        seed: rng.nextSeed(),
      });
    }
    parts.push('octagonal viewport');
  }

  // Scratches + subtle oil drips or rust spots
  ops.push({
    op: 'scratches',
    count: rng.int(10, 24),
    lengthPx: rng.float(6, 16),
    intensity: rng.float(0.25, 0.55),
    seed: rng.nextSeed(),
  });
  if (rng.chance(0.65)) {
    ops.push({
      op: 'grime_drips',
      ramp: rng.pick(['metal_dark', 'metal_rust']),
      origin: 'top',
      originY: 0,
      count: rng.int(6, 14),
      maxLength: rng.float(0.18, 0.36),
      opacity: rng.float(0.28, 0.5),
      emissive: false,
      seed: rng.nextSeed(),
    });
  }
  ops.push(defaultLighting(rng, { bumpStrength: rng.float(2.4, 3.4) }));
  ops.push(defaultQuantize(rng, palette));

  return { ops, tag, summary: parts.join(' + ') };
}

/**
 * Composes classic Doom green marble / ancient temple stone with occult reliefs,
 * Gothic arches, deep cracks, and blood or mossy stains.
 */
function composeGothicMarble(
  rng: SeededRng,
  w: number,
  h: number,
  palette?: PalettePreset,
): { ops: TextureOp[]; tag: string; summary: string } {
  const ops: TextureOp[] = [];
  const tall = h > w * 1.25;
  const parts: string[] = [];

  const stoneRamp = rng.weightedPick([
    { item: 'marble_green' as MaterialRampId, weight: 58 },
    { item: 'marble_bone' as MaterialRampId, weight: 22 },
    { item: 'stone_gray' as MaterialRampId, weight: 20 },
  ]);

  ops.push({
    op: 'base_ashlar',
    ramp: stoneRamp,
    mortarRamp: 'metal_dark',
    rows: Math.max(3, Math.round(h / rng.pick([22, 28, 32]))),
    cols: Math.max(2, Math.round(w / rng.pick([28, 36]))),
    mortarPx: rng.float(1.6, 2.5),
    veinStrength: rng.float(0.45, 0.9),
    colorJitter: rng.float(0.14, 0.26),
    roughness: rng.float(0.42, 0.65),
    seed: rng.nextSeed(),
  });
  parts.push(stoneRamp.replace('_', ' '));

  // Carved bronze or dark iron horizontal frieze
  if (rng.chance(0.75)) {
    const tRamp = rng.pick<MaterialRampId>(['metal_bronze', 'metal_dark', 'marble_bone']);
    const thick = tall ? 0.075 : 0.11;
    ops.push({
      op: 'trim_band',
      orientation: 'horizontal',
      pos: thick * 0.5,
      thickness: thick,
      ramp: tRamp,
      style: 'ridged',
      rivetCount: 0,
      seed: rng.nextSeed(),
    });
    ops.push({
      op: 'trim_band',
      orientation: 'horizontal',
      pos: 1 - thick * 0.5,
      thickness: thick,
      ramp: tRamp,
      style: 'ridged',
      rivetCount: 0,
      seed: rng.nextSeed(),
    });
  }

  let tag = 'REL';
  if (rng.chance(0.62)) {
    const style = rng.pick<'occult_star' | 'gothic_cross' | 'skull_relief'>([
      'occult_star',
      'gothic_cross',
      'skull_relief',
    ]);
    tag = style === 'skull_relief' ? 'SKL' : style === 'occult_star' ? 'PNT' : 'CRS';
    const glows = rng.chance(0.48);
    ops.push({
      op: 'emblem_relief',
      cx: 0.5,
      cy: tall ? 0.45 : 0.5,
      radius: tall ? rng.float(0.32, 0.4) : rng.float(0.3, 0.38),
      style,
      ramp: rng.pick(['marble_bone', 'metal_bronze', stoneRamp]),
      carved: style !== 'skull_relief' && rng.chance(0.75),
      glowRamp: glows ? rng.pick(['lava_orange', 'flesh_red', 'slime_green']) : undefined,
      seed: rng.nextSeed(),
    });
    parts.push(style.replace('_', ' '));
  } else {
    tag = 'ARC';
    ops.push({
      op: 'recessed_window',
      cx: 0.5,
      cy: tall ? 0.44 : 0.5,
      w: rng.float(0.48, 0.62),
      h: tall ? rng.float(0.42, 0.54) : rng.float(0.54, 0.66),
      shape: 'arch',
      frameRamp: rng.pick(['metal_bronze', 'marble_bone', 'metal_dark']),
      barRamp: 'metal_dark',
      framePx: 3,
      barsX: rng.int(1, 3),
      barsY: rng.int(1, 2),
      interior: rng.pick(['stained', 'glow_red', 'glow_amber', 'dark_void']),
      sill: true,
      seed: rng.nextSeed(),
    });
    parts.push('gothic arch window');
  }

  ops.push({
    op: 'cracks',
    density: rng.float(0.85, 1.45),
    depth: rng.float(0.24, 0.38),
    scaleX: 3,
    scaleY: Math.max(3, Math.round((3 * h) / w)),
    seed: rng.nextSeed(),
  });

  if (rng.chance(0.65)) {
    const isBlood = rng.chance(0.55);
    ops.push({
      op: 'grime_drips',
      ramp: isBlood ? 'flesh_red' : 'metal_dark',
      origin: isBlood ? 'band' : 'top',
      originY: isBlood ? 0.55 : 0,
      count: rng.int(7, 15),
      maxLength: rng.float(0.26, 0.46),
      opacity: isBlood ? 0.78 : 0.45,
      emissive: false,
      seed: rng.nextSeed(),
    });
    if (isBlood) parts.push('blood streaks');
  }

  ops.push(defaultLighting(rng));
  ops.push(defaultQuantize(rng, palette));
  return { ops, tag, summary: parts.join(' + ') };
}

/**
 * Composes heavy industrial pipework over corrugated or paneled steel (PIPEWAL vibe).
 */
function composeIndustrialPipe(
  rng: SeededRng,
  w: number,
  h: number,
  palette?: PalettePreset,
): { ops: TextureOp[]; tag: string; summary: string } {
  const ops: TextureOp[] = [];
  const parts: string[] = [];

  const baseType = rng.pick(['corrugated', 'panels', 'concrete']);
  if (baseType === 'corrugated') {
    ops.push({
      op: 'base_corrugated',
      ramp: rng.pick(['metal_dark', 'metal_steel', 'metal_rust', 'metal_olive']),
      orientation: rng.pick(['vertical', 'horizontal']),
      ribs: rng.pick([8, 12, 16]),
      depth: rng.float(0.26, 0.4),
      roughness: 0.48,
      seed: rng.nextSeed(),
    });
    parts.push('corrugated steel');
  } else if (baseType === 'panels') {
    ops.push({
      op: 'base_tech_panels',
      ramp: rng.pick(['metal_steel', 'metal_olive', 'metal_rust']),
      accentRamp: 'metal_dark',
      cols: 2,
      rows: Math.max(2, Math.round(h / 32)),
      subdivideChance: 0.45,
      bevelPx: 1.8,
      seamPx: 2,
      panelJitter: 0.14,
      cornerBolts: true,
      roughness: 0.45,
      seed: rng.nextSeed(),
    });
    parts.push('boiler panels');
  } else {
    ops.push({
      op: 'base_concrete',
      ramp: 'stone_gray',
      panelsX: 2,
      panelsY: Math.max(2, Math.round(h / 48)),
      pitDensity: 0.9,
      roughness: 0.85,
      seed: rng.nextSeed(),
    });
    parts.push('bunker wall');
  }

  // Optional background cross-brace or vent
  if (rng.chance(0.5)) {
    ops.push({
      op: 'cross_brace',
      cx: 0.5,
      cy: 0.5,
      w: 0.84,
      h: 0.84,
      ramp: 'metal_dark',
      thicknessPx: rng.float(3, 4.5),
      rivets: true,
      seed: rng.nextSeed(),
    });
    parts.push('X-brace');
  }

  // Main pipe bundle (2 to 4 pipes, mixing orientations!)
  const mainOrient = rng.pick<'vertical' | 'horizontal'>(['vertical', 'horizontal']);
  const crossOrient = mainOrient === 'vertical' ? 'horizontal' : 'vertical';
  const pipeRamp1 = rng.pick<MaterialRampId>(['metal_bronze', 'metal_rust', 'metal_steel', 'metal_olive']);
  const pipeRamp2 = rng.pick<MaterialRampId>(['metal_steel', 'metal_rust', 'metal_tan']);

  if (rng.chance(0.7)) {
    ops.push({
      op: 'pipe_run',
      orientation: crossOrient,
      pos: rng.pick([0.24, 0.5, 0.76]),
      radiusPx: rng.float(3.2, 5.2),
      ramp: pipeRamp2,
      ringRamp: 'metal_dark',
      rings: rng.int(2, 4),
      shadowPx: 2,
      seed: rng.nextSeed(),
    });
  }

  const pipeCount = rng.int(2, 3);
  const positions = pipeCount === 2 ? [0.28, 0.72] : [0.22, 0.5, 0.78];
  for (const pos of positions) {
    ops.push({
      op: 'pipe_run',
      orientation: mainOrient,
      pos,
      radiusPx: rng.float(3.4, 5.6),
      ramp: pipeRamp1,
      ringRamp: 'metal_dark',
      rings: rng.int(2, 4),
      shadowPx: 3,
      seed: rng.nextSeed(),
    });
  }
  parts.push(`${pipeCount}x conduit pipes`);

  if (rng.chance(0.5)) {
    ops.push({
      op: 'trim_band',
      orientation: 'horizontal',
      pos: rng.pick([0.08, 0.92]),
      thickness: h > w ? 0.065 : 0.11,
      ramp: 'metal_dark',
      style: 'hazard',
      hazardRamp: 'hazard_yellow',
      rivetCount: 0,
      seed: rng.nextSeed(),
    });
  }

  // Heavy rust & oil grime
  ops.push({
    op: 'corrosion_stain',
    ramp: 'metal_rust',
    coverage: rng.float(0.3, 0.52),
    scaleX: 4,
    scaleY: Math.max(4, Math.round((4 * h) / w)),
    opacity: rng.float(0.45, 0.75),
    heightOffset: 0.05,
    emissive: false,
    seed: rng.nextSeed(),
  });
  ops.push({
    op: 'grime_drips',
    ramp: 'metal_dark',
    origin: 'random',
    originY: 0,
    count: rng.int(8, 16),
    maxLength: rng.float(0.22, 0.42),
    opacity: 0.45,
    emissive: false,
    seed: rng.nextSeed(),
  });
  ops.push(defaultLighting(rng, { bumpStrength: rng.float(2.6, 3.6) }));
  ops.push(defaultQuantize(rng, palette));

  return { ops, tag: 'PIP', summary: parts.join(' + ') };
}

/**
 * Composes Hellish biomechanical flesh & restrained demonic walls (SP_FACE / SKINFACE vibe).
 */
function composeHellFlesh(
  rng: SeededRng,
  w: number,
  h: number,
  palette?: PalettePreset,
): { ops: TextureOp[]; tag: string; summary: string } {
  const ops: TextureOp[] = [];
  const tall = h > w * 1.25;
  const parts: string[] = ['organic flesh'];

  ops.push({
    op: 'base_flesh',
    ramp: rng.pick(['flesh_red', 'brick_red']),
    veinRamp: rng.pick(['lava_orange', 'metal_dark', 'flesh_red']),
    cellsX: Math.max(3, Math.round(w / 18)),
    cellsY: Math.max(3, Math.round(h / 18)),
    veinStrength: rng.float(0.55, 1.0),
    seed: rng.nextSeed(),
  });

  // Iron straps / demonic braces constraining the flesh
  if (rng.chance(0.78)) {
    ops.push({
      op: 'trim_band',
      orientation: 'horizontal',
      pos: 0.1,
      thickness: tall ? 0.08 : 0.12,
      ramp: 'metal_dark',
      style: 'riveted',
      rivetCount: Math.max(4, Math.round(w / 14)),
      seed: rng.nextSeed(),
    });
    ops.push({
      op: 'trim_band',
      orientation: 'horizontal',
      pos: 0.9,
      thickness: tall ? 0.08 : 0.12,
      ramp: 'metal_dark',
      style: 'riveted',
      rivetCount: Math.max(4, Math.round(w / 14)),
      seed: rng.nextSeed(),
    });
    parts.push('iron restraints');
  }

  let tag = 'FLS';
  const motif = rng.pick(['skull', 'star', 'grate']);
  if (motif === 'skull') {
    tag = 'SKL';
    ops.push({
      op: 'emblem_relief',
      cx: 0.5,
      cy: 0.5,
      radius: 0.34,
      style: 'skull_relief',
      ramp: 'marble_bone',
      carved: false,
      glowRamp: rng.pick(['lava_orange', 'flesh_red', 'slime_green']),
      seed: rng.nextSeed(),
    });
    parts.push('glowing skull');
  } else if (motif === 'star') {
    tag = 'SIG';
    ops.push({
      op: 'emblem_relief',
      cx: 0.5,
      cy: 0.5,
      radius: 0.36,
      style: 'occult_star',
      ramp: 'metal_dark',
      carved: true,
      glowRamp: 'lava_orange',
      seed: rng.nextSeed(),
    });
    parts.push('burning sigil');
  } else {
    tag = 'CGE';
    ops.push({
      op: 'recessed_window',
      cx: 0.5,
      cy: 0.5,
      w: 0.54,
      h: tall ? 0.42 : 0.54,
      shape: 'rect',
      frameRamp: 'metal_dark',
      barRamp: 'metal_rust',
      framePx: 3,
      barsX: 3,
      barsY: 2,
      interior: 'glow_red',
      sill: false,
      seed: rng.nextSeed(),
    });
    parts.push('hell grate');
  }

  ops.push({
    op: 'grime_drips',
    ramp: 'flesh_red',
    origin: 'random',
    originY: 0,
    count: rng.int(10, 18),
    maxLength: rng.float(0.25, 0.45),
    opacity: 0.72,
    emissive: false,
    seed: rng.nextSeed(),
  });
  ops.push(defaultLighting(rng, { bumpStrength: rng.float(2.8, 3.8), contrast: 1.2 }));
  ops.push(defaultQuantize(rng, palette));

  return { ops, tag, summary: parts.join(' + ') };
}

/**
 * Composes brutalist military bunker concrete walls (CEMENT / GRAY7 vibe).
 */
function composeBunkerConcrete(
  rng: SeededRng,
  w: number,
  h: number,
  palette?: PalettePreset,
): { ops: TextureOp[]; tag: string; summary: string } {
  const ops: TextureOp[] = [];
  const tall = h > w * 1.25;
  const parts: string[] = ['cast concrete'];

  ops.push({
    op: 'base_concrete',
    ramp: rng.pick(['stone_gray', 'stone_warm', 'metal_tan']),
    panelsX: Math.max(1, Math.round(w / 48)),
    panelsY: Math.max(2, Math.round(h / 42)),
    pitDensity: rng.float(0.7, 1.3),
    roughness: 0.88,
    seed: rng.nextSeed(),
  });

  // Heavy structural reinforcement
  if (rng.chance(0.7)) {
    ops.push({
      op: 'trim_band',
      orientation: 'horizontal',
      pos: tall ? 0.86 : 0.84,
      thickness: tall ? 0.09 : 0.14,
      ramp: 'metal_dark',
      style: rng.pick(['hazard', 'riveted']),
      hazardRamp: 'hazard_yellow',
      rivetCount: Math.max(4, Math.round(w / 14)),
      seed: rng.nextSeed(),
    });
    parts.push('bunker trim');
  }

  let tag = 'BNK';
  const feature = rng.pick(['slit_window', 'vent_brace', 'light_pipe']);
  if (feature === 'slit_window') {
    tag = 'SLT';
    ops.push({
      op: 'recessed_window',
      cx: 0.5,
      cy: tall ? 0.34 : 0.42,
      w: rng.float(0.62, 0.78),
      h: tall ? rng.float(0.22, 0.3) : rng.float(0.32, 0.44),
      shape: 'rect',
      frameRamp: 'metal_dark',
      barRamp: 'metal_steel',
      framePx: 3,
      barsX: rng.int(3, 5),
      barsY: 1,
      interior: rng.pick(['dark_void', 'glow_amber', 'glow_blue']),
      sill: true,
      seed: rng.nextSeed(),
    });
    parts.push('bunker slit window');
  } else if (feature === 'vent_brace') {
    tag = 'VNT';
    ops.push({
      op: 'cross_brace',
      cx: 0.5,
      cy: tall ? 0.44 : 0.45,
      w: 0.76,
      h: tall ? 0.52 : 0.62,
      ramp: rng.pick(['metal_rust', 'metal_dark']),
      thicknessPx: 3.5,
      rivets: true,
      seed: rng.nextSeed(),
    });
    ops.push({
      op: 'vent_grate',
      cx: 0.5,
      cy: tall ? 0.44 : 0.45,
      w: 0.44,
      h: tall ? 0.24 : 0.34,
      frameRamp: 'metal_dark',
      slatRamp: 'metal_steel',
      style: 'louvers_h',
      slatSpacingPx: 3,
      seed: rng.nextSeed(),
    });
    parts.push('steel brace + vent');
  } else {
    tag = 'EMG';
    ops.push({
      op: 'light_fixture',
      cx: 0.5,
      cy: tall ? 0.24 : 0.3,
      w: 0.52,
      h: tall ? 0.1 : 0.16,
      frameRamp: 'metal_dark',
      glowRamp: rng.pick(['lava_orange', 'hazard_yellow', 'tech_blue']),
      caged: true,
      intensity: 1.0,
      seed: rng.nextSeed(),
    });
    ops.push({
      op: 'emblem_relief',
      cx: 0.5,
      cy: tall ? 0.56 : 0.6,
      radius: 0.22,
      style: rng.pick(['hazard_diamond', 'tech_chevron']),
      ramp: 'hazard_yellow',
      carved: false,
      seed: rng.nextSeed(),
    });
    parts.push('caged lamp + stencil');
  }

  ops.push({
    op: 'cracks',
    density: rng.float(0.9, 1.5),
    depth: rng.float(0.24, 0.38),
    scaleX: 3,
    scaleY: Math.max(3, Math.round((3 * h) / w)),
    seed: rng.nextSeed(),
  });
  ops.push({
    op: 'grime_drips',
    ramp: rng.pick(['metal_dark', 'metal_rust']),
    origin: 'top',
    originY: 0,
    count: rng.int(10, 20),
    maxLength: rng.float(0.26, 0.52),
    opacity: rng.float(0.35, 0.6),
    emissive: false,
    seed: rng.nextSeed(),
  });
  ops.push(defaultLighting(rng));
  ops.push(defaultQuantize(rng, palette));

  return { ops, tag, summary: parts.join(' + ') };
}

/**
 * Composes industrial metal plates / hex tiles / diamond-plate flooring & heavy doors.
 */
function composeRustCatwalk(
  rng: SeededRng,
  w: number,
  h: number,
  palette?: PalettePreset,
): { ops: TextureOp[]; tag: string; summary: string } {
  const ops: TextureOp[] = [];
  const style = rng.pick<'hex' | 'diamond_plate' | 'oct_grid'>(['hex', 'diamond_plate', 'oct_grid']);
  const baseRamp = rng.pick<MaterialRampId>(['metal_steel', 'metal_dark', 'metal_olive', 'metal_rust']);
  const parts: string[] = [style.replace('_', ' ')];

  ops.push({
    op: 'base_hex_plate',
    ramp: baseRamp,
    style,
    cellsX: style === 'diamond_plate' ? Math.max(6, Math.round(w / 10)) : Math.max(3, Math.round(w / 18)),
    cellsY: style === 'diamond_plate' ? Math.max(6, Math.round(h / 10)) : Math.max(3, Math.round(h / 18)),
    roughness: 0.42,
    seed: rng.nextSeed(),
  });

  if (rng.chance(0.75)) {
    const orient = rng.pick<'horizontal' | 'vertical'>(['horizontal', 'vertical']);
    ops.push({
      op: 'trim_band',
      orientation: orient,
      pos: 0.5,
      thickness: 0.14,
      ramp: rng.pick(['metal_dark', 'metal_bronze']),
      style: rng.pick(['riveted', 'hazard']),
      hazardRamp: 'hazard_yellow',
      rivetCount: Math.max(4, Math.round(Math.max(w, h) / 14)),
      seed: rng.nextSeed(),
    });
    parts.push('riveted spine');
  }

  if (rng.chance(0.55)) {
    ops.push({
      op: 'vent_grate',
      cx: 0.5,
      cy: h > w ? 0.28 : 0.5,
      w: 0.5,
      h: h > w ? 0.24 : 0.46,
      frameRamp: 'metal_dark',
      slatRamp: 'metal_steel',
      style: 'mesh',
      slatSpacingPx: 3,
      seed: rng.nextSeed(),
    });
    parts.push('mesh grate');
  } else if (rng.chance(0.6)) {
    ops.push({
      op: 'rivet_line',
      orientation: 'horizontal',
      pos: 0.12,
      count: Math.max(4, Math.round(w / 12)),
      ramp: 'metal_steel',
      radiusPx: 1.5,
      seed: rng.nextSeed(),
    });
    ops.push({
      op: 'rivet_line',
      orientation: 'horizontal',
      pos: 0.88,
      count: Math.max(4, Math.round(w / 12)),
      ramp: 'metal_steel',
      radiusPx: 1.5,
      seed: rng.nextSeed(),
    });
  }

  ops.push({
    op: 'corrosion_stain',
    ramp: 'metal_rust',
    coverage: rng.float(0.32, 0.56),
    scaleX: 4,
    scaleY: Math.max(4, Math.round((4 * h) / w)),
    opacity: rng.float(0.45, 0.78),
    heightOffset: 0.04,
    emissive: false,
    seed: rng.nextSeed(),
  });
  ops.push({
    op: 'scratches',
    count: rng.int(14, 28),
    lengthPx: rng.float(6, 15),
    intensity: 0.48,
    seed: rng.nextSeed(),
  });
  ops.push(defaultLighting(rng, { bumpStrength: 3.1 }));
  ops.push(defaultQuantize(rng, palette));

  return { ops, tag: 'PLT', summary: parts.join(' + ') };
}

/**
 * Composes iron-bound dark wood walls & crypt doors (WOODMET / WOOD5 vibe).
 */
function composeWoodCrypt(
  rng: SeededRng,
  w: number,
  h: number,
  palette?: PalettePreset,
): { ops: TextureOp[]; tag: string; summary: string } {
  const ops: TextureOp[] = [];
  const tall = h > w * 1.25;
  const parts: string[] = ['timber planks'];

  ops.push({
    op: 'base_wood_planks',
    ramp: rng.pick(['wood_dark', 'wood_warm']),
    orientation: rng.weightedPick([
      { item: 'vertical' as const, weight: 70 },
      { item: 'horizontal' as const, weight: 30 },
    ]),
    planks: Math.max(4, Math.round(w / rng.pick([10, 14, 16]))),
    grainStrength: rng.float(0.6, 1.0),
    knots: rng.int(2, 6),
    seed: rng.nextSeed(),
  });

  // Heavy iron strapping with rivets
  const strapRamp = rng.pick<MaterialRampId>(['metal_dark', 'metal_rust', 'metal_bronze']);
  const bandPositions = tall ? [0.14, 0.86] : [0.18, 0.82];
  for (const pos of bandPositions) {
    ops.push({
      op: 'trim_band',
      orientation: 'horizontal',
      pos,
      thickness: tall ? 0.08 : 0.12,
      ramp: strapRamp,
      style: 'riveted',
      rivetCount: Math.max(4, Math.round(w / 14)),
      seed: rng.nextSeed(),
    });
  }
  parts.push('iron straps');

  let tag = 'WMT';
  const centerFeature = rng.pick(['window', 'brace', 'emblem']);
  if (centerFeature === 'window') {
    tag = 'WND';
    ops.push({
      op: 'recessed_window',
      cx: 0.5,
      cy: tall ? 0.46 : 0.5,
      w: rng.float(0.46, 0.58),
      h: tall ? rng.float(0.32, 0.42) : rng.float(0.44, 0.54),
      shape: rng.pick(['rect', 'arch']),
      frameRamp: strapRamp,
      barRamp: 'metal_dark',
      framePx: 3,
      barsX: rng.int(2, 3),
      barsY: rng.int(1, 2),
      interior: rng.pick(['glow_amber', 'dark_void', 'glow_red']),
      sill: true,
      seed: rng.nextSeed(),
    });
    parts.push('barred spy-window');
  } else if (centerFeature === 'brace') {
    tag = 'BRC';
    ops.push({
      op: 'cross_brace',
      cx: 0.5,
      cy: 0.5,
      w: 0.82,
      h: tall ? 0.64 : 0.6,
      ramp: strapRamp,
      thicknessPx: 4,
      rivets: true,
      seed: rng.nextSeed(),
    });
    parts.push('iron X-brace');
  } else {
    tag = 'REL';
    ops.push({
      op: 'emblem_relief',
      cx: 0.5,
      cy: 0.5,
      radius: 0.28,
      style: rng.pick(['gothic_cross', 'skull_relief', 'occult_star']),
      ramp: rng.pick(['metal_bronze', 'marble_bone']),
      carved: false,
      glowRamp: rng.chance(0.4) ? 'lava_orange' : undefined,
      seed: rng.nextSeed(),
    });
    parts.push('iron crest');
  }

  ops.push({
    op: 'grime_drips',
    ramp: rng.pick(['metal_dark', 'metal_rust']),
    origin: 'top',
    originY: 0,
    count: rng.int(6, 12),
    maxLength: 0.3,
    opacity: 0.42,
    emissive: false,
    seed: rng.nextSeed(),
  });
  ops.push(defaultLighting(rng));
  ops.push(defaultQuantize(rng, palette));

  return { ops, tag, summary: parts.join(' + ') };
}

/**
 * Composes radioactive sewer / toxic processing walls (SLADWALL / NUKAGE vibe).
 */
function composeNukageSewer(
  rng: SeededRng,
  w: number,
  h: number,
  palette?: PalettePreset,
): { ops: TextureOp[]; tag: string; summary: string } {
  const ops: TextureOp[] = [];
  const tall = h > w * 1.25;
  const parts: string[] = [];

  const substrate = rng.pick(['brick', 'panels', 'concrete']);
  if (substrate === 'brick') {
    ops.push({
      op: 'base_brick',
      ramp: rng.pick(['brick_soot', 'marble_green', 'stone_gray']),
      mortarRamp: 'metal_dark',
      rows: Math.max(4, Math.round(h / 14 / 2) * 2),
      cols: Math.max(2, Math.round(w / 20)),
      stagger: 0.5,
      mortarPx: 1.8,
      bevelPx: 1.8,
      colorJitter: 0.22,
      heightJitter: 0.1,
      chipStrength: 0.65,
      roughness: 0.8,
      seed: rng.nextSeed(),
    });
    parts.push('damp masonry');
  } else if (substrate === 'panels') {
    ops.push({
      op: 'base_tech_panels',
      ramp: 'metal_olive',
      accentRamp: 'metal_dark',
      cols: 2,
      rows: Math.max(2, Math.round(h / 32)),
      subdivideChance: 0.55,
      bevelPx: 2,
      seamPx: 2,
      panelJitter: 0.14,
      cornerBolts: true,
      roughness: 0.52,
      seed: rng.nextSeed(),
    });
    parts.push('SLAD olive panels');
  } else {
    ops.push({
      op: 'base_concrete',
      ramp: 'stone_gray',
      panelsX: 2,
      panelsY: Math.max(2, Math.round(h / 42)),
      pitDensity: 1.2,
      roughness: 0.88,
      seed: rng.nextSeed(),
    });
    parts.push('sewer concrete');
  }

  // Drainage grate or toxic glowing sluice window
  if (rng.chance(0.6)) {
    ops.push({
      op: 'recessed_window',
      cx: 0.5,
      cy: tall ? 0.36 : 0.44,
      w: rng.float(0.5, 0.66),
      h: tall ? rng.float(0.28, 0.36) : rng.float(0.42, 0.52),
      shape: rng.pick(['rect', 'arch']),
      frameRamp: 'metal_rust',
      barRamp: 'metal_dark',
      framePx: 3,
      barsX: rng.int(3, 4),
      barsY: 1,
      interior: 'glow_green',
      sill: true,
      seed: rng.nextSeed(),
    });
    parts.push('nukage sluice grate');
  } else {
    ops.push({
      op: 'vent_grate',
      cx: 0.5,
      cy: tall ? 0.32 : 0.4,
      w: 0.58,
      h: tall ? 0.22 : 0.34,
      frameRamp: 'metal_rust',
      slatRamp: 'metal_dark',
      style: 'louvers_v',
      slatSpacingPx: 4,
      seed: rng.nextSeed(),
    });
    ops.push({
      op: 'pipe_run',
      orientation: 'horizontal',
      pos: tall ? 0.64 : 0.72,
      radiusPx: 4,
      ramp: 'metal_rust',
      ringRamp: 'metal_dark',
      rings: 2,
      shadowPx: 2,
      seed: rng.nextSeed(),
    });
    parts.push('sewer drain + pipe');
  }

  // Glowing radioactive slime drips & stains!
  ops.push({
    op: 'grime_drips',
    ramp: 'slime_green',
    origin: 'band',
    originY: tall ? 0.52 : 0.64,
    count: rng.int(10, 18),
    maxLength: rng.float(0.3, 0.52),
    opacity: 0.85,
    emissive: true,
    seed: rng.nextSeed(),
  });
  ops.push({
    op: 'corrosion_stain',
    ramp: 'slime_green',
    coverage: rng.float(0.18, 0.34),
    scaleX: 4,
    scaleY: Math.max(4, Math.round((4 * h) / w)),
    opacity: 0.52,
    heightOffset: 0.03,
    emissive: true,
    seed: rng.nextSeed(),
  });
  parts.push('glowing nukage');

  if (rng.chance(0.5)) {
    ops.push({
      op: 'trim_band',
      orientation: 'horizontal',
      pos: 0.08,
      thickness: tall ? 0.07 : 0.11,
      ramp: 'metal_dark',
      style: 'hazard',
      hazardRamp: 'hazard_yellow',
      rivetCount: 0,
      seed: rng.nextSeed(),
    });
  }

  ops.push(defaultLighting(rng, { bloomStrength: 0.75 }));
  ops.push(defaultQuantize(rng, palette));

  return { ops, tag: 'NUK', summary: parts.join(' + ') };
}

/**
 * Automatically synthesizes a complete, self-contained, deterministic TextureProgram
 * with rich DOS Doom architectural layering.
 */
export function composeProgram(options: ComposeOptions): TextureProgram {
  const width = Math.max(16, Math.min(512, Math.round(options.width)));
  const height = Math.max(16, Math.min(512, Math.round(options.height)));
  const numericSeed =
    options.seed !== undefined
      ? hashSeed(options.seed)
      : ((Math.floor(Math.random() * 0x7fffffff) + 1) >>> 0);

  const rng = new SeededRng(numericSeed);
  const archetype =
    options.archetype ??
    rng.weightedPick([
      { item: 'brick_fortress' as TextureArchetype, weight: 19 },
      { item: 'tech_base' as TextureArchetype, weight: 19 },
      { item: 'gothic_marble' as TextureArchetype, weight: 13 },
      { item: 'industrial_pipe' as TextureArchetype, weight: 13 },
      { item: 'bunker_concrete' as TextureArchetype, weight: 10 },
      { item: 'nukage_sewer' as TextureArchetype, weight: 9 },
      { item: 'wood_crypt' as TextureArchetype, weight: 7 },
      { item: 'rust_catwalk' as TextureArchetype, weight: 6 },
      { item: 'hell_flesh' as TextureArchetype, weight: 6 },
    ]);

  let built: { ops: TextureOp[]; tag: string; summary: string };
  switch (archetype) {
    case 'brick_fortress':
      built = composeBrickFortress(rng, width, height, options.palette);
      break;
    case 'tech_base':
      built = composeTechBase(rng, width, height, options.palette);
      break;
    case 'gothic_marble':
      built = composeGothicMarble(rng, width, height, options.palette);
      break;
    case 'industrial_pipe':
      built = composeIndustrialPipe(rng, width, height, options.palette);
      break;
    case 'hell_flesh':
      built = composeHellFlesh(rng, width, height, options.palette);
      break;
    case 'bunker_concrete':
      built = composeBunkerConcrete(rng, width, height, options.palette);
      break;
    case 'rust_catwalk':
      built = composeRustCatwalk(rng, width, height, options.palette);
      break;
    case 'wood_crypt':
      built = composeWoodCrypt(rng, width, height, options.palette);
      break;
    case 'nukage_sewer':
      built = composeNukageSewer(rng, width, height, options.palette);
      break;
  }

  return {
    version: 1,
    seed: numericSeed,
    width,
    height,
    name: makeWadName(rng, archetype, built.tag),
    archetype,
    summary: built.summary,
    ops: built.ops,
  };
}

/**
 * Generates a diverse batch of TexturePrograms, ensuring good archetype variety
 * when no single archetype is forced.
 */
export function composeBatch(
  count: number,
  options: {
    sizeMode: '64x128' | '64x64' | '128x128' | 'mixed' | 'custom';
    customWidth?: number;
    customHeight?: number;
    archetype?: TextureArchetype | 'all';
    palette?: PalettePreset | 'auto';
    batchSeed?: number;
  },
): TextureProgram[] {
  const masterSeed = options.batchSeed ?? ((Math.floor(Math.random() * 0x7fffffff) + 1) >>> 0);
  const rng = new SeededRng(masterSeed);
  const programs: TextureProgram[] = [];

  // Shuffle archetypes so a batch showcases maximum variety without duplicates clumping
  const bag: TextureArchetype[] = [];
  const refillBag = (): void => {
    const copy = [...ALL_ARCHETYPES];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    bag.push(...copy);
  };

  const mixedSizes: readonly [number, number][] = [
    [64, 128],
    [64, 64],
    [128, 128],
  ];

  for (let i = 0; i < count; i++) {
    let w = 64;
    let h = 128;
    if (options.sizeMode === '64x64') {
      w = 64;
      h = 64;
    } else if (options.sizeMode === '128x128') {
      w = 128;
      h = 128;
    } else if (options.sizeMode === 'custom') {
      w = Math.max(16, Math.min(512, Math.round(options.customWidth ?? 64)));
      h = Math.max(16, Math.min(512, Math.round(options.customHeight ?? 128)));
    } else if (options.sizeMode === 'mixed') {
      const pick = mixedSizes[i % mixedSizes.length];
      w = pick[0];
      h = pick[1];
    }

    let archetype: TextureArchetype;
    if (options.archetype && options.archetype !== 'all') {
      archetype = options.archetype;
    } else {
      if (bag.length === 0) refillBag();
      archetype = bag.pop()!;
    }

    programs.push(
      composeProgram({
        width: w,
        height: h,
        seed: rng.nextSeed(),
        archetype,
        palette: options.palette && options.palette !== 'auto' ? options.palette : undefined,
      }),
    );
  }

  return programs;
}
