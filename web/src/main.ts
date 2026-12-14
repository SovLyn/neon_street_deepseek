import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { initSim } from './core/wasm';
import {
  THEME_INDEX,
  WORLD,
  formatHour,
  hourPhase,
} from './constants';
import { PALETTES, applyPaletteToDocument } from './state/themes';
import { PRESETS, PRESET_BY_ID, findMatchingPreset } from './state/presets';
import { encodeUrlState, parseUrlState } from './state/url';
import { mountUi } from './ui/App';
import { createArchitecture } from './scene/Architecture';
import { createSigns } from './scene/Signs';
import { createSurfaces } from './scene/Surfaces';
import { createTraffic } from './scene/Traffic';
import { createAmbient } from './scene/Ambient';
import { createPost } from './scene/Post';
import type {
  AmbientHandle,
  ArchitectureHandle,
  FxSettings,
  InteractiveKind,
  NeonDebugApi,
  NeonSim,
  Palette,
  PostHandle,
  PresetId,
  SignsHandle,
  SurfacesHandle,
  ThemeId,
  TrafficHandle,
  UiState,
  WeatherMode,
} from './types';

declare global {
  interface Window {
    __neon?: NeonDebugApi;
  }
}

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

const initialUrl = parseUrlState(window.location.search);
const state: UiState = {
  ...initialUrl,
  auto: false,
  preset: findMatchingPreset(initialUrl.time, initialUrl.weather, initialUrl.theme),
  photoMode: false,
  fx: { chromatic: true, grain: true },
  ready: false,
};

let currentPalette: Palette = PALETTES[state.theme];

let sim: NeonSim;
let renderer: THREE.WebGLRenderer;
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
let controls: OrbitControls;
let post: PostHandle;
let architecture: ArchitectureHandle;
let signs: SignsHandle;
let surfaces: SurfacesHandle;
let traffic: TrafficHandle;
let ambient: AmbientHandle;
let ui: ReturnType<typeof mountUi>;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const stats = { signGlitches: 0, lampToggles: 0, ripples: 0, photoExports: 0 };

let lampState: boolean[] = [];
let hover: { kind: InteractiveKind; id: number | null; label: string } | null = null;
let hoveringRaf = 0;
let pendingPointer: { x: number; y: number } | null = null;
let lastFrame: import('./types').FrameState | null = null;
let lastUiMinute = -1;
let lastUrlSync = 0;
let visualTime = 0;
let prevNow = performance.now();
let disposed = false;
let cachedRain: Float32Array = new Float32Array(0);
let cachedSnow: Float32Array = new Float32Array(0);
let cachedWaves: Float32Array = new Float32Array(0);

const homeTarget = new THREE.Vector3(...WORLD.camera.target);
let homePosition = new THREE.Vector3(...WORLD.camera.position);
let fitOffset = new THREE.Vector3();

const intro = {
  active: false,
  elapsed: 0,
  duration: 2.15,
  fromPos: new THREE.Vector3(),
  toPos: new THREE.Vector3(),
};

const reduceMotion =
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function syncUi(force = false): void {
  if (!ui) return;
  const minute = Math.floor(state.time * 60);
  if (force || minute !== lastUiMinute) {
    lastUiMinute = minute;
    ui.sync({ ...state, fx: { ...state.fx } });
  }
}

function updateUrl(): void {
  const query = encodeUrlState({
    seed: state.seed,
    time: state.time,
    weather: state.weather,
    theme: state.theme,
  });
  try {
    window.history.replaceState(null, '', `${window.location.pathname}${query}`);
  } catch {
    /* history may be unavailable in sandboxed contexts */
  }
  lastUrlSync = performance.now();
}

function computeHomePosition(): THREE.Vector3 {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  const fit = Math.max(1, 1.6 / aspect);
  fitOffset = homePosition.clone().sub(homeTarget).multiplyScalar(fit);
  return homeTarget.clone().add(fitOffset);
}

function applyThemeVisuals(theme: ThemeId): void {
  state.theme = theme;
  currentPalette = PALETTES[theme];
  sim?.setPalette(THEME_INDEX[theme]);
  applyPaletteToDocument(currentPalette);
  if (scene) scene.background = new THREE.Color(currentPalette.ui.bg);
  architecture?.setPalette(currentPalette);
  signs?.setPalette(currentPalette);
  surfaces?.setPalette(currentPalette);
  traffic?.setPalette(currentPalette);
  ambient?.setPalette(currentPalette);
  post?.setPalette(currentPalette);
}

function clearHover(): void {
  if (!hover) return;
  hover = null;
  signs?.setHover(null);
  ui?.setHover(null);
  if (renderer) renderer.domElement.style.cursor = state.photoMode ? 'default' : 'grab';
}

function lampLabel(lampId: number): string {
  return lampState[lampId] === false ? '点按 · 点亮路灯' : '点按 · 关闭路灯';
}

/* ------------------------------------------------------------------ */
/* World lifecycle                                                     */
/* ------------------------------------------------------------------ */

function createWorld(): void {
  const plan = sim.block();
  architecture = createArchitecture(scene, plan, currentPalette);
  signs = createSigns(scene, plan, currentPalette);
  surfaces = createSurfaces(renderer, scene, camera, currentPalette);
  traffic = createTraffic(scene, currentPalette);
  ambient = createAmbient(scene, currentPalette);
  lampState = plan.lamps.map(() => true);
}

function disposeWorld(): void {
  const handles: Array<{ group: THREE.Group; dispose(): void }> = [
    architecture,
    signs,
    surfaces,
    traffic,
    ambient,
  ];
  for (const handle of handles) {
    if (!handle) continue;
    scene?.remove(handle.group);
    try {
      handle.dispose();
    } catch (err) {
      console.warn('[neon] dispose failed', err);
    }
  }
  architecture = undefined as unknown as ArchitectureHandle;
  signs = undefined as unknown as SignsHandle;
  surfaces = undefined as unknown as SurfacesHandle;
  traffic = undefined as unknown as TrafficHandle;
  ambient = undefined as unknown as AmbientHandle;
  hover = null;
  ui?.setHover(null);
  if (renderer) renderer.domElement.style.cursor = 'grab';
}

/* ------------------------------------------------------------------ */
/* Interaction                                                         */
/* ------------------------------------------------------------------ */

function findInteractive(
  obj: THREE.Object3D | null,
): { kind: InteractiveKind; signId?: number; lampId?: number } | null {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    const ud = cur.userData as Record<string, unknown> | undefined;
    if (ud && (ud.kind === 'sign' || ud.kind === 'lamp' || ud.kind === 'water')) {
      return ud as { kind: InteractiveKind; signId?: number; lampId?: number };
    }
    cur = cur.parent;
  }
  return null;
}

function setPointerFromClient(clientX: number, clientY: number): void {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
  pointer.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
}

interface PickResult {
  kind: InteractiveKind;
  id: number | null;
  point: THREE.Vector3;
}

function pickAt(clientX: number, clientY: number): PickResult | null {
  if (!renderer || !camera || !signs || !architecture || !surfaces) return null;
  setPointerFromClient(clientX, clientY);
  raycaster.setFromCamera(pointer, camera);

  const targets: THREE.Object3D[] = [...signs.targets, ...architecture.lampTargets];
  const hits = raycaster.intersectObjects(targets, true);
  for (const hit of hits) {
    const ud = findInteractive(hit.object);
    if (!ud) continue;
    if (ud.kind === 'sign') {
      return { kind: 'sign', id: ud.signId ?? null, point: hit.point.clone() };
    }
    if (ud.kind === 'lamp') {
      return { kind: 'lamp', id: ud.lampId ?? null, point: hit.point.clone() };
    }
  }

  const waterHits = raycaster.intersectObject(surfaces.waterMesh, false);
  if (waterHits.length > 0) {
    const p = waterHits[0].point;
    if (p.z > WORLD.canal.zStart && p.z < 30 && Math.abs(p.x) < 30) {
      return { kind: 'water', id: null, point: p.clone() };
    }
  }
  return null;
}

function updateHover(clientX: number, clientY: number): void {
  if (!state.ready || state.photoMode || !signs || !architecture || !surfaces) {
    clearHover();
    return;
  }
  const hit = pickAt(clientX, clientY);
  if (!hit) {
    clearHover();
    renderer.domElement.style.cursor = 'grab';
    return;
  }
  const label =
    hit.kind === 'sign'
      ? '点按 · 霓虹闪烁'
      : hit.kind === 'lamp'
        ? lampLabel(hit.id ?? 0)
        : '点按 · 水面涟漪';
  const changed =
    !hover || hover.kind !== hit.kind || hover.id !== hit.id || hover.label !== label;
  hover = { kind: hit.kind, id: hit.id, label };
  if (changed) {
    signs.setHover(hit.kind === 'sign' ? hit.id : null);
  }
  renderer.domElement.style.cursor = 'pointer';
  ui.setHover(label, clientX, clientY);
}

function activateHit(hit: PickResult): void {
  if (hit.kind === 'sign') {
    if (hit.id === null) return;
    signs.glitch(hit.id);
    stats.signGlitches += 1;
  } else if (hit.kind === 'lamp') {
    if (hit.id === null) return;
    const id = hit.id;
    const next = !lampState[id];
    lampState[id] = next;
    architecture.setLampOn(id, next);
    stats.lampToggles += 1;
    if (hover && hover.kind === 'lamp' && hover.id === id) {
      hover.label = lampLabel(id);
      ui.setHover(hover.label, pendingPointer?.x, pendingPointer?.y);
    }
  } else if (hit.kind === 'water') {
    const { xMin, xMax, zMin, zMax } = WORLD.waves;
    if (hit.point.x >= xMin && hit.point.x <= xMax && hit.point.z >= zMin && hit.point.z <= zMax) {
      sim.addRipple(hit.point.x, hit.point.z, 1.0);
    }
    surfaces.spawnRipple(hit.point.x, hit.point.z);
    stats.ripples += 1;
  }
}

function setupInteractions(canvas: HTMLCanvasElement): void {
  let down: { x: number; y: number; t: number; id: number; moved: boolean } | null = null;

  canvas.addEventListener('pointermove', (ev: PointerEvent) => {
    pendingPointer = { x: ev.clientX, y: ev.clientY };
    if (hoveringRaf) return;
    hoveringRaf = requestAnimationFrame(() => {
      hoveringRaf = 0;
      if (pendingPointer) updateHover(pendingPointer.x, pendingPointer.y);
    });
  });

  canvas.addEventListener('pointerleave', () => {
    pendingPointer = null;
    clearHover();
    if (renderer && !state.photoMode) renderer.domElement.style.cursor = 'grab';
  });

  canvas.addEventListener('pointerdown', (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    down = { x: ev.clientX, y: ev.clientY, t: performance.now(), id: ev.pointerId, moved: false };
    canvas.style.cursor = 'grabbing';
  });

  window.addEventListener('pointermove', (ev: PointerEvent) => {
    if (!down || ev.pointerId !== down.id) return;
    if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 6) down.moved = true;
  });

  const finishClick = (ev: PointerEvent): void => {
    const start = down;
    down = null;
    if (renderer && !state.photoMode) {
      canvas.style.cursor = hover ? 'pointer' : 'grab';
    }
    if (!start || ev.pointerId !== start.id) return;
    if (state.photoMode || !state.ready) return;
    const dist = Math.hypot(ev.clientX - start.x, ev.clientY - start.y);
    const elapsed = performance.now() - start.t;
    if (start.moved || dist > 6 || elapsed > 500) return;
    const hit = pickAt(ev.clientX, ev.clientY);
    if (hit) {
      activateHit(hit);
      pendingPointer = { x: ev.clientX, y: ev.clientY };
      updateHover(ev.clientX, ev.clientY);
    }
  };

  window.addEventListener('pointerup', finishClick);
  window.addEventListener('pointercancel', () => {
    down = null;
  });
  canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
}

/* ------------------------------------------------------------------ */
/* UI callbacks                                                        */
/* ------------------------------------------------------------------ */

function applyTime(hour: number): void {
  state.time = hour;
  state.auto = false;
  sim.setAuto(false);
  sim.setTime(hour);
  state.preset = findMatchingPreset(state.time, state.weather, state.theme);
  syncUi(true);
  updateUrl();
}

function applyWeather(mode: WeatherMode): void {
  state.weather = mode;
  sim.setWeather(mode);
  state.preset = findMatchingPreset(state.time, state.weather, state.theme);
  syncUi(true);
  updateUrl();
}

function applyTheme(theme: ThemeId): void {
  applyThemeVisuals(theme);
  state.preset = findMatchingPreset(state.time, state.weather, state.theme);
  syncUi(true);
  updateUrl();
}

function applyPreset(id: PresetId): void {
  const preset = PRESET_BY_ID[id];
  if (!preset) return;
  state.auto = false;
  sim.setAuto(false);
  state.time = preset.time;
  sim.setTime(preset.time);
  state.weather = preset.weather;
  sim.setWeather(preset.weather);
  if (state.theme !== preset.theme) applyThemeVisuals(preset.theme);
  state.preset = id;
  syncUi(true);
  updateUrl();
}

function shuffleStreet(): void {
  let next = state.seed;
  let guard = 0;
  while (next === state.seed && guard < 12) {
    next = 1000 + Math.floor(Math.random() * 9000);
    guard += 1;
  }
  state.seed = next;
  sim.setSeed(next);
  disposeWorld();
  createWorld();
  if (state.theme !== currentPalette.id) applyThemeVisuals(state.theme);
  state.preset = findMatchingPreset(state.time, state.weather, state.theme);
  syncUi(true);
  updateUrl();
  ui.toast(`已换到第 #${next} 街`);
}

async function shareLink(): Promise<void> {
  updateUrl();
  const url = window.location.href;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(url);
      ui.toast('链接已复制');
      return;
    }
  } catch {
    /* fall through to legacy copy */
  }
  let ok = false;
  try {
    const ta = document.createElement('textarea');
    ta.value = url;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    ok = document.execCommand('copy');
    ta.remove();
  } catch {
    ok = false;
  }
  ui.toast(ok ? '链接已复制' : '复制失败，请手动复制地址栏链接');
}

function setPhotoMode(on: boolean): void {
  if (state.photoMode === on) return;
  state.photoMode = on;
  sim.setPaused(on);
  controls.enabled = !on && !intro.active;
  ui.setPhotoMode(on);
  syncUi(true);
  if (on) {
    clearHover();
    renderer.domElement.style.cursor = 'default';
  } else {
    renderer.domElement.style.cursor = 'grab';
  }
}

function exportPng(): void {
  if (!renderer || !post) return;
  post.render(0);
  const stamp = formatHour(state.time).replace(':', '');
  const filename = `neon-street-${state.seed}-${stamp}.png`;
  renderer.domElement.toBlob((blob) => {
    if (!blob) {
      ui.toast('导出失败，请重试');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    stats.photoExports += 1;
    ui.toast(`已保存 PNG · ${filename}`);
  }, 'image/png');
}

function createCallbacks() {
  return {
    onTimeInput(hour: number) {
      applyTime(hour);
    },
    onAutoToggle(on: boolean) {
      state.auto = on;
      sim.setAuto(on);
      syncUi(true);
      updateUrl();
    },
    onWeatherChange(mode: WeatherMode) {
      applyWeather(mode);
    },
    onThemeChange(id: ThemeId) {
      applyTheme(id);
    },
    onPreset(id: PresetId) {
      applyPreset(id);
    },
    onShuffle() {
      shuffleStreet();
    },
    onShare() {
      void shareLink();
    },
    onPhotoEnter() {
      setPhotoMode(true);
    },
    onPhotoExit() {
      setPhotoMode(false);
    },
    onExport() {
      exportPng();
    },
    onFxChange(fx: FxSettings) {
      state.fx = { ...fx };
      post?.setFx(state.fx);
      syncUi(true);
    },
  };
}

/* ------------------------------------------------------------------ */
/* Keyboard & resize                                                   */
/* ------------------------------------------------------------------ */

function setupKeyboard(): void {
  window.addEventListener('keydown', (ev: KeyboardEvent) => {
    if (ev.repeat || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const target = ev.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    const key = ev.key.toLowerCase();
    if (key === 'p') {
      ev.preventDefault();
      setPhotoMode(!state.photoMode);
    } else if (key === 's') {
      if (state.photoMode) {
        ev.preventDefault();
        exportPng();
      }
    } else if (key === 'escape') {
      if (state.photoMode) {
        ev.preventDefault();
        setPhotoMode(false);
      }
    } else if (key === 'r') {
      if (!state.photoMode) {
        ev.preventDefault();
        shuffleStreet();
      }
    } else if (key >= '1' && key <= '4') {
      if (!state.photoMode) {
        ev.preventDefault();
        const preset = PRESETS[Number(key) - 1];
        if (preset) applyPreset(preset.id);
      }
    }
  });
}

function handleResize(): void {
  if (!renderer || !camera) return;
  const w = window.innerWidth;
  const h = Math.max(1, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  post?.setSize(w, h);
}

/* ------------------------------------------------------------------ */
/* Debug API for QA                                                    */
/* ------------------------------------------------------------------ */

function projectWorld(v: THREE.Vector3): { x: number; y: number } {
  const p = v.clone().project(camera);
  const rect = renderer.domElement.getBoundingClientRect();
  return {
    x: rect.left + (p.x * 0.5 + 0.5) * rect.width,
    y: rect.top + (-p.y * 0.5 + 0.5) * rect.height,
  };
}

function projectTarget(
  kind: InteractiveKind,
): { x: number; y: number; id: number | null } | null {
  if (!state.ready || !signs || !architecture || !surfaces) return null;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const safe = (x: number, y: number): boolean =>
    x > 36 && x < W - 190 && y > 84 && y < H - 248;

  const candidates: Array<{ pos: THREE.Vector3; id: number | null }> = [];
  if (kind === 'sign') {
    for (const t of signs.targets) {
      const ud = findInteractive(t);
      if (!ud || ud.kind !== 'sign') continue;
      const box = new THREE.Box3().setFromObject(t);
      if (box.isEmpty()) continue;
      candidates.push({ pos: box.getCenter(new THREE.Vector3()), id: ud.signId ?? null });
    }
  } else if (kind === 'lamp') {
    for (const t of architecture.lampTargets) {
      const ud = findInteractive(t);
      if (!ud || ud.kind !== 'lamp') continue;
      const box = new THREE.Box3().setFromObject(t);
      if (box.isEmpty()) continue;
      candidates.push({ pos: box.getCenter(new THREE.Vector3()), id: ud.lampId ?? null });
      const top = new THREE.Vector3(box.getCenter(new THREE.Vector3()).x, box.max.y - 0.08, box.min.z);
      candidates.push({ pos: top, id: ud.lampId ?? null });
    }
  } else {
    const points: Array<[number, number]> = [
      [0, 8.6],
      [-4, 9.0],
      [5, 9.0],
      [0, 10.4],
      [-8, 8.5],
      [8, 8.5],
      [0, 13],
    ];
    for (const [x, z] of points) {
      candidates.push({ pos: new THREE.Vector3(x, WORLD.canal.waterY, z), id: null });
    }
  }

  for (const c of candidates) {
    const screen = projectWorld(c.pos);
    if (!Number.isFinite(screen.x) || !Number.isFinite(screen.y)) continue;
    if (!safe(screen.x, screen.y)) continue;
    const hit = pickAt(screen.x, screen.y);
    if (hit && hit.kind === kind) {
      return {
        x: screen.x,
        y: screen.y,
        id: hit.id ?? c.id,
      };
    }
  }
  return null;
}

function exposeDebug(): void {
  const debugApi: NeonDebugApi = {
    get ready() {
      return state.ready && !intro.active;
    },
    getState: () => ({ ...state, fx: { ...state.fx } }),
    getFrame: () => sim.frame(),
    getBlock: () => sim.block(),
    projectTarget,
    stats,
    forceEvent: (kind: number) => sim.forceEvent(kind),
  };
  window.__neon = debugApi;
}

/* ------------------------------------------------------------------ */
/* Render loop                                                         */
/* ------------------------------------------------------------------ */

function tickIntro(dt: number): void {
  if (!intro.active) return;
  intro.elapsed += dt;
  const t = Math.min(1, intro.elapsed / intro.duration);
  const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  camera.position.lerpVectors(intro.fromPos, intro.toPos, eased);
  controls.target.copy(homeTarget);
  controls.update();
  if (t >= 1) {
    intro.active = false;
    controls.enabled = true;
    camera.position.copy(intro.toPos);
    controls.target.copy(homeTarget);
    controls.update();
    syncUi(true);
  }
}

function loop(now: number): void {
  if (disposed) return;
  requestAnimationFrame(loop);
  const rawDt = Math.min(0.25, Math.max(0, (now - prevNow) / 1000));
  const dt = Math.min(0.05, rawDt);
  prevNow = now;
  if (!sim || !post || !renderer || !scene || !camera) return;

  if (!state.photoMode) {
    // Wall-clock time drives visual shaders so slow devices do not turn into slow motion.
    visualTime += rawDt;
    sim.step(dt);
  }

  const frame = sim.frame();
  lastFrame = frame;

  // Simulation is authoritative for clock time; reflect it in UI + URL state.
  const previousHour = state.time;
  state.time = frame.hour;
  if (frame.timeAuto !== state.auto) {
    state.auto = frame.timeAuto;
    syncUi(true);
  }
  const preset = findMatchingPreset(state.time, state.weather, state.theme);
  if (preset !== state.preset) {
    state.preset = preset;
    syncUi(true);
  }
  const minute = Math.floor(state.time * 60);
  if (minute !== lastUiMinute) {
    lastUiMinute = minute;
    ui.sync({ ...state, fx: { ...state.fx } });
  }
  if (state.auto && Math.abs(state.time - previousHour) > 0.0005 && now - lastUrlSync > 900) {
    updateUrl();
  }

  const weather = frame.weather;
  if (!state.photoMode && (cachedRain.length === 0 || weather.rain > 0.008)) {
    cachedRain = sim.rainPositions();
  }
  if (!state.photoMode && (cachedSnow.length === 0 || weather.snow > 0.008)) {
    cachedSnow = sim.snowPositions();
  }
  if (cachedWaves.length === 0 || !state.photoMode) cachedWaves = sim.waves();
  const rainPos = cachedRain;
  const snowPos = cachedSnow;
  const waves = cachedWaves;

  const updateDt = state.photoMode ? 0 : dt;
  architecture.update(updateDt, visualTime, frame);
  signs.update(updateDt, visualTime, frame);
  traffic.update(updateDt, visualTime, frame);
  ambient.update(updateDt, visualTime, frame, rainPos, snowPos);
  surfaces.update(updateDt, visualTime, frame, waves);

  if (!state.photoMode) tickIntro(rawDt);
  if (!intro.active && !state.photoMode) controls.update();

  surfaces.renderReflection(renderer, scene, camera);
  post.render(state.photoMode ? 0 : dt);
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

async function boot(): Promise<void> {
  applyPaletteToDocument(currentPalette);

  const canvas = document.getElementById('scene') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui');
  if (!canvas || !uiRoot) throw new Error('Missing #scene canvas or #ui root');

  ui = mountUi(uiRoot, createCallbacks());
  ui.sync({ ...state, fx: { ...state.fx } });
  ui.setLoading('正在生成街区', 0.06);

  sim = await initSim(state.seed);
  sim.setAuto(false);
  sim.setTime(state.time);
  sim.setWeather(state.weather);
  sim.setPalette(THEME_INDEX[state.theme]);
  // Settle weather weights, initial traffic and particles before the first frame.
  for (let i = 0; i < 72; i += 1) sim.step(1 / 30);
  sim.setTime(state.time);
  sim.setAuto(state.auto);

  ui.setLoading('正在点亮霓虹', 0.42);

  try {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => window.setTimeout(resolve, 1400)),
    ]);
  } catch {
    /* fall back to system fonts */
  }

  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    stencil: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, Math.max(1, window.innerHeight), false);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(currentPalette.ui.bg);

  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera = new THREE.PerspectiveCamera(
    WORLD.camera.fov,
    aspect,
    WORLD.camera.near,
    WORLD.camera.far,
  );
  homePosition = new THREE.Vector3(...WORLD.camera.position);
  homeTarget.set(...WORLD.camera.target);
  const fittedHome = computeHomePosition();
  camera.position.copy(fittedHome);

  controls = new OrbitControls(camera, canvas);
  controls.target.copy(homeTarget);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.65;
  controls.minDistance = WORLD.camera.minDistance;
  controls.maxDistance = WORLD.camera.maxDistance;
  controls.minPolarAngle = WORLD.camera.minPolarAngle;
  controls.maxPolarAngle = WORLD.camera.maxPolarAngle;
  controls.minAzimuthAngle = WORLD.camera.minAzimuthAngle;
  controls.maxAzimuthAngle = WORLD.camera.maxAzimuthAngle;
  controls.enabled = false;
  controls.update();

  createWorld();
  ui.setLoading('正在落雨', 0.72);

  post = createPost(renderer, scene, camera, currentPalette);
  post.setSize(window.innerWidth, Math.max(1, window.innerHeight));
  post.setFx(state.fx);

  setupInteractions(canvas);
  setupKeyboard();
  window.addEventListener('resize', handleResize);

  // Prime one full frame before revealing the scene.
  const firstFrame = sim.frame();
  lastFrame = firstFrame;
  cachedRain = sim.rainPositions();
  cachedSnow = sim.snowPositions();
  cachedWaves = sim.waves();
  architecture.update(0, 0, firstFrame);
  signs.update(0, 0, firstFrame);
  traffic.update(0, 0, firstFrame);
  ambient.update(0, 0, firstFrame, cachedRain, cachedSnow);
  surfaces.update(0, 0, firstFrame, cachedWaves);
  surfaces.renderReflection(renderer, scene, camera);
  post.render(0);

  exposeDebug();
  ui.setLoading('霓虹已就位', 1);

  if (!reduceMotion) {
    const fromOffset = fitOffset.clone().multiplyScalar(1.17);
    intro.fromPos.copy(homeTarget).add(fromOffset).add(new THREE.Vector3(0, 1.4, 0));
    intro.toPos.copy(fittedHome);
    intro.elapsed = 0;
    intro.active = true;
    camera.position.copy(intro.fromPos);
    controls.target.copy(homeTarget);
    controls.update();
  } else {
    controls.enabled = true;
  }

  prevNow = performance.now();
  requestAnimationFrame(loop);

  // Reveal after the first presented frame.
  requestAnimationFrame(() => {
    state.ready = true;
    syncUi(true);
    ui.setReady();
    updateUrl();
    renderer.domElement.style.cursor = 'grab';
  });
}

boot().catch((err) => {
  console.error('[neon] boot failed', err);
  const root = document.getElementById('ui');
  if (root) {
    root.innerHTML = `<div style="position:fixed;inset:0;display:grid;place-items:center;background:#060911;color:#F5F1E8;font-family:system-ui,sans-serif;text-align:center;padding:24px;z-index:9999"><div><div style="font-size:22px;letter-spacing:.08em;margin-bottom:10px">霓虹街区</div><div style="opacity:.7;font-size:13px">场景初始化失败，请刷新页面或检查 WebGL 支持。</div></div></div>`;
  }
});
