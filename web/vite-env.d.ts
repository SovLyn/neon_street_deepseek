/// <reference types="vite/client" />

declare module '*neon_core.js' {
  export default function init(): Promise<void>;
  export class WasmSim {
    constructor(seed: number);
    block_json(): string;
    frame_json(): string;
    rain_positions(): Float32Array;
    snow_positions(): Float32Array;
    waves(): Float32Array;
    step(dt: number): void;
    set_seed(seed: number): void;
    set_time(hour: number): void;
    set_auto(on: boolean): void;
    set_weather(mode: number): void;
    set_palette(id: number): void;
    set_paused(on: boolean): void;
    add_ripple(x: number, z: number, strength: number): void;
    force_event(kind: number): boolean;
    wave_at(x: number, z: number): number;
    free(): void;
  }
}
