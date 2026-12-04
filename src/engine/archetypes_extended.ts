import type { OpBakeLighting, OpQuantizePalette, TextureOp } from './ops.ts';
import type { MaterialRampId, PalettePreset } from './palette.ts';
import type { SeededRng } from './rng.ts';

export interface ComposerHelpers {
  defaultLighting: (rng: SeededRng, overrides?: Partial<OpBakeLighting>) => OpBakeLighting;
  defaultQuantize: (rng: SeededRng, preset?: PalettePreset) => OpQuantizePalette;
  finalPhotoGrain: (rng: SeededRng, w: number, h: number, strength?: number) => TextureOp;
}

export const MILITARY_STENCILS = [
  'UAC',
  'SEC',
  '01',
  '04',
  '09',
  'A-2',
  'B-7',
  'D-4',
  'K-9',
  'RAD',
  'H2O',
  'X-1',
  'M-8',
  'L-3',
] as const;

/**
 * Heavy armored bulkhead / airlock blast door (BIGDOOR2 / BIGDOOR4 / DOOR3).
 */
export function composeBlastDoor(
  rng: SeededRng,
  w: number,
  h: number,
  palette: PalettePreset | undefined,
  helpers: ComposerHelpers,
): { ops: TextureOp[]; tag: string; summary: string } {
  const ops: TextureOp[] = [];
  const parts: string[] = [];

  const doorRamp = rng.pick<MaterialRampId>(['metal_steel', 'metal_tan', 'metal_olive', 'metal_dark', 'metal_bronze']);
  const trimRamp = rng.pick<MaterialRampId>(['metal_dark', 'metal_rust', 'metal_steel']);
  const accentRamp = rng.pick<MaterialRampId>(['lava_orange', 'flesh_red', 'slime_green', 'tech_blue', 'hazard_yellow']);
  const split = rng.weightedPick([
    { item: 'vertical' as const, weight: 65 },
    { item: 'horizontal' as const, weight: 35 },
  ]);
  const style = rng.pick<'bulkhead' | 'chevron_lock' | 'ribbed_gate'>(['bulkhead', 'chevron_lock', 'ribbed_gate']);

  ops.push({
    op: 'armored_door',
    doorRamp,
    trimRamp,
    accentRamp,
    split,
    style,
    seed: rng.nextSeed(),
  });
  parts.push(`${style.replace('_', ' ')} door`);

  if (rng.chance(0.55)) {
    const code = rng.pick(MILITARY_STENCILS);
    ops.push({
      op: 'stencil_mark',
      cx: 0.5,
      cy: h > w ? rng.pick([0.24, 0.74]) : 0.28,
      text: code,
      ramp: rng.pick(['stone_warm', 'hazard_yellow', 'metal_steel']),
      scale: w >= 96 ? 2 : 1,
      wear: rng.float(0.3, 0.65),
      seed: rng.nextSeed(),
    });
    parts.push(`stencil ${code}`);
  }

  if (rng.chance(0.45)) {
    ops.push({
      op: 'trim_band',
      orientation: 'horizontal',
      pos: 0.94,
      thickness: h > w ? 0.055 : 0.09,
      ramp: 'metal_dark',
      style: 'hazard',
      hazardRamp: 'hazard_yellow',
      rivetCount: 0,
      seed: rng.nextSeed(),
    });
  }

  ops.push({
    op: 'corrosion_stain',
    ramp: 'metal_rust',
    coverage: rng.float(0.2, 0.4),
    scaleX: 4,
    scaleY: Math.max(4, Math.round((4 * h) / w)),
    opacity: rng.float(0.34, 0.58),
    heightOffset: 0.02,
    emissive: false,
    seed: rng.nextSeed(),
  });
  if (rng.chance(0.45)) {
    ops.push({
      op: 'bullet_holes',
      count: rng.int(3, 8),
      maxRadiusPx: 2.2,
      seed: rng.nextSeed(),
    });
    parts.push('bullet scars');
  }
  ops.push({
    op: 'scratches',
    count: rng.int(12, 24),
    lengthPx: rng.float(7, 16),
    intensity: 0.42,
    seed: rng.nextSeed(),
  });
  ops.push({
    op: 'grime_drips',
    ramp: 'metal_dark',
    origin: 'top',
    originY: 0,
    count: rng.int(8, 14),
    maxLength: 0.35,
    opacity: 0.42,
    emissive: false,
    seed: rng.nextSeed(),
  });
  ops.push(helpers.finalPhotoGrain(rng, w, h, 0.14));
  ops.push(helpers.defaultLighting(rng));
  ops.push(helpers.defaultQuantize(rng, palette));

  return { ops, tag: 'DOR', summary: parts.join(' + ') };
}

/**
 * Dense retro electronic server rack & mainframe circuit wall (TEKWALL4 / COMPWERD).
 */
export function composeServerMainframe(
  rng: SeededRng,
  w: number,
  h: number,
  palette: PalettePreset | undefined,
  helpers: ComposerHelpers,
): { ops: TextureOp[]; tag: string; summary: string } {
  const ops: TextureOp[] = [];
  const tall = h > w * 1.25;
  const parts: string[] = ['circuit backplane'];

  const boardRamp = rng.pick<MaterialRampId>(['metal_dark', 'metal_olive', 'tech_blue', 'metal_steel']);
  const traceRamp = rng.pick<MaterialRampId>(['metal_bronze', 'metal_steel', 'metal_tan', 'metal_olive']);
  const ledRamp = rng.pick<MaterialRampId>(['flesh_red', 'slime_green', 'lava_orange', 'tech_blue']);

  ops.push({
    op: 'base_circuit_wall',
    boardRamp,
    traceRamp,
    ledRamp,
    density: rng.float(0.85, 1.35),
    seed: rng.nextSeed(),
  });

  // Side rack rails (seamless vertical column at edge)
  if (rng.chance(0.75)) {
    ops.push({
      op: 'vertical_ribs',
      count: w >= 112 ? 2 : 1,
      widthPx: Math.max(6, Math.round(w * 0.12)),
      ramp: 'metal_dark',
      style: rng.pick(['i_beam', 'bolted_strut']),
      offset: 0,
      seed: rng.nextSeed(),
    });
    parts.push('rack rails');
  }

  let tag = 'CPU';
  const focus = rng.pick(['console', 'lights', 'switch_cables']);
  if (focus === 'console') {
    tag = 'SYS';
    ops.push({
      op: 'computer_console',
      cx: 0.5,
      cy: tall ? 0.36 : 0.48,
      w: rng.float(0.48, 0.62),
      h: tall ? rng.float(0.28, 0.38) : rng.float(0.48, 0.58),
      casingRamp: 'metal_dark',
      screenRamp: rng.pick(['slime_green', 'tech_blue', 'lava_orange']),
      screenMode: rng.pick(['matrix', 'waveform', 'bars', 'grid']),
      ledCount: rng.int(4, 6),
      seed: rng.nextSeed(),
    });
    parts.push('terminal monitor');
  } else if (focus === 'lights') {
    tag = 'SRV';
    ops.push({
      op: 'light_fixture',
      cx: 0.5,
      cy: tall ? 0.24 : 0.28,
      w: 0.46,
      h: tall ? 0.08 : 0.14,
      frameRamp: 'metal_dark',
      glowRamp: ledRamp,
      caged: true,
      intensity: 0.72,
      seed: rng.nextSeed(),
    });
    ops.push({
      op: 'vent_grate',
      cx: 0.5,
      cy: tall ? 0.74 : 0.72,
      w: 0.5,
      h: tall ? 0.18 : 0.26,
      frameRamp: 'metal_dark',
      slatRamp: 'metal_steel',
      style: 'louvers_h',
      slatSpacingPx: 3,
      seed: rng.nextSeed(),
    });
    parts.push('status light + exhaust');
  } else {
    tag = 'BUS';
    ops.push({
      op: 'wall_switch',
      cx: 0.5,
      cy: 0.5,
      w: 0.42,
      h: tall ? 0.24 : 0.42,
      housingRamp: 'metal_steel',
      style: rng.pick(['lever', 'keycard', 'push_button']),
      indicatorRamp: ledRamp,
      active: rng.chance(0.55),
      seed: rng.nextSeed(),
    });
    parts.push('override switch');
  }

  if (rng.chance(0.75)) {
    ops.push({
      op: 'cable_droop',
      yBase: tall ? rng.pick([0.62, 0.84]) : 0.78,
      sag: 0.07,
      count: rng.int(2, 3),
      ramp: rng.pick(['metal_dark', 'metal_rust']),
      thicknessPx: 1.5,
      seed: rng.nextSeed(),
    });
    parts.push('cable loom');
  }

  ops.push({
    op: 'grime_drips',
    ramp: 'metal_dark',
    origin: 'top',
    originY: 0,
    count: rng.int(6, 12),
    maxLength: 0.3,
    opacity: 0.38,
    emissive: false,
    seed: rng.nextSeed(),
  });
  ops.push(helpers.finalPhotoGrain(rng, w, h, 0.12));
  ops.push(helpers.defaultLighting(rng));
  ops.push(helpers.defaultQuantize(rng, palette));

  return { ops, tag, summary: parts.join(' + ') };
}

/**
 * Scorched obsidian basalt cracked by smoldering magma fissures (ROCKRED / SP_HOT).
 */
export function composeVolcanicHell(
  rng: SeededRng,
  w: number,
  h: number,
  palette: PalettePreset | undefined,
  helpers: ComposerHelpers,
): { ops: TextureOp[]; tag: string; summary: string } {
  const ops: TextureOp[] = [];
  const tall = h > w * 1.25;
  const parts: string[] = ['volcanic basalt'];

  ops.push({
    op: 'base_lava_rock',
    rockRamp: rng.pick(['brick_soot', 'metal_dark', 'stone_gray']),
    magmaRamp: rng.weightedPick([
      { item: 'lava_orange' as MaterialRampId, weight: 62 },
      { item: 'flesh_red' as MaterialRampId, weight: 28 },
      { item: 'slime_green' as MaterialRampId, weight: 10 },
    ]),
    cellsX: Math.max(3, Math.round(w / 18)),
    cellsY: Math.max(3, Math.round(h / 18)),
    fissureWidth: rng.float(0.11, 0.19),
    glowIntensity: rng.float(0.65, 1.0),
    seed: rng.nextSeed(),
  });

  let tag = 'LAV';
  const overlay = rng.pick(['chains', 'pillars', 'sigil', 'grate']);
  if (overlay === 'chains') {
    tag = 'CHN';
    ops.push({
      op: 'chain_fence',
      positions: rng.pick([[0.22, 0.78], [0.18, 0.5, 0.82], [0.3, 0.7]]),
      linkHeightPx: rng.int(7, 10),
      ramp: rng.pick(['metal_dark', 'metal_rust']),
      seed: rng.nextSeed(),
    });
    parts.push('iron chains');
  } else if (overlay === 'pillars') {
    tag = 'OBS';
    ops.push({
      op: 'vertical_ribs',
      count: 1,
      widthPx: Math.max(7, Math.round(w * 0.16)),
      ramp: 'metal_dark',
      style: 'bolted_strut',
      offset: 0,
      seed: rng.nextSeed(),
    });
    ops.push({
      op: 'trim_band',
      orientation: 'horizontal',
      pos: 0.5,
      thickness: tall ? 0.07 : 0.11,
      ramp: 'metal_dark',
      style: 'riveted',
      rivetCount: Math.max(4, Math.round(w / 14)),
      seed: rng.nextSeed(),
    });
    parts.push('iron frame');
  } else if (overlay === 'sigil') {
    tag = 'SIG';
    ops.push({
      op: 'emblem_relief',
      cx: 0.5,
      cy: 0.5,
      radius: 0.34,
      style: rng.pick(['occult_star', 'skull_relief']),
      ramp: 'metal_dark',
      carved: true,
      glowRamp: 'lava_orange',
      seed: rng.nextSeed(),
    });
    parts.push('smoldering sigil');
  } else {
    tag = 'FRN';
    ops.push({
      op: 'recessed_window',
      cx: 0.5,
      cy: 0.5,
      w: 0.52,
      h: tall ? 0.36 : 0.5,
      shape: 'arch',
      frameRamp: 'metal_dark',
      barRamp: 'metal_rust',
      framePx: 3,
      barsX: 3,
      barsY: 1,
      interior: 'glow_red',
      sill: false,
      seed: rng.nextSeed(),
    });
    parts.push('furnace grate');
  }

  ops.push(helpers.finalPhotoGrain(rng, w, h, 0.15));
  ops.push(helpers.defaultLighting(rng, { bloomStrength: 0.48 }));
  ops.push(helpers.defaultQuantize(rng, palette));

  return { ops, tag, summary: parts.join(' + ') };
}

/**
 * Irregular medieval cobble / underground catacomb stone wall (SP_ROCK / ASHWALL).
 */
export function composeCatacombCobble(
  rng: SeededRng,
  w: number,
  h: number,
  palette: PalettePreset | undefined,
  helpers: ComposerHelpers,
): { ops: TextureOp[]; tag: string; summary: string } {
  const ops: TextureOp[] = [];
  const tall = h > w * 1.25;
  const parts: string[] = ['fieldstone cobble'];

  const stoneRamp = rng.pick<MaterialRampId>(['stone_gray', 'stone_warm', 'brick_soot', 'marble_green', 'marble_bone']);
  ops.push({
    op: 'base_cobble',
    ramp: stoneRamp,
    mortarRamp: 'metal_dark',
    cellsX: Math.max(4, Math.round(w / rng.pick([12, 16]))),
    cellsY: Math.max(4, Math.round(h / rng.pick([12, 16]))),
    mortarWidth: rng.float(0.06, 0.1),
    colorJitter: rng.float(0.18, 0.32),
    roughness: 0.92,
    seed: rng.nextSeed(),
  });

  let tag = 'CBL';
  const motif = rng.pick(['arch_chains', 'pillars_skull', 'drain_moss', 'demon_switch']);
  if (motif === 'arch_chains') {
    tag = 'CAT';
    ops.push({
      op: 'recessed_window',
      cx: 0.5,
      cy: tall ? 0.42 : 0.5,
      w: 0.5,
      h: tall ? 0.38 : 0.52,
      shape: 'arch',
      frameRamp: 'stone_gray',
      barRamp: 'metal_dark',
      framePx: 3,
      barsX: 2,
      barsY: 1,
      interior: rng.weightedPick([
        { item: 'dark_void' as const, weight: 70 },
        { item: 'glow_amber' as const, weight: 20 },
        { item: 'glow_green' as const, weight: 10 },
      ]),
      sill: true,
      seed: rng.nextSeed(),
    });
    if (rng.chance(0.55)) {
      ops.push({
        op: 'chain_fence',
        positions: [0.14, 0.86],
        linkHeightPx: 8,
        ramp: 'metal_rust',
        seed: rng.nextSeed(),
      });
      parts.push('crypt arch + chains');
    } else {
      parts.push('crypt arch');
    }
  } else if (motif === 'pillars_skull') {
    tag = 'SKL';
    ops.push({
      op: 'vertical_ribs',
      count: 1,
      widthPx: Math.max(8, Math.round(w * 0.16)),
      ramp: 'stone_warm',
      style: 'fluted_stone',
      offset: 0,
      seed: rng.nextSeed(),
    });
    ops.push({
      op: 'emblem_relief',
      cx: 0.5,
      cy: 0.46,
      radius: 0.3,
      style: 'skull_relief',
      ramp: 'marble_bone',
      carved: false,
      seed: rng.nextSeed(),
    });
    parts.push('fluted stone + skull');
  } else if (motif === 'drain_moss') {
    tag = 'DRN';
    ops.push({
      op: 'vent_grate',
      cx: 0.5,
      cy: tall ? 0.62 : 0.5,
      w: 0.54,
      h: tall ? 0.24 : 0.42,
      frameRamp: 'metal_rust',
      slatRamp: 'metal_dark',
      style: 'mesh',
      slatSpacingPx: 3,
      seed: rng.nextSeed(),
    });
    ops.push({
      op: 'chain_fence',
      positions: [0.24, 0.76],
      linkHeightPx: 9,
      ramp: 'metal_dark',
      seed: rng.nextSeed(),
    });
    parts.push('drain grate + chains');
  } else {
    tag = 'SWC';
    ops.push({
      op: 'wall_switch',
      cx: 0.5,
      cy: 0.5,
      w: 0.46,
      h: tall ? 0.26 : 0.46,
      housingRamp: 'metal_bronze',
      style: 'demon_eye',
      indicatorRamp: rng.pick(['flesh_red', 'slime_green']),
      active: true,
      seed: rng.nextSeed(),
    });
    parts.push('eye switch');
  }

  ops.push({
    op: 'corrosion_stain',
    ramp: rng.pick(['marble_green', 'metal_dark']),
    coverage: rng.float(0.24, 0.44),
    scaleX: 4,
    scaleY: Math.max(4, Math.round((4 * h) / w)),
    opacity: 0.5,
    heightOffset: 0.02,
    emissive: false,
    seed: rng.nextSeed(),
  });
  ops.push({
    op: 'grime_drips',
    ramp: rng.pick(['metal_dark', 'flesh_red']),
    origin: 'top',
    originY: 0,
    count: rng.int(8, 16),
    maxLength: 0.42,
    opacity: 0.48,
    emissive: false,
    seed: rng.nextSeed(),
  });
  ops.push(helpers.finalPhotoGrain(rng, w, h, 0.16));
  ops.push(helpers.defaultLighting(rng));
  ops.push(helpers.defaultQuantize(rng, palette));

  return { ops, tag, summary: parts.join(' + ') };
}

/**
 * Interactive-looking Doom wall switch / control station mounted on masonry or steel (SW1*).
 */
export function composeControlSwitch(
  rng: SeededRng,
  w: number,
  h: number,
  palette: PalettePreset | undefined,
  helpers: ComposerHelpers,
): { ops: TextureOp[]; tag: string; summary: string } {
  const ops: TextureOp[] = [];
  const tall = h > w * 1.25;
  const parts: string[] = [];

  const wallKind = rng.pick(['tech', 'brick', 'concrete', 'marble']);
  if (wallKind === 'tech') {
    ops.push({
      op: 'base_tech_panels',
      ramp: rng.pick(['metal_tan', 'metal_steel', 'metal_olive']),
      accentRamp: 'metal_dark',
      cols: 2,
      rows: Math.max(2, Math.round(h / 32)),
      subdivideChance: 0.5,
      bevelPx: 1.5,
      seamPx: 1,
      panelJitter: 0.12,
      cornerBolts: true,
      roughness: 0.65,
      seed: rng.nextSeed(),
    });
    parts.push('tech bulkhead');
  } else if (wallKind === 'brick') {
    ops.push({
      op: 'base_brick',
      ramp: rng.pick(['brick_red', 'brick_soot', 'brick_tan']),
      mortarRamp: 'metal_dark',
      rows: Math.max(4, Math.round(h / 14 / 2) * 2),
      cols: Math.max(2, Math.round(w / 20)),
      stagger: 0.5,
      mortarPx: 1.3,
      bevelPx: 1.3,
      colorJitter: 0.2,
      heightJitter: 0.08,
      chipStrength: 0.7,
      roughness: 0.88,
      seed: rng.nextSeed(),
    });
    parts.push('brick wall');
  } else if (wallKind === 'concrete') {
    ops.push({
      op: 'base_concrete',
      ramp: 'stone_gray',
      panelsX: 2,
      panelsY: Math.max(2, Math.round(h / 42)),
      pitDensity: 1.1,
      roughness: 0.92,
      seed: rng.nextSeed(),
    });
    parts.push('concrete wall');
  } else {
    ops.push({
      op: 'base_ashlar',
      ramp: 'marble_green',
      mortarRamp: 'metal_dark',
      rows: Math.max(3, Math.round(h / 28)),
      cols: 2,
      mortarPx: 1.4,
      veinStrength: 0.75,
      colorJitter: 0.18,
      roughness: 0.76,
      seed: rng.nextSeed(),
    });
    parts.push('green marble');
  }

  // Conduit pipe feeding the switch box
  if (rng.chance(0.65)) {
    ops.push({
      op: 'pipe_run',
      orientation: 'vertical',
      pos: rng.pick([0.16, 0.84]),
      radiusPx: 3.0,
      ramp: rng.pick(['metal_rust', 'metal_steel']),
      ringRamp: 'metal_dark',
      rings: 3,
      shadowPx: 2,
      seed: rng.nextSeed(),
    });
  }

  const swStyle =
    wallKind === 'marble'
      ? rng.pick<'demon_eye' | 'lever'>(['demon_eye', 'lever'])
      : rng.pick<'lever' | 'push_button' | 'keycard' | 'demon_eye'>(['lever', 'push_button', 'keycard', 'demon_eye']);
  const indRamp = rng.pick<MaterialRampId>(['flesh_red', 'slime_green', 'lava_orange', 'tech_blue', 'hazard_yellow']);

  ops.push({
    op: 'wall_switch',
    cx: 0.5,
    cy: tall ? 0.48 : 0.5,
    w: rng.float(0.46, 0.58),
    h: tall ? rng.float(0.24, 0.34) : rng.float(0.46, 0.58),
    housingRamp: rng.pick(['metal_dark', 'metal_steel', 'metal_bronze']),
    style: swStyle,
    indicatorRamp: indRamp,
    active: rng.chance(0.65),
    seed: rng.nextSeed(),
  });
  parts.push(`${swStyle.replace('_', ' ')} switch`);

  if (wallKind !== 'marble' && rng.chance(0.65)) {
    const code = rng.pick(MILITARY_STENCILS);
    ops.push({
      op: 'stencil_mark',
      cx: 0.5,
      cy: tall ? 0.2 : 0.16,
      text: code,
      ramp: rng.pick(['stone_warm', 'hazard_yellow']),
      scale: 1,
      wear: 0.45,
      seed: rng.nextSeed(),
    });
    parts.push(`code ${code}`);
  }

  if (rng.chance(0.45)) {
    ops.push({
      op: 'bullet_holes',
      count: rng.int(2, 6),
      maxRadiusPx: 2.0,
      seed: rng.nextSeed(),
    });
  }

  ops.push({
    op: 'grime_drips',
    ramp: 'metal_dark',
    origin: 'band',
    originY: tall ? 0.64 : 0.74,
    count: rng.int(6, 12),
    maxLength: 0.28,
    opacity: 0.42,
    emissive: false,
    seed: rng.nextSeed(),
  });
  ops.push(helpers.finalPhotoGrain(rng, w, h, 0.15));
  ops.push(helpers.defaultLighting(rng));
  ops.push(helpers.defaultQuantize(rng, palette));

  return { ops, tag: 'SW1', summary: parts.join(' + ') };
}

/**
 * Heavy architectural support pillars / structural pilasters / riveted trusses (SUPPORT2 / SUPPORT3).
 */
export function composeFortifiedPillar(
  rng: SeededRng,
  w: number,
  h: number,
  palette: PalettePreset | undefined,
  helpers: ComposerHelpers,
): { ops: TextureOp[]; tag: string; summary: string } {
  const ops: TextureOp[] = [];
  const tall = h > w * 1.25;
  const parts: string[] = [];

  const mode = rng.pick(['stone_temple', 'steel_truss', 'bunker_support']);
  if (mode === 'stone_temple') {
    ops.push({
      op: 'base_ashlar',
      ramp: rng.pick(['stone_gray', 'stone_warm', 'marble_green']),
      mortarRamp: 'metal_dark',
      rows: Math.max(4, Math.round(h / 24)),
      cols: 2,
      mortarPx: 1.4,
      veinStrength: 0.55,
      colorJitter: 0.2,
      roughness: 0.86,
      seed: rng.nextSeed(),
    });
    ops.push({
      op: 'vertical_ribs',
      count: w >= 112 ? 2 : 1,
      widthPx: Math.max(9, Math.round(w * 0.2)),
      ramp: rng.pick(['stone_warm', 'stone_gray', 'marble_bone']),
      style: 'fluted_stone',
      offset: 0,
      seed: rng.nextSeed(),
    });
    parts.push('fluted stone columns');
  } else if (mode === 'steel_truss') {
    ops.push({
      op: 'base_corrugated',
      ramp: rng.pick(['metal_dark', 'metal_steel', 'metal_olive']),
      orientation: 'horizontal',
      ribs: rng.pick([10, 14]),
      depth: 0.28,
      roughness: 0.66,
      seed: rng.nextSeed(),
    });
    ops.push({
      op: 'vertical_ribs',
      count: w >= 112 ? 2 : 1,
      widthPx: Math.max(8, Math.round(w * 0.18)),
      ramp: rng.pick(['metal_steel', 'metal_rust', 'metal_dark']),
      style: 'i_beam',
      offset: 0,
      seed: rng.nextSeed(),
    });
    parts.push('steel I-beam support');
  } else {
    ops.push({
      op: 'base_concrete',
      ramp: rng.pick(['stone_gray', 'stone_warm']),
      panelsX: 2,
      panelsY: Math.max(2, Math.round(h / 42)),
      pitDensity: 1.1,
      roughness: 0.92,
      seed: rng.nextSeed(),
    });
    ops.push({
      op: 'vertical_ribs',
      count: w >= 112 ? 2 : 1,
      widthPx: Math.max(8, Math.round(w * 0.18)),
      ramp: rng.pick(['metal_dark', 'metal_rust']),
      style: 'bolted_strut',
      offset: 0,
      seed: rng.nextSeed(),
    });
    parts.push('bolted bunker struts');
  }

  // Top & bottom architectural cap beams
  ops.push({
    op: 'trim_band',
    orientation: 'horizontal',
    pos: 0.05,
    thickness: tall ? 0.08 : 0.12,
    ramp: mode === 'stone_temple' ? 'stone_gray' : 'metal_dark',
    style: mode === 'stone_temple' ? 'ridged' : 'riveted',
    rivetCount: mode === 'stone_temple' ? 0 : Math.max(4, Math.round(w / 14)),
    seed: rng.nextSeed(),
  });
  ops.push({
    op: 'trim_band',
    orientation: 'horizontal',
    pos: 0.95,
    thickness: tall ? 0.08 : 0.12,
    ramp: mode === 'stone_temple' ? 'stone_gray' : 'metal_dark',
    style: mode === 'stone_temple' ? 'ridged' : 'riveted',
    rivetCount: mode === 'stone_temple' ? 0 : Math.max(4, Math.round(w / 14)),
    seed: rng.nextSeed(),
  });

  // Center bay detail between pillars
  if (mode !== 'stone_temple' && rng.chance(0.55)) {
    const code = rng.pick(MILITARY_STENCILS);
    ops.push({
      op: 'stencil_mark',
      cx: 0.5,
      cy: tall ? 0.34 : 0.5,
      text: code,
      ramp: rng.pick(['hazard_yellow', 'stone_warm']),
      scale: w >= 96 ? 2 : 1,
      wear: 0.45,
      seed: rng.nextSeed(),
    });
    parts.push(`bay ${code}`);
  } else if (rng.chance(0.5)) {
    ops.push({
      op: 'vent_grate',
      cx: 0.5,
      cy: 0.5,
      w: 0.44,
      h: tall ? 0.24 : 0.4,
      frameRamp: 'metal_dark',
      slatRamp: 'metal_steel',
      style: rng.pick(['louvers_h', 'slots']),
      slatSpacingPx: 3,
      seed: rng.nextSeed(),
    });
    parts.push('bay louver');
  }

  if (rng.chance(0.55)) {
    ops.push({
      op: 'bullet_holes',
      count: rng.int(4, 10),
      maxRadiusPx: 2.3,
      seed: rng.nextSeed(),
    });
    parts.push('battle damage');
  }

  ops.push({
    op: 'cracks',
    density: rng.float(0.6, 1.15),
    depth: 0.22,
    scaleX: 3,
    scaleY: Math.max(3, Math.round((3 * h) / w)),
    seed: rng.nextSeed(),
  });
  ops.push({
    op: 'grime_drips',
    ramp: rng.pick(['metal_dark', 'metal_rust']),
    origin: 'top',
    originY: 0,
    count: rng.int(8, 16),
    maxLength: 0.45,
    opacity: 0.45,
    emissive: false,
    seed: rng.nextSeed(),
  });
  ops.push(helpers.finalPhotoGrain(rng, w, h, 0.15));
  ops.push(helpers.defaultLighting(rng));
  ops.push(helpers.defaultQuantize(rng, palette));

  return { ops, tag: 'SUP', summary: parts.join(' + ') };
}
