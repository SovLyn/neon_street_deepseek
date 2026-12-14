// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PALETTES, THEME_INDEX, applyPaletteToDocument } from '../src/state/themes';
import { PRESETS, PRESET_BY_ID, findMatchingPreset } from '../src/state/presets';

describe('themes and presets', () => {
  it('contains complete palette design data', () => {
    expect(Object.keys(PALETTES)).toEqual(['noir','miami','acid','arctic']);
    for (const p of Object.values(PALETTES)) {
      expect(p.name).toBeTruthy(); expect(p.nameEn).toBeTruthy();
      for (const c of [...p.scene.neon, p.scene.windows, p.scene.skyTop, p.scene.skyHorizon, p.scene.skyGround, p.scene.fog, p.scene.hemiSky, p.scene.hemiGround, p.scene.sun, p.scene.moon, p.scene.road, p.scene.sidewalk, ...p.scene.facade, p.scene.water, p.scene.silhouette, ...p.scene.carColors, p.ui.bg, p.ui.ink, p.ui.muted, p.ui.accent, p.ui.accent2, p.ui.accent3]) expect(c).toMatch(/^#[\da-f]{6}$/i);
      expect(p.bloom.strength).toBeGreaterThan(0); expect(p.bloom.radius).toBeGreaterThan(0); expect(p.bloom.threshold).toBeGreaterThan(0);
    }
    expect(THEME_INDEX).toEqual({noir:0,miami:1,acid:2,arctic:3});
  });
  it('applies CSS properties, theme and theme-color metadata', () => {
    const p = PALETTES.miami; applyPaletteToDocument(p);
    expect(document.documentElement.style.getPropertyValue('--bg')).toBe(p.ui.bg);
    expect(document.documentElement.style.getPropertyValue('--accent-2')).toBe(p.ui.accent2);
    expect(document.documentElement.getAttribute('data-theme')).toBe('miami');
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(p.ui.bg);
    document.querySelector('meta[name="theme-color"]')?.remove(); applyPaletteToDocument(p);
    expect(document.querySelector('meta[name="theme-color"]')).not.toBeNull();
  });
  it('has exact preset table and matches within inclusive tolerance', () => {
    expect(PRESETS.map(({id,index,name,nameEn,time,weather,theme}) => [id,index,name,nameEn,time,weather,theme])).toEqual([
      ['rain-noir',1,'雨夜霓虹','NEON RAIN',22.7,'rain','noir'], ['dusk-soda',2,'落日汽水','SUNSET SODA',18.1,'mist','miami'], ['acid-dawn',3,'酸雨破晓','ACID DAWN',5.8,'rain','acid'], ['polar-snow',4,'极夜雪巷','POLAR SNOW',.5,'snow','arctic'],
    ]);
    expect(PRESET_BY_ID['rain-noir'].blurb).toBe(PALETTES.noir.blurb);
    expect(findMatchingPreset(22.72,'rain','noir')).toBe('rain-noir');
    expect(findMatchingPreset(22.7 + .02,'rain','noir')).toBe('rain-noir');
    expect(findMatchingPreset(22.7,'snow','noir')).toBeNull();
    expect(findMatchingPreset(22.7,'rain','miami')).toBeNull();
  });
});
