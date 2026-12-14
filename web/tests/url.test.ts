import { describe, expect, it } from 'vitest';
import { DEFAULT_SEED, DEFAULT_THEME, DEFAULT_TIME, DEFAULT_WEATHER } from '../src/constants';
import { encodeUrlState, parseUrlState } from '../src/state/url';
import type { UrlState } from '../src/types';

describe('URL state', () => {
  it('roundtrips defaults, modes and edge values', () => {
    const cases: UrlState[] = [{seed:DEFAULT_SEED,time:DEFAULT_TIME,weather:DEFAULT_WEATHER,theme:DEFAULT_THEME}, ...(['clear','mist','rain','snow'] as const).flatMap(weather => (['noir','miami','acid','arctic'] as const).map(theme => ({seed:1,time:0,weather,theme}))), {seed:999999,time:23.99,weather:'snow',theme:'arctic'}];
    for (const state of cases) expect(parseUrlState(encodeUrlState(state))).toEqual({...state,time: Math.round(state.time*100)/100});
  });
  it('falls back for invalid/missing values and tolerates extra params', () => {
    expect(parseUrlState('?seed=abc&time=NaN&weather=&&theme=')).toEqual({seed:DEFAULT_SEED,time:DEFAULT_TIME,weather:DEFAULT_WEATHER,theme:DEFAULT_THEME});
    expect(parseUrlState('extra=x')).toEqual({seed:DEFAULT_SEED,time:DEFAULT_TIME,weather:DEFAULT_WEATHER,theme:DEFAULT_THEME});
    expect(parseUrlState('?seed=0&weather=hail&theme=violet')).toEqual({seed:DEFAULT_SEED,time:DEFAULT_TIME,weather:DEFAULT_WEATHER,theme:DEFAULT_THEME});
  });
  it('clamps negative time, wraps day overflow and formats clean decimals', () => {
    expect(parseUrlState('?time=-3').time).toBe(0);
    expect(parseUrlState('?time=48.5').time).toBe(0.5);
    expect(encodeUrlState({seed:1,time:22.7,weather:'rain',theme:'noir'})).toContain('&time=22.7&');
    expect(encodeUrlState({seed:1,time:.5,weather:'rain',theme:'noir'})).toContain('&time=0.5&');
    expect(encodeUrlState({seed:1,time:12,weather:'rain',theme:'noir'})).toContain('&time=12&');
  });
  it('is idempotent after canonical encoding', () => {
    const url = '?seed=42&time=4.126&weather=mist&theme=acid';
    expect(encodeUrlState(parseUrlState(encodeUrlState(parseUrlState(url))))).toBe(encodeUrlState(parseUrlState(url)));
  });
});
