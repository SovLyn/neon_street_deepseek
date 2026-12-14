use std::f64::consts::TAU;

use serde::Serialize;

use crate::{
    block::Block,
    events::{EventFrame, Events},
    pedestrians::{Ped, Pedestrians},
    traffic::{Car, Signal, Traffic},
    water::Water,
    weather::{Precipitation, Weather, Weights},
};

const DEFAULT_HOUR: f64 = 22.7;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Frame<'a> {
    hour: f32,
    night: f32,
    neon: f32,
    window_lit: f32,
    traffic_density: f32,
    wetness: f32,
    weather: Weights,
    signal: u8,
    signal_remain: f32,
    event: Option<EventFrame>,
    time_auto: bool,
    cars: &'a [Car],
    peds: &'a [Ped],
}

pub(crate) struct Sim {
    hour: f64,
    pub(crate) time_auto: bool,
    pub(crate) paused: bool,
    pub(crate) palette: u8,
    pub(crate) weather: Weather,
    pub(crate) water: Water,
    pub(crate) precipitation: Precipitation,
    pub(crate) events: Events,
    block: Block,
    signal: Signal,
    traffic: Traffic,
    pedestrians: Pedestrians,
}

impl Sim {
    pub(crate) fn new(seed: u32) -> Self {
        Self {
            hour: DEFAULT_HOUR,
            time_auto: true,
            paused: false,
            palette: 0,
            weather: Weather::new(),
            block: Block::generate(seed),
            signal: Signal::new(),
            traffic: Traffic::new(seed, density(night_at(DEFAULT_HOUR))),
            pedestrians: Pedestrians::new(seed),
            water: Water::new(seed),
            precipitation: Precipitation::new(seed),
            events: Events::new(seed),
        }
    }

    pub(crate) fn set_seed(&mut self, seed: u32) {
        self.block = Block::generate(seed);
        self.signal = Signal::new();
        self.traffic = Traffic::new(seed, density(night_at(self.hour)));
        self.pedestrians = Pedestrians::new(seed);
        self.water = Water::new(seed);
        self.precipitation = Precipitation::new(seed);
        self.events = Events::new(seed);
    }

    pub(crate) fn set_time(&mut self, hour: f32) {
        if hour.is_finite() {
            self.hour = wrap_hour(f64::from(hour));
        }
    }

    pub(crate) fn step(&mut self, dt: f32) {
        if self.paused || dt.is_nan() || dt <= 0.0 {
            return;
        }
        let dt = f64::from(dt.min(0.1));
        if self.time_auto {
            self.hour = wrap_hour(self.hour + dt * 0.08);
        }
        self.weather.advance(dt as f32);
        self.precipitation.advance(dt as f32);
        self.water.advance(dt, self.weather.weights.rain);
        self.events.advance(dt);

        let density = density(night_at(self.hour));
        let mut remaining = dt;
        while remaining > 0.0 {
            // Split precisely at light changes so agents never travel on a
            // stale signal. Small motion ticks constrain integration error.
            let motion_dt = remaining.min(1.0 / 30.0).min(self.signal.remaining);
            self.pedestrians.advance(motion_dt as f32, &self.signal);
            self.traffic.advance(
                motion_dt as f32,
                &self.signal,
                density,
                self.pedestrians.crossing(),
            );
            self.signal.advance(motion_dt);
            remaining -= motion_dt;
        }
    }

    pub(crate) fn block_json(&self) -> String {
        serde_json::to_string(&self.block).expect("infallible block serialization")
    }

    pub(crate) fn frame_json(&self) -> String {
        let night = night_at(self.hour);
        let frame = Frame {
            hour: (self.hour as f32).min(23.999_998),
            night,
            neon: 0.38 + 0.62 * night,
            window_lit: 0.12 + 0.42 * night,
            traffic_density: density(night),
            wetness: self.weather.wetness,
            weather: self.weather.weights,
            signal: self.signal.phase,
            signal_remain: self.signal.remaining as f32,
            event: self.events.frame(),
            time_auto: self.time_auto,
            cars: self.traffic.cars(),
            peds: self.pedestrians.frames(),
        };
        // Serialize borrowed agent slices directly into one pre-sized allocation.
        let mut json = Vec::with_capacity(6_144);
        serde_json::to_writer(&mut json, &frame).expect("infallible frame serialization");
        String::from_utf8(json).expect("serde_json emits UTF-8")
    }
}

fn wrap_hour(hour: f64) -> f64 {
    let wrapped = hour.rem_euclid(24.0);
    if wrapped < 24.0 { wrapped } else { 0.0 }
}

fn night_at(hour: f64) -> f32 {
    let elevation = ((hour - 6.0) / 24.0 * TAU).sin();
    let t = ((elevation + 0.18) / 0.40).clamp(0.0, 1.0);
    (1.0 - t * t * (3.0 - 2.0 * t)) as f32
}

fn density(night: f32) -> f32 {
    0.42 + 0.40 * night
}
