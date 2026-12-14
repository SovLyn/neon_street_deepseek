import { readFile } from 'node:fs/promises';
import { test as base, expect, type Page } from '@playwright/test';
import type { NeonDebugApi, UiState } from '../../src/types';

declare global {
  interface Window {
    __neon?: NeonDebugApi;
  }
}

// Attach before navigation and check after every flow, not just the boot test.
const test = base.extend<{ runtimeErrors: string[] }>({
  runtimeErrors: [async ({ page }, use, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(`pageerror: ${error.stack ?? error.message}`));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await use(errors);
    if (errors.length) await testInfo.attach('runtime-errors', { body: errors.join('\n'), contentType: 'text/plain' });
    expect(errors, 'No browser exceptions or console errors').toEqual([]);
  }, { auto: true }],
});
test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

async function openStreet(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  // Third argument is Playwright's options; the second is the browser callback argument.
  await page.waitForFunction(() => window.__neon?.ready === true, undefined, { timeout: 60_000 });
}
async function stateMatches(page: Page, expected: Partial<UiState>): Promise<void> {
  await expect.poll(() => page.evaluate(() => window.__neon!.getState())).toMatchObject(expected);
}
async function expectQuery(page: Page, expected: Record<string, string>): Promise<void> {
  await expect.poll(() => Object.fromEntries(new URL(page.url()).searchParams)).toMatchObject(expected);
}
async function expectTheme(page: Page, theme: string, accent: string): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())).toBe(accent);
  await expect(page.locator(`button[data-theme="${theme}"]`)).toHaveAttribute('aria-pressed', 'true');
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test('boots real WASM with defaults and renders nonblank WebGL2 canvas', async ({ page }) => {
  await openStreet(page);
  await stateMatches(page, { seed: 4821, time: expect.closeTo(22.7, 4), weather: 'rain', theme: 'noir', auto: false, preset: 'rain-noir', ready: true });
  await expect(page.locator('.brand h1')).toHaveText('霓虹街区');
  await expect(page.locator('.brand-english')).toHaveText('NEON STREET BLOCK');
  await expect(page.locator('.brand-tagline')).toHaveText('雨落成河 · 灯起成街');
  await expect(page.locator('.dock')).toBeVisible();
  const pixels = await page.locator('#scene').evaluate((element: HTMLCanvasElement) => {
    const webgl2 = element.getContext('webgl2') !== null;
    const sample = document.createElement('canvas');
    sample.width = 96;
    sample.height = 60;
    const context = sample.getContext('2d')!;
    context.drawImage(element, 0, 0, sample.width, sample.height);
    const data = context.getImageData(0, 0, sample.width, sample.height).data;
    let sum = 0;
    let squared = 0;
    let max = 0;
    for (let i = 0; i < data.length; i += 4) {
      const luminance = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      sum += luminance;
      squared += luminance * luminance;
      max = Math.max(max, luminance);
    }
    const mean = sum / (data.length / 4);
    return { webgl2, mean, variance: squared / (data.length / 4) - mean * mean, max };
  });
  expect(pixels.webgl2).toBe(true);
  expect(pixels.mean).toBeGreaterThan(2);
  expect(pixels.variance).toBeGreaterThan(20);
  expect(pixels.max).toBeGreaterThan(40);
  const screenshot = await page.screenshot({ timeout: 60_000 });
  expect(screenshot.subarray(0, 8)).toEqual(PNG_SIGNATURE);
  expect(screenshot.length).toBeGreaterThan(50_000);
});

test('restores URL state and applies presets, palette CSS and weather controls', async ({ page }) => {
  await openStreet(page, '/?seed=7391&time=5.8&weather=snow&theme=acid');
  await stateMatches(page, { seed: 7391, time: expect.closeTo(5.8, 4), weather: 'snow', theme: 'acid', auto: false, preset: null });
  expect(await page.evaluate(() => window.__neon!.getBlock().seed)).toBe(7391);
  await expectTheme(page, 'acid', '#B8FF3D');
  for (const weather of ['clear', 'mist', 'rain', 'snow']) {
    await expect(page.locator(`[data-weather="${weather}"]`)).toHaveAttribute('aria-pressed', String(weather === 'snow'));
  }
  await page.locator('[data-preset="dusk-soda"]').click();
  await stateMatches(page, { seed: 7391, time: expect.closeTo(18.1, 4), weather: 'mist', theme: 'miami', preset: 'dusk-soda' });
  await expectQuery(page, { seed: '7391', time: '18.1', weather: 'mist', theme: 'miami' });
  await expectTheme(page, 'miami', '#FF5C9E');
  await expect(page.locator('[data-preset="dusk-soda"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-weather="mist"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('button[data-theme="arctic"]').click();
  await stateMatches(page, { theme: 'arctic', preset: null });
  await expectTheme(page, 'arctic', '#6BE8FF');
  await expectQuery(page, { theme: 'arctic' });
  await expect(page.locator('[data-preset][aria-pressed="true"]')).toHaveCount(0);
  await page.locator('[data-weather="clear"]').click();
  await stateMatches(page, { weather: 'clear', preset: null });
  await expect(page.locator('[data-weather="clear"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-weather="mist"]')).toHaveAttribute('aria-pressed', 'false');
  await expectQuery(page, { weather: 'clear' });
});

test('time slider controls simulation, auto advances and keyboard selects a preset', async ({ page }) => {
  await openStreet(page);
  await page.locator('input[type="range"]').evaluate((input: HTMLInputElement) => {
    input.value = '12';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await stateMatches(page, { time: 12, auto: false, preset: null });
  await expect(page.locator('[data-dock-clock]')).toHaveText('12:00');
  await expect(page.locator('[data-top-clock]')).toHaveText('12:00');
  await expectQuery(page, { time: '12' });
  const auto = page.getByRole('button', { name: '自动流转', exact: true });
  await auto.click();
  await stateMatches(page, { auto: true });
  await expect(auto).toHaveAttribute('aria-pressed', 'true');
  await page.waitForFunction(() => window.__neon!.getState().time > 12.02, undefined, { timeout: 20_000 });
  await auto.click();
  await stateMatches(page, { auto: false });
  await expect(auto).toHaveAttribute('aria-pressed', 'false');
  const stoppedTime = await page.evaluate(() => window.__neon!.getState().time);
  // A real-time observation is intentional here: prove auto-off holds the clock.
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => window.__neon!.getState().time)).toBe(stoppedTime);
  await page.locator('body').click({ position: { x: 30, y: 400 } });
  await page.keyboard.press('2');
  await stateMatches(page, { time: expect.closeTo(18.1, 4), weather: 'mist', theme: 'miami', preset: 'dusk-soda', auto: false });
  await expect(page.locator('[data-preset="dusk-soda"]')).toHaveAttribute('aria-pressed', 'true');
});

test('real pointer hits show feedback and activate sign, lamp and water interactions', async ({ page }) => {
  await openStreet(page);
  for (const [kind, label, stat] of [
    ['sign', '点按 · 霓虹闪烁', 'signGlitches'],
    ['lamp', '点按 · 关闭路灯', 'lampToggles'],
    ['water', '点按 · 水面涟漪', 'ripples'],
  ] as const) {
    const target = await page.evaluate(kind => window.__neon!.projectTarget(kind), kind);
    expect(target, `A reachable ${kind} target in the real scene`).not.toBeNull();
    await page.mouse.move(target!.x, target!.y);
    const tooltip = page.locator('.hover-tooltip');
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toHaveAttribute('aria-hidden', 'false');
    await expect(tooltip).toHaveText(label);
    await page.mouse.click(target!.x, target!.y);
    await expect.poll(() => page.evaluate(stat => window.__neon!.stats[stat], stat)).toBe(1);
    if (kind === 'lamp') await expect(tooltip).toHaveText('点按 · 点亮路灯');
  }
});

test('photo mode freezes auto time, hides HUD, exports a real PNG and exits with Escape', async ({ page }, testInfo) => {
  await openStreet(page);
  await page.getByRole('button', { name: '自动流转', exact: true }).click();
  await page.waitForFunction(() => window.__neon!.getState().time > 22.705, undefined, { timeout: 45_000 });
  await page.locator('[data-action="photo"]').click();
  await stateMatches(page, { photoMode: true, auto: true });
  await expect(page.locator('#ui')).toHaveAttribute('data-photo', '1');
  await expect(page.locator('.dock')).not.toBeVisible();
  // The wrapper has no layout height: its toolbar/corners/hint are absolutely positioned.
  await expect(page.locator('.photo-toolbar')).toBeVisible();
  await expect(page.getByRole('button', { name: '保存 PNG', exact: true })).toBeVisible();
  const frozen = await page.evaluate(() => ({ time: window.__neon!.getState().time, frame: window.__neon!.getFrame() }));
  await page.waitForTimeout(700);
  const after = await page.evaluate(() => ({ time: window.__neon!.getState().time, frame: window.__neon!.getFrame() }));
  expect(Math.abs(after.time - frozen.time)).toBeLessThan(0.001);
  expect(after.frame).toEqual(frozen.frame);
  const downloadPromise = page.waitForEvent('download', { timeout: 90_000 });
  await page.locator('[data-action="export"]').click({ timeout: 30_000 });
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^neon-street-4821-\d{4}\.png$/);
  const output = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(output);
  expect(await download.failure()).toBeNull();
  const bytes = await readFile(output);
  expect(bytes.length).toBeGreaterThan(50_000);
  expect(bytes.subarray(0, 8)).toEqual(PNG_SIGNATURE);
  // IHDR dimensions prove this is the full-resolution canvas, not a thumbnail.
  expect(bytes.readUInt32BE(16)).toBe(1280);
  expect(bytes.readUInt32BE(20)).toBe(800);
  await testInfo.attach('photo-export', { path: output, contentType: 'image/png' });
  await expect.poll(() => page.evaluate(() => window.__neon!.stats.photoExports)).toBe(1);
  await page.keyboard.press('Escape');
  await stateMatches(page, { photoMode: false });
  await expect(page.locator('.dock')).toBeVisible();
  await expect(page.locator('.photo-toolbar')).not.toBeVisible();
});

test('shuffles the block, toggles FX and copies a restorable share URL', async ({ page }) => {
  await openStreet(page);
  const oldSeed = await page.evaluate(() => window.__neon!.getState().seed);
  await page.locator('[data-action="shuffle"]').click();
  await expect.poll(() => page.evaluate(() => window.__neon!.getState().seed)).not.toBe(oldSeed);
  const state = await page.evaluate(() => window.__neon!.getState());
  expect(await page.evaluate(() => window.__neon!.getBlock().seed)).toBe(state.seed);
  await expectQuery(page, { seed: String(state.seed) });
  await expect(page.locator('.street-number')).toHaveText(`#${state.seed}`);
  await expect(page.locator('.toast')).toBeVisible();
  await expect(page.locator('[data-toast-text]')).toHaveText(`已换到第 #${state.seed} 街`);
  await page.locator('[data-action="settings"]').click();
  await expect(page.locator('#neon-settings')).toBeVisible();
  await expect(page.locator('[data-action="settings"]')).toHaveAttribute('aria-expanded', 'true');
  const chromatic = page.locator('[data-fx="chromatic"]');
  await chromatic.click();
  await stateMatches(page, { fx: { chromatic: false, grain: true } });
  await expect(chromatic).toHaveAttribute('aria-checked', 'false');
  await chromatic.click();
  await stateMatches(page, { fx: { chromatic: true, grain: true } });
  await expect(chromatic).toHaveAttribute('aria-checked', 'true');
  const grain = page.locator('[data-fx="grain"]');
  await grain.click();
  await stateMatches(page, { fx: { chromatic: true, grain: false } });
  await expect(grain).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Escape');
  await expect(page.locator('#neon-settings')).not.toBeVisible();
  await expect(page.locator('[data-action="settings"]')).toHaveAttribute('aria-expanded', 'false');
  await page.locator('[data-action="share"]').click();
  await expect(page.locator('[data-toast-text]')).toHaveText('链接已复制');
  await expect(page.locator('.toast')).toBeVisible();
  const shared = await page.evaluate(() => navigator.clipboard.readText());
  expect(shared).toBe(page.url());
  expect(Object.fromEntries(new URL(shared).searchParams)).toMatchObject({ seed: String(state.seed), time: '22.7', weather: 'rain', theme: 'noir' });
});
