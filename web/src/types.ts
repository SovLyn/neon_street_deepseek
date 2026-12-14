import type * as THREE from 'three';

/* ------------------------------------------------------------------ */
/* State: themes, weather, presets                                     */
/* ------------------------------------------------------------------ */

export type ThemeId = 'noir' | 'miami' | 'acid' | 'arctic';
export type WeatherMode = 'clear' | 'mist' | 'rain' | 'snow';
export type PresetId = 'rain-noir' | 'dusk-soda' | 'acid-dawn' | 'polar-snow';
export type InteractiveKind = 'sign' | 'lamp' | 'water';

export interface PaletteUi {
  bg: string;
  ink: string;
  muted: string;
  accent: string;
  accent2: string;
  accent3: string;
  panel: string;
  hairline: string;
}

export interface PaletteScene {
  /** Neon color roles 0..4 for signs, trims and accents. */
  neon: [string, string, string, string, string];
  windows: string;
  skyTop: string;
  skyHorizon: string;
  skyGround: string;
  fog: string;
  hemiSky: string;
  hemiGround: string;
  sun: string;
  moon: string;
  road: string;
  sidewalk: string;
  facade: [string, string, string];
  water: string;
  silhouette: string;
  carColors: [string, string, string, string];
}

export interface PaletteBloom {
  strength: number;
  radius: number;
  threshold: number;
}

export interface Palette {
  id: ThemeId;
  name: string;
  nameEn: string;
  blurb: string;
  ui: PaletteUi;
  scene: PaletteScene;
  bloom: PaletteBloom;
}

export interface Preset {
  id: PresetId;
  index: number;
  name: string;
  nameEn: string;
  blurb: string;
  time: number;
  weather: WeatherMode;
  theme: ThemeId;
}

export interface UrlState {
  seed: number;
  time: number;
  weather: WeatherMode;
  theme: ThemeId;
}

export interface FxSettings {
  chromatic: boolean;
  grain: boolean;
}

export type HoverLabel = string | null;

/* ------------------------------------------------------------------ */
/* Procedural block plan (serialized by Rust `block_json`)             */
/* ------------------------------------------------------------------ */

export type RoofPropKind = 'tank' | 'ac' | 'antenna' | 'vent';
export type SignKind = 'horizontal' | 'vertical' | 'rooftop';
export type PropKind = 'vending' | 'bench' | 'hydrant' | 'utility' | 'planter';

export interface RoofPropPlan {
  kind: RoofPropKind;
  /** Offset from building center X, metres. */
  x: number;
  /** Offset from building center Z, metres. */
  z: number;
  scale: number;
}

export interface BuildingPlan {
  id: number;
  /** Center X of the building footprint. */
  x: number;
  width: number;
  depth: number;
  height: number;
  floors: number;
  /** 0 tower, 1 shop, 2 narrow, 3 apartment. */
  style: number;
  facadeRole: number;
  trimRole: number;
  windowCols: number;
  windowRows: number;
  seed: number;
  roofProps: RoofPropPlan[];
}

export interface SignPlan {
  id: number;
  buildingId: number;
  kind: SignKind;
  /** 0 = neon tube on dark backing, 1 = lightbox (bright panel / dark glyphs). */
  style: number;
  text: string;
  subtext: string;
  /** Palette neon role 0..4. */
  role: number;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  rotationY: number;
}

export interface LampPlan {
  id: number;
  x: number;
  z: number;
  /** +1 north sidewalk (arm toward +Z / road), -1 south promenade (arm toward -Z / road). */
  side: 1 | -1;
}

export interface PropPlan {
  id: number;
  kind: PropKind;
  x: number;
  z: number;
  rotation: number;
  role: number;
}

export interface BoatPlan {
  id: number;
  x: number;
  z: number;
  rotation: number;
  kind: number;
}

export interface BlockPlan {
  seed: number;
  buildings: BuildingPlan[];
  signs: SignPlan[];
  lamps: LampPlan[];
  props: PropPlan[];
  boats: BoatPlan[];
}

/* ------------------------------------------------------------------ */
/* Dynamic simulation frame (serialized by Rust `frame_json`)          */
/* ------------------------------------------------------------------ */

export interface CarFrame {
  id: number;
  lane: number;
  x: number;
  dir: 1 | -1;
  speed: number;
  /** 0 sedan, 1 hatch, 2 van, 3 taxi. */
  kind: number;
  role: number;
  braking: number;
}

export interface PedFrame {
  id: number;
  x: number;
  z: number;
  /** atan2(dx, dz): three.js rotation.y to face travel direction. */
  yaw: number;
  speed: number;
  /** 0 walking, 1 waiting, 2 crossing. */
  state: number;
  kind: number;
  /** 0 clear vinyl, 1 dark, 2 accent. */
  umbrella: number;
}

export type SimEventKind = 'ufo' | 'cat' | 'surge';

export interface SimEvent {
  kind: SimEventKind;
  progress: number;
  variant: number;
}

export interface FrameState {
  hour: number;
  night: number;
  neon: number;
  windowLit: number;
  trafficDensity: number;
  wetness: number;
  weather: Record<WeatherMode, number>;
  /** 0 green, 1 yellow, 2 red. */
  signal: number;
  signalRemain: number;
  event: SimEvent | null;
  timeAuto: boolean;
  cars: CarFrame[];
  peds: PedFrame[];
}

/* ------------------------------------------------------------------ */
/* WASM wrapper                                                        */
/* ------------------------------------------------------------------ */

export interface NeonSim {
  block(): BlockPlan;
  frame(): FrameState;
  rainPositions(): Float32Array;
  snowPositions(): Float32Array;
  waves(): Float32Array;
  step(dt: number): void;
  setSeed(seed: number): void;
  setTime(hour: number): void;
  setAuto(on: boolean): void;
  setWeather(mode: WeatherMode): void;
  setPalette(id: number): void;
  setPaused(on: boolean): void;
  addRipple(x: number, z: number, strength?: number): void;
  forceEvent(kind: number): boolean;
  waveAt(x: number, z: number): number;
  dispose(): void;
}

/* ------------------------------------------------------------------ */
/* UI contract                                                         */
/* ------------------------------------------------------------------ */

export interface UiState {
  time: number;
  weather: WeatherMode;
  theme: ThemeId;
  seed: number;
  auto: boolean;
  preset: PresetId | null;
  photoMode: boolean;
  fx: FxSettings;
  ready: boolean;
}

export interface UiCallbacks {
  onTimeInput(hour: number): void;
  onAutoToggle(on: boolean): void;
  onWeatherChange(mode: WeatherMode): void;
  onThemeChange(id: ThemeId): void;
  onPreset(id: PresetId): void;
  onShuffle(): void;
  onShare(): void;
  onPhotoEnter(): void;
  onPhotoExit(): void;
  onExport(): void;
  onFxChange(fx: FxSettings): void;
}

export interface UiHandle {
  sync(state: UiState): void;
  setLoading(label: string, progress: number): void;
  setReady(): void;
  toast(message: string): void;
  setHover(label: HoverLabel, x?: number, y?: number): void;
  setPhotoMode(on: boolean): void;
}

/* ------------------------------------------------------------------ */
/* Scene module handles                                                */
/* ------------------------------------------------------------------ */

export interface ArchitectureHandle {
  group: THREE.Group;
  /** Visible hit meshes tagged userData = { kind: 'lamp', lampId }. */
  lampTargets: THREE.Object3D[];
  update(dt: number, time: number, frame: FrameState): void;
  setPalette(palette: Palette): void;
  setLampOn(id: number, on: boolean): void;
  lampIsOn(id: number): boolean;
  dispose(): void;
}

export interface SignsHandle {
  group: THREE.Group;
  /** Hit meshes tagged userData = { kind: 'sign', signId }. */
  targets: THREE.Object3D[];
  update(dt: number, time: number, frame: FrameState): void;
  setPalette(palette: Palette): void;
  glitch(signId: number): void;
  setHover(signId: number | null): void;
  dispose(): void;
}

export interface SurfacesHandle {
  group: THREE.Group;
  /** Raycast target tagged userData = { kind: 'water' }. */
  waterMesh: THREE.Mesh;
  update(dt: number, time: number, frame: FrameState, waveData: Float32Array): void;
  renderReflection(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void;
  spawnRipple(x: number, z: number): void;
  setPalette(palette: Palette): void;
  dispose(): void;
}

export interface TrafficHandle {
  group: THREE.Group;
  update(dt: number, time: number, frame: FrameState): void;
  setPalette(palette: Palette): void;
  dispose(): void;
}

export interface AmbientHandle {
  group: THREE.Group;
  update(
    dt: number,
    time: number,
    frame: FrameState,
    rainPositions: Float32Array,
    snowPositions: Float32Array,
  ): void;
  setPalette(palette: Palette): void;
  dispose(): void;
}

export interface PostHandle {
  render(dt: number): void;
  setSize(cssWidth: number, cssHeight: number): void;
  setPalette(palette: Palette): void;
  setFx(fx: FxSettings): void;
  dispose(): void;
}

/* ------------------------------------------------------------------ */
/* QA debug hook exposed on window.__neon                              */
/* ------------------------------------------------------------------ */

export interface NeonDebugApi {
  ready: boolean;
  getState(): UiState;
  getFrame(): FrameState;
  getBlock(): BlockPlan;
  /** Screen-space client coordinates of a real interactive object for pointer tests. */
  projectTarget(kind: InteractiveKind): { x: number; y: number; id: number | null } | null;
  stats: {
    signGlitches: number;
    lampToggles: number;
    ripples: number;
    photoExports: number;
  };
  forceEvent(kind: number): boolean;
}
