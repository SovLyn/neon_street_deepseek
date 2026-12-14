use std::f32::consts::{FRAC_PI_2, PI};

use serde::Serialize;

use crate::{
    rng::Rng,
    traffic::{RED, Signal},
    world::*,
};

const WALK: u8 = 0;
const WAIT: u8 = 1;
const CROSS: u8 = 2;

#[derive(Clone, Copy, Serialize)]
pub(crate) struct Ped {
    pub(crate) id: u8,
    pub(crate) x: f32,
    pub(crate) z: f32,
    pub(crate) yaw: f32,
    pub(crate) speed: f32,
    pub(crate) state: u8,
    pub(crate) kind: u8,
    pub(crate) umbrella: u8,
}

#[derive(Clone, Copy)]
struct Intent {
    side: usize,
    dir: f32,
    pace: f32,
    cross_x: f32,
    wait: f32,
    willing: bool,
    offset_z: f32,
}

impl Intent {
    fn walk_z(self, side: usize) -> f32 {
        // Use the street-facing side of the south benches, and the clear band
        // between curb fixtures and door-side vending machines on the north.
        PED_Z[side] + self.offset_z - if side == 1 { 0.11 } else { 0.0 }
    }
}

pub(crate) struct Pedestrians {
    frames: [Ped; PED_COUNT],
    intents: [Intent; PED_COUNT],
    rng: Rng,
}

impl Pedestrians {
    pub(crate) fn new(seed: u32) -> Self {
        let mut rng = Rng::new(seed, 6);
        let intents = std::array::from_fn(|i| Intent {
            side: i % 2,
            dir: if i == 0 { 1.0 } else { rng.sign() },
            pace: rng.range(0.7, 1.25),
            cross_x: rng.range(PED_CROSS_X[0], PED_CROSS_X[1]),
            wait: 0.0,
            willing: i == 0 || rng.below(3) == 0,
            offset_z: rng.range(-0.045, 0.045),
        });
        let frames = std::array::from_fn(|i| {
            let intent = intents[i];
            // Stratified sidewalk positions avoid clusters and guarantee that at
            // least one person approaches the crossing during the initial red.
            let t = (i / 2) as f32 + rng.range(0.12, 0.88);
            let x = if i == 0 {
                intent.cross_x - 1.1
            } else {
                PED_X[0] + t * (PED_X[1] - PED_X[0]) / (PED_COUNT / 2) as f32
            };
            Ped {
                id: i as u8,
                x,
                z: intent.walk_z(intent.side),
                yaw: intent.dir * FRAC_PI_2,
                speed: intent.pace,
                state: WALK,
                kind: rng.below(3) as u8,
                umbrella: rng.below(3) as u8,
            }
        });
        Self {
            frames,
            intents,
            rng,
        }
    }

    pub(crate) fn frames(&self) -> &[Ped] {
        &self.frames
    }

    pub(crate) fn crossing(&self) -> bool {
        self.frames.iter().any(|ped| ped.state == CROSS)
    }

    pub(crate) fn advance(&mut self, dt: f32, signal: &Signal) {
        let red = signal.phase == RED;
        for (ped, intent) in self.frames.iter_mut().zip(&mut self.intents) {
            match ped.state {
                WALK => {
                    let x = ped.x + intent.dir * intent.pace * dt;
                    if red
                        && signal.remaining >= 1.5
                        && intent.willing
                        && (intent.cross_x - ped.x) * intent.dir >= 0.0
                        && (intent.cross_x - x) * intent.dir <= 0.0
                    {
                        ped.x = intent.cross_x;
                        ped.state = WAIT;
                        ped.speed = 0.0;
                        intent.wait = self.rng.range(0.38, 1.05);
                        intent.willing = false;
                        ped.yaw = crossing_yaw(intent.side);
                    } else if !(PED_X[0]..=PED_X[1]).contains(&x) {
                        let over = if x > PED_X[1] {
                            x - PED_X[1]
                        } else {
                            PED_X[0] - x
                        };
                        intent.dir = self.rng.sign();
                        intent.pace = self.rng.range(0.7, 1.25);
                        intent.cross_x = self.rng.range(PED_CROSS_X[0], PED_CROSS_X[1]);
                        intent.willing = self.rng.below(3) == 0;
                        ped.x = if intent.dir > 0.0 {
                            PED_X[0] + over
                        } else {
                            PED_X[1] - over
                        };
                        start_walking(ped, *intent);
                    } else {
                        ped.x = x;
                    }
                }
                WAIT => {
                    intent.wait -= dt;
                    if red && intent.wait <= 0.0 {
                        ped.state = CROSS;
                        ped.speed = intent.pace.clamp(1.15, 1.25);
                    }
                }
                _ => {
                    let next_side = 1 - intent.side;
                    let goal = intent.walk_z(next_side);
                    let dz = if intent.side == 0 { 1.0 } else { -1.0 };
                    ped.z += dz * ped.speed * dt;
                    if (goal - ped.z) * dz <= 0.0 {
                        ped.z = goal;
                        intent.side = next_side;
                        intent.dir = self.rng.sign();
                        start_walking(ped, *intent);
                    }
                }
            }
        }
    }
}

fn crossing_yaw(side: usize) -> f32 {
    if side == 0 { 0.0 } else { PI }
}

fn start_walking(ped: &mut Ped, intent: Intent) {
    ped.yaw = intent.dir * FRAC_PI_2;
    ped.state = WALK;
    ped.speed = intent.pace;
}
