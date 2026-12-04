import './style.css';
import {
  composeBatch,
  renderProgram,
  type PalettePreset,
  type RenderResult,
  type TextureArchetype,
  type TextureOp,
  type TextureProgram,
} from '../engine/index.ts';

type SizeMode = '64x128' | '64x64' | '128x128' | 'mixed' | 'custom';
type InspectorView = 'tiled' | 'single' | 'height';
type CodeView = 'ops' | 'json';

interface GeneratedItem {
  program: TextureProgram;
  result: RenderResult;
}

const state = {
  sizeMode: '64x128' as SizeMode,
  customWidth: 64,
  customHeight: 128,
  tileRepeat: 1 as 1 | 2 | 3,
  archetype: 'all' as TextureArchetype | 'all',
  palette: 'auto' as PalettePreset | 'auto',
  batchCount: 15,
  items: [] as GeneratedItem[],
  selectedIndex: -1,
  inspectorView: 'tiled' as InspectorView,
  codeView: 'ops' as CodeView,
};

// DOM References
const galleryEl = document.getElementById('gallery') as HTMLElement;
const statusTextEl = document.getElementById('status-text') as HTMLElement;
const sizeSegEl = document.getElementById('size-segmented') as HTMLElement;
const tileSegEl = document.getElementById('tile-segmented') as HTMLElement;
const customSizeEl = document.getElementById('custom-size-inputs') as HTMLElement;
const inputWidthEl = document.getElementById('input-width') as HTMLInputElement;
const inputHeightEl = document.getElementById('input-height') as HTMLInputElement;
const selectArchetypeEl = document.getElementById('select-archetype') as HTMLSelectElement;
const selectPaletteEl = document.getElementById('select-palette') as HTMLSelectElement;
const selectCountEl = document.getElementById('select-count') as HTMLSelectElement;
const btnGenerateEl = document.getElementById('btn-generate') as HTMLButtonElement;

// Modal DOM References
const backdropEl = document.getElementById('inspector-backdrop') as HTMLElement;
const inspectorTitleEl = document.getElementById('inspector-title') as HTMLElement;
const inspectorMetaEl = document.getElementById('inspector-meta') as HTMLElement;
const inspectorSummaryEl = document.getElementById('inspector-summary') as HTMLElement;
const inspectorCanvasEl = document.getElementById('inspector-canvas') as HTMLCanvasElement;
const inspectorViewTabsEl = document.getElementById('inspector-view-tabs') as HTMLElement;
const codeViewTabsEl = document.getElementById('code-view-tabs') as HTMLElement;
const opsListViewEl = document.getElementById('ops-list-view') as HTMLElement;
const jsonEditorViewEl = document.getElementById('json-editor-view') as HTMLElement;
const jsonTextareaEl = document.getElementById('json-textarea') as HTMLTextAreaElement;
const jsonErrorEl = document.getElementById('json-error') as HTMLElement;
const btnRunJsonEl = document.getElementById('btn-run-json') as HTMLButtonElement;
const btnDownloadPngEl = document.getElementById('btn-download-png') as HTMLButtonElement;
const btnCopyJsonEl = document.getElementById('btn-copy-json') as HTMLButtonElement;
const btnCloseModalEl = document.getElementById('btn-close-modal') as HTMLButtonElement;

/**
 * Draws an RGBA buffer onto a canvas, optionally tiled repeat x repeat times
 * and scaled cleanly with integer pixel scaling.
 */
function paintBufferToCanvas(
  canvas: HTMLCanvasElement,
  rgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  repeat: number,
  displayScale: number,
): void {
  const tileCanvas = document.createElement('canvas');
  tileCanvas.width = srcW;
  tileCanvas.height = srcH;
  const tileCtx = tileCanvas.getContext('2d')!;
  const imgData = new ImageData(new Uint8ClampedArray(rgba), srcW, srcH);
  tileCtx.putImageData(imgData, 0, 0);

  canvas.width = srcW * repeat;
  canvas.height = srcH * repeat;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  for (let ty = 0; ty < repeat; ty++) {
    for (let tx = 0; tx < repeat; tx++) {
      ctx.drawImage(tileCanvas, tx * srcW, ty * srcH);
    }
  }

  canvas.style.width = `${Math.round(canvas.width * displayScale)}px`;
  canvas.style.height = `${Math.round(canvas.height * displayScale)}px`;
}

function chooseCardDisplayScale(w: number, h: number, repeat: number): number {
  const totalW = w * repeat;
  const totalH = h * repeat;
  const maxBox = repeat === 1 ? 220 : 256;
  const raw = Math.min(maxBox / totalW, maxBox / totalH);
  if (raw >= 2) return Math.min(3, Math.floor(raw));
  return raw;
}

function renderGallery(): void {
  galleryEl.innerHTML = '';
  galleryEl.classList.toggle('tile-wide', state.tileRepeat > 1);

  const frag = document.createDocumentFragment();
  state.items.forEach((item, index) => {
    const { program, result } = item;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'tex-card';
    card.dataset.index = String(index);

    const stage = document.createElement('div');
    stage.className = 'tex-stage';

    const canvas = document.createElement('canvas');
    const scale = chooseCardDisplayScale(result.width, result.height, state.tileRepeat);
    paintBufferToCanvas(canvas, result.rgba, result.width, result.height, state.tileRepeat, scale);
    stage.appendChild(canvas);

    const meta = document.createElement('div');
    meta.className = 'tex-meta';

    const topRow = document.createElement('div');
    topRow.className = 'tex-row-top';

    const nameEl = document.createElement('span');
    nameEl.className = 'tex-name';
    nameEl.textContent = program.name;

    const dimEl = document.createElement('span');
    dimEl.className = 'tex-dim';
    dimEl.textContent = `${program.width}×${program.height}`;

    topRow.append(nameEl, dimEl);

    const summaryEl = document.createElement('div');
    summaryEl.className = 'tex-summary';
    summaryEl.textContent = program.summary;
    summaryEl.title = program.summary;

    const footEl = document.createElement('div');
    footEl.className = 'tex-foot';
    const archEl = document.createElement('span');
    archEl.textContent = program.archetype.replace('_', ' ');
    const opsEl = document.createElement('span');
    opsEl.textContent = `${program.ops.length} ops · #${program.seed.toString(16).slice(0, 6)}`;
    footEl.append(archEl, opsEl);

    meta.append(topRow, summaryEl, footEl);
    card.append(stage, meta);

    card.addEventListener('click', () => openInspector(index));
    frag.appendChild(card);
  });

  galleryEl.appendChild(frag);
}

function generateNewBatch(): void {
  const t0 = performance.now();
  const programs = composeBatch(state.batchCount, {
    sizeMode: state.sizeMode,
    customWidth: state.customWidth,
    customHeight: state.customHeight,
    archetype: state.archetype,
    palette: state.palette,
  });

  state.items = programs.map((program) => ({
    program,
    result: renderProgram(program),
  }));

  const elapsed = Math.round(performance.now() - t0);
  const totalOps = state.items.reduce((acc, it) => acc + it.program.ops.length, 0);
  statusTextEl.textContent = `Synthesized ${state.items.length} seamless textures (${totalOps} total ops) in ${elapsed} ms`;
  renderGallery();
}

// ---------------------------------------------------------------------------
// Inspector Modal
// ---------------------------------------------------------------------------

function formatOpParams(op: TextureOp): string {
  const entries = Object.entries(op)
    .filter(([k]) => k !== 'op')
    .map(([k, v]) => {
      if (typeof v === 'number') {
        return `${k}=${Number.isInteger(v) ? v : v.toFixed(2)}`;
      }
      return `${k}=${String(v)}`;
    });
  return entries.join('  ·  ');
}

function renderInspectorPreview(): void {
  const item = state.items[state.selectedIndex];
  if (!item) return;

  const { program, result } = item;
  inspectorTitleEl.textContent = program.name;
  inspectorMetaEl.textContent = `${program.width}×${program.height} · ${program.archetype} · ${program.ops.length} ops · ${result.renderMs.toFixed(1)} ms`;
  inspectorSummaryEl.textContent = `Layers: ${program.summary}  |  Seed: ${program.seed}`;

  if (state.inspectorView === 'tiled') {
    const maxW = 460;
    const maxH = 384;
    const scale = Math.min(maxW / (result.width * 3), maxH / (result.height * 3));
    const snapped = scale >= 2 ? Math.floor(scale) : scale;
    paintBufferToCanvas(inspectorCanvasEl, result.rgba, result.width, result.height, 3, snapped);
  } else if (state.inspectorView === 'single') {
    const scale = Math.max(1, Math.min(4, Math.floor(Math.min(380 / result.width, 380 / result.height))));
    paintBufferToCanvas(inspectorCanvasEl, result.rgba, result.width, result.height, 1, scale);
  } else {
    const scale = Math.max(1, Math.min(4, Math.floor(Math.min(380 / result.width, 380 / result.height))));
    paintBufferToCanvas(inspectorCanvasEl, result.heightRgba, result.width, result.height, 1, scale);
  }
}

function renderInspectorCode(): void {
  const item = state.items[state.selectedIndex];
  if (!item) return;

  // Populate structured instruction list
  opsListViewEl.innerHTML = '';
  const frag = document.createDocumentFragment();
  item.program.ops.forEach((op, i) => {
    const row = document.createElement('div');
    row.className = 'op-item';

    const head = document.createElement('div');
    head.className = 'op-item-head';
    const name = document.createElement('span');
    name.className = 'op-name';
    name.textContent = op.op;
    const step = document.createElement('span');
    step.className = 'op-step';
    step.textContent = `#${String(i + 1).padStart(2, '0')}`;
    head.append(name, step);

    const params = document.createElement('div');
    params.className = 'op-params';
    params.textContent = formatOpParams(op);

    row.append(head, params);
    frag.appendChild(row);
  });
  opsListViewEl.appendChild(frag);

  jsonTextareaEl.value = JSON.stringify(item.program, null, 2);
  jsonErrorEl.classList.add('hidden');

  const isJson = state.codeView === 'json';
  opsListViewEl.classList.toggle('hidden', isJson);
  jsonEditorViewEl.classList.toggle('hidden', !isJson);
  btnRunJsonEl.classList.toggle('hidden', !isJson);
}

function openInspector(index: number): void {
  state.selectedIndex = index;
  renderInspectorPreview();
  renderInspectorCode();
  backdropEl.classList.remove('hidden');
}

function closeInspector(): void {
  backdropEl.classList.add('hidden');
  state.selectedIndex = -1;
}

function updateSelectedProgram(newProgram: TextureProgram): void {
  if (state.selectedIndex < 0) return;
  const newResult = renderProgram(newProgram);
  state.items[state.selectedIndex] = { program: newProgram, result: newResult };
  renderInspectorPreview();
  renderInspectorCode();
  renderGallery();
}

// ---------------------------------------------------------------------------
// Event Wiring
// ---------------------------------------------------------------------------

sizeSegEl.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.seg-btn');
  if (!btn || !btn.dataset.size) return;
  state.sizeMode = btn.dataset.size as SizeMode;
  sizeSegEl.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
  customSizeEl.classList.toggle('hidden', state.sizeMode !== 'custom');
  generateNewBatch();
});

const applyCustomSize = (): void => {
  const w = Math.max(16, Math.min(512, Number(inputWidthEl.value) || 64));
  const h = Math.max(16, Math.min(512, Number(inputHeightEl.value) || 128));
  state.customWidth = w;
  state.customHeight = h;
  if (state.sizeMode === 'custom') generateNewBatch();
};
inputWidthEl.addEventListener('change', applyCustomSize);
inputHeightEl.addEventListener('change', applyCustomSize);

tileSegEl.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.seg-btn');
  if (!btn || !btn.dataset.tile) return;
  state.tileRepeat = Number(btn.dataset.tile) as 1 | 2 | 3;
  tileSegEl.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
  renderGallery();
});

selectArchetypeEl.addEventListener('change', () => {
  state.archetype = selectArchetypeEl.value as TextureArchetype | 'all';
  generateNewBatch();
});

selectPaletteEl.addEventListener('change', () => {
  state.palette = selectPaletteEl.value as PalettePreset | 'auto';
  generateNewBatch();
});

selectCountEl.addEventListener('change', () => {
  state.batchCount = Number(selectCountEl.value) || 12;
  generateNewBatch();
});

btnGenerateEl.addEventListener('click', generateNewBatch);

// Inspector controls
inspectorViewTabsEl.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.seg-btn');
  if (!btn || !btn.dataset.view) return;
  state.inspectorView = btn.dataset.view as InspectorView;
  inspectorViewTabsEl.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
  renderInspectorPreview();
});

codeViewTabsEl.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.seg-btn');
  if (!btn || !btn.dataset.code) return;
  state.codeView = btn.dataset.code as CodeView;
  codeViewTabsEl.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
  renderInspectorCode();
});

document.querySelectorAll<HTMLButtonElement>('[data-resynth]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const item = state.items[state.selectedIndex];
    if (!item || !btn.dataset.resynth) return;
    const [wStr, hStr] = btn.dataset.resynth.split('x');
    const resized: TextureProgram = {
      ...item.program,
      width: Number(wStr),
      height: Number(hStr),
    };
    updateSelectedProgram(resized);
  });
});

btnRunJsonEl.addEventListener('click', () => {
  try {
    const parsed = JSON.parse(jsonTextareaEl.value) as TextureProgram;
    if (!parsed || !Array.isArray(parsed.ops) || !parsed.width || !parsed.height) {
      throw new Error('Invalid TextureProgram JSON: requires width, height, and ops array.');
    }
    jsonErrorEl.classList.add('hidden');
    updateSelectedProgram(parsed);
  } catch (err) {
    jsonErrorEl.textContent = err instanceof Error ? err.message : String(err);
    jsonErrorEl.classList.remove('hidden');
  }
});

btnCopyJsonEl.addEventListener('click', async () => {
  const item = state.items[state.selectedIndex];
  if (!item) return;
  const text = JSON.stringify(item.program, null, 2);
  try {
    await navigator.clipboard.writeText(text);
    const orig = btnCopyJsonEl.textContent;
    btnCopyJsonEl.textContent = 'Copied!';
    setTimeout(() => {
      btnCopyJsonEl.textContent = orig;
    }, 1200);
  } catch {
    state.codeView = 'json';
    renderInspectorCode();
    jsonTextareaEl.select();
  }
});

btnDownloadPngEl.addEventListener('click', () => {
  const item = state.items[state.selectedIndex];
  if (!item) return;
  const c = document.createElement('canvas');
  paintBufferToCanvas(c, item.result.rgba, item.result.width, item.result.height, 1, 1);
  const link = document.createElement('a');
  link.download = `${item.program.name}_${item.program.width}x${item.program.height}.png`;
  link.href = c.toDataURL('image/png');
  link.click();
});

btnCloseModalEl.addEventListener('click', closeInspector);
backdropEl.addEventListener('click', (e) => {
  if (e.target === backdropEl) closeInspector();
});

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement | null)?.tagName;
  const editing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  if (e.key === 'Escape' && !backdropEl.classList.contains('hidden')) {
    closeInspector();
    return;
  }
  if (e.code === 'Space' && !editing && backdropEl.classList.contains('hidden')) {
    e.preventDefault();
    generateNewBatch();
  }
});

// Initial generation on load
generateNewBatch();
