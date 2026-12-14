use serde::Serialize;

use crate::{rng::Rng, world::*};

pub(crate) const GREEN: u8 = 0;
pub(crate) const YELLOW: u8 = 1;
pub(crate) const RED: u8 = 2;
const DURATIONS: [f64; 3] = [12.5, 2.3, 11.2];
const ACCEL: f32 = 3.2;
const BRAKE: f32 = 4.8;
const BUMPER_GAP: f32 = 2.2;
// Use WORLD.car.halfLength as the nominal minimum. The rendered sedans,
// vans and taxis in Traffic.ts extend farther (including head/tail lenses).
const HALF_LENGTHS: [f32; 4] = [
    CAR_HALF_LENGTH + 0.14,
    CAR_HALF_LENGTH,
    CAR_HALF_LENGTH + 0.34,
    CAR_HALF_LENGTH + 0.14,
];
const MAX_HALF_LENGTH: f32 = HALF_LENGTHS[2];

pub(crate) struct Signal {
    pub(crate) phase: u8,
    pub(crate) remaining: f64,
}

impl Signal {
    pub(crate) fn new() -> Self {
        Self {
            phase: RED,
            remaining: 6.5,
        }
    }

    pub(crate) fn advance(&mut self, dt: f64) {
        self.remaining -= dt;
        if self.remaining <= 0.0 {
            self.phase = (self.phase + 1) % 3;
            self.remaining += DURATIONS[self.phase as usize];
        }
    }
}

#[derive(Clone, Copy, Serialize)]
pub(crate) struct Car {
    pub(crate) id: u8,
    pub(crate) lane: u8,
    pub(crate) x: f32,
    pub(crate) dir: i8,
    pub(crate) speed: f32,
    pub(crate) kind: u8,
    pub(crate) role: u8,
    pub(crate) braking: f32,
}

impl Car {
    fn q(self) -> f32 {
        self.x * f32::from(self.dir)
    }

    pub(crate) fn half_length(self) -> f32 {
        HALF_LENGTHS[self.kind as usize]
    }
}

struct Lane {
    dir: i8,
    cruise: f32,
    stop_line: f32,
    far_edge: f32,
}

impl Lane {
    fn new(index: usize) -> Self {
        let (dir, cruise) = LANES[index];
        let (stop_line, far_edge) = if dir == 1 {
            (STOP_X[0], CROSSWALK[1])
        } else {
            (-STOP_X[1], -CROSSWALK[0])
        };
        Self {
            dir,
            cruise,
            stop_line,
            far_edge,
        }
    }

    fn stop(&self, half_length: f32) -> f32 {
        self.stop_line - half_length - 0.001
    }

    fn clear(&self, half_length: f32) -> f32 {
        self.far_edge + half_length + 0.05
    }
}

pub(crate) struct Traffic {
    cars: Vec<Car>,
    spawn_in: [f32; 4],
    rng: Rng,
}

impl Traffic {
    pub(crate) fn new(seed: u32, density: f32) -> Self {
        let mut rng = Rng::new(seed, 5);
        let spawn_in = std::array::from_fn(|_| rng.range(0.3, 1.0) * spawn_period(density));
        let mut this = Self {
            cars: Vec::with_capacity(MAX_CARS),
            spawn_in,
            rng,
        };
        let count = (density * 26.0).round() as usize;
        let offset = this.rng.below(4) as usize;
        for index in 0..4 {
            let lane = Lane::new(index);
            let per_lane = count / 4 + usize::from((index + offset) % 4 < count % 4);
            let queued = per_lane.div_ceil(2);
            let mut q = lane.stop(MAX_HALF_LENGTH) - this.rng.range(0.25, 2.0);
            for i in 0..queued {
                let speed = if i == 0 {
                    0.0
                } else {
                    this.rng.range(0.5, lane.cruise * 0.8)
                };
                this.push(index, lane.dir, q, speed);
                q -= this.rng.range(8.4, 12.2);
            }
            let mut q = lane.clear(MAX_HALF_LENGTH) + this.rng.range(1.5, 9.0);
            for _ in queued..per_lane {
                let speed = this.rng.range(lane.cruise * 0.75, lane.cruise);
                this.push(index, lane.dir, q, speed);
                q += this.rng.range(8.0, 10.5);
            }
        }
        this
    }

    pub(crate) fn cars(&self) -> &[Car] {
        &self.cars
    }

    fn push(&mut self, index: usize, dir: i8, q: f32, speed: f32) {
        let used = self
            .cars
            .iter()
            .fold(0u32, |bits, car| bits | (1u32 << car.id));
        let id = (!used).trailing_zeros() as u8;
        debug_assert!((id as usize) < MAX_CARS);
        self.cars.push(Car {
            id,
            lane: index as u8,
            x: q * f32::from(dir),
            dir,
            speed,
            kind: self.rng.below(4) as u8,
            role: self.rng.below(4) as u8,
            braking: if speed == 0.0 { 0.75 } else { 0.0 },
        });
    }

    pub(crate) fn advance(
        &mut self,
        dt: f32,
        signal: &Signal,
        density: f32,
        pedestrians_crossing: bool,
    ) {
        for index in 0..4 {
            let lane = Lane::new(index);
            let mut order = [0; MAX_CARS];
            let mut n = 0;
            for (i, car) in self.cars.iter().enumerate() {
                if usize::from(car.lane) == index {
                    order[n] = i;
                    n += 1;
                }
            }
            let order = &mut order[..n];
            order.sort_unstable_by(|&a, &b| self.cars[b].q().total_cmp(&self.cars[a].q()));
            let mut leader = None;
            for &i in order.iter() {
                // Use the already-updated leader for a hard, non-overlap limit.
                drive(
                    &mut self.cars[i],
                    leader,
                    &lane,
                    signal,
                    dt,
                    pedestrians_crossing,
                );
                leader = Some(self.cars[i]);
            }
            self.spawn_in[index] -= dt;
            if self.spawn_in[index] <= 0.0 {
                let room = leader.is_none_or(|tail| {
                    tail.q() >= -SPAWN_X + tail.half_length() + MAX_HALF_LENGTH + BUMPER_GAP + 1.3
                });
                if room && self.cars.len() < 26.min(MAX_CARS) {
                    self.push(index, lane.dir, -SPAWN_X, lane.cruise * 0.7);
                    self.spawn_in[index] += spawn_period(density) * self.rng.range(0.76, 1.24);
                } else {
                    self.spawn_in[index] = self.rng.range(0.45, 0.85);
                }
            }
        }
        self.cars.retain(|car| car.q() <= SPAWN_X);
    }
}

fn spawn_period(density: f32) -> f32 {
    3.15 / density
}

fn time_to_clear(distance: f32, speed: f32, cruise: f32) -> f32 {
    let ramp_distance = (cruise * cruise - speed * speed).max(0.0) / (2.0 * ACCEL);
    if ramp_distance >= distance {
        ((speed * speed + 2.0 * ACCEL * distance).sqrt() - speed) / ACCEL
    } else {
        ((cruise - speed).max(0.0) / ACCEL) + (distance - ramp_distance) / cruise
    }
}

fn drive(
    car: &mut Car,
    leader: Option<Car>,
    lane: &Lane,
    signal: &Signal,
    dt: f32,
    pedestrians_crossing: bool,
) {
    let q = car.q();
    let speed = car.speed;
    let half_length = car.half_length();
    let (mut limit, mut desired) = if let Some(ahead) = leader {
        let spacing = ahead.half_length() + half_length + BUMPER_GAP;
        let gap = ahead.q() - q;
        (
            ahead.q() - spacing,
            (ahead.speed + (gap - spacing - 1.4) / 1.1).clamp(0.0, lane.cruise),
        )
    } else {
        (f32::INFINITY, lane.cruise)
    };
    // Cars past the line have committed. Do not admit a new one unless it can
    // clear the entire walk, including its rear bumper, before the red phase.
    let stop = lane.stop(half_length);
    if q <= stop {
        let clear = lane.clear(half_length);
        let space = limit >= clear + 1.6;
        let before_red = signal.remaining as f32
            + if signal.phase == GREEN {
                DURATIONS[YELLOW as usize] as f32
            } else {
                0.0
            };
        let clears_in_time = time_to_clear(clear - q, speed, lane.cruise) + 0.12 <= before_red;
        let safely_stops = speed * speed / (2.0 * BRAKE) + speed * dt < stop - q;
        let admitted = !pedestrians_crossing
            && space
            && clears_in_time
            && (signal.phase == GREEN || (signal.phase == YELLOW && !safely_stops));
        if !admitted {
            let distance = (stop - q).max(0.0);
            desired = desired.min((2.0 * BRAKE * distance).sqrt());
            limit = limit.min(stop);
        }
    }
    let mut next_speed = speed + (desired - speed).clamp(-BRAKE * dt, ACCEL * dt);
    let proposed = q + 0.5 * (speed + next_speed) * dt;
    let next_q = proposed.min(limit).max(q);
    if proposed > limit {
        next_speed = next_speed.min((next_q - q) / dt);
    }
    car.x = next_q * f32::from(car.dir);
    car.speed = next_speed;
    let target_brake = ((speed - next_speed) / (BRAKE * dt)).clamp(0.0, 1.0);
    let held = next_speed < 0.16 && limit - next_q < 0.22;
    car.braking += (if held { 0.8 } else { target_brake } - car.braking) * (9.0 * dt).min(1.0);
}
