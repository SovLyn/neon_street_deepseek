use crate::{rng::Rng, world::*};

const CELLS: usize = WAVE_COLS * WAVE_ROWS;
const CELL: f32 = 0.5;
const STEP: f64 = 1.0 / 60.0;

pub(crate) struct Water {
    current: Vec<f32>,
    previous: Vec<f32>,
    accumulator: f64,
    rain_credit: f32,
    rain_interval: f32,
    rng: Rng,
}

impl Water {
    pub(crate) fn new(seed: u32) -> Self {
        let mut rng = Rng::new(seed, 4);
        let rain_interval = drop_interval(&mut rng);
        Self {
            current: vec![0.0; CELLS],
            previous: vec![0.0; CELLS],
            accumulator: 0.0,
            rain_credit: 0.0,
            rain_interval,
            rng,
        }
    }

    pub(crate) fn heights(&self) -> &[f32] {
        &self.current
    }

    pub(crate) fn advance(&mut self, dt: f64, rain: f32) {
        // Track wall-clock rain separately; the solver itself can only take two
        // fixed ticks per call. Discard excess whole ticks, not the fractional phase.
        self.rain_credit += dt as f32 * rain;
        while self.rain_credit >= self.rain_interval {
            self.rain_credit -= self.rain_interval;
            self.rain_interval = drop_interval(&mut self.rng);
            let x = self.rng.range(WAVE_X[0], WAVE_X[1]);
            let z = self.rng.range(WAVE_Z[0], WAVE_Z[1]);
            let strength = self.rng.range(0.07, 0.15);
            self.add_ripple(x, z, strength);
        }
        self.accumulator += dt;
        let ticks = (self.accumulator / STEP) as usize;
        self.accumulator -= ticks as f64 * STEP;
        for _ in 0..ticks.min(2) {
            self.tick();
        }
    }

    fn tick(&mut self) {
        // Central differences for height and velocity, with zero height beyond
        // the grid and an absorptive rim. Courant squared .31 is below .5 in 2D.
        let h = &self.current;
        for row in 0..WAVE_ROWS {
            let row_start = row * WAVE_COLS;
            let rim_z = row.min(WAVE_ROWS - 1 - row);
            for col in 0..WAVE_COLS {
                let i = row_start + col;
                let center = h[i];
                let left = if col > 0 { h[i - 1] } else { 0.0 };
                let right = if col + 1 < WAVE_COLS { h[i + 1] } else { 0.0 };
                let above = if row > 0 { h[i - WAVE_COLS] } else { 0.0 };
                let below = if row + 1 < WAVE_ROWS {
                    h[i + WAVE_COLS]
                } else {
                    0.0
                };
                let rim = rim_z.min(col).min(WAVE_COLS - 1 - col);
                let damping = [0.84, 0.91, 0.96, 0.992][rim.min(3)];
                let next = center
                    + damping * (center - self.previous[i])
                    + 0.31 * (left + right + above + below - 4.0 * center);
                self.previous[i] = next.clamp(-1.0, 1.0);
            }
        }
        std::mem::swap(&mut self.current, &mut self.previous);
    }

    pub(crate) fn add_ripple(&mut self, x: f32, z: f32, strength: f32) {
        if !x.is_finite() || !z.is_finite() || !strength.is_finite() {
            return;
        }
        let gx = cell_coord(x, WAVE_X, WAVE_COLS);
        let gz = cell_coord(z, WAVE_Z, WAVE_ROWS);
        let radius = 3.0;
        let col_min = (gx - radius).ceil().max(0.0) as usize;
        let col_max = (gx + radius).floor().min((WAVE_COLS - 1) as f32) as usize;
        let row_min = (gz - radius).ceil().max(0.0) as usize;
        let row_max = (gz + radius).floor().min((WAVE_ROWS - 1) as f32) as usize;
        let strength = strength.clamp(-1.0, 1.0);
        for row in row_min..=row_max {
            for col in col_min..=col_max {
                let d2 = (gx - col as f32).powi(2) + (gz - row as f32).powi(2);
                if d2 > radius * radius {
                    continue;
                }
                let impulse = strength * (-d2 / 2.88).exp();
                let i = row * WAVE_COLS + col;
                // Displace the surface immediately and also impart velocity.
                self.current[i] = (self.current[i] + impulse).clamp(-1.0, 1.0);
                self.previous[i] = (self.previous[i] + 0.65 * impulse).clamp(-1.0, 1.0);
            }
        }
    }

    pub(crate) fn at(&self, x: f32, z: f32) -> f32 {
        if !(WAVE_X[0]..=WAVE_X[1]).contains(&x) || !(WAVE_Z[0]..=WAVE_Z[1]).contains(&z) {
            return 0.0;
        }
        let gx = cell_coord(x, WAVE_X, WAVE_COLS);
        let gz = cell_coord(z, WAVE_Z, WAVE_ROWS);
        let col = gx as usize;
        let row = gz as usize;
        let next_col = (col + 1).min(WAVE_COLS - 1);
        let next_row = (row + 1).min(WAVE_ROWS - 1);
        let u = gx - col as f32;
        let v = gz - row as f32;
        let lerp = |a, b, t| a + (b - a) * t;
        lerp(
            lerp(
                self.current[row * WAVE_COLS + col],
                self.current[row * WAVE_COLS + next_col],
                u,
            ),
            lerp(
                self.current[next_row * WAVE_COLS + col],
                self.current[next_row * WAVE_COLS + next_col],
                u,
            ),
            v,
        )
    }
}

fn cell_coord(value: f32, [min, max]: [f32; 2], count: usize) -> f32 {
    ((value.clamp(min, max) - min) / CELL - 0.5).clamp(0.0, (count - 1) as f32)
}

fn drop_interval(rng: &mut Rng) -> f32 {
    // Poisson rainfall at 18 impulses per second at full rain weight.
    -(1.0 - rng.unit()).max(1.0e-6).ln() / 18.0
}
