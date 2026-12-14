//! Simulation-relevant geometry mirrored from `web/src/constants.ts`.

pub(crate) const BLOCK_X: [f32; 2] = [-30.0, 30.0];
pub(crate) const FRONT_Z: f32 = -7.0;
pub(crate) const DEPTH: [f32; 2] = [8.0, 11.5];
pub(crate) const FLOOR_GROUND: f32 = 3.8;
pub(crate) const FLOOR_UPPER: f32 = 2.9;
pub(crate) const PARAPET: f32 = 0.45;
pub(crate) const CROSSWALK: [f32; 2] = [2.2, 5.0];
pub(crate) const STOP_X: [f32; 2] = [1.35, 5.85];
pub(crate) const SIGNAL_X: [f32; 2] = [6.95, 0.35];
pub(crate) const SIGNAL_Z: f32 = -5.15;
// Lane Z is applied by the renderer from the lane index.
pub(crate) const LANES: [(i8, f32); 4] = [(1, 7.4), (1, 5.6), (-1, 7.4), (-1, 5.6)];
pub(crate) const SPAWN_X: f32 = 41.5;
pub(crate) const CAR_HALF_LENGTH: f32 = 2.1;
pub(crate) const MAX_CARS: usize = 32;
pub(crate) const PED_COUNT: usize = 16;
pub(crate) const PED_Z: [f32; 2] = [-5.55, 6.1];
pub(crate) const PED_X: [f32; 2] = [-27.0, 27.0];
pub(crate) const PED_CROSS_X: [f32; 2] = [2.6, 4.6];
pub(crate) const WAVE_X: [f32; 2] = [-24.0, 24.0];
pub(crate) const WAVE_Z: [f32; 2] = [7.4, 27.4];
pub(crate) const WAVE_COLS: usize = 96;
pub(crate) const WAVE_ROWS: usize = 40;
pub(crate) const RAIN_COUNT: usize = 1400;
pub(crate) const SNOW_COUNT: usize = 700;
pub(crate) const PRECIP_X: [f32; 2] = [-34.0, 34.0];
pub(crate) const PRECIP_Z: [f32; 2] = [-14.0, 24.0];
pub(crate) const RAIN_TOP: f32 = 26.0;
pub(crate) const SNOW_TOP: f32 = 24.0;
pub(crate) const EVENT_FIRST: [f32; 2] = [18.0, 30.0];
pub(crate) const EVENT_GAP: [f32; 2] = [34.0, 62.0];
