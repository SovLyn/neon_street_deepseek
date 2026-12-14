use std::f32::consts::FRAC_PI_2;

use serde::Serialize;

use crate::{rng::Rng, world::*};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Block {
    seed: u32,
    buildings: Vec<Building>,
    signs: Vec<Sign>,
    lamps: [Lamp; 9],
    props: Vec<Prop>,
    boats: Vec<Boat>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Building {
    id: u8,
    x: f32,
    width: f32,
    depth: f32,
    height: f32,
    floors: u8,
    style: u8,
    facade_role: u8,
    trim_role: u8,
    window_cols: u8,
    window_rows: u8,
    seed: u32,
    roof_props: Vec<RoofProp>,
}

#[derive(Serialize)]
struct RoofProp {
    kind: &'static str,
    x: f32,
    z: f32,
    scale: f32,
}

#[derive(Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
enum SignKind {
    Horizontal,
    Vertical,
    Rooftop,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Sign {
    id: u8,
    building_id: u8,
    kind: SignKind,
    style: u8,
    text: &'static str,
    subtext: &'static str,
    role: u8,
    x: f32,
    y: f32,
    z: f32,
    width: f32,
    height: f32,
    rotation_y: f32,
}

#[derive(Serialize)]
struct Lamp {
    id: u8,
    x: f32,
    z: f32,
    side: i8,
}

#[derive(Serialize)]
struct Prop {
    id: u8,
    kind: &'static str,
    x: f32,
    z: f32,
    rotation: f32,
    role: u8,
}

#[derive(Serialize)]
struct Boat {
    id: u8,
    x: f32,
    z: f32,
    rotation: f32,
    kind: u8,
}

const TOWER: u8 = 0;
const SHOP: u8 = 1;
const NARROW: u8 = 2;
const APARTMENT: u8 = 3;

type Parcel = (u8, f32);
const SKELETONS: [[Parcel; 8]; 2] = [
    [
        (APARTMENT, 7.55),
        (NARROW, 5.25),
        (TOWER, 8.85),
        (SHOP, 7.55),
        (SHOP, 7.4),
        (TOWER, 8.75),
        (NARROW, 5.25),
        (APARTMENT, 7.45),
    ],
    [
        (APARTMENT, 7.2),
        (NARROW, 5.25),
        (TOWER, 8.85),
        (SHOP, 7.8),
        (NARROW, 5.25),
        (TOWER, 8.95),
        (SHOP, 7.35),
        (APARTMENT, 7.45),
    ],
];

impl Block {
    pub(crate) fn generate(seed: u32) -> Self {
        let mut rng = Rng::new(seed, 1);
        let buildings = buildings(&mut rng);
        let signs = signs(&buildings, &mut rng);
        let north = [-27.0, -16.5, -6.0, 13.5, 24.0];
        let south = [-21.0, -9.5, 9.5, 21.0];
        let lamps = std::array::from_fn(|id| {
            let (x, z, side) = if id < north.len() {
                (north[id], -5.05, 1)
            } else {
                (south[id - north.len()], 6.45, -1)
            };
            Lamp {
                id: id as u8,
                x,
                z,
                side,
            }
        });
        let props = props(&buildings, &signs, &lamps, &mut rng);
        let mut boats = Vec::with_capacity(2);
        let two = rng.below(3) != 0;
        let first_west = two || rng.below(2) == 0;
        for id in 0..(1 + u8::from(two)) {
            let x = if id == 0 && first_west {
                rng.range(-18.0, -4.0)
            } else {
                rng.range(9.0, 18.0)
            };
            boats.push(Boat {
                id,
                x,
                z: rng.range(9.6, 10.4),
                rotation: rng.range(-0.15, 0.15),
                kind: rng.below(3) as u8,
            });
        }
        Self {
            seed,
            buildings,
            signs,
            lamps,
            props,
            boats,
        }
    }
}

fn buildings(rng: &mut Rng) -> Vec<Building> {
    let mut parcels = SKELETONS[rng.below(SKELETONS.len() as u32) as usize];
    if rng.below(2) == 0 {
        parcels.reverse();
    }
    // Pair equal-and-opposite width jitter so no adjustment can break a style's
    // footprint range or push the block ends off the prescribed 60 m span.
    let mut pairs = std::array::from_fn::<_, 8, _>(|i| i);
    rng.shuffle(&mut pairs);
    for pair in pairs.chunks_exact(2) {
        let delta = rng.range(-0.3, 0.3);
        parcels[pair[0]].1 += delta;
        parcels[pair[1]].1 -= delta;
    }
    let gap_budget = BLOCK_X[1] - BLOCK_X[0] - parcels.iter().map(|p| p.1).sum::<f32>();
    let mut alley_weights = [0.6, 0.0, 1.0, 0.0, 0.55, 0.0, 0.0];
    if rng.below(2) == 0 {
        alley_weights.reverse();
    }
    for w in &mut alley_weights {
        *w *= rng.range(0.8, 1.2);
    }
    let alley_total: f32 = alley_weights.iter().sum();
    let mut left = BLOCK_X[0];
    parcels
        .into_iter()
        .enumerate()
        .map(|(id, (style, width))| {
            let x = left + width * 0.5;
            left +=
                width + alley_weights.get(id).copied().unwrap_or(0.0) / alley_total * gap_budget;
            let (low, high) = match style {
                TOWER => (4, 5),
                SHOP => (2, 3),
                NARROW => (3, 4),
                _ => (3, 4),
            };
            let floors = (low + rng.below(high - low + 1)) as u8;
            let depth = rng.range(DEPTH[0], DEPTH[1]);
            let prop_count = 1 + rng.below(4) as usize;
            let mut quadrants = [(-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0)];
            rng.shuffle(&mut quadrants);
            let roof_props = quadrants[..prop_count]
                .iter()
                .map(|&(sx, sz)| RoofProp {
                    kind: ["tank", "ac", "antenna", "vent"][rng.below(4) as usize],
                    x: sx * rng.range(0.9, width * 0.5 - 0.8),
                    // Keep the leading roof strip clear of clutter for billboard trusses.
                    z: sz
                        * rng.range(
                            0.9,
                            depth * 0.5 - if sz > 0.0 && style == TOWER { 2.8 } else { 0.8 },
                        ),
                    scale: rng.range(0.7, 1.3),
                })
                .collect();
            Building {
                id: id as u8,
                x,
                width,
                depth,
                floors,
                style,
                roof_props,
                height: FLOOR_GROUND + f32::from(floors - 1) * FLOOR_UPPER + PARAPET,
                facade_role: rng.below(3) as u8,
                trim_role: rng.below(5) as u8,
                window_cols: (((width - 1.6) / 1.55).floor() as u8).clamp(2, 6),
                window_rows: floors,
                seed: rng.next(),
            }
        })
        .collect()
}

type CopyPair = (&'static str, &'static str);
const SHOPS: [CopyPair; 15] = [
    ("夜航酒馆", "MIDNIGHT BAR"),
    ("电玩城", "ARCADE"),
    ("当铺", "PAWN · 24H"),
    ("龙宫茶室", "TEA HOUSE"),
    ("忘忧唱片", "RECORDS"),
    ("拉面一番", "RAMEN"),
    ("24H 便利", "KONBINI"),
    ("梦药局", "PHARMACY"),
    ("影碟租赁", "VIDEO"),
    ("夜宵", "LATE SNACK"),
    ("猫咖", "CAT CAFE"),
    ("理发", "BARBER"),
    ("开运", "FORTUNE"),
    ("糖水铺", "DESSERT"),
    ("旧书店", "BOOKS"),
];
const BLADES: [CopyPair; 13] = [
    ("夜航酒馆", "MIDNIGHT BAR"),
    ("电玩城", "ARCADE"),
    ("龙宫茶室", "TEA HOUSE"),
    ("忘忧", "RECORDS"),
    ("当铺", "PAWN"),
    ("药局", "PHARMACY"),
    ("拉面", "RAMEN"),
    ("夜行", "NIGHT WALK"),
    ("影碟", "VIDEO"),
    ("开运", "FORTUNE"),
    ("茶", "TEA"),
    ("酒", "BAR"),
    ("梦", "DREAM"),
];
// Reserve NEON HOTEL for the hero blade instead of repeating it on a roof.
const BILLBOARDS: [CopyPair; 4] = [
    ("ACID RADIO", "调频 99.7"),
    ("DREAM FM", "午夜频道"),
    ("新世界", "NEW WORLD"),
    ("不夜", "NO SLEEP"),
];

fn signs(buildings: &[Building], rng: &mut Rng) -> Vec<Sign> {
    use SignKind::*;
    let hotel = if rng.below(3) == 0 { 5 } else { 2 };
    let noodle = buildings
        .iter()
        .filter(|b| b.style == SHOP)
        .min_by(|a, b| a.x.abs().total_cmp(&b.x.abs()))
        .expect("skeleton has shops")
        .id;
    let owl = if hotel == 2 { 5 } else { 2 };
    let (mut shops, mut blades) = (SHOPS, BLADES);
    rng.shuffle(&mut shops);
    rng.shuffle(&mut blades);
    let mut signs: Vec<Sign> = Vec::with_capacity(10);
    for b in buildings {
        let kinds: &[SignKind] = match b.style {
            TOWER => &[Vertical, Rooftop],
            NARROW => &[Vertical],
            _ => &[Horizontal],
        };
        for &kind in kinds {
            let (copy, hero_role) = match (kind, b.id) {
                (Vertical, i) if i == hotel => (("霓虹旅馆", "NEON HOTEL"), Some(0)),
                (Horizontal, i) if i == noodle => (("深夜面馆", "OPEN LATE · 24H"), Some(2)),
                (Rooftop, i) if i == owl => (("NIGHT OWL", "夜行 · SINCE 1987"), Some(1)),
                (Rooftop, _) => (
                    BILLBOARDS[rng.below(BILLBOARDS.len() as u32) as usize],
                    None,
                ),
                _ => {
                    let choices = if kind == Vertical {
                        &blades[..]
                    } else {
                        &shops[..]
                    };
                    (
                        *choices
                            .iter()
                            .find(|c| !signs.iter().any(|s| s.text == c.0 || s.subtext == c.1))
                            .expect("lexicon has spare entries"),
                        None,
                    )
                }
            };
            let mut sign = Sign {
                id: signs.len() as u8,
                building_id: b.id,
                kind,
                text: copy.0,
                subtext: copy.1,
                style: if kind == Vertical && b.id == hotel {
                    0
                } else if kind == Horizontal && b.id == noodle {
                    1
                } else {
                    rng.below(2) as u8
                },
                role: hero_role.unwrap_or_else(|| rng.below(5) as u8),
                x: b.x,
                y: 0.0,
                z: 0.0,
                width: 0.0,
                height: 0.0,
                rotation_y: 0.0,
            };
            match kind {
                Horizontal => {
                    let cap = if b.style == APARTMENT { 6.3 } else { 7.4 };
                    let max = (b.width - 0.65).min(cap).max(5.3);
                    sign.width = rng.range(5.1, max);
                    let spare = ((b.width - sign.width) * 0.5 - 0.35).max(0.0).min(0.46);
                    sign.x += rng.range(-spare, spare);
                    sign.y = rng.range(3.68, 4.12);
                    sign.z = FRONT_Z + 0.18;
                    sign.height = rng.range(1.62, 1.95);
                }
                Vertical => {
                    sign.x += rng.sign() * (b.width * 0.5 - 0.95);
                    sign.z = FRONT_Z + 0.8;
                    sign.width = rng.range(1.5, 1.75);
                    sign.height = (1.2 + sign.text.chars().count() as f32 * 1.35).min(7.2);
                    sign.y = rng.range(5.6, 9.0).min(b.height - sign.height * 0.5 - 0.4);
                    sign.rotation_y = FRAC_PI_2;
                }
                Rooftop => {
                    sign.z = FRONT_Z - 1.6;
                    sign.width = rng.range(6.8, 8.7).min(b.width - 0.5);
                    sign.height = rng.range(2.5, 3.0);
                    sign.y = b.height + 1.55 + sign.height * 0.5;
                }
            }
            signs.push(sign);
        }
    }
    signs
}

fn props(buildings: &[Building], signs: &[Sign], lamps: &[Lamp], rng: &mut Rng) -> Vec<Prop> {
    let mut props: Vec<Prop> = Vec::with_capacity(6);
    let mut place = |kind, z: f32, choices: &mut [f32], rng: &mut Rng| {
        rng.shuffle(choices);
        let north = z < 0.0;
        if let Some(&x) = choices.iter().find(|&&x| {
            !(CROSSWALK[0] - 1.25..=CROSSWALK[1] + 1.25).contains(&x)
                && (!north
                    || SIGNAL_X
                        .iter()
                        .all(|pole| (x - pole).hypot(z - SIGNAL_Z) > 1.15))
                && lamps
                    .iter()
                    .all(|l| (x - l.x).abs() > 1.25 || (z - l.z).abs() > 3.0)
                && (!north
                    || signs
                        .iter()
                        .all(|s| s.kind != SignKind::Vertical || (x - s.x).abs() > 0.8))
                && props
                    .iter()
                    .all(|p| (x - p.x).abs() > 1.8 || (z - p.z).abs() > 3.0)
        }) {
            props.push(Prop {
                id: props.len() as u8,
                kind,
                x,
                z,
                rotation: rng.range(-0.09, 0.09),
                role: rng.below(5) as u8,
            });
        }
    };
    place("bench", 6.4, &mut [-15.4, -3.9, 11.9, 16.3, 25.0], rng);
    place(
        "hydrant",
        -4.95,
        &mut [-24.3, -18.9, -12.8, -8.7, -3.3, 9.5, 16.2, 20.8, 26.2],
        rng,
    );
    place(
        "utility",
        -6.6,
        &mut [-24.4, -20.3, -13.2, -9.1, -3.7, 8.8, 16.9, 20.3, 27.2],
        rng,
    );
    let mut edges: Vec<_> = buildings
        .iter()
        .flat_map(|b| [b.x - b.width * 0.5 + 0.57, b.x + b.width * 0.5 - 0.57])
        .collect();
    place("vending", -6.3, &mut edges, rng);
    if rng.below(2) == 0 {
        place("vending", -6.3, &mut edges, rng);
    }
    if rng.below(3) == 0 {
        place(
            "planter",
            6.7,
            &mut [-24.2, -16.9, -13.1, -6.8, 13.3, 18.0, 25.2],
            rng,
        );
    }
    props
}
