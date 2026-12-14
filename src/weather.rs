use std::f32::consts::TAU;

use serde::Serialize;

use crate::{rng::Rng, world::*};

#[derive(Clone, Copy, Serialize)]
pub(crate) struct Weights {
    pub(crate) clear: f32,
    pub(crate) mist: f32,
    pub(crate) rain: f32,
    pub(crate) snow: f32,
}

pub(crate) struct Weather {
    pub(crate) weights: Weights,
    pub(crate) wetness: f32,
    target: usize,
}

impl Weather {
    pub(crate) fn new() -> Self {
        Self {
            target: 2,
            weights: Weights {
                clear: 0.0,
                mist: 0.0,
                rain: 1.0,
                snow: 0.0,
            },
            wetness: 1.0,
        }
    }

    pub(crate) fn set_target(&mut self, mode: u8) {
        if mode < 4 {
            self.target = usize::from(mode);
        }
    }

    pub(crate) fn advance(&mut self, dt: f32) {
        // First-order easing reaches 95% of a new mix after 2.5 seconds.
        let blend = -(-1.2 * dt).exp_m1();
        let weights = &mut self.weights;
        for (i, weight) in [
            &mut weights.clear,
            &mut weights.mist,
            &mut weights.rain,
            &mut weights.snow,
        ]
        .into_iter()
        .enumerate()
        {
            *weight += (if i == self.target { 1.0 } else { 0.0 } - *weight) * blend;
        }
        let target = [0.18, 0.55, 1.0, 0.62][self.target];
        self.wetness += (target - self.wetness) * -(-0.35 * dt).exp_m1();
    }
}

pub(crate) struct Precipitation {
    rain: Vec<f32>,
    rain_falls: Vec<f32>,
    snow: Vec<f32>,
    snow_motion: Vec<SnowMotion>,
    snow_phase: f32,
}

struct SnowMotion {
    fall: f32,
    sin: f32,
    cos: f32,
}

impl Precipitation {
    pub(crate) fn new(seed: u32) -> Self {
        let mut rng = Rng::new(seed, 2);
        let mut rain = Vec::with_capacity(RAIN_COUNT * 3);
        let mut rain_falls = Vec::with_capacity(RAIN_COUNT);
        for _ in 0..RAIN_COUNT {
            rain.extend(position(&mut rng, RAIN_TOP));
            rain_falls.push(rng.range(16.0, 24.0));
        }
        let mut snow = Vec::with_capacity(SNOW_COUNT * 3);
        let mut snow_motion = Vec::with_capacity(SNOW_COUNT);
        for _ in 0..SNOW_COUNT {
            snow.extend(position(&mut rng, SNOW_TOP));
            let (sin, cos) = rng.range(0.0, TAU).sin_cos();
            snow_motion.push(SnowMotion {
                fall: rng.range(0.8, 1.6),
                sin,
                cos,
            });
        }
        Self {
            rain,
            rain_falls,
            snow,
            snow_motion,
            snow_phase: 0.0,
        }
    }

    pub(crate) fn rain(&self) -> &[f32] {
        &self.rain
    }

    pub(crate) fn snow(&self) -> &[f32] {
        &self.snow
    }

    pub(crate) fn advance(&mut self, dt: f32) {
        for (p, &fall) in self.rain.chunks_exact_mut(3).zip(&self.rain_falls) {
            p[0] = wrap_once(p[0] - 0.8 * dt, PRECIP_X);
            p[1] = wrap_once(p[1] - fall * dt, [0.0, RAIN_TOP]);
            p[2] = wrap_once(p[2] + 0.3 * dt, PRECIP_Z);
        }
        let (sin, cos) = (self.snow_phase + 0.37 * dt).sin_cos();
        self.snow_phase = wrap_once(self.snow_phase + 0.74 * dt, [0.0, TAU]);
        for (p, drift) in self.snow.chunks_exact_mut(3).zip(&self.snow_motion) {
            let dx = 0.28 * (sin * drift.cos + cos * drift.sin);
            let dz = 0.19 * (cos * drift.cos - sin * drift.sin);
            p[0] = wrap_once(p[0] + dx * dt, PRECIP_X);
            p[1] = wrap_once(p[1] - drift.fall * dt, [0.0, SNOW_TOP]);
            p[2] = wrap_once(p[2] + dz * dt, PRECIP_Z);
        }
    }
}

fn position(rng: &mut Rng, top: f32) -> [f32; 3] {
    [
        rng.range(PRECIP_X[0], PRECIP_X[1]),
        rng.range(0.0, top),
        rng.range(PRECIP_Z[0], PRECIP_Z[1]),
    ]
}

#[inline]
fn wrap_once(value: f32, [min, max]: [f32; 2]) -> f32 {
    if value < min {
        value + (max - min)
    } else if value >= max {
        value - (max - min)
    } else {
        value
    }
}
