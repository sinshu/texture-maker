import type { MaterialRampId, PalettePreset } from './palette.ts';

/**
 * Serializable, deterministic procedural instruction set (IR) for texture synthesis.
 * A TextureProgram alone completely defines a texture with zero external assets.
 */

export interface OpBaseBrick {
  op: 'base_brick';
  ramp: MaterialRampId;
  mortarRamp: MaterialRampId;
  rows: number;
  cols: number;
  stagger: number;
  mortarPx: number;
  bevelPx: number;
  colorJitter: number;
  heightJitter: number;
  chipStrength: number;
  roughness: number;
  seed: number;
}

export interface OpBaseAshlar {
  op: 'base_ashlar';
  ramp: MaterialRampId;
  mortarRamp: MaterialRampId;
  rows: number;
  cols: number;
  mortarPx: number;
  veinStrength: number;
  colorJitter: number;
  roughness: number;
  seed: number;
}

export interface OpBaseTechPanels {
  op: 'base_tech_panels';
  ramp: MaterialRampId;
  accentRamp: MaterialRampId;
  cols: number;
  rows: number;
  subdivideChance: number;
  bevelPx: number;
  seamPx: number;
  panelJitter: number;
  cornerBolts: boolean;
  roughness: number;
  seed: number;
}

export interface OpBaseCorrugated {
  op: 'base_corrugated';
  ramp: MaterialRampId;
  orientation: 'vertical' | 'horizontal';
  ribs: number;
  depth: number;
  roughness: number;
  seed: number;
}

export interface OpBaseWoodPlanks {
  op: 'base_wood_planks';
  ramp: MaterialRampId;
  orientation: 'vertical' | 'horizontal';
  planks: number;
  grainStrength: number;
  knots: number;
  seed: number;
}

export interface OpBaseConcrete {
  op: 'base_concrete';
  ramp: MaterialRampId;
  panelsX: number;
  panelsY: number;
  pitDensity: number;
  roughness: number;
  seed: number;
}

export interface OpBaseHexPlate {
  op: 'base_hex_plate';
  ramp: MaterialRampId;
  style: 'hex' | 'diamond_plate' | 'oct_grid';
  cellsX: number;
  cellsY: number;
  roughness: number;
  seed: number;
}

export interface OpBaseFlesh {
  op: 'base_flesh';
  ramp: MaterialRampId;
  veinRamp: MaterialRampId;
  cellsX: number;
  cellsY: number;
  veinStrength: number;
  seed: number;
}

export interface OpBaseLavaRock {
  op: 'base_lava_rock';
  rockRamp: MaterialRampId;
  magmaRamp: MaterialRampId;
  cellsX: number;
  cellsY: number;
  fissureWidth: number;
  glowIntensity: number;
  seed: number;
}

export interface OpBaseCobble {
  op: 'base_cobble';
  ramp: MaterialRampId;
  mortarRamp: MaterialRampId;
  cellsX: number;
  cellsY: number;
  mortarWidth: number;
  colorJitter: number;
  roughness: number;
  seed: number;
}

export interface OpBaseCircuitWall {
  op: 'base_circuit_wall';
  boardRamp: MaterialRampId;
  traceRamp: MaterialRampId;
  ledRamp: MaterialRampId;
  density: number;
  seed: number;
}

export interface OpTrimBand {
  op: 'trim_band';
  orientation: 'horizontal' | 'vertical';
  /** Normalized center position in [0, 1). */
  pos: number;
  /** Normalized thickness in (0, 0.5). */
  thickness: number;
  ramp: MaterialRampId;
  style: 'bevel' | 'ridged' | 'riveted' | 'hazard';
  hazardRamp?: MaterialRampId;
  rivetCount: number;
  seed: number;
}

export interface OpRecessedWindow {
  op: 'recessed_window';
  cx: number;
  cy: number;
  w: number;
  h: number;
  shape: 'rect' | 'arch' | 'oct';
  frameRamp: MaterialRampId;
  barRamp: MaterialRampId;
  framePx: number;
  barsX: number;
  barsY: number;
  interior: 'dark_void' | 'glow_amber' | 'glow_green' | 'glow_blue' | 'glow_red' | 'stained';
  sill: boolean;
  seed: number;
}

export interface OpVentGrate {
  op: 'vent_grate';
  cx: number;
  cy: number;
  w: number;
  h: number;
  frameRamp: MaterialRampId;
  slatRamp: MaterialRampId;
  style: 'louvers_h' | 'louvers_v' | 'mesh' | 'slots';
  slatSpacingPx: number;
  seed: number;
}

export interface OpPipeRun {
  op: 'pipe_run';
  orientation: 'horizontal' | 'vertical';
  pos: number;
  radiusPx: number;
  ramp: MaterialRampId;
  ringRamp: MaterialRampId;
  rings: number;
  shadowPx: number;
  seed: number;
}

export interface OpComputerConsole {
  op: 'computer_console';
  cx: number;
  cy: number;
  w: number;
  h: number;
  casingRamp: MaterialRampId;
  screenRamp: MaterialRampId;
  screenMode: 'waveform' | 'radar' | 'bars' | 'matrix' | 'grid';
  ledCount: number;
  seed: number;
}

export interface OpLightFixture {
  op: 'light_fixture';
  cx: number;
  cy: number;
  w: number;
  h: number;
  frameRamp: MaterialRampId;
  glowRamp: MaterialRampId;
  caged: boolean;
  intensity: number;
  seed: number;
}

export interface OpCrossBrace {
  op: 'cross_brace';
  cx: number;
  cy: number;
  w: number;
  h: number;
  ramp: MaterialRampId;
  thicknessPx: number;
  rivets: boolean;
  seed: number;
}

export interface OpEmblemRelief {
  op: 'emblem_relief';
  cx: number;
  cy: number;
  radius: number;
  style: 'occult_star' | 'gothic_cross' | 'tech_chevron' | 'hazard_diamond' | 'skull_relief';
  ramp: MaterialRampId;
  carved: boolean;
  glowRamp?: MaterialRampId;
  seed: number;
}

export interface OpCableDroop {
  op: 'cable_droop';
  yBase: number;
  sag: number;
  count: number;
  ramp: MaterialRampId;
  thicknessPx: number;
  seed: number;
}

export interface OpRivetLine {
  op: 'rivet_line';
  orientation: 'horizontal' | 'vertical';
  pos: number;
  count: number;
  ramp: MaterialRampId;
  radiusPx: number;
  seed: number;
}

export interface OpArmoredDoor {
  op: 'armored_door';
  doorRamp: MaterialRampId;
  trimRamp: MaterialRampId;
  accentRamp: MaterialRampId;
  split: 'vertical' | 'horizontal';
  style: 'bulkhead' | 'chevron_lock' | 'ribbed_gate';
  seed: number;
}

export interface OpWallSwitch {
  op: 'wall_switch';
  cx: number;
  cy: number;
  w: number;
  h: number;
  housingRamp: MaterialRampId;
  style: 'lever' | 'push_button' | 'keycard' | 'demon_eye';
  indicatorRamp: MaterialRampId;
  active: boolean;
  seed: number;
}

export interface OpVerticalRibs {
  op: 'vertical_ribs';
  count: number;
  widthPx: number;
  ramp: MaterialRampId;
  style: 'fluted_stone' | 'i_beam' | 'bolted_strut';
  offset: number;
  seed: number;
}

export interface OpChainFence {
  op: 'chain_fence';
  positions: number[];
  linkHeightPx: number;
  ramp: MaterialRampId;
  seed: number;
}

export interface OpStencilMark {
  op: 'stencil_mark';
  cx: number;
  cy: number;
  text: string;
  ramp: MaterialRampId;
  scale: number;
  wear: number;
  seed: number;
}

export interface OpBulletHoles {
  op: 'bullet_holes';
  count: number;
  maxRadiusPx: number;
  seed: number;
}

export interface OpSurfaceGrain {
  op: 'surface_grain';
  colorStrength: number;
  heightStrength: number;
  scaleX: number;
  scaleY: number;
  octaves: number;
  seed: number;
}

export interface OpCracks {
  op: 'cracks';
  density: number;
  depth: number;
  scaleX: number;
  scaleY: number;
  seed: number;
}

export interface OpGrimeDrips {
  op: 'grime_drips';
  ramp: MaterialRampId;
  origin: 'top' | 'band' | 'random';
  originY: number;
  count: number;
  maxLength: number;
  opacity: number;
  emissive: boolean;
  seed: number;
}

export interface OpCorrosionStain {
  op: 'corrosion_stain';
  ramp: MaterialRampId;
  coverage: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
  heightOffset: number;
  emissive: boolean;
  seed: number;
}

export interface OpScratches {
  op: 'scratches';
  count: number;
  lengthPx: number;
  intensity: number;
  seed: number;
}

export interface OpBakeLighting {
  op: 'bake_lighting';
  lightAngleDeg: number;
  lightElevation: number;
  bumpStrength: number;
  aoStrength: number;
  ambient: number;
  contrast: number;
  bloomStrength: number;
}

export interface OpQuantizePalette {
  op: 'quantize_palette';
  preset: PalettePreset;
  ditherStrength: number;
}

export type TextureOp =
  | OpBaseBrick
  | OpBaseAshlar
  | OpBaseTechPanels
  | OpBaseCorrugated
  | OpBaseWoodPlanks
  | OpBaseConcrete
  | OpBaseHexPlate
  | OpBaseFlesh
  | OpBaseLavaRock
  | OpBaseCobble
  | OpBaseCircuitWall
  | OpTrimBand
  | OpRecessedWindow
  | OpVentGrate
  | OpPipeRun
  | OpComputerConsole
  | OpLightFixture
  | OpCrossBrace
  | OpEmblemRelief
  | OpCableDroop
  | OpRivetLine
  | OpArmoredDoor
  | OpWallSwitch
  | OpVerticalRibs
  | OpChainFence
  | OpStencilMark
  | OpBulletHoles
  | OpSurfaceGrain
  | OpCracks
  | OpGrimeDrips
  | OpCorrosionStain
  | OpScratches
  | OpBakeLighting
  | OpQuantizePalette;

export type TextureArchetype =
  | 'brick_fortress'
  | 'tech_base'
  | 'gothic_marble'
  | 'industrial_pipe'
  | 'hell_flesh'
  | 'bunker_concrete'
  | 'rust_catwalk'
  | 'wood_crypt'
  | 'nukage_sewer'
  | 'blast_door'
  | 'server_mainframe'
  | 'volcanic_hell'
  | 'catacomb_cobble'
  | 'control_switch'
  | 'fortified_pillar';

export interface TextureProgram {
  version: 1;
  seed: number;
  width: number;
  height: number;
  /** Classic 8-char WAD-style identifier (e.g. "BRKWND07"). */
  name: string;
  archetype: TextureArchetype;
  /** Short human-readable description of the composed layers. */
  summary: string;
  ops: TextureOp[];
}
