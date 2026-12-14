use std::{collections::BTreeSet, f32::consts::FRAC_PI_2};

use serde_json::{Value, from_str};

use crate::{
    WasmSim,
    events::{EventKind, Events},
    pedestrians::Pedestrians,
    traffic::{GREEN, RED, Signal, Traffic, YELLOW},
    water::Water,
    world::*,
};

fn keys(v: &Value, expected: &str) {
    let actual: BTreeSet<_> = v.as_object().unwrap().keys().map(String::as_str).collect();
    assert_eq!(actual, expected.split_whitespace().collect());
}

fn n(v: &Value, key: &str) -> f32 {
    v[key].as_f64().unwrap() as f32
}

fn u(v: &Value, key: &str) -> usize {
    v[key].as_u64().unwrap() as usize
}

fn near(actual: f32, expected: f32, tolerance: f32) {
    assert!(
        (actual - expected).abs() <= tolerance,
        "got {actual}, expected {expected} ± {tolerance}"
    );
}

fn bounded(x: f32, min: f32, max: f32) {
    assert!((min..=max).contains(&x), "{x} outside [{min}, {max}]");
}

fn frame(sim: &WasmSim) -> Value {
    from_str(&sim.frame_json()).unwrap()
}

#[test]
fn identical_seeds_reproduce_initial_block_and_buffers() {
    let a = WasmSim::new(0);
    let mut b = WasmSim::new(0);
    let c = WasmSim::new(u32::MAX);
    assert_eq!(a.block_json(), b.block_json());
    assert_eq!(a.frame_json(), b.frame_json());
    assert_eq!(a.rain_positions(), b.rain_positions());
    assert_eq!(a.snow_positions(), b.snow_positions());
    let a_plan: Value = from_str(&a.block_json()).unwrap();
    let c_plan: Value = from_str(&c.block_json()).unwrap();
    assert_ne!(a_plan["buildings"], c_plan["buildings"]);
    assert_ne!(a_plan["signs"], c_plan["signs"]);
    assert_ne!(a.frame_json(), c.frame_json());
    assert_ne!(a.rain_positions(), c.rain_positions());
    assert_ne!(a.snow_positions(), c.snow_positions());
    b.step(0.1);
    b.set_seed(0);
    assert_eq!(a.block_json(), b.block_json());
    assert_eq!(a.rain_positions(), b.rain_positions());
}

#[test]
fn block_schema_and_geometry_across_seed_space() {
    use crate::block::Block;
    for seed in (0..1_024u32)
        .map(|s| s.wrapping_mul(2_654_435_761))
        .chain([4821, u32::MAX])
    {
        let block = serde_json::to_value(Block::generate(seed)).unwrap();
        keys(&block, "seed buildings signs lamps props boats");
        assert_eq!(block["seed"], seed);
        let buildings = block["buildings"].as_array().unwrap();
        assert!((7..=8).contains(&buildings.len()));
        let mut right = -30.0;
        let mut towers = 0;
        for (i, b) in buildings.iter().enumerate() {
            keys(
                b,
                "id x width depth height floors style facadeRole trimRole windowCols windowRows seed roofProps",
            );
            assert_eq!(u(b, "id"), i);
            let (floors, width, depth, height, x) = (
                n(b, "floors"),
                n(b, "width"),
                n(b, "depth"),
                n(b, "height"),
                n(b, "x"),
            );
            let left = x - width / 2.0;
            bounded(left - right, -0.000_02, 1.3);
            if i == 0 {
                near(left, -30.0, 0.000_02);
            }
            right = x + width / 2.0;
            bounded(depth, 8.0, 11.5);
            near(height, 3.8 + (floors - 1.0) * 2.9 + 0.45, 0.000_01);
            let (floors_range, width_range) = match u(b, "style") {
                0 => {
                    towers += 1;
                    assert!([2, 5].contains(&i));
                    assert!(
                        [&buildings[i - 1], &buildings[i + 1]]
                            .iter()
                            .any(|b| n(b, "floors") <= 4.0)
                    );
                    ([4.0, 5.0], [7.5, 9.5])
                }
                1 => ([2.0, 3.0], [6.5, 9.0]),
                2 => ([3.0, 4.0], [4.5, 6.0]),
                3 => ([3.0, 4.0], [6.5, 8.5]),
                style => panic!("unexpected {style}"),
            };
            bounded(floors, floors_range[0], floors_range[1]);
            bounded(width, width_range[0], width_range[1]);
            assert!(u(b, "facadeRole") < 3 && u(b, "trimRole") < 5);
            assert_eq!(u(b, "windowRows"), u(b, "floors"));
            assert_eq!(
                u(b, "windowCols"),
                (((width - 1.6) / 1.55).floor() as usize).clamp(2, 6)
            );
            assert!(u(b, "seed") <= u32::MAX as usize);
            let roof_props = b["roofProps"].as_array().unwrap();
            assert!((1..=4).contains(&roof_props.len()));
            for r in roof_props {
                keys(r, "kind x z scale");
                assert!(["tank", "ac", "antenna", "vent"].contains(&r["kind"].as_str().unwrap()));
                assert!(n(r, "x").abs() <= width / 2.0 - 0.8 + 0.000_01);
                assert!(n(r, "z").abs() <= depth / 2.0 - 0.8 + 0.000_01);
                bounded(n(r, "scale"), 0.7, 1.3);
            }
        }
        near(right, 30.0, 0.000_02);
        assert!((1..=2).contains(&towers));

        let signs = block["signs"].as_array().unwrap();
        assert!((10..=14).contains(&signs.len()));
        let mut texts = BTreeSet::new();
        for (i, s) in signs.iter().enumerate() {
            keys(
                s,
                "id buildingId kind style text subtext role x y z width height rotationY",
            );
            assert_eq!(u(s, "id"), i);
            let text = s["text"].as_str().unwrap();
            assert!(texts.insert(text), "duplicate sign: {text}");
            assert!(
                texts.insert(s["subtext"].as_str().unwrap()),
                "duplicate secondary copy"
            );
            assert!(u(s, "style") < 2 && u(s, "role") < 5);
            let b = &buildings[u(s, "buildingId")];
            let dx = (n(s, "x") - n(b, "x")).abs();
            let (width, height, y, z) = (n(s, "width"), n(s, "height"), n(s, "y"), n(s, "z"));
            match s["kind"].as_str().unwrap() {
                "horizontal" => {
                    assert!([1, 3].contains(&u(b, "style")));
                    bounded(width, 5.1, 7.4);
                    bounded(height, 1.62, 1.95);
                    bounded(y, 3.68, 4.12);
                    near(z, -6.82, 0.000_01);
                    assert_eq!(n(s, "rotationY"), 0.0);
                    assert!(dx + width / 2.0 <= n(b, "width") / 2.0);
                }
                "vertical" => {
                    assert!([0, 2].contains(&u(b, "style")));
                    bounded(width, 1.5, 1.75);
                    bounded(y, 5.6, 9.0);
                    near(
                        height,
                        (1.2 + text.chars().count() as f32 * 1.35).min(7.2),
                        0.000_01,
                    );
                    near(dx, n(b, "width") / 2.0 - 0.95, 0.000_01);
                    near(z, -6.2, 0.000_01);
                    near(n(s, "rotationY"), FRAC_PI_2, 0.000_01);
                    assert!(y + height / 2.0 <= n(b, "height"));
                }
                "rooftop" => {
                    assert!([0, 3].contains(&u(b, "style")));
                    bounded(width, 6.8, 8.7);
                    bounded(height, 2.5, 3.0);
                    near(y - height / 2.0 - n(b, "height"), 1.55, 0.000_01);
                    near(z, -8.6, 0.000_01);
                    assert!(width < n(b, "width"));
                    assert_eq!(dx, 0.0);
                    assert_eq!(n(s, "rotationY"), 0.0);
                }
                kind => panic!("unexpected sign kind {kind}"),
            }
        }
        for (text, subtext, sign_kind, style) in [
            ("霓虹旅馆", "NEON HOTEL", "vertical", 0),
            ("深夜面馆", "OPEN LATE · 24H", "horizontal", 1),
            ("NIGHT OWL", "夜行 · SINCE 1987", "rooftop", 0),
        ] {
            let hero = signs.iter().find(|s| s["text"] == text).unwrap();
            assert_eq!(hero["kind"], sign_kind);
            assert_eq!(hero["subtext"], subtext);
            let b = &buildings[u(hero, "buildingId")];
            assert_eq!(u(b, "style"), style);
            if text == "深夜面馆" {
                assert!(n(b, "x").abs() < 7.0);
            } else if text == "霓虹旅馆" {
                assert_eq!(u(hero, "style"), 0);
            }
        }
        assert_street_furniture(&block);
    }
}

fn assert_street_furniture(block: &Value) {
    let lamps = block["lamps"].as_array().unwrap();
    assert_eq!(lamps.len(), 9);
    for (i, (&x, lamp)) in [-27.0, -16.5, -6.0, 13.5, 24.0, -21.0, -9.5, 9.5, 21.0]
        .iter()
        .zip(lamps)
        .enumerate()
    {
        keys(lamp, "id x z side");
        assert_eq!(u(lamp, "id"), i);
        assert_eq!(n(lamp, "x"), x);
        assert_eq!(n(lamp, "side"), if i < 5 { 1.0 } else { -1.0 });
        assert_eq!(n(lamp, "z"), if i < 5 { -5.05 } else { 6.45 });
    }
    let props = block["props"].as_array().unwrap();
    assert!((4..=7).contains(&props.len()));
    for kind in ["hydrant", "utility", "vending", "bench"] {
        assert!(props.iter().any(|p| p["kind"] == kind), "missing {kind}");
    }
    for (i, p) in props.iter().enumerate() {
        keys(p, "id kind x z rotation role");
        assert_eq!(u(p, "id"), i);
        assert!(u(p, "role") < 5);
        assert!(
            ["hydrant", "utility", "vending", "bench", "planter"]
                .contains(&p["kind"].as_str().unwrap())
        );
        let (x, z) = (n(p, "x"), n(p, "z"));
        assert!(!(CROSSWALK[0] - 1.25..=CROSSWALK[1] + 1.25).contains(&x));
        assert!(
            lamps
                .iter()
                .all(|l| (n(l, "x") - x).hypot(n(l, "z") - z) > 1.25)
        );
        assert!(
            SIGNAL_X
                .iter()
                .all(|&sx| (sx - x).hypot(SIGNAL_Z - z) > 1.15)
        );
        for other in &props[0..i] {
            assert!((n(other, "x") - x).hypot(n(other, "z") - z) > 1.8);
        }
    }
    let boats = block["boats"].as_array().unwrap();
    assert!((1..=2).contains(&boats.len()));
    for (i, b) in boats.iter().enumerate() {
        keys(b, "id x z rotation kind");
        assert_eq!(u(b, "id"), i);
        assert!(u(b, "kind") < 3);
        bounded(n(b, "x"), -18.0, 18.0);
        assert!(!(1.0..=7.0).contains(&n(b, "x")));
        bounded(n(b, "z"), 9.6, 10.4);
        assert!(n(b, "rotation").abs() <= 0.15);
    }
    if boats.len() == 2 {
        assert!((n(&boats[0], "x") - n(&boats[1], "x")).abs() >= 13.0);
    }
}

#[test]
fn frame_schema_defaults_and_wrapping_as_clock_advances() {
    let mut sim = WasmSim::new(4821);
    let f = frame(&sim);
    keys(
        &f,
        "hour night neon windowLit trafficDensity wetness weather signal signalRemain event timeAuto cars peds",
    );
    keys(&f["weather"], "clear mist rain snow");
    assert_eq!(f["timeAuto"], true);
    assert!(f["event"].is_null());
    near(n(&f, "hour"), 22.7, 0.000_01);
    near(n(&f, "signalRemain"), 6.5, 0.000_01);
    assert_eq!(u(&f, "signal"), 2);
    let cars = f["cars"].as_array().unwrap();
    let peds = f["peds"].as_array().unwrap();
    assert_eq!(cars.len(), 21);
    assert_eq!(peds.len(), 16);
    for c in cars {
        keys(c, "id lane x dir speed kind role braking");
        assert!(u(c, "id") < 32 && u(c, "kind") < 4 && u(c, "role") < 4);
        assert_eq!(n(c, "dir"), f32::from(LANES[u(c, "lane")].0));
    }
    for (i, p) in peds.iter().enumerate() {
        keys(p, "id x z yaw speed state kind umbrella");
        assert_eq!(u(p, "id"), i);
        assert_eq!(u(p, "state"), 0);
        assert!(u(p, "kind") < 3 && u(p, "umbrella") < 3);
    }
    sim.set_time(23.996);
    sim.step(10.0); // Must clamp to .1 s, advancing only .008 hours.
    near(n(&frame(&sim), "hour"), 0.004, 0.000_01);
    sim.set_auto(false);
    sim.set_time(-1.0);
    sim.step(0.1);
    assert_eq!(n(&frame(&sim), "hour"), 23.0);
    sim.set_time(48.0);
    assert_eq!(n(&frame(&sim), "hour"), 0.0);
    sim.set_time(-f32::EPSILON);
    assert!(n(&frame(&sim), "hour") < 24.0);
    let before = sim.frame_json();
    sim.set_time(f32::INFINITY);
    sim.set_time(f32::NAN);
    sim.step(f32::NAN);
    sim.step(-1.0);
    assert_eq!(before, sim.frame_json());
}

#[test]
fn lighting_and_density_follow_elevation_smoothstep() {
    let mut sim = WasmSim::new(31);
    // At 6 h and 18 h the elevation is zero, so smoothstep is evaluated at .45.
    for (hour, night) in [
        (0.0, 1.0),
        (6.0, 0.57475),
        (9.0, 0.0),
        (12.0, 0.0),
        (18.0, 0.57475),
        (22.0, 1.0),
    ] {
        sim.set_time(hour);
        let f = frame(&sim);
        near(n(&f, "night"), night, 0.000_01);
        near(n(&f, "neon"), 0.38 + 0.62 * night, 0.000_01);
        near(n(&f, "windowLit"), 0.12 + 0.42 * night, 0.000_01);
        near(n(&f, "trafficDensity"), 0.42 + 0.40 * night, 0.000_01);
    }
}

#[test]
fn weather_weights_and_wetness_ease_independently() {
    let mut sim = WasmSim::new(55);
    let initial = frame(&sim);
    assert_eq!(n(&initial, "wetness"), 1.0);
    assert_eq!(n(&initial["weather"], "rain"), 1.0);
    sim.set_weather(0);
    assert_eq!(frame(&sim)["weather"], initial["weather"]);
    for _ in 0..25 {
        sim.step(0.1);
    }
    let clear = frame(&sim);
    near(
        n(&clear["weather"], "clear"),
        1.0 - (-3.0_f32).exp(),
        0.000_02,
    );
    near(
        n(&clear, "wetness"),
        0.18 + 0.82 * (-0.875_f32).exp(),
        0.000_02,
    );
    for (mode, name, target) in [
        (1, "mist", 0.55),
        (3, "snow", 0.62),
        (2, "rain", 1.0),
        (0, "clear", 0.18),
    ] {
        sim.set_weather(mode);
        sim.set_weather(255); // Invalid modes must not replace the current target.
        // Exercise the same pure weather updater without unrelated solver work.
        for _ in 0..300 {
            sim.sim.weather.advance(0.1);
        }
        let next = frame(&sim);
        near(n(&next["weather"], name), 1.0, 0.000_01);
        near(n(&next, "wetness"), target, 0.000_05);
        near(
            ["clear", "mist", "rain", "snow"]
                .iter()
                .map(|key| n(&next["weather"], key))
                .sum(),
            1.0,
            0.000_01,
        );
    }
}

#[test]
fn traffic_respects_signal_stop_bumpers_and_lane_spacing() {
    let dt = 1.0 / 30.0;
    for seed in [0, 1, 2, 31, 4821, u32::MAX]
        .into_iter()
        .chain((1..=24u32).map(|i| i.wrapping_mul(0x6FD1_5A12)))
    {
        let mut traffic = Traffic::new(seed, 0.82);
        let mut signal = Signal::new();
        let mut stopped = [false; 4];
        let mut moving_green = [false; 4];
        let mut phases = Vec::new();
        for _ in 0..3_600 {
            let tick = signal.remaining.min(dt);
            traffic.advance(tick as f32, &signal, 0.82, false);
            signal.advance(tick);
            if phases.last() != Some(&signal.phase) {
                phases.push(signal.phase);
                if phases.len() == 2 {
                    near(signal.remaining as f32, 12.5, 0.000_01);
                } else if phases.len() == 3 {
                    near(signal.remaining as f32, 2.3, 0.000_01);
                } else if phases.len() == 4 {
                    near(signal.remaining as f32, 11.2, 0.000_01);
                }
            }
            let cars = traffic.cars();
            assert!(cars.len() <= 26);
            assert_eq!(
                cars.iter().map(|c| c.id).collect::<BTreeSet<_>>().len(),
                cars.len()
            );
            for car in cars {
                let i = usize::from(car.lane);
                bounded(car.x, -41.5, 41.5);
                bounded(car.speed, 0.0, LANES[i].1 + 0.000_01);
                bounded(car.braking, 0.0, 1.0);
                let half = car.half_length();
                let (front, rear) = if car.dir == 1 {
                    (car.x + half, car.x - half)
                } else {
                    (car.x - half, car.x + half)
                };
                if signal.phase == RED {
                    if car.dir == 1 && rear < 5.0 {
                        assert!(
                            front <= 1.350_01,
                            "seed {seed}: eastbound car {front} / {rear} at red with {} remaining",
                            signal.remaining
                        );
                    } else if car.dir == -1 && rear > 2.2 {
                        assert!(
                            front >= 5.849_99,
                            "seed {seed}: westbound car {front} / {rear} at red with {} remaining",
                            signal.remaining
                        );
                    }
                    let stop = if car.dir == 1 { 1.35 } else { 5.85 };
                    stopped[i] |=
                        (front - stop).abs() < 0.06 && car.speed < 0.05 && car.braking > 0.5;
                }
                if signal.phase == GREEN && (2.2..5.0).contains(&car.x) {
                    moving_green[i] |= car.speed > 1.0;
                }
                for other in cars.iter().filter(|c| c.id > car.id && c.lane == car.lane) {
                    assert!((other.x - car.x).abs() >= 2.2 + half + other.half_length() - 0.000_02);
                }
            }
        }
        assert_eq!(&phases[..6], &[RED, GREEN, YELLOW, RED, GREEN, YELLOW]);
        assert!(
            stopped.into_iter().all(|yes| yes),
            "no full red stop in some lanes (seed {seed}): {stopped:?}"
        );
        assert!(moving_green.into_iter().all(|yes| yes));
    }
}

#[test]
fn density_affects_preload_and_sustained_traffic_counts() {
    let sample = |density| {
        let mut traffic = Traffic::new(4821, density);
        let mut signal = Signal::new();
        let initial = traffic.cars().len();
        let (mut total, mut samples) = (0, 0);
        for i in 0..4_500 {
            let dt = signal.remaining.min(1.0 / 20.0);
            traffic.advance(dt as f32, &signal, density, false);
            signal.advance(dt);
            if i >= 1_000 {
                total += traffic.cars().len();
                samples += 1;
            }
        }
        (initial, total as f32 / samples as f32)
    };
    let (day_initial, day) = sample(0.42);
    let (night_initial, night) = sample(0.82);
    assert_eq!((day_initial, night_initial), (11, 21));
    assert!(night > day + 4.0, "day avg {day}, night avg {night}");
    assert!(day > 5.0 && night <= 26.0);
}

#[test]
fn pedestrians_wait_start_on_red_and_finish_after_green() {
    let mut peds = Pedestrians::new(4821);
    let mut signal = Signal::new();
    let mut waited = false;
    let mut started = [false; 2];
    let mut completed = false;
    let mut after_green = false;
    let mut wrapped = false;
    for _ in 0..8_000 {
        let dt = signal.remaining.min(1.0 / 30.0);
        let before = peds.frames().to_vec();
        peds.advance(dt as f32, &signal);
        for (prev, now) in before.iter().zip(peds.frames()) {
            assert_eq!(prev.id, now.id);
            bounded(now.x, -27.0, 27.0);
            bounded(now.z, -5.6, 6.15);
            if prev.state == 0 && now.state == 1 {
                assert_eq!(signal.phase, RED);
                assert_eq!(now.speed, 0.0);
                waited = true;
            }
            if prev.state == 1 && now.state == 2 {
                assert_eq!(signal.phase, RED);
                started[usize::from(now.z > 0.0)] = true;
            }
            if now.state == 2 {
                bounded(now.x, 2.6, 4.6);
                assert_eq!(now.x, prev.x);
                assert!(now.yaw == 0.0 || now.yaw == std::f32::consts::PI);
                if prev.state == 2 {
                    near((now.z - prev.z).abs(), now.speed * dt as f32, 0.000_001);
                }
                after_green |= signal.phase == GREEN;
            }
            if prev.state == 2 && now.state == 0 {
                assert!(now.z < -5.4 || now.z > 5.9);
                completed = true;
            }
            if now.state == 0 {
                bounded(now.speed, 0.7, 1.25);
                near(now.yaw.abs(), FRAC_PI_2, 0.000_01);
                wrapped |= (now.x - prev.x).abs() > 50.0;
            }
        }
        signal.advance(dt);
    }
    assert!(waited && completed && after_green && wrapped);
    assert_eq!(started, [true, true]);
}

#[test]
fn vehicles_yield_until_a_crossing_pedestrian_reaches_the_sidewalk() {
    let mut peds = Pedestrians::new(4821);
    let mut signal = Signal::new();
    let mut traffic = Traffic::new(4821, 0.82);
    let mut clearing_on_green = false;
    let mut resumed = false;
    for _ in 0..1_200 {
        let dt = signal.remaining.min(1.0 / 30.0);
        peds.advance(dt as f32, &signal);
        traffic.advance(dt as f32, &signal, 0.82, peds.crossing());
        if peds.crossing() {
            clearing_on_green |= signal.phase == GREEN;
            for car in traffic.cars() {
                let half = car.half_length();
                assert!(car.x + half <= CROSSWALK[0] || car.x - half >= CROSSWALK[1]);
            }
        } else if clearing_on_green && signal.phase == GREEN {
            resumed |= traffic
                .cars()
                .iter()
                .any(|c| (2.2..5.0).contains(&c.x) && c.speed >= 1.0);
        }
        signal.advance(dt);
    }
    assert!(clearing_on_green && resumed);
}

#[test]
fn wave_impulse_propagates_and_decays_with_safe_bilinear_sampling() {
    let mut water = Water::new(11);
    let x = 0.25;
    let z = 12.65;
    let offset = 3.5;
    assert_eq!(water.heights().len(), WAVE_COLS * WAVE_ROWS);
    water.add_ripple(x, z, 0.8);
    near(water.at(x, z), 0.8, 0.000_01);
    near(
        water.at(x + 0.25, z),
        (water.at(x, z) + water.at(x + 0.5, z)) * 0.5,
        0.000_01,
    );
    assert_eq!(water.at(x + offset, z), 0.0);
    for _ in 0..12 {
        water.advance(1.0 / 60.0, 0.0);
    }
    assert!(water.at(x + offset, z).abs() > 0.01);
    for _ in 0..1_080 {
        water.advance(1.0 / 60.0, 0.0);
    }
    assert!(water.heights().iter().all(|h| h.abs() < 0.015));
    water.add_ripple(f32::MAX, -1_000.0, f32::MAX);
    assert!(water.at(24.0, 7.4) > 0.8);
    assert_eq!(water.at(24.001, 7.4), 0.0);
    assert_eq!(water.at(0.0, 27.401), 0.0);
    assert_eq!(water.at(f32::NAN, f32::INFINITY), 0.0);
    water.add_ripple(f32::NAN, 0.0, 1.0);
    water.add_ripple(0.0, 12.0, f32::NAN);
    assert!(water.heights().iter().all(|h| (-1.0..=1.0).contains(h)));
}

#[test]
fn wave_update_is_fixed_rate_capped_and_rain_driven() {
    let (mut a, mut b) = (Water::new(1), Water::new(1));
    a.add_ripple(0.25, 12.65, 0.8);
    b.add_ripple(0.25, 12.65, 0.8);
    for _ in 0..4 {
        a.advance(1.0 / 120.0, 0.0);
    }
    b.advance(0.1, 0.0);
    assert_eq!(a.heights(), b.heights());
    a.advance(1.0 / 60.0, 0.0);
    b.advance(1.0 / 60.0, 0.0);
    assert_eq!(a.heights(), b.heights());
    let (mut rainy, mut dry) = (Water::new(99), Water::new(99));
    for _ in 0..120 {
        rainy.advance(1.0 / 60.0, 1.0);
        dry.advance(1.0 / 60.0, 0.0);
    }
    assert!(dry.heights().iter().all(|&h| h == 0.0));
    assert!(rainy.heights().iter().filter(|&&h| h.abs() > 0.001).count() > 20);
}

#[test]
fn precipitation_moves_at_expected_speeds_and_wraps() {
    let mut sim = WasmSim::new(4821);
    let (mut rain, mut snow) = (sim.rain_positions(), sim.snow_positions());
    assert_eq!(rain.len(), 1400 * 3);
    assert_eq!(snow.len(), 700 * 3);
    let (mut wrapped_rain, mut wrapped_snow) = (false, false);
    for _ in 0..40 {
        sim.sim.precipitation.advance(0.1);
        let (new_rain, new_snow) = (sim.rain_positions(), sim.snow_positions());
        for (old, new) in rain.chunks_exact(3).zip(new_rain.chunks_exact(3)) {
            bounded(new[0], -34.0, 34.0);
            bounded(new[1], 0.0, 26.0);
            bounded(new[2], -14.0, 24.0);
            wrapped_rain |= old[1] < new[1];
            bounded((old[1] - new[1]).rem_euclid(26.0), 1.599_99, 2.400_01);
            near((old[0] - new[0]).rem_euclid(68.0), 0.08, 0.000_01);
            near((new[2] - old[2]).rem_euclid(38.0), 0.03, 0.000_01);
        }
        for (old, new) in snow.chunks_exact(3).zip(new_snow.chunks_exact(3)) {
            bounded(new[0], -34.0, 34.0);
            bounded(new[1], 0.0, 24.0);
            bounded(new[2], -14.0, 24.0);
            wrapped_snow |= old[1] < new[1];
            bounded((old[1] - new[1]).rem_euclid(24.0), 0.079_99, 0.160_01);
        }
        rain = new_rain;
        snow = new_snow;
    }
    assert!(wrapped_rain && wrapped_snow);
}

#[test]
fn scheduler_first_delay_duration_idle_gaps_and_no_repeat() {
    let mut scheduler = Events::new(4821);
    let mut replay = Events::new(4821);
    let (mut last, mut started) = (None, 0.0);
    let mut ended = 0.0;
    let mut count = 0;
    for tick in 1..20_000 {
        let now = tick as f32 * 0.025;
        scheduler.advance(0.025);
        replay.advance(0.025);
        if let Some(e) = scheduler.frame() {
            let same = replay.frame().unwrap();
            assert_eq!(
                (e.kind, e.progress, e.variant),
                (same.kind, same.progress, same.variant)
            );
            bounded(e.progress, 0.0, 1.0);
            if started == 0.0 {
                bounded(
                    now - ended,
                    if count == 0 { 18.0 } else { 33.975 },
                    if count == 0 { 30.025 } else { 62.025 },
                );
                assert_ne!(last, Some(e.kind));
                last = Some(e.kind);
                started = now;
                count += 1;
            }
        } else if started != 0.0 {
            let duration = match last.unwrap() {
                EventKind::Ufo => 11.0,
                EventKind::Cat => 3.6,
                EventKind::Surge => 2.4,
            };
            near(now - started, duration, 0.026);
            ended = now;
            started = 0.0;
        }
    }
    assert!(count >= 7);
}

#[test]
fn forced_events_use_contract_and_pause_freezes_all_simulation() {
    let mut sim = WasmSim::new(4);
    assert!(!sim.force_event(255));
    assert!(sim.force_event(1));
    let active = frame(&sim)["event"].clone();
    keys(&active, "kind progress variant");
    assert_eq!(active["kind"], "cat");
    assert_eq!(n(&active, "progress"), 0.0);
    assert!(u(&active, "variant") <= u32::MAX as usize);
    assert!(!sim.force_event(2));
    sim.step(0.1);
    near(n(&frame(&sim)["event"], "progress"), 0.1 / 3.6, 0.000_002);
    sim.set_weather(3);
    sim.set_paused(true);
    let (f, water, rain, snow) = (
        sim.frame_json(),
        sim.waves(),
        sim.rain_positions(),
        sim.snow_positions(),
    );
    sim.add_ripple(0.0, 13.0, 1.0);
    for _ in 0..500 {
        sim.step(0.1);
    }
    assert_eq!(sim.frame_json(), f);
    assert_eq!(sim.waves(), water);
    assert_eq!(sim.rain_positions(), rain);
    assert_eq!(sim.snow_positions(), snow);
    sim.set_paused(false);
    for _ in 0..35 {
        sim.step(0.1);
    }
    assert!(frame(&sim)["event"].is_null());
    sim.set_paused(true);
    assert!(!sim.force_event(0));
    sim.set_paused(false);
    assert!(sim.force_event(0));
    assert_eq!(frame(&sim)["event"]["kind"], "ufo");
}

#[test]
fn reseeding_resets_dynamic_state_but_preserves_the_entire_environment() {
    let mut sim = WasmSim::new(4821);
    let original_block = sim.block_json();
    sim.set_weather(3);
    sim.set_palette(3);
    sim.set_time(12.0);
    sim.set_auto(false);
    for _ in 0..15 {
        sim.step(0.1);
    }
    assert!(sim.force_event(2));
    sim.add_ripple(1.0, 15.0, 0.9);
    assert!(sim.wave_at(1.0, 15.0) > 0.6);
    sim.set_paused(true);
    let initial = frame(&sim);
    sim.set_seed(1776);
    let reset = frame(&sim);
    assert_ne!(sim.block_json(), original_block);
    assert_eq!(sim.block_json(), WasmSim::new(1776).block_json());
    for key in [
        "hour",
        "night",
        "neon",
        "windowLit",
        "trafficDensity",
        "wetness",
        "weather",
        "timeAuto",
    ] {
        assert_eq!(reset[key], initial[key]);
    }
    assert_eq!(sim.sim.palette, 3);
    assert!(sim.sim.paused);
    assert!(reset["event"].is_null());
    assert_eq!(reset["signal"], 2);
    near(n(&reset, "signalRemain"), 6.5, 0.000_01);
    assert_eq!(reset["cars"].as_array().unwrap().len(), 11);
    assert_ne!(reset["cars"], initial["cars"]);
    assert_ne!(reset["peds"], initial["peds"]);
    assert!(sim.waves().iter().all(|&y| y == 0.0));
    assert_eq!(sim.rain_positions(), WasmSim::new(1776).rain_positions());
    assert_eq!(sim.snow_positions(), WasmSim::new(1776).snow_positions());
    let mut expected = Events::new(1776);
    expected.advance(17.9);
    sim.sim.events.advance(17.9);
    assert!(sim.sim.events.frame().is_none());
    expected.advance(12.2);
    sim.sim.events.advance(12.2);
    let e = sim.sim.events.frame().unwrap();
    let reference = expected.frame().unwrap();
    assert_eq!(
        (e.kind, e.progress, e.variant),
        (reference.kind, reference.progress, reference.variant)
    );
    sim.set_paused(false);
    sim.step(0.1);
    assert!(n(&frame(&sim)["weather"], "snow") > n(&reset["weather"], "snow"));
}
