import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import type { FxSettings, HoverLabel, UiCallbacks, UiHandle, UiState, WeatherMode } from '../types';
import { formatHour, hourPhase, THEME_ORDER } from '../constants';
import { PALETTES } from '../state/themes';
import { PRESETS } from '../state/presets';
import { icons } from './icons';

const WEATHER: { id: WeatherMode; label: string }[] = [
  { id: 'clear', label: '晴' }, { id: 'mist', label: '雾' },
  { id: 'rain', label: '雨' }, { id: 'snow', label: '雪' },
];

/** All application state stays with the caller; the UI only keeps transient interaction state. */
export function mountUi(root: HTMLElement, callbacks: UiCallbacks): UiHandle {
  root.classList.add('neon-ui');
  root.dataset.photo = '0';
  root.dataset.loading = '1';
  root.innerHTML = `
    <div class="hud" inert>
      <header class="brand" aria-label="霓虹街区 · NEON STREET BLOCK">
        <div class="brand-lockup"><span class="brand-mark">${icons.mark}</span><div>
          <h1>霓虹街区</h1><p class="micro brand-english">NEON STREET BLOCK</p>
        </div></div>
        <p class="brand-tagline">雨落成河 · 灯起成街</p>
        <p class="brand-hint">点霓虹 · 路灯 · 水面，亲手搅动夜色</p>
      </header>
      <aside class="status-tools" aria-label="时间与场景工具">
        <div class="live-clock"><span class="clock" data-top-clock>22:42</span><span class="micro" data-top-phase>夜间 / NIGHT</span></div>
        <div class="tools">
          <button class="icon-button" type="button" data-action="photo" aria-label="进入摄影模式" title="摄影 · P">${icons.camera}</button>
          <button class="icon-button" type="button" data-action="share" aria-label="复制链接" title="复制链接">${icons.link}</button>
          <button class="icon-button" type="button" data-action="settings" aria-label="调节" title="调节" aria-expanded="false" aria-controls="neon-settings">${icons.sliders}</button>
        </div>
        <section class="settings glass" id="neon-settings" aria-label="场景调节" aria-hidden="true" inert>
          <div class="popover-heading micro">画面质感 / FINISH</div>
          <button type="button" class="switch-row" data-fx="chromatic" role="switch" aria-checked="true"><span>色差<span class="switch-caption">CHROMATIC</span></span><span class="switch-track" aria-hidden="true"><span></span></span></button>
          <button type="button" class="switch-row" data-fx="grain" role="switch" aria-checked="true"><span>胶片颗粒<span class="switch-caption">FILM GRAIN</span></span><span class="switch-track" aria-hidden="true"><span></span></span></button>
          <div class="popover-section"><h2 class="micro">操作 / INTERACT</h2><div class="interaction-legend"><span>点招牌 · 闪烁</span><span>点路灯 · 开关</span><span>点水面 · 涟漪</span></div></div>
          <div class="popover-section"><h2 class="micro">快捷键 / SHORTCUTS</h2><dl class="shortcut-list"><div><dt><kbd>P</kbd></dt><dd>摄影模式</dd></div><div><dt><kbd>R</kbd></dt><dd>换一条街</dd></div><div><dt><kbd>1–4</kbd></dt><dd>场景预设</dd></div><div><dt><kbd>Esc</kbd></dt><dd>退出摄影</dd></div></dl></div>
        </section>
      </aside>
      <section class="dock glass" aria-label="街区控制台">
        <div class="preset-strip"><span class="micro preset-label">场景预设 / PRESETS</span>
          <div class="presets" role="group" aria-label="场景预设">${PRESETS.map(preset => `<button type="button" class="preset" data-preset="${preset.id}" aria-pressed="${preset.index === 1}" title="${preset.nameEn} · ${preset.index}"><span class="preset-index">${String(preset.index).padStart(2, '0')}</span><span>${preset.name}</span><span class="preset-dot" aria-hidden="true"></span></button>`).join('')}</div>
          <span class="orbit-hint">拖动 · 滚轮 · 缩放视角</span>
        </div>
        <div class="dock-main">
          <section class="dock-cell time-cell" aria-label="昼夜流转">
            <div class="time-heading"><span class="clock" data-dock-clock>22:42</span><span class="micro" data-dock-phase>夜间 / NIGHT</span><span class="micro time-caption">当地时间</span></div>
            <div class="time-controls"><div class="timeline"><input type="range" min="0" max="24" step="0.05" value="22.7" aria-label="时间" aria-valuetext="22:42" /><div class="time-ticks" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div></div>
              <button type="button" class="auto-button icon-button" aria-label="自动流转" aria-pressed="true" title="自动流转">${icons.pause}</button>
            </div>
            <span class="auto-caption"><span class="state-dot" aria-hidden="true"></span>自动流转<span class="micro">TIME FLOWS</span></span>
          </section>
          <section class="dock-cell atmosphere-cell" aria-label="天气与色板">
            <div class="control-group"><h2 class="group-label">天气<span class="micro">WEATHER</span></h2><div class="weather-segments" role="group" aria-label="天气">${WEATHER.map(weather => `<button type="button" data-weather="${weather.id}" aria-label="${weather.label}" aria-pressed="${weather.id === 'rain'}">${weather.label}</button>`).join('')}</div></div>
            <div class="control-group palette-group"><h2 class="group-label">色板<span class="micro">PALETTE</span></h2><div class="swatches" role="group" aria-label="色板">${THEME_ORDER.map(id => `<button type="button" class="swatch" data-theme="${id}" aria-label="${PALETTES[id].name} / ${PALETTES[id].nameEn}" title="${PALETTES[id].name} / ${PALETTES[id].nameEn}" aria-pressed="${id === 'noir'}" style="--swatch-a:${PALETTES[id].ui.accent};--swatch-b:${PALETTES[id].ui.accent2}"><span></span></button>`).join('')}</div><div class="palette-name"><span data-palette-name>夜雨霓虹</span><span class="micro" data-palette-english>NEON NOIR</span></div></div>
          </section>
          <section class="dock-cell street-cell" aria-label="随机街区">
            <div class="street-heading"><h2 class="micro">街号 STREET NO.</h2><span class="street-number">#4821</span></div>
            <button type="button" class="shuffle-button" data-action="shuffle">${icons.shuffle}<span>换一条街</span><span class="button-arrow" aria-hidden="true">↗</span></button>
            <span class="street-hint">按 <kbd>R</kbd> 键随机生成</span>
          </section>
        </div>
      </section>
    </div>
    <div class="photo-ui" inert>
      <div class="photo-toolbar"><span class="micro photo-label">摄影模式</span><button type="button" class="photo-button glass" data-action="export" aria-label="保存 PNG">${icons.download}<span>保存 <span class="latin">PNG</span></span></button><button type="button" class="photo-button glass" data-action="exit" aria-label="退出摄影模式">${icons.close}<span>退出</span></button></div>
      <div class="photo-corners" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <p class="photo-hint micro">S 保存 · P 退出</p>
    </div>
    <div class="hover-tooltip glass" role="tooltip" aria-hidden="true"></div>
    <div class="toast glass" role="status" aria-live="polite" aria-atomic="true"><span class="state-dot" aria-hidden="true"></span><span data-toast-text></span></div>
    <div class="loading-overlay" aria-label="正在加载街区" aria-busy="true">
      <div class="loading-brand"><span class="loading-mark">${icons.mark}</span><h2>霓虹街区</h2><p class="micro">NEON STREET BLOCK</p><p class="loading-tagline">雨落成河 · 灯起成街</p>
        <div class="loading-progress" role="progressbar" aria-label="街区生成进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span></span></div>
        <p class="loading-label micro" role="status">正在生成街区</p>
      </div><span class="loading-footer micro">A SMALL WORLD, AFTER DARK.</span>
    </div>`;

  const get = <T extends HTMLElement = HTMLElement>(selector: string): T => {
    const element = root.querySelector<T>(selector);
    if (!element) throw new Error(`Missing UI element: ${selector}`);
    return element;
  };
  const text = (element: HTMLElement, value: string): void => {
    if (element.textContent !== value) element.textContent = value;
  };
  const attr = (element: HTMLElement, name: string, value: string): void => {
    if (element.getAttribute(name) !== value) element.setAttribute(name, value);
  };
  const hud = get('.hud');
  const photoUi = get('.photo-ui');
  const settings = get('.settings');
  const statusTools = get('.status-tools');
  const settingsTrigger = get<HTMLButtonElement>('[data-action="settings"]');
  const range = get<HTMLInputElement>('input[type="range"]');
  const topClock = get('[data-top-clock]');
  const dockClock = get('[data-dock-clock]');
  const topPhase = get('[data-top-phase]');
  const dockPhase = get('[data-dock-phase]');
  const autoButton = get<HTMLButtonElement>('.auto-button');
  const autoCaption = get('.auto-caption');
  const paletteName = get('[data-palette-name]');
  const paletteEnglish = get('[data-palette-english]');
  const streetNumber = get('.street-number');
  const tooltip = get('.hover-tooltip');
  const toast = get('.toast');
  const toastText = get('[data-toast-text]');
  const loader = get('.loading-overlay');
  const progressBar = get('.loading-progress');
  const progressFill = get('.loading-progress > span');
  const loadingLabel = get('.loading-label');
  const presetButtons = PRESETS.map(p => ({ id: p.id, element: get(`[data-preset="${p.id}"]`) }));
  const weatherButtons = WEATHER.map(w => ({ id: w.id, element: get(`[data-weather="${w.id}"]`) }));
  const themeButtons = THEME_ORDER.map(id => ({ id, element: get(`[data-theme="${id}"]`) }));
  const fxButtons = (['chromatic', 'grain'] as const).map(key => ({ key, element: get(`[data-fx="${key}"]`) }));
  let auto = true;
  let fx: FxSettings = { chromatic: true, grain: true };
  let dragging = false;
  let photo = false;
  let ready = false;
  let settingsOpen = false;
  let hoverLabel: HoverLabel = null;
  let tooltipWidth = 0;
  let tooltipHeight = 0;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let toastFrame = 0;
  let previous: UiState | undefined;

  function setSettings(open: boolean, returnFocus = false): void {
    if (settingsOpen === open) return;
    settingsOpen = open;
    settings.classList.toggle('is-open', open);
    settings.inert = !open;
    attr(settings, 'aria-hidden', String(!open));
    attr(settingsTrigger, 'aria-expanded', String(open));
    if (returnFocus) settingsTrigger.focus({ preventScroll: true });
  }
  settingsTrigger.addEventListener('click', () => setSettings(!settingsOpen));
  document.addEventListener('pointerdown', event => {
    if (settingsOpen && event.target instanceof Node && !settings.contains(event.target) && !settingsTrigger.contains(event.target)) {
      // Do not leave keyboard focus inside the now-inert popover.
      setSettings(false, settings.contains(document.activeElement));
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && settingsOpen) {
      setSettings(false, true);
      event.preventDefault();
    }
  });
  root.addEventListener('focusout', event => {
    // relatedTarget is reliable during blur; activeElement may briefly be body.
    const next = event.relatedTarget;
    if (settingsOpen && (!(next instanceof Node) || !statusTools.contains(next))) setSettings(false);
  });

  get('[data-action="photo"]').addEventListener('click', () => callbacks.onPhotoEnter());
  get('[data-action="share"]').addEventListener('click', () => callbacks.onShare());
  get('[data-action="shuffle"]').addEventListener('click', () => callbacks.onShuffle());
  get('[data-action="export"]').addEventListener('click', () => callbacks.onExport());
  get('[data-action="exit"]').addEventListener('click', () => callbacks.onPhotoExit());
  for (const button of presetButtons) button.element.addEventListener('click', () => callbacks.onPreset(button.id));
  for (const button of weatherButtons) button.element.addEventListener('click', () => callbacks.onWeatherChange(button.id));
  for (const button of themeButtons) button.element.addEventListener('click', () => callbacks.onThemeChange(button.id));
  for (const button of fxButtons) button.element.addEventListener('click', () => {
    fx = { ...fx, [button.key]: !fx[button.key] };
    attr(button.element, 'aria-checked', String(fx[button.key]));
    callbacks.onFxChange({ ...fx });
  });
  autoButton.addEventListener('click', () => {
    auto = !auto;
    renderAuto();
    callbacks.onAutoToggle(auto);
  });
  range.addEventListener('pointerdown', () => { dragging = true; });
  const stopDragging = (): void => { dragging = false; };
  window.addEventListener('pointerup', stopDragging);
  window.addEventListener('pointercancel', stopDragging);
  window.addEventListener('blur', stopDragging);
  range.addEventListener('change', stopDragging);
  range.addEventListener('input', () => {
    const hour = Number(range.value);
    auto = false;
    renderAuto();
    renderTime(hour);
    callbacks.onTimeInput(hour);
  });

  function renderAuto(): void {
    const pressed = String(auto);
    if (autoButton.getAttribute('aria-pressed') !== pressed) {
      attr(autoButton, 'aria-pressed', pressed);
      autoButton.innerHTML = auto ? icons.pause : icons.play;
    }
    attr(autoCaption, 'data-on', pressed);
  }
  function renderTime(hour: number): void {
    const formatted = formatHour(hour);
    const phase = hourPhase(hour);
    const label = `${phase.zh} / ${phase.en}`;
    text(topClock, formatted);
    text(dockClock, formatted);
    text(topPhase, label);
    text(dockPhase, label);
    attr(range, 'aria-valuetext', `${formatted} · ${phase.zh}`);
  }
  function setHover(label: HoverLabel, x = 0, y = 0): void {
    const visible = label !== null && !photo && ready;
    if (!visible) {
      tooltip.classList.remove('is-visible');
      attr(tooltip, 'aria-hidden', 'true');
      hoverLabel = null;
      return;
    }
    if (label !== hoverLabel) {
      text(tooltip, label);
      hoverLabel = label;
      tooltipWidth = tooltip.offsetWidth;
      tooltipHeight = tooltip.offsetHeight;
    }
    const left = Math.max(10, Math.min(x + 14, window.innerWidth - tooltipWidth - 10));
    const preferredTop = y + 14;
    const top = Math.max(10, preferredTop + tooltipHeight > window.innerHeight - 10 ? y - tooltipHeight - 14 : preferredTop);
    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.style.top = `${Math.round(top)}px`;
    tooltip.classList.add('is-visible');
    attr(tooltip, 'aria-hidden', 'false');
  }
  function setPhotoMode(on: boolean): void {
    if (photo === on) return;
    photo = on;
    const hadHudFocus = hud.contains(document.activeElement);
    const hadPhotoFocus = photoUi.contains(document.activeElement);
    setSettings(false);
    setHover(null);
    root.dataset.photo = on ? '1' : '0';
    hud.inert = on || !ready;
    photoUi.inert = !on || !ready;
    if (ready && on && hadHudFocus) get<HTMLButtonElement>('[data-action="export"]').focus({ preventScroll: true });
    if (ready && !on && hadPhotoFocus) get<HTMLButtonElement>('[data-action="photo"]').focus({ preventScroll: true });
  }

  renderAuto();
  return {
    sync(state: UiState): void {
      auto = state.auto;
      fx.chromatic = state.fx.chromatic;
      fx.grain = state.fx.grain;
      if (!dragging) {
        const value = String(state.time);
        if (range.value !== value) range.value = value;
        renderTime(state.time);
      }
      renderAuto();
      if (!previous || previous.preset !== state.preset) for (const button of presetButtons) attr(button.element, 'aria-pressed', String(button.id === state.preset));
      if (!previous || previous.weather !== state.weather) for (const button of weatherButtons) attr(button.element, 'aria-pressed', String(button.id === state.weather));
      if (!previous || previous.theme !== state.theme) {
        for (const button of themeButtons) attr(button.element, 'aria-pressed', String(button.id === state.theme));
        text(paletteName, PALETTES[state.theme].name);
        text(paletteEnglish, PALETTES[state.theme].nameEn);
      }
      if (!previous || previous.seed !== state.seed) text(streetNumber, `#${state.seed}`);
      for (const button of fxButtons) attr(button.element, 'aria-checked', String(fx[button.key]));
      setPhotoMode(state.photoMode);
      // Snapshot primitives: callers may mutate and reuse their UiState object.
      if (!previous) previous = { ...state, fx: { ...state.fx } };
      else {
        previous.preset = state.preset;
        previous.weather = state.weather;
        previous.theme = state.theme;
        previous.seed = state.seed;
      }
    },
    setLoading(label: string, progress: number): void {
      if (ready) return;
      text(loadingLabel, label);
      const bounded = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
      progressFill.style.transform = `scaleX(${bounded})`;
      attr(progressBar, 'aria-valuenow', String(Math.round(bounded * 100)));
    },
    setReady(): void {
      if (ready) return;
      ready = true;
      root.dataset.loading = '0';
      hud.inert = photo;
      photoUi.inert = !photo;
      attr(loader, 'aria-busy', 'false');
      attr(loader, 'aria-hidden', 'true');
      loader.classList.add('is-ready');
      window.setTimeout(() => loader.remove(), 700);
    },
    toast(message: string): void {
      clearTimeout(toastTimer);
      cancelAnimationFrame(toastFrame);
      const replacing = toast.classList.contains('is-visible');
      toast.classList.remove('is-visible');
      const show = (): void => {
        text(toastText, message);
        toastFrame = requestAnimationFrame(() => {
          toast.classList.add('is-visible');
          toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2600);
        });
      };
      if (replacing) toastTimer = setTimeout(show, 140);
      else show();
    },
    setHover,
    setPhotoMode,
  };
}
