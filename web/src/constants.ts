import type { FrameState, ThemeId, WeatherMode } from './types';

/** Shared world geometry constants. Must stay in sync with Rust and docs/SPEC.md. */
export const WORLD = {
  road: { xMin: -40, xMax: 40, zMin: -4.6, zMax: 4.6 },
  sidewalkNorth: { zMin: -7.0, zMax: -4.6, topY: 0.14 },
  promenadeSouth: { zMin: 4.6, zMax: 7.2, topY: 0.14 },
  buildings: { xMin: -30, xMax: 30, frontZ: -7.0, minDepth: 8, maxDepth: 11.5 },
  crosswalk: { xMin: 2.2, xMax: 5.0 },
  stopLine: { positiveX: 1.35, negativeX: 5.85 },
  signal: { positiveX: 6.95, negativeX: 0.35, z: -5.15 },
  canal: { zStart: 7.2, waterY: -0.62, quayBottomY: -1.9, xMin: -60, xMax: 60, zEnd: 80 },
  waves: { xMin: -24, xMax: 24, zMin: 7.4, zMax: 27.4, cols: 96, rows: 40 },
  lanes: [
    { z: 1.15, dir: 1, speed: 7.4 },
    { z: 3.45, dir: 1, speed: 5.6 },
    { z: -1.15, dir: -1, speed: 7.4 },
    { z: -3.45, dir: -1, speed: 5.6 },
  ] as const,
  car: { spawnAbsX: 41.5, halfLength: 2.1, maxCount: 32 },
  gates: { x: 34 },
  camera: {
    fov: 52,
    near: 0.1,
    far: 260,
    position: [14.5, 10.8, 39.5] as [number, number, number],
    target: [1.6, 1.7, -5.6] as [number, number, number],
    minDistance: 30,
    maxDistance: 70,
    minPolarAngle: 0.85,
    maxPolarAngle: 1.50,
    minAzimuthAngle: 0.08,
    maxAzimuthAngle: 0.95,
  },
  floor: { ground: 3.8, upper: 2.9, parapet: 0.45 },
  pedestrians: { count: 16, northZ: -5.55, southZ: 6.1, xMin: -27, xMax: 27, crossXMin: 2.6, crossXMax: 4.6 },
  rain: { count: 1400, bounds: { xMin: -34, xMax: 34, yMin: 0, yMax: 26, zMin: -14, zMax: 24 } },
  snow: { count: 700, bounds: { xMin: -34, xMax: 34, yMin: 0, yMax: 24, zMin: -14, zMax: 24 } },
  event: { firstMin: 18, firstMax: 30, gapMin: 34, gapMax: 62, ufoDuration: 11, catDuration: 3.6, surgeDuration: 2.4 },
  reflectionPlaneY: -0.62,
} as const;

export const THEME_ORDER: ThemeId[] = ['noir', 'miami', 'acid', 'arctic'];
export const THEME_INDEX: Record<ThemeId, number> = { noir: 0, miami: 1, acid: 2, arctic: 3 };
export const WEATHER_ORDER: WeatherMode[] = ['clear', 'mist', 'rain', 'snow'];
export const WEATHER_INDEX: Record<WeatherMode, number> = { clear: 0, mist: 1, rain: 2, snow: 3 };

export const DEFAULT_SEED = 4821;
export const DEFAULT_TIME = 22.7;
export const DEFAULT_WEATHER: WeatherMode = 'rain';
export const DEFAULT_THEME: ThemeId = 'noir';

/** 0..~1.6 pulse used by all modules for the "surge" easter egg. */
export function surgeLevel(frame: FrameState): number {
  const ev = frame.event;
  if (!ev || ev.kind !== 'surge') return 0;
  const p = Math.max(0, Math.min(1, ev.progress));
  const envelope = Math.sin(Math.PI * p);
  const pulse = 0.62 + 0.38 * Math.sin(Math.PI * 2 * 2.5 * p);
  return envelope * pulse * 1.45;
}

/** Convert fractional hours to HH:MM (24h). */
export function formatHour(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  let hh = Math.floor(h);
  let mm = Math.round((h - hh) * 60);
  if (mm === 60) {
    mm = 0;
    hh = (hh + 1) % 24;
  }
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function hourPhase(hour: number): { zh: string; en: string } {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5 && h < 8) return { zh: '破晓', en: 'DAWN' };
  if (h >= 8 && h < 17) return { zh: '白昼', en: 'DAYLIGHT' };
  if (h >= 17 && h < 20) return { zh: '黄昏', en: 'DUSK' };
  return { zh: '夜间', en: 'NIGHT' };
}
