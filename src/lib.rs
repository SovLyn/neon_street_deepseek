//! Procedural diorama and native-testable simulation behind the browser ABI.

mod block;
mod events;
mod pedestrians;
mod rng;
mod sim;
mod traffic;
mod water;
mod weather;
mod world;

use sim::Sim;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct WasmSim {
    sim: Sim,
}

#[wasm_bindgen]
impl WasmSim {
    #[wasm_bindgen(constructor)]
    pub fn new(seed: u32) -> WasmSim {
        Self {
            sim: Sim::new(seed),
        }
    }

    pub fn block_json(&self) -> String {
        self.sim.block_json()
    }

    pub fn frame_json(&self) -> String {
        self.sim.frame_json()
    }

    pub fn step(&mut self, dt: f32) {
        self.sim.step(dt);
    }

    pub fn set_seed(&mut self, seed: u32) {
        self.sim.set_seed(seed);
    }

    pub fn set_time(&mut self, hour: f32) {
        self.sim.set_time(hour);
    }

    pub fn set_auto(&mut self, on: bool) {
        self.sim.time_auto = on;
    }

    pub fn set_weather(&mut self, mode: u8) {
        self.sim.weather.set_target(mode);
    }

    pub fn set_palette(&mut self, id: u8) {
        self.sim.palette = id.min(3);
    }

    pub fn set_paused(&mut self, on: bool) {
        self.sim.paused = on;
    }

    pub fn add_ripple(&mut self, x: f32, z: f32, strength: f32) {
        if !self.sim.paused {
            self.sim.water.add_ripple(x, z, strength);
        }
    }

    pub fn force_event(&mut self, kind: u8) -> bool {
        !self.sim.paused && self.sim.events.force(kind)
    }

    pub fn wave_at(&self, x: f32, z: f32) -> f32 {
        self.sim.water.at(x, z)
    }

    pub fn rain_positions(&self) -> Vec<f32> {
        self.sim.precipitation.rain().to_vec()
    }

    pub fn snow_positions(&self) -> Vec<f32> {
        self.sim.precipitation.snow().to_vec()
    }

    pub fn waves(&self) -> Vec<f32> {
        self.sim.water.heights().to_vec()
    }
}

#[cfg(test)]
mod tests;
