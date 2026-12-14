# 霓虹街区 · NEON STREET BLOCK — Master Specification

This document is the single source of truth for every module. If something here conflicts with your intuition,
follow this document. If you believe something here is wrong or impossible, say so in your report instead of
silently diverging. All coordinates are metres in three.js world space (Y up, street runs along X).

Read also `web/src/types.ts` and `web/src/constants.ts` (shared contracts, owned by the lead) before writing code.

---

## 0. Product & aesthetic direction

A static, desktop-first 3D web diorama: **one canal-side neon street block on a rainy night**, rendered low-poly
with physically-inspired reflections and bloom. The mood is **"wet, nocturnal, cinematic, editorial"** — think
Kowloon backstreet × Tokyo alley × Wong Kar-wai colour, not generic purple-cyan cyberpunk wallpaper.

Non-negotiable aesthetic principles:
1. **Composition first.** Hero camera: slightly elevated 3/4 view from over the canal, looking diagonally across the
   water toward a single row of north-side buildings. Canal fills the lower foreground with inverted neon; street
   and crosswalk cut diagonally through the middle; rooftop signs and skyline silhouettes rise into a gradient sky.
2. **Warm/cool contrast.** Windows, street lamps and awnings are warm (palette `windows`); signs and sky are cool.
   Off-white ink, never pure `#fff`. Deep, chromatic darks, never pure black walls.
3. **Restraint & rhythm.** Varied silhouettes (low shops, mid apartments, two hero towers), air between signs,
   narrow alleys, visible roof clutter. Dense enough to feel alive, never a wall of random emissive rectangles.
4. **Editorial UI.** Fine hairlines, mono micro-labels with wide tracking, big restrained numerals, one compact
   glass dock. No neon gradients on UI chrome, no emoji, no rounded-pill spam, no icon library, no lorem ipsum.
5. **Everything procedural.** No external network assets/CDN. Textures are generated with Canvas/GLSL.

Brand copy (use verbatim where shown):
- Title: `霓虹街区` · micro `NEON STREET BLOCK`
- Tagline: `雨落成河 · 灯起成街`
- Loader labels: `正在生成街区` → `正在点亮霓虹` → `正在落雨`

---

## 1. World layout (must match `web/src/constants.ts` and Rust)

- Street along X. Road: x ∈ [-40, 40], z ∈ [-4.6, 4.6], y = 0.
- North sidewalk: z ∈ [-7.0, -4.6], top y = 0.14. North building facades at z = -7.0, parcels x ∈ [-30, 30],
  depth 8–11.5 (extends toward -Z).
- South promenade: z ∈ [4.6, 7.2], top y = 0.14. Quay wall at z = 7.2 drops to y = -1.9.
- Canal water plane: y = -0.62, x ∈ [-60, 60], z ∈ [7.2, 80]. Wave simulation grid covers x ∈ [-24, 24],
  z ∈ [7.4, 27.4], 96 cols × 40 rows (cell 0.5 m).
- Lanes (index 0..3): `z=+1.15 dir=+1`, `z=+3.45 dir=+1`, `z=-1.15 dir=-1`, `z=-3.45 dir=-1`.
  Spawn/cull at |x| = 41.5. End overpass gates at x = ±34 (dark structures spanning the road) hide spawn/despawn.
- Crosswalk x ∈ [2.2, 5.0]. Stop lines (front bumper): dir=+1 stops at x = 1.35; dir=-1 stops at x = 5.85.
  Signal poles on the north curb at x = 6.95 (faces +X) and x = 0.35 (faces -X), both at z = -5.15.
- Floors: ground 3.8 m, upper 2.9 m, parapet 0.45 m. `height = 3.8 + (floors-1)*2.9 + 0.45`.
- Camera home: position (14.5, 10.8, 39.5), target (1.6, 1.7, -5.6), FOV 52, near 0.1, far 260.
  OrbitControls: enablePan=false, damping, distance 30–70, polar 0.85–1.50, azimuth 0.08–0.95.
- Signs: mounted on north facades. Horizontal: z = -6.82 facing +Z. Vertical blade: extends toward +Z from facade
  (plane normal ±X, rotationY = +π/2, readable from ±X via two faces). Rooftop: faces +Z, truss sits on roof.
- Lamps (from Rust): north curb lamps at x ∈ [-27, -16.5, -6, 13.5, 24], z = -5.05, side = +1 (arm toward road +Z);
  south quay lamps at x ∈ [-21, -9.5, 9.5, 21], z = 6.45, side = -1 (arm toward road -Z). Pole 5.2 m, arm reach 1.5 m.
- Pedestrians: 16. North sidewalk z ≈ -5.55, south promenade z ≈ 6.1, x ∈ [-27, 27]. Crossing uses crosswalk
  x ∈ [2.6, 4.6] only when the vehicle signal is red.
- Rain box: x ∈ [-34, 34], y ∈ [0, 26], z ∈ [-14, 24], 1400 particles. Snow box: x ∈ [-34, 34], y ∈ [0, 24],
  z ∈ [-14, 24], 700 particles.

---

## 2. Palettes, presets, typography, UI

### 2.1 Palettes (exact values, all four required)
Theme ids and sim indices: `noir=0`, `miami=1`, `acid=2`, `arctic=3`.

**noir — 夜雨霓虹 / NEON NOIR**
- blurb: `雨幕、霓虹与一池颠倒的灯。`
- ui: bg `#060911`, ink `#F5F1E8`, muted `#98A3BD`, accent `#FF3D7F`, accent2 `#2EE6FF`, accent3 `#FFB35C`,
  panel `rgba(8,12,24,0.66)`, hairline `rgba(213,225,255,0.14)`
- scene: neon `["#FF3D7F","#2EE6FF","#FFB35C","#9E7BFF","#7CFFC4"]`, windows `#FFC77A`,
  skyTop `#040714`, skyHorizon `#1D123F`, skyGround `#090B1A`, fog `#14102E`,
  hemiSky `#3B3C8F`, hemiGround `#1A1026`, sun `#FFD3A8`, moon `#8EA6FF`,
  road `#0C101C`, sidewalk `#1B2030`, facade `["#2D3349","#373E57","#242A3E"]`,
  water `#06101E`, silhouette `#0B0E1A`, carColors `["#B9C6DD","#4B5878","#A33A62","#D9A441"]`
- bloom: strength 0.62, radius 0.48, threshold 0.78

**miami — 落日汽水 / SUNSET SODA**
- blurb: `潮热暮色里，粉与青在街角冒泡。`
- ui: bg `#150A18`, ink `#FFF5EA`, muted `#D0ACB7`, accent `#FF5C9E`, accent2 `#35E0CF`, accent3 `#FFC15E`,
  panel `rgba(28,12,26,0.62)`, hairline `rgba(255,230,220,0.16)`
- scene: neon `["#FF5C9E","#35E0CF","#FFC15E","#8C6BFF","#FF7A6B"]`, windows `#FFD49A`,
  skyTop `#25124B`, skyHorizon `#FF7B5C`, skyGround `#2A1338`, fog `#4A1F4C`,
  hemiSky `#FF9B78`, hemiGround `#2D1640`, sun `#FFB069`, moon `#FFC4D8`,
  road `#151019`, sidewalk `#2B1F2B`, facade `["#46305A","#503768","#3A254B"]`,
  water `#1C0F2A`, silhouette `#150D1C`, carColors `["#FFD5C2","#2E5D6E","#E0507F","#FFC15E"]`
- bloom: strength 0.55, radius 0.50, threshold 0.76

**acid — 酸雨电台 / ACID RADIO**
- blurb: `天还没亮，电台先醒了。`
- ui: bg `#06100B`, ink `#F0FFE8`, muted `#92B39C`, accent `#B8FF3D`, accent2 `#A57BFF`, accent3 `#FFD34D`,
  panel `rgba(7,18,12,0.66)`, hairline `rgba(216,255,200,0.14)`
- scene: neon `["#B8FF3D","#A57BFF","#FFD34D","#2BF5C8","#FF5C8A"]`, windows `#FFE27A`,
  skyTop `#030D0A`, skyHorizon `#163A22`, skyGround `#06110C`, fog `#0E2417`,
  hemiSky `#4B7E5A`, hemiGround `#0E1A12`, sun `#D8FFB0`, moon `#C8FF9E`,
  road `#0B1410`, sidewalk `#18231B`, facade `["#243D30","#2D4A3B","#1D3328"]`,
  water `#07140F`, silhouette `#0A110C`, carColors `["#D9FFA8","#2F5A48","#7B5AC8","#E8C04A"]`
- bloom: strength 0.60, radius 0.46, threshold 0.76

**arctic — 极夜雪巷 / POLAR SNOW**
- blurb: `雪落在霓虹上，整条街安静了一拍。`
- ui: bg `#071018`, ink `#EEF7FF`, muted `#8FA8BE`, accent `#6BE8FF`, accent2 `#FF8FB8`, accent3 `#FFE08A`,
  panel `rgba(8,18,28,0.66)`, hairline `rgba(214,238,255,0.16)`
- scene: neon `["#6BE8FF","#FF8FB8","#FFE08A","#9C8CFF","#5CFFD6"]`, windows `#FFE3A8`,
  skyTop `#030A15`, skyHorizon `#163B58`, skyGround `#08121F`, fog `#0B2335`,
  hemiSky `#5A8FBC`, hemiGround `#0B1522`, sun `#E6F2FF`, moon `#DCEBFF`,
  road `#0E1722`, sidewalk `#1C2A38`, facade `["#293F58","#324C69","#22364B"]`,
  water `#071722`, silhouette `#0A121D`, carColors `["#DCEBFA","#3C5870","#B05676","#D8C078"]`
- bloom: strength 0.60, radius 0.50, threshold 0.78

### 2.2 Presets (exact)
| id | index | name | nameEn | time | weather | theme |
|---|---|---|---|---|---|---|
| `rain-noir` | 1 | 雨夜霓虹 | NEON RAIN | 22.7 | rain | noir |
| `dusk-soda` | 2 | 落日汽水 | SUNSET SODA | 18.1 | mist | miami |
| `acid-dawn` | 3 | 酸雨破晓 | ACID DAWN | 5.8 | rain | acid |
| `polar-snow` | 4 | 极夜雪巷 | POLAR SNOW | 0.5 | snow | arctic |

Preset blurbs use the palette blurbs above. Defaults: seed `4821`, time `22.7`, weather `rain`, theme `noir`,
auto cycle OFF (press play to start the 300 s day cycle). URL query format (relative base, GitHub Pages safe, no hash router):
`?seed=4821&time=22.7&weather=rain&theme=noir`. Parsing must tolerate missing/invalid values and fall back to
defaults; time normalized into [0, 24) (negatives clamp to 0, values >= 24 wrap modulo 24); seed integer in [1, 999999]; URL encode is pure & asynchronous-history safe
(`history.replaceState`).

### 2.3 Typography & fonts
- Bundled via npm `@fontsource-variable/space-grotesk` and `@fontsource-variable/jetbrains-mono` (OFL, list in README).
- Display Latin: `"Space Grotesk Variable", "Space Grotesk"`; Mono: `"JetBrains Mono Variable"`.
- Chinese: system stack `"PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif` (no Chinese webfont download).
- Titles: 22–24 px, weight 650, tracking 0.06em. Micro labels: 10 px mono, uppercase, tracking 0.22em, muted.
  Big clock: 30–34 px mono weight 500, tabular numerals. Body/labels 12–13 px. Button text 12 px weight 550.

### 2.4 HUD layout (desktop ≥ 1200 px; gracefully compress to 1024)
Overlay `#ui` is fixed inset 0, `pointer-events: none`; interactive children `pointer-events: auto`.
1. **Top-left brand lockup** (24–32 px inset): small custom SVG mark (a thin circle bisected by a horizon line with a
   small reflected dot — "moon over water", stroke currentColor) + `霓虹街区` + micro `NEON STREET BLOCK`.
   Beneath, a hairline + tiny tagline `雨落成河 · 灯起成街` and hint `点霓虹 · 路灯 · 水面，亲手搅动夜色`.
2. **Top-right status/tools**: live clock block (`22:42` mono + `夜间 / NIGHT` or `白昼 / DAY` micro; phase text derived
   from hour: 05–08 破晓, 08–17 白昼, 17–20 黄昏, else 夜间), then icon buttons (36×36, hairline border, 10 px radius,
   1.5 px stroke custom SVGs): **摄影** (camera), **复制链接** (link), **调节** (sliders, opens popover).
   Popover (anchored under the buttons, ~260 px wide dark glass panel): FX toggles `色差` / `胶片颗粒` (custom switch
   rows, default chromatic ON, grain ON); a short "操作" legend: `点招牌 · 闪烁` / `点路灯 · 开关` / `点水面 · 涟漪`;
   shortcut list: `P 摄影模式`, `R 换一条街`, `1–4 场景预设`, `Esc 退出摄影`. Light dismiss on outside click / Esc.
3. **Bottom dock** (centered, bottom 20–24 px, width `min(1120px, calc(100vw - 48px))`, radius 18 px, bg `var(--panel)`,
   backdrop blur 22px + saturate(140%), 1 px `var(--hairline)`, subtle inner highlight and deep shadow):
   - **Top strip** (36 px, border-bottom hairline): label `场景预设 / PRESETS` then four text tabs
     `01 雨夜霓虹` `02 落日汽水` `03 酸雨破晓` `04 极夜雪巷`; active tab has accent dot + ink color; inactive muted;
     hover brightens. Right side of strip: micro text `拖动 · 滚轮 · 缩放视角` (desktop hint).
   - **Main row** (3 columns, separators as 1 px hairlines, padding 18–22 px):
     - **Time**: big `HH:MM` mono + phase micro; thin custom range slider 0–24 step 0.05 with a gradient track
       (deep night → dawn tint → day → dusk) and an accented thumb (10 px circle, glow ring on focus); a play/pause
       circular button (32 px) toggling auto cycle, tooltip `自动流转`. Dragging time pauses auto (calls onTimeInput).
     - **Weather & palette**: label `天气` + 4 segmented text buttons `晴 雾 雨 雪` (active = ink chip with subtle accent
       underline or filled tint); label `色板` + four 18 px circular swatches (each a 2-color diagonal gradient of
       palette accent/accent2, active has outer ring in ink + tiny label of active theme name + English micro name).
       Swatch tooltips show palette names.
     - **Street**: label `街号` + mono `#4821`; primary button `换一条街` with shuffle icon (accent-tinted glass button,
       hover brightens, active scale 0.98), plus tiny arrow/dice ornament; button `复制链接` not duplicated here.
   - **Photo-mode UI**: all normal HUD hidden (`[data-photo="1"]`); show only top-right pill group: `摄影模式` label
     + buttons `保存 PNG` (download icon) and `退出` (x icon), plus a bottom-center micro hint `S 保存 · P 退出`
     (fades after 5 s to 50% opacity). Canvas interactions disabled in photo mode (main handles).
4. **Hover tooltip**: small dark pill following cursor (`pointer-events:none`, 11 px mono/medium) e.g.
   `点按 · 霓虹闪烁` / `点按 · 关闭路灯` / `点按 · 点亮路灯` / `点按 · 水面涟漪`; appears with 120 ms fade, no lag.
5. **Toast**: top-center below top bar, dark pill with 1 px hairline, fade/slide in/out, e.g. `链接已复制`,
   `已换到第 #7391 街`, `已保存 PNG · neon-street-4821.png`.
6. **Loading overlay**: full-screen bg var(--bg), centered brand lockup + tagline; thin 180 px progress line with
   accent fill driven by `setLoading(label, progress)`; status label micro text. On `setReady()` fade out 650 ms,
   pointer-events none. Must never flash white (html/body bg dark fallback).

Motion: all UI transitions 160–400 ms, ease-out cubic; palette changes transition CSS colors 420 ms; `prefers-reduced-motion`
reduces transforms/transitions. Focus-visible: 1.5 px `var(--accent)` outline with 2 px offset. Aria labels on all
icon buttons, `role="slider"` semantics via native `<input type="range">` styled, `aria-pressed` on toggles.

---

## 3. Rust / WASM contract

Crate at repo root (`Cargo.toml`, `src/lib.rs` + modules). `crate-type = ["cdylib", "rlib"]`. Do not edit anything under
`web/` except building to `web/src/wasm/pkg`. Build command (must work):
`wasm-pack build --release --target web --out-dir web/src/wasm/pkg --out-name neon_core`
WASM must be freshly built by `npm run wasm` (script runs the above from repo root; build agent sets it up).

### 3.1 wasm-bindgen API
```rust
#[wasm_bindgen]
pub struct WasmSim { /* ... */ }

#[wasm_bindgen]
impl WasmSim {
    #[wasm_bindgen(constructor)]
    pub fn new(seed: u32) -> WasmSim;             // defaults: hour 22.7, weather Rain, palette 0, auto true
    pub fn block_json(&self) -> String;           // static BlockPlan JSON (schema below)
    pub fn frame_json(&self) -> String;           // dynamic FrameState JSON (schema below)
    pub fn step(&mut self, dt: f32);              // clamp dt [0, 0.1]; if paused do nothing
    pub fn set_seed(&mut self, seed: u32);        // regenerate plan, reset traffic/peds/waves; keep time/weather/palette/auto
    pub fn set_time(&mut self, hour: f32);        // clamp/wrap into [0, 24)
    pub fn set_auto(&mut self, on: bool);
    pub fn set_weather(&mut self, mode: u8);      // 0 clear, 1 mist, 2 rain, 3 snow
    pub fn set_palette(&mut self, id: u8);        // 0..3 stored for state completeness; no visual logic in Rust
    pub fn set_paused(&mut self, on: bool);       // freezes everything (photo mode)
    pub fn add_ripple(&mut self, x: f32, z: f32, strength: f32);
    pub fn force_event(&mut self, kind: u8) -> bool; // 0 ufo, 1 cat, 2 surge; false if one active/paused
    pub fn wave_at(&self, x: f32, z: f32) -> f32; // bilinear wave height at world x,z (0 outside grid)
    pub fn rain_positions(&self) -> Vec<f32>;     // len 1400*3, x,y,z
    pub fn snow_positions(&self) -> Vec<f32>;     // len 700*3, x,y,z
    pub fn waves(&self) -> Vec<f32>;              // len 96*40, row-major: idx = row*96 + col
}
```
`block_json` / `frame_json` field names are **exactly** the camelCase interfaces in `web/src/types.ts`
(`BlockPlan`, `FrameState`, etc.). Use serde with `#[serde(rename_all = "camelCase")]`. Enum string fields:
`SignPlan.kind` ∈ `"horizontal"|"vertical"|"rooftop"`; `RoofPropPlan.kind` ∈ `"tank"|"ac"|"antenna"|"vent"`;
`PropPlan.kind` ∈ `"vending"|"bench"|"hydrant"|"utility"|"planter"`; `SimEvent.kind` ∈ `"ufo"|"cat"|"surge"`.
JSON numbers: integers as numbers; avoid `1.0` float formatting issues (serde_json fine).

### 3.2 Block generation (`BlockPlan`)
Seed-driven, deterministic, must look composed for *any* seed:
- 7–8 buildings covering x ∈ [-30, 30] with 0.0–1.3 m gaps between some; no overlap; widths 4.5–9.5.
- Styles: `0=tower` (hero, floors 4–5, width 7.5–9.5), `1=shop` (2–3 floors, width 6.5–9.0), `2=narrow` (3–4
  floors, width 4.5–6.0), `3=apartment` (3–4 floors, width 6.5–8.5). Guarantee 1–2 towers in slots near 1/3 and
  2/3 of the block, with low buildings beside them for silhouette rhythm. Vary depths 8–11.5. `height` exact formula.
  `facadeRole` 0..2, `trimRole` 0..4, `windowCols` = clamp(floor((width-1.6)/1.55), 2, 6), `windowRows = floors`,
  per-building `seed: u32` (for TS window hash), 1–4 `roofProps` with offsets relative to building center
  (x ∈ [-width/2+0.8, width/2-0.8], z ∈ [-depth/2+0.8, depth/2-0.8], scale 0.7–1.3).
- Signs: 10–14 total. Per building according to style: tower → 1 vertical + 1 rooftop; shop → 1 horizontal (+ maybe
  second small horizontal if wide); narrow → 1 vertical; apartment → 0–1 small horizontal. Guarantee hero content:
  one vertical `霓虹旅馆` (`NEON HOTEL`), one horizontal `深夜面馆` (`OPEN LATE · 24H`), one rooftop `NIGHT OWL`
  (`夜行 · SINCE 1987`); these three should be attached to visually prominent buildings (tower for hotel, shop near
  center for noodles, second tower or apartment roof for billboard). Remaining texts chosen from a curated lexicon
  (no duplicates): shops `夜航酒馆/MIDNIGHT BAR`, `电玩城/ARCADE`, `当铺/PAWN · 24H`, `龙宫茶室/TEA HOUSE`,
  `忘忧唱片/RECORDS`, `拉面一番/RAMEN`, `24H 便利/KONBINI`, `梦药局/PHARMACY`, `影碟租赁/VIDEO`,
  `夜宵/LATE SNACK`, `猫咖/CAT CAFE`, `理发/BARBER`, `开运/FORTUNE`, `糖水铺/DESSERT`, `旧书店/BOOKS`;
  verticals from `夜航酒馆`,`电玩城`,`龙宫茶室`,`忘忧`,`当铺`,`药局`,`拉面`,`夜行`,`影碟`,`开运`,`茶`,`酒`,`梦`;
  rooftops `ACID RADIO/调频 99.7`, `DREAM FM/午夜频道`, `新世界/NEW WORLD`, `不夜/NO SLEEP`, `NEON HOTEL/霓虹`.
  Sign geometry fields must be renderable as-is:
  - horizontal: `z = -6.82`, `rotationY = 0`, `y ≈ 3.68–4.12` (above ground floor), width 5.1–7.4, height 1.62–1.95.
  - vertical: `rotationY = +π/2`, `x` near a facade edge (building x ± (width/2 − 0.95)), `z = -6.2` center
    (extends out from wall), `y` centered around 5.6–9.0, width (along Z) 1.5–1.75, height = 1.2 + chars*1.35
    (clamp ≤ 7.2). Ensure it does not extend above the roof.
  - rooftop: `z ≈ building front z - 1.6` (≈ -8.6), `rotationY = 0`, `y = height + 1.55 + height/2`, width 6.8–8.7
    (less than building width − 0.5), height 2.5–3.0. `x` = building center.
  Roles 0..4 (palette neon roles); `style`: 0 = neon tube on dark backing, 1 = lightbox (bright panel/dark glyphs).
  Mix styles; hero hotel vertical style 0, noodle horizontal either, billboard 1 or 0 (varied).
- Lamps: fixed 9 positions listed in §1, ids 0..8, with `side` 1 or -1.
- Props (4–7): `vending` 1–2 (near a building edge/alley on north sidewalk, z ≈ -6.3, rotation ≈ 0; roles 0..4),
  `bench` 1 (south promenade, z ≈ 6.4), `hydrant` 1 (north sidewalk), `utility` 1 (north sidewalk edge),
  optional `planter`. No prop may block the crosswalk zone or overlap a lamp/sign pole.
- Boats (1–2): x from seed in [-18, 18] avoiding [1, 7], z ≈ 9.6–10.4, rotation ≈ ±0.15, kind 0..2.

### 3.3 Simulation (`FrameState`)
- **Time**: auto cycle advances `hour` at 0.08 h/s (300 s per day). `night = smoothstep(0.15, -0.25, sin((hour-6)/24*2π))`?
  Use a clear elevation model: `elev = sin((hour - 6) / 24 * 2π)` (peak noon, trough midnight);
  `night = 1 - smoothstep(-0.18, 0.22, elev)`; `neon = 0.38 + 0.62*night`; `windowLit = 0.12 + 0.42*night`;
  `trafficDensity = 0.42 + 0.40*night` (slight weather effects allowed ±0.05). Smooth, no discontinuities.
- **Weather**: internal weights for clear/mist/rain/snow ease toward target over ~2.5 s. `wetness` eases toward
  clear 0.18 / mist 0.55 / rain 1.0 / snow 0.62 at ~0.35/s. `frame.weather` outputs current eased weights.
- **Traffic**: 4 lanes, pool up to 32 cars (max ~26 active), spawn/despawn at ±41.5; desired flow keeps
  active count ≈ round(trafficDensity * 26) or more at load (pre-populate lanes on init/reset so the street is alive
  immediately). Spawn timers per lane based on density; no overlapping cars (front-bumper gap ≥ 2.2 m); simple
  car-following: accelerate to lane speed, brake when gap ahead < safe distance. Signal cycle: green 12.5 s → yellow
  2.3 s → red 11.2 s (total 26 s); initial state red with ≈ 6.5 s remaining. During green, cars go; yellow: cars that
  can stop safely stop, otherwise continue; red: cars whose front bumper has not crossed the stop line must stop
  before it. Crosswalk stays clear during red. Cars output: `id` stable 0..31, `lane`, `x`, `dir`, `speed`,
  `kind` 0..3 (0 sedan, 1 hatch, 2 van, 3 taxi), `role` 0..3, `braking` 0..1. Speed in m/s (lane speeds 5.6–7.4).
- **Pedestrians** (16): loop along sidewalks (north z -5.55, south 6.1) in both directions with speeds 0.7–1.25 m/s;
  state machine: walking → occasionally wait at crosswalk when red → cross between z -5.5 and +6.1 at x ∈ [2.6, 4.6]
  → resume walking. Crossing only starts while signal is red (and completes regardless); walking wrap at x ±27
  (teleport at sidewalk ends hidden by fog, with new yaw). Output `id`, `x`, `z`, `yaw` (atan2(dx, dz) so three.js
  `rotation.y=yaw` faces travel direction), `speed` (m/s, current), `state` (0 walk, 1 wait, 2 cross), `kind` 0..2,
  `umbrella` 0 clear vinyl, 1 dark, 2 accent role. No ped-ped collision needed; avoid standing inside props roughly.
- **Waves**: 96×40 grid implicit wave equation (neighbor average scheme), damped (~0.992/step), fixed 60 Hz substeps,
  max 2 per frame. Rain adds random impulses proportional to rain weight (≈ 18 drops/s on canal area); clicks call
  `add_ripple(x,z,strength)` adding a smooth Gaussian impulse (radius ≈ 2–3 cells). Heights clamp/wrap safely;
  amplitude tuned so ripples read in shader (heights ~ -1..1). `wave_at` bilinear.
- **Rain**: 1400 particles, fall speed ~ 16–24 m/s, slight wind drift (x -0.8, z +0.3), wrap in bounds; deterministic
  seeded init so first frame is full. **Snow**: 700 particles, fall speed ~ 0.8–1.6 m/s, sinusoidal drift in x/z,
  wrap in bounds.
- **Events**: low frequency & harmless. First event after 18–30 s; next after 34–62 s of idle after previous ends;
  never while paused; ignored when another active. Durations: ufo 11 s, cat 3.6 s, surge 2.4 s. Kinds cycle/pick via
  RNG, avoid same kind twice in a row; `variant` u32 chooses path (ufo direction/altitude, cat crossing location).
  `frame.event = { kind, progress, variant }` progress ∈ [0,1]. `force_event` allows QA to trigger kind 0/1/2.
- **frame_json** fields exactly per `FrameState` in types.ts: `hour, night, neon, windowLit, trafficDensity, wetness,
  weather{clear,mist,rain,snow}, signal(0 green,1 yellow,2 red), signalRemain, event|null, timeAuto, cars[], peds[]`.
- `set_seed(seed)` must reset cars/peds/waves/event timer using new seed while preserving hour/weather target/
  palette/auto/paused. Same seed → identical block & initial sim.

### 3.4 Rust tests (native `cargo test`, no wasm runtime needed)
Cover: deterministic block per seed + different seeds differ + schema sanity (bounds/counts/hero signs exist);
time auto wraps & night/neon/windowLit formulas; weather transition + wetness; traffic red-light stopping & no
overlap & density changes; pedestrian crossing state machine; wave impulse propagates & decays & wave_at finite;
rain/snow buffers in bounds; event scheduler timing & force_event; set_seed resets block but preserves env.
Keep pure simulation logic in modules free of wasm_bindgen so tests run native.

---

## 4. TypeScript module contracts & file ownership

Shared files (lead-owned, do not edit unless assigned): `web/src/types.ts`, `web/src/constants.ts`, `docs/SPEC.md`.
Use `import type` from `../types` / `../../types`; constants from `../constants` / `../../constants`. Strict TS,
no `any` unless justified, no unused code, no external assets.

### 4.1 `web/src/state/*` (state agent)
- `themes.ts`: `PALETTES: Record<ThemeId, Palette>`, `THEME_ORDER: ThemeId[]`, `THEME_INDEX: Record<ThemeId, number>`,
  `applyPaletteToDocument(palette, root?)` sets CSS vars `--bg --ink --muted --accent --accent-2 --accent-3
  --panel --hairline` + `data-theme`, and updates `<meta name="theme-color">`.
- `presets.ts`: `PRESETS: Preset[]`, `PRESET_BY_ID`, `findMatchingPreset(time, weather, theme): PresetId | null`
  (time match within 0.02 h).
- `url.ts`: `parseUrlState(search: string): UrlState` (defaults + validation), `encodeUrlState(state): string`
  (returns `?seed=...&time=...&weather=...&theme=...` with clean rounding: time 2 decimals trimmed), types in
  `state/types.ts` (`UrlState`). Pure functions.
- Tests: `web/tests/state.test.ts` (palettes complete/valid hex, CSS var application via jsdom or minimal mock,
  presets, matching) & `web/tests/url.test.ts` (roundtrip, invalid fallback, clamping).

### 4.2 `web/src/core/wasm.ts` (lead or core helper)
The lead will write this thin wrapper; agents consume `NeonSim` from types. Rust outputs to `web/src/wasm/pkg/`.

### 4.3 Scene modules (each returns a handle per `types.ts`)
Every module:
- Builds its own `THREE.Group` (except Surfaces/Post which attach meshes/dom) and adds to passed `scene` (or returns group
  for main to add — follow the exact function signature below; main does NOT add separately if module adds itself).
- Tweens palette changes internally in `setPalette(palette)` / `update(...)` over ~0.55 s (no hard color pops).
- Uses `palette.scene.neon[role]` etc.; HDR neon = palette color × factor via helper (THREE color values in linear
  working space; `setHex` handles sRGB → linear). `toneMapped = false` on additive/emissive basics where appropriate.
- Avoid per-frame allocations in `update` (reuse vectors/materials; no `.map`/new geometry per frame).
- Calls `dispose()` to free geometries/materials/textures/render targets when applicable.

Signatures & owners:
- `web/src/scene/Architecture.ts` (+ optional helpers under `web/src/scene/arch/`): **architecture agent**
  `export function createArchitecture(scene: THREE.Scene, plan: BlockPlan, initialPalette: Palette): ArchitectureHandle`
  Builds sky dome/stars/moon/sun, lights & fog, buildings + windows (instanced/merged), storefronts/awnings, alley
  infill, end gates, sidewalks/quay/railings, lamps, street props, boats, background silhouettes. Registers
  `lampTargets` with `userData = { kind: 'lamp', lampId }` on visible hit meshes (pole/bulb/arm). API:
  `{ group, lampTargets, update(dt, time, frame), setPalette(p), setLampOn(id, on), dispose }`. Added to scene by factory.
- `web/src/scene/Signs.ts`: **signs agent**
  `createSigns(scene, plan, initialPalette): SignsHandle`; Canvas-texture neon/lightbox signs + trusses, subtle
  flicker, hover boost, `glitch(signId)` (~0.9 s flicker/jitter), surge response via `surgeLevel(frame)`.
  `targets` are hit meshes with `userData = { kind: 'sign', signId }`. API: `{ group, targets, update(dt,time,frame),
  setPalette(p), glitch(id), setHover(id|null), dispose }`.
- `web/src/scene/Surfaces.ts`: **surfaces agent**
  `createSurfaces(renderer, scene, camera, initialPalette): SurfacesHandle`; builds road plane + markings/crosswalk,
  water plane, planar reflection RT + mirror camera; API `{ group, waterMesh, update(dt,time,frame,waveData), 
  renderReflection(renderer, scene, camera), spawnRipple(x,z), setPalette(p), dispose }`.
  `waterMesh.userData = { kind: 'water' }`; reflection pass hides `group` during its render; `update` uploads wave
  data to a DataTexture and updates uniforms (wetness, time, colors); `renderReflection` called by main before
  post.render every frame.
- `web/src/scene/Traffic.ts`: **traffic agent**
  `createTraffic(scene, initialPalette): TrafficHandle`; cars pool, headlight beams/glow, tail-light trails, brake
  brightness, signal poles & lenses (from constants). API `{ group, update(dt,time,frame), setPalette(p), dispose }`.
- `web/src/scene/Ambient.ts`: **ambient agent**
  `createAmbient(scene, initialPalette): AmbientHandle`; pedestrians with umbrellas, rain LineSegments, snow Points,
  UFO & cat event visuals, surge optional. API `{ group, update(dt,time,frame,rainPositions,snowPositions),
  setPalette(p), dispose }`.
- `web/src/scene/Post.ts`: **post agent**
  `createPost(renderer, scene, camera, initialPalette): PostHandle`; EffectComposer (RenderPass → UnrealBloomPass →
  OutputPass → FinishPass[CA+grain+vignette]) per palette bloom; API `{ render(dt), setSize(cssW,cssH),
  setPalette(p), setFx(fx), dispose }`.
- `web/src/ui/App.ts` + `web/src/ui/styles.css` + `web/src/ui/icons.ts` + `web/index.html`: **ui agent**
  `mountUi(root: HTMLElement, callbacks: UiCallbacks): UiHandle`; imports fonts & theme CSS var usage; all DOM;
  owns `index.html` and visual polish per §2.4. No direct imports of wasm/scene/state logic except `types` and
  `applyPaletteToDocument` maybe (main calls applyPalette). Handle methods per `UiHandle` in types.ts.

Scene interfaces are declared in `web/src/types.ts` (`ArchitectureHandle`, `SignsHandle`, `SurfacesHandle`,
`TrafficHandle`, `AmbientHandle`, `PostHandle`, `UiCallbacks`, `UiHandle`, `UiState`, `FxSettings`). Read them.

### 4.4 `web/src/main.ts` (lead-owned — do not edit)
Orchestrates wasm init, URL state, renderer/camera/OrbitControls, modules, interaction raycasting (click vs drag
threshold), hover tooltip, palette transitions, photo mode & PNG export, share link, keyboard shortcuts, URL sync,
intro camera ease, debug hook `window.__neon` for QA.

### 4.5 `web/src/core/wasm.ts` (lead-owned)
Wraps `init()` + `WasmSim`, JSON parsing typed as `BlockPlan`/`FrameState`, returns `NeonSim`; exports `initSim(seed)`.

---

## 5. Build, CI, Pages

- Repo layout: Rust crate at root (`Cargo.toml`, `src/`), web app in `web/`, docs in `docs/`, workflows in
  `.github/workflows/`. wasm output at `web/src/wasm/pkg` (gitignored; CI builds it before web build).
- `web/package.json` scripts:
  - `wasm`: `cd .. && wasm-pack build --release --target web --out-dir web/src/wasm/pkg --out-name neon_core`
    (use a portable Node script or `cd .. && ...`; Windows + Linux compatible via `cross-spawn`? Plain `cd .. &&`
    works in npm scripts on Windows cmd? `cd .. && wasm-pack ...` works in cmd & sh. Prefer a tiny node script
    `web/scripts/build-wasm.mjs` using `spawnSync` with `cwd: '..'` for portability.)
  - `dev`: vite (assumes wasm already built), `build`: `tsc --noEmit && vite build`, `preview`: `vite preview`,
    `typecheck`: `tsc --noEmit`, `test`: `vitest run`, `test:e2e`: `playwright test`.
  - `build:all`: wasm + build.
- Vite `base: './'` (GitHub Pages project path safe), build outDir `dist`, target `es2022`, no CDN. Three.js from npm.
- `tsconfig` strict, bundler resolution, types for vite/client; include `src`, `tests`? (tests can be excluded from
  app build via tsconfig or separate; `tsc --noEmit` should typecheck src; tests checked by vitest too).
- CI `.github/workflows/ci.yml`: on push/PR: Rust toolchain (stable, wasm32 target) + wasm-pack (cargo install or
  jetli/wasm-pack-action), Node 22, `cargo test`, `npm ci` in web, `npm run wasm`, `npm run typecheck`, `npm test`,
  `npm run build`; optionally playwright e2e against preview (install chromium). Keep cache for cargo/npm.
- Deploy `.github/workflows/deploy.yml`: on push to `master` + workflow_dispatch: build (same steps), upload-pages-
  artifact `web/dist`, deploy-pages; permissions `pages: write`, `id-token: write`, `contents: read`; concurrency
  `pages`; environment `github-pages`. Pages site URL: `https://sovlyn.github.io/neon_street_deepseek/`.
- `.gitignore`: `target/`, `web/node_modules/`, `web/dist/`, `web/src/wasm/pkg/`, `web/test-results/`,
  `web/playwright-report/`, `web/blob-report/`, `.pi-loop.json.lock`, `.DS_Store`.
- Fonts via `@fontsource-variable/space-grotesk`, `@fontsource-variable/jetbrains-mono` (OFL; README lists them).

---

## 6. Subagent working rules

- You are a specialist subagent. **Do not spawn subagents.** Only edit files in your assigned ownership; if a shared
  contract seems wrong, work around it locally and report the issue.
- No external network assets, no audio, no mobile work, no extra frameworks (no React/Vue/etc.).
- Follow the aesthetic direction and exact palette/copy values here; do not substitute generic defaults.
- Deliver working, integrated code: no TODO stubs in assigned modules, no fake data paths. Run your module's
  checks/build before reporting. Report: files written, commands run & results, deviations/risks, anything the lead
  must wire or verify. Be concise.
- Do not commit or push; the lead handles git & deployment.
- No model may call `gpt-6.3-astra`; this applies to the lead only (subagents cannot spawn).
