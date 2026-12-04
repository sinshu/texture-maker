export { ALL_ARCHETYPES, composeBatch, composeProgram } from './composer.ts';
export type { ComposeOptions } from './composer.ts';
export { executeOp, renderProgram } from './interpreter.ts';
export type { RenderResult } from './interpreter.ts';
export type { TextureArchetype, TextureOp, TextureProgram } from './ops.ts';
export { getPalette, MATERIAL_RAMPS, sampleRamp } from './palette.ts';
export type { MaterialRampId, PalettePreset, RGB } from './palette.ts';
export { hashSeed, SeededRng } from './rng.ts';
export { Surface } from './surface.ts';
