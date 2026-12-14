import type { Preset, PresetId, ThemeId, WeatherMode } from '../types';

export const PRESETS: Preset[] = [
  { id:'rain-noir', index:1, name:'雨夜霓虹', nameEn:'NEON RAIN', blurb:'雨幕、霓虹与一池颠倒的灯。', time:22.7, weather:'rain', theme:'noir' },
  { id:'dusk-soda', index:2, name:'落日汽水', nameEn:'SUNSET SODA', blurb:'潮热暮色里，粉与青在街角冒泡。', time:18.1, weather:'mist', theme:'miami' },
  { id:'acid-dawn', index:3, name:'酸雨破晓', nameEn:'ACID DAWN', blurb:'天还没亮，电台先醒了。', time:5.8, weather:'rain', theme:'acid' },
  { id:'polar-snow', index:4, name:'极夜雪巷', nameEn:'POLAR SNOW', blurb:'雪落在霓虹上，整条街安静了一拍。', time:0.5, weather:'snow', theme:'arctic' },
];
export const PRESET_BY_ID: Record<PresetId, Preset> = Object.fromEntries(PRESETS.map(p => [p.id, p])) as Record<PresetId, Preset>;
export const DEFAULT_PRESET_ID: PresetId = 'rain-noir';
export function findMatchingPreset(time: number, weather: WeatherMode, theme: ThemeId): PresetId | null {
  return PRESETS.find(p => Math.abs(p.time - time) <= 0.0200000001 && p.weather === weather && p.theme === theme)?.id ?? null;
}
