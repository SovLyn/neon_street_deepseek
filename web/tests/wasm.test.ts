// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import init, { WasmSim } from '../src/wasm/pkg/neon_core.js';
import { WORLD } from '../src/constants';
import type { BlockPlan, CarFrame, FrameState } from '../src/types';

const allocated: WasmSim[] = [];
const createSim = (seed = 4821): WasmSim => {
  const sim = new WasmSim(seed);
  allocated.push(sim);
  return sim;
};
const frame = (sim: WasmSim): FrameState => JSON.parse(sim.frame_json());
const block = (sim: WasmSim): BlockPlan => JSON.parse(sim.block_json());
const advance = (sim: WasmSim, seconds: number): void => {
  for (let i = 0; i < Math.round(seconds * 30); i += 1) sim.step(1 / 30);
};
const maxAmplitude = (values: Float32Array): number => values.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
// Traffic.ts/Rust use a larger physical envelope for vans and sedan/taxi lenses.
const halfLength = (car: CarFrame): number => WORLD.car.halfLength + [0.14, 0, 0.34, 0.14][car.kind];

beforeAll(async () => {
  const bytes = readFileSync(new URL('../src/wasm/pkg/neon_core_bg.wasm', import.meta.url));
  await init({ module_or_path: bytes });
});
afterEach(() => {
  for (const sim of allocated.splice(0)) sim.free();
});

describe('real WASM ABI and procedural block', () => {
  it('initializes a composed block with valid geometry, hero signs and street furniture', () => {
    const plan = block(createSim());
    expect(plan.seed).toBe(4821);
    expect(plan.buildings.length).toBeGreaterThanOrEqual(7);
    expect(plan.buildings.length).toBeLessThanOrEqual(8);
    let previousEdge = -30;
    for (const building of [...plan.buildings].sort((a, b) => a.x - b.x)) {
      expect(building.x - building.width / 2).toBeGreaterThanOrEqual(previousEdge - 0.001);
      expect(building.x + building.width / 2).toBeLessThanOrEqual(30.001);
      previousEdge = building.x + building.width / 2;
      expect(building.width).toBeGreaterThanOrEqual(4.5);
      expect(building.width).toBeLessThanOrEqual(9.5);
      expect(building.depth).toBeGreaterThanOrEqual(8);
      expect(building.depth).toBeLessThanOrEqual(11.5);
      expect(building.height).toBeCloseTo(3.8 + (building.floors - 1) * 2.9 + 0.45, 4);
      expect(building.windowRows).toBe(building.floors);
      expect(building.roofProps.length).toBeGreaterThanOrEqual(1);
      expect(building.roofProps.length).toBeLessThanOrEqual(4);
    }
    expect(plan.signs.length).toBeGreaterThanOrEqual(10);
    expect(plan.signs.length).toBeLessThanOrEqual(14);
    expect(plan.signs.map(sign => sign.text)).toEqual(expect.arrayContaining(['霓虹旅馆', '深夜面馆', 'NIGHT OWL']));
    for (const sign of plan.signs) {
      expect(plan.buildings.some(building => building.id === sign.buildingId)).toBe(true);
      expect(['horizontal', 'vertical', 'rooftop']).toContain(sign.kind);
      expect([sign.x, sign.y, sign.z, sign.rotationY, sign.width, sign.height].every(Number.isFinite)).toBe(true);
    }
    expect(plan.lamps).toHaveLength(9);
    expect(plan.lamps.map(lamp => lamp.id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(plan.props.length).toBeGreaterThanOrEqual(4);
    expect(plan.props.length).toBeLessThanOrEqual(7);
    expect(plan.props.map(prop => prop.kind)).toEqual(expect.arrayContaining(['vending', 'bench', 'hydrant', 'utility']));
    expect(plan.boats.length).toBeGreaterThanOrEqual(1);
    expect(plan.boats.length).toBeLessThanOrEqual(2);
    expect(plan.boats.every(boat => Math.abs(boat.x) <= 18 && boat.z >= 9.6 && boat.z <= 10.4)).toBe(true);
  });

  it('is deterministic for the same seed and changes geometry for another seed', () => {
    const first = createSim();
    expect(createSim().block_json()).toBe(first.block_json());
    const other = block(createSim(7391));
    expect(other.seed).toBe(7391);
    expect(other.buildings).not.toEqual(block(first).buildings);
  });
});

describe('clock and environment', () => {
  it('advances at 0.08 hours/second, wraps midnight, and stops with auto disabled', () => {
    const sim = createSim();
    sim.set_auto(true);
    sim.set_time(23.96);
    advance(sim, 1);
    expect(frame(sim).hour).toBeCloseTo(0.04, 4);
    expect(frame(sim).timeAuto).toBe(true);
    sim.set_auto(false);
    const hour = frame(sim).hour;
    advance(sim, 1);
    expect(frame(sim).hour).toBe(hour);
    expect(frame(sim).timeAuto).toBe(false);
  });

  it('wraps finite set_time values and ignores nonfinite inputs; step clamps dt', () => {
    const sim = createSim();
    for (const [input, expected] of [[24, 0], [48.5, 0.5], [-1, 23], [12, 12]]) {
      sim.set_time(input);
      expect(frame(sim).hour).toBeCloseTo(expected, 4);
    }
    sim.set_time(Number.NaN);
    sim.set_time(Number.POSITIVE_INFINITY);
    expect(frame(sim).hour).toBe(12);
    sim.step(10);
    expect(frame(sim).hour).toBeCloseTo(12.008, 4);
    const before = sim.frame_json();
    sim.step(-1);
    sim.step(Number.NaN);
    expect(sim.frame_json()).toBe(before);
  });

  it.each([[12, 0], [0, 1], [6, 0.57475]])('computes lighting and density at hour %s', (hour, night) => {
    const sim = createSim();
    sim.set_time(hour);
    const state = frame(sim);
    expect(state.night).toBeCloseTo(night, 4);
    expect(state.neon).toBeCloseTo(0.38 + 0.62 * night, 4);
    expect(state.windowLit).toBeCloseTo(0.12 + 0.42 * night, 4);
    expect(state.trafficDensity).toBeCloseTo(0.42 + 0.40 * night, 4);
  });

  it('eases weather weights and wetness toward snow, clear, mist and rain targets', () => {
    const sim = createSim();
    sim.set_weather(3);
    advance(sim, 3);
    const snow = frame(sim);
    expect(snow.weather.snow).toBeGreaterThan(0.8);
    expect(snow.weather.rain).toBeLessThan(0.2);
    expect(Object.values(snow.weather).reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1, 5);
    expect(snow.wetness).toBeGreaterThan(0.62);
    expect(snow.wetness).toBeLessThan(0.8);
    for (const [mode, target] of [[0, 0.18], [1, 0.55], [2, 1]]) {
      sim.set_weather(mode);
      advance(sim, 12);
      expect(frame(sim).wetness).toBeCloseTo(target, 1);
    }
  });

  it('freezes the whole frame, particles and waves while paused, then resumes', () => {
    const sim = createSim();
    sim.force_event(1);
    sim.add_ripple(0, 12, 1);
    advance(sim, 0.3);
    sim.set_weather(3);
    sim.set_paused(true);
    const snapshot = sim.frame_json();
    const rain = sim.rain_positions();
    const snow = sim.snow_positions();
    const waves = sim.waves();
    expect(sim.force_event(0)).toBe(false);
    sim.add_ripple(2, 12, 1);
    advance(sim, 2);
    expect(sim.frame_json()).toBe(snapshot);
    expect(sim.rain_positions()).toEqual(rain);
    expect(sim.snow_positions()).toEqual(snow);
    expect(sim.waves()).toEqual(waves);
    sim.set_paused(false);
    sim.step(0.1);
    expect(sim.frame_json()).not.toBe(snapshot);
  });
});

describe('traffic and pedestrians', () => {
  it('cycles all lights, brakes/stops before red lines and maintains same-lane bumper gaps', () => {
    const sim = createSim();
    sim.set_auto(false);
    expect(frame(sim).signal).toBe(2);
    const phases = new Set<number>();
    let minimumGap = Infinity;
    let stoppedObservations = 0;
    let redLineViolations = 0;
    let previous = frame(sim);
    for (let tick = 0; tick < 900; tick += 1) {
      sim.step(1 / 30);
      const current = frame(sim);
      phases.add(current.signal);
      for (let lane = 0; lane < 4; lane += 1) {
        const cars = current.cars.filter(car => car.lane === lane).sort((a, b) => a.x * a.dir - b.x * b.dir);
        for (let i = 1; i < cars.length; i += 1) {
          minimumGap = Math.min(minimumGap, (cars[i].x - cars[i - 1].x) * cars[i].dir - halfLength(cars[i]) - halfLength(cars[i - 1]));
        }
      }
      if (previous.signal === 2 && current.signal === 2) {
        for (const car of current.cars) {
          const stop = car.dir === 1 ? 1.35 : -5.85;
          const before = previous.cars.find(old => old.id === car.id && old.lane === car.lane);
          const front = car.x * car.dir + halfLength(car);
          if (before && before.x * before.dir + halfLength(before) <= stop + 0.001 && front > stop + 0.01) redLineViolations += 1;
          if (front <= stop && stop - front < 0.3 && car.speed < 0.2 && car.braking > 0.1) stoppedObservations += 1;
        }
      }
      previous = current;
    }
    expect([...phases].sort()).toEqual([0, 1, 2]);
    expect(minimumGap).toBeGreaterThanOrEqual(2.0);
    expect(redLineViolations).toBe(0);
    expect(stoppedObservations).toBeGreaterThan(10);
  });

  it('has 16 finite pedestrians and observes real road crossings during red', () => {
    const sim = createSim();
    let crossingDuringRed = false;
    let validFrames = true;
    for (let tick = 0; tick < 900; tick += 1) {
      const state = frame(sim);
      validFrames &&= state.peds.length === 16 && state.peds.every(ped => [ped.x, ped.z, ped.yaw, ped.speed].every(Number.isFinite));
      crossingDuringRed ||= state.signal === 2 && state.peds.some(ped => ped.state === 2 && ped.z > -4.6 && ped.z < 4.6 && ped.x >= 2.6 && ped.x <= 4.6);
      sim.step(1 / 30);
    }
    expect(validFrames).toBe(true);
    expect(crossingDuringRed).toBe(true);
  });
});

describe('water, precipitation and events', () => {
  it('propagates a real ripple and damps it without out-of-grid samples', () => {
    const sim = createSim();
    sim.set_auto(false);
    sim.set_weather(0);
    advance(sim, 15);
    sim.set_seed(4821); // Fresh flat grid, preserving the now-settled clear weather.
    expect(sim.waves()).toHaveLength(96 * 40);
    expect(maxAmplitude(sim.waves())).toBe(0);
    expect(sim.wave_at(3, 12)).toBe(0);
    sim.add_ripple(0, 12, 1);
    sim.step(1 / 60);
    expect(Math.abs(sim.wave_at(0, 12))).toBeGreaterThan(0.1);
    const peak = maxAmplitude(sim.waves());
    let propagated = 0;
    for (let i = 0; i < 45; i += 1) {
      sim.step(1 / 60);
      propagated = Math.max(propagated, Math.abs(sim.wave_at(3, 12)));
    }
    expect(propagated).toBeGreaterThan(0.005);
    advance(sim, 20);
    expect(maxAmplitude(sim.waves())).toBeLessThan(peak * 0.15);
    expect(sim.waves().every(value => Number.isFinite(value) && Math.abs(value) <= 1)).toBe(true);
    for (const [x, z] of [[-25, 12], [25, 12], [0, 7], [0, 28]]) expect(sim.wave_at(x, z)).toBe(0);
  });

  it('exports finite rain/snow XYZ buffers within bounds and advances both', () => {
    const sim = createSim();
    const rain = sim.rain_positions();
    const snow = sim.snow_positions();
    advance(sim, 1);
    const checkBounds = (positions: Float32Array, count: number, top: number): void => {
      expect(positions).toHaveLength(count * 3);
      expect(positions.every((value, index) => Number.isFinite(value) && (index % 3 === 0 ? value >= -34 && value <= 34 : index % 3 === 1 ? value >= 0 && value <= top : value >= -14 && value <= 24))).toBe(true);
    };
    checkBounds(rain, 1400, 26);
    checkBounds(snow, 700, 24);
    checkBounds(sim.rain_positions(), 1400, 26);
    checkBounds(sim.snow_positions(), 700, 24);
    expect(sim.rain_positions()).not.toEqual(rain);
    expect(sim.snow_positions()).not.toEqual(snow);
  });

  it('forces cat/UFO/surge events, advances progress and rejects active or paused requests', () => {
    const sim = createSim();
    expect(sim.force_event(1)).toBe(true);
    expect(frame(sim).event).toMatchObject({ kind: 'cat', progress: 0 });
    expect(sim.force_event(0)).toBe(false);
    advance(sim, 1);
    expect(frame(sim).event?.progress).toBeCloseTo(1 / 3.6, 4);
    sim.set_paused(true);
    const event = frame(sim).event;
    advance(sim, 1);
    expect(frame(sim).event).toEqual(event);
    sim.set_paused(false);
    advance(sim, 3);
    expect(frame(sim).event).toBeNull();
    sim.set_paused(true); // No active event: rejection is specifically due to pause.
    expect(sim.force_event(0)).toBe(false);
    sim.set_paused(false);
    expect(sim.force_event(0)).toBe(true);
    expect(frame(sim).event?.kind).toBe('ufo');
    advance(sim, 11.1);
    expect(sim.force_event(2)).toBe(true);
    expect(frame(sim).event?.kind).toBe('surge');
    advance(sim, 2.5);
    expect(frame(sim).event).toBeNull();
    expect(sim.force_event(255)).toBe(false);
  });

  it('regenerates the block/resettable simulation while preserving environment, auto and pause', () => {
    const sim = createSim();
    sim.set_time(5.8);
    sim.set_auto(false);
    sim.set_weather(3);
    sim.set_palette(2); // Palette has a setter but no getter/serialized field in the public ABI.
    advance(sim, 0.3);
    sim.add_ripple(0, 12, 1);
    sim.force_event(1);
    sim.set_paused(true);
    const before = frame(sim);
    sim.set_seed(7391);
    expect(block(sim).seed).toBe(7391);
    expect(frame(sim)).toMatchObject({ hour: before.hour, timeAuto: false, weather: before.weather, wetness: before.wetness, event: null });
    expect(maxAmplitude(sim.waves())).toBe(0);
    const paused = sim.frame_json();
    sim.step(0.1);
    expect(sim.frame_json()).toBe(paused);
    sim.set_paused(false);
    advance(sim, 3);
    expect(frame(sim).hour).toBe(before.hour);
    expect(frame(sim).weather.snow).toBeGreaterThan(0.95);
    sim.set_auto(true);
    sim.set_seed(4821);
    expect(frame(sim).timeAuto).toBe(true);
    sim.step(0.1);
    expect(frame(sim).hour).toBeGreaterThan(before.hour);
  });
});
