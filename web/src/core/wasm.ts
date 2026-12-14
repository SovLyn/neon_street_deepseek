import init, { WasmSim as RawSim } from '../wasm/pkg/neon_core.js';
import { WEATHER_INDEX } from '../constants';
import type { BlockPlan, FrameState, NeonSim, WeatherMode } from '../types';

let initPromise: Promise<void> | null = null;

async function ensureWasm(): Promise<void> {
  if (!initPromise) {
    initPromise = init().then(() => undefined);
  }
  return initPromise;
}

class Sim implements NeonSim {
  private raw: RawSim;
  private blockCache: BlockPlan | null = null;

  constructor(raw: RawSim) {
    this.raw = raw;
  }

  block(): BlockPlan {
    if (!this.blockCache) {
      this.blockCache = JSON.parse(this.raw.block_json()) as BlockPlan;
    }
    return this.blockCache;
  }

  frame(): FrameState {
    return JSON.parse(this.raw.frame_json()) as FrameState;
  }

  rainPositions(): Float32Array {
    return this.raw.rain_positions();
  }

  snowPositions(): Float32Array {
    return this.raw.snow_positions();
  }

  waves(): Float32Array {
    return this.raw.waves();
  }

  step(dt: number): void {
    this.raw.step(dt);
  }

  setSeed(seed: number): void {
    this.raw.set_seed(seed >>> 0);
    this.blockCache = null;
  }

  setTime(hour: number): void {
    this.raw.set_time(hour);
  }

  setAuto(on: boolean): void {
    this.raw.set_auto(on);
  }

  setWeather(mode: WeatherMode): void {
    this.raw.set_weather(WEATHER_INDEX[mode]);
  }

  setPalette(id: number): void {
    this.raw.set_palette(id);
  }

  setPaused(on: boolean): void {
    this.raw.set_paused(on);
  }

  addRipple(x: number, z: number, strength: number = 1): void {
    this.raw.add_ripple(x, z, strength);
  }

  forceEvent(kind: number): boolean {
    return this.raw.force_event(kind);
  }

  waveAt(x: number, z: number): number {
    return this.raw.wave_at(x, z);
  }

  dispose(): void {
    this.raw.free();
  }
}

/** Initialize wasm once and create a simulation instance for the seed. */
export async function initSim(seed: number): Promise<NeonSim> {
  await ensureWasm();
  return new Sim(new RawSim(seed >>> 0));
}

export { ensureWasm };
