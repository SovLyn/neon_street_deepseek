import type { ThemeId, UrlState, WeatherMode } from '../types';
import { DEFAULT_SEED, DEFAULT_THEME, DEFAULT_TIME, DEFAULT_WEATHER } from '../constants';

const themes: ThemeId[] = ['noir','miami','acid','arctic'];
const weathers: WeatherMode[] = ['clear','mist','rain','snow'];
export function parseUrlState(search: string): UrlState {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const seedText = params.get('seed');
  const seed = seedText !== null && /^\d+$/.test(seedText) ? Number(seedText) : NaN;
  const rawTime = params.get('time');
  const parsedTime = rawTime === null || rawTime.trim() === '' ? NaN : Number(rawTime);
  const time = Number.isFinite(parsedTime) ? (parsedTime < 0 ? 0 : parsedTime >= 24 ? parsedTime % 24 : parsedTime) : DEFAULT_TIME;
  const weather = params.get('weather');
  const theme = params.get('theme');
  return { seed: Number.isInteger(seed) && seed >= 1 && seed <= 999999 ? seed : DEFAULT_SEED, time, weather: weather && weathers.includes(weather as WeatherMode) ? weather as WeatherMode : DEFAULT_WEATHER, theme: theme && themes.includes(theme as ThemeId) ? theme as ThemeId : DEFAULT_THEME };
}
export function encodeUrlState(state: UrlState): string {
  const seed = Number.isFinite(state.seed) ? Math.trunc(state.seed) : DEFAULT_SEED;
  const time = Number.isFinite(state.time) ? state.time : DEFAULT_TIME;
  const roundedTime = ((Math.round(time * 100) / 100) % 24 + 24) % 24;
  const timeText = roundedTime.toFixed(2).replace(/\.?(?:0+)$/, '');
  return `?seed=${seed}&time=${timeText}&weather=${state.weather}&theme=${state.theme}`;
}
