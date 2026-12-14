# 霓虹街区 · NEON STREET BLOCK

> 雨落成河 · 灯起成街

**霓虹街区**是一座可在浏览器中探索的程序化 3D 街区微缩景观：雨夜里，车辆穿过招牌与路灯，水面映出一城倒影。它面向喜欢城市氛围、交互式数字场景与程序化图形的观众；无需账号或服务端，打开网页即可体验。

**在线体验：** <https://sovlyn.github.io/neon_street_deepseek/>（GitHub Pages 项目站点，由 GitHub Actions 部署；已于 2026-12-14 完成线上核验。）

## 项目一览

这是一个桌面优先、单街区、静态部署的 WebGL 场景。Rust 编译为 WebAssembly，负责可复现的街区生成与模拟；TypeScript 与 three.js 负责绘制、交互和界面。场景不下载外部模型或纹理。

## 功能

- 程序化低多边形 3D 街区：楼宇、运河、道路、招牌、路灯与街景道具。
- 时间滑块与自动昼夜循环；灯光、霓虹、窗灯与车流随时间变化。
- 晴、雾、雨、雪天气；雨水湿地反射、水面倒影与可交互涟漪。
- 多车道交通、红绿灯、车灯与尾灯光迹；撑伞行人及过街状态。
- 点击招牌触发短暂闪烁，点击路灯切换开关，点击水面激起涟漪。
- 四套配色：夜雨霓虹、落日汽水、酸雨电台、极夜雪巷；四套场景预设（见下表）。
- 种子驱动的街区随机重生成与可分享 URL 状态。
- 低频随机彩蛋：UFO、猫与全街霓虹脉冲。
- 摄影模式隐藏 HUD 并暂停模拟；可将画面保存为 PNG。
- 后处理 Bloom 为核心效果，另有可切换色差与胶片颗粒；场景含暗角效果。
- 实际实现的额外细节：雾雪天气、漂浮纸灯笼、交互悬停提示、键盘快捷键与 FX 开关。

本项目按范围不提供音频，也不做移动端适配。

## 操作

- **视角：** 拖动旋转，滚轮缩放；相机平移关闭，轨道范围受限。
- **场景交互：** 点击霓虹招牌、路灯或水面。悬停在可交互对象上可见提示。
- **HUD 底部控制台：** 调整时间、切换自动循环、天气、色板与预设；街号旁可随机换街。
- **设置弹层：** 切换色差与胶片颗粒，并查看交互说明和快捷键。
- **快捷键：** `P` 进入摄影模式；摄影模式下 `S` 保存 PNG；`R` 随机换街；`1`–`4` 选择预设；`Esc` 退出摄影模式。

分享链接支持以下查询参数：

| 参数 | 有效值 | 说明 |
|---|---|---|
| `seed` | 整数 `1`–`999999` | 街区种子；无效值回退默认值 |
| `time` | 数值 `0`–`24` | 小时；解析时超出范围的数值按 24 小时折返 |
| `weather` | `clear`、`mist`、`rain`、`snow` | 天气 |
| `theme` | `noir`、`miami`、`acid`、`arctic` | 配色 |

例如：`?seed=4821&time=22.7&weather=rain&theme=noir`。应用会以 `history.replaceState` 同步当前种子、时间、天气与配色。镜头、FX 开关和自动循环状态不写入 URL。

## 色板与预设

| 色板 ID | 名称 | 英文名 | 预设 ID | 时间 | 天气 |
|---|---|---|---|---:|---|
| `noir` | 夜雨霓虹 | NEON NOIR | `rain-noir` · 雨夜霓虹 | 22.7 | 雨 `rain` |
| `miami` | 落日汽水 | SUNSET SODA | `dusk-soda` · 落日汽水 | 18.1 | 雾 `mist` |
| `acid` | 酸雨电台 | ACID RADIO | `acid-dawn` · 酸雨破晓 | 5.8 | 雨 `rain` |
| `arctic` | 极夜雪巷 | POLAR SNOW | `polar-snow` · 极夜雪巷 | 0.5 | 雪 `snow` |

## 技术与架构

### 技术栈

- **模拟核心：** Rust 2024 edition、wasm-bindgen、serde、serde_json；`wasm-pack` 编译为 WebAssembly。
- **渲染与应用：** TypeScript、three.js、WebGL2。
- **开发构建：** Node.js 22+、npm、Vite；Vitest 与 jsdom 用于单元测试，Playwright 用于浏览器端到端测试。
- **构建产物：** WASM 包生成到 `web/src/wasm/pkg/`，此目录被 Git 忽略；执行 `npm run wasm` 可生成。

WebGL2 是运行要求。浏览器与显卡驱动必须支持 WebGL2。

### 职责边界

**Rust/WASM** 负责确定性程序化街区生成、交通与信号、行人状态机、水波、雨雪粒子、噪声与随机数、时间/天气状态机、事件调度，以及向浏览器提供模拟帧和几何计划数据。

**TypeScript/three.js** 负责场景创建、Canvas 绘制霓虹招牌、平面反射与湿路/水面 GLSL、实例化窗户与建筑、车辆/行人/粒子/事件表现、后处理、UI、拾取交互和 URL 状态。

### 数据流

```text
URL 查询参数 ──> TS 状态与 HUD ──> Rust/WASM 初始化/设定
                                      │
                                      ├─ block_json() ─> TS 建筑、招牌与街景
                                      └─ frame_json()/波浪与粒子缓冲 ─> TS 场景更新
TS 输入（滑块、点击、快捷键） ──> WASM 状态更新 / 交互事件
three.js 场景 ──> WebGL2 渲染器 ──> Bloom、色差/颗粒 ──> Canvas/PNG
TS 状态 ──> history.replaceState ──> 可分享 URL
```

Rust 适合承载可测试、可复现的模拟与种子逻辑；TypeScript/three.js 则直接掌控浏览器渲染、界面和输入。此分工让模拟可用原生 `cargo test` 验证，同时保留 Web 端绘制的灵活性。

## 仓库结构

```text
.
├── Cargo.toml                 Rust crate 与依赖
├── Cargo.lock                 Rust 依赖锁定
├── MISSION.md                 项目目标、范围与验收定义
├── docs/
│   └── SPEC.md                视觉、功能与模块契约规范
├── src/
│   ├── lib.rs                 WASM 对外接口
│   ├── block.rs               街区生成
│   ├── sim.rs                 仿真状态与帧输出
│   ├── world.rs               世界数据模型
│   ├── traffic.rs             车流与信号
│   ├── pedestrians.rs         行人状态机
│   ├── water.rs               水波模拟
│   ├── weather.rs             天气与粒子
│   ├── events.rs              彩蛋调度
│   ├── rng.rs                 确定性随机数
│   └── tests.rs               Rust 模拟测试
├── web/
│   ├── package.json           前端依赖与命令
│   ├── vite.config.ts         Vite 配置
│   ├── src/
│   │   ├── main.ts            应用入口、渲染循环与交互
│   │   ├── core/wasm.ts       WASM 初始化与适配
│   │   ├── state/             主题、预设与 URL 状态
│   │   ├── scene/             建筑、表面、交通、氛围与后处理
│   │   └── ui/                HUD 与图标
│   └── tests/                 URL 与状态单元测试
└── .github/workflows/
    ├── ci.yml                 CI 构建与测试
    └── deploy.yml             GitHub Pages 部署
```

## 本地开发与构建

### 前置条件

- Rust stable 与 `wasm32-unknown-unknown` target
- `wasm-pack`
- Node.js 22 或更高版本及 npm
- 支持 WebGL2 的桌面浏览器

安装 Rust target 与 wasm-pack（若尚未安装）：

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-pack
```

### 命令

在仓库根目录执行 Rust 测试：

```sh
cargo test
```

在 `web/` 安装前端依赖并运行开发服务器：

```sh
cd web
npm ci
npm run wasm       # 从仓库根目录构建 wasm-pack 输出
npm run dev
```

其他前端检查与构建命令（均在 `web/`）：

```sh
npm run typecheck
npm test
npm run build
npm run preview
npm run test:e2e   # Playwright；首次执行需安装 Chromium：npx playwright install chromium
npm run build:all  # npm run wasm + npm run build
```

`npm run build` 会先执行 TypeScript 检查，再由 Vite 构建；`npm run build:all` 会先生成 WASM 包。不要将 `web/src/wasm/pkg/` 作为源码提交。

### CI 与部署

`.github/workflows/ci.yml` 在 push 和 pull request 上运行：`cargo test`、`npm ci`、WASM 构建、类型检查、Vitest、前端构建，以及安装 Chromium 后的 Playwright E2E 测试。

`.github/workflows/deploy.yml` 在 push 到 `master` 或手动触发时执行构建，上传 `web/dist` 为 Pages artifact，再通过 `actions/deploy-pages` 发布。仓库 Pages 的发布来源应配置为 **GitHub Actions**。工作流配置为 Actions 部署流程；是否成功须以实际运行记录为准。

## 资产与许可证

建筑、车辆、行人、招牌、材质、纹理、GLSL、UI 图标均由项目代码程序化生成。没有外部图片、HDRI、模型、图标库、CDN 或音频资产。字体通过 npm 打包：Space Grotesk Variable 与 JetBrains Mono Variable，采用 SIL Open Font License 1.1；中文字体使用系统字体栈。

运行时依赖包括 three.js（MIT）、wasm-bindgen、serde 与 serde_json（MIT 和/或 Apache-2.0，详见各自 crate 许可）。构建与测试工具包括 Vite、TypeScript、Vitest、jsdom、Playwright 等。完整组件用途与许可说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。本项目以 MIT License 发布，见 [LICENSE](LICENSE)。

![霓虹街区 · 雨夜霓虹 preset](docs/screenshot.jpg)

*雨夜霓虹（默认街区 #4821，22:42，雨）— 页面实机截图。*

## 验证状态

**本地验证（2026-12-14）：**

- `cargo test`：15 项 Rust 测试通过（覆盖 1,026 个种子的街区几何、时间/天气、交通、行人、水波、粒子、事件调度）。
- `npm run wasm`：release WASM 构建成功，产物 `neon_core_bg.wasm` 约 117 KB（gzip 后约 52 KB）。
- `npm run typecheck`：通过。
- `npm test`：22 项 Vitest 测试通过（主题/预设/URL 7 项 + 真实 WASM 集成 15 项）。
- `npm run build`：Vite 生产构建成功（JS 约 691 KB / gzip 188 KB，另有字体与 WASM 资产）。
- `npx playwright test`：6 项 E2E 测试通过（headless Chromium + SwiftShader，约 1.9 分钟），覆盖 wasm 初始化、canvas 渲染输出、时间/自动循环、色板/天气/预设、三类点击交互与悬停提示、URL 状态恢复、摄影模式暂停与 PNG 导出、换街、FX 开关与分享链接。

**CI 与 Pages（2026-12-14，功能提交 `65d4f9a`）：**

- CI 运行 [#49302541763](https://github.com/SovLyn/neon_street_deepseek/actions/runs/49302541763)：**success**。依次通过 `cargo test`、`npm ci`、`npm run wasm`、`npm run typecheck`、`npm test`（22 项）、`npm run build`、Chromium 安装与 `npm run test:e2e`（6 项）。
- Pages 部署运行 [#49302541909](https://github.com/SovLyn/neon_street_deepseek/actions/runs/49302541909)：**success**（构建 → 上传 Pages artifact → `actions/deploy-pages`）。
- 线上核验（<https://sovlyn.github.io/neon_street_deepseek/>，HTTP 200，headless Chromium 1280×800 + SwiftShader）：
  - 页面约 6.3 秒进入就绪；WASM 资产 `assets/neon_core_bg-*.wasm` 返回 200 并成功初始化（车辆/行人/时间状态正常运行）。
  - 分享 URL 恢复：`?seed=7391&time=5.8&weather=snow&theme=acid` 完整还原种子、时间、天气与色板；`data-theme="acid"`、`--accent: #B8FF3D`。
  - Canvas 像素采样非空（平均亮度 46，峰值 674），无 console / page 错误。
  - 三类悬停与点击交互生效：招牌闪烁、路灯开关、水面涟漪（统计 1/1/1）；提示文案正确。
  - 预设切换 `dusk-soda` → `time=18.1, weather=mist, theme=miami`，URL 同步为 `?seed=7391&time=18.1&weather=mist&theme=miami`。
  - 摄影模式暂停/退出正常；PNG 导出 `neon-street-7391-1806.png` 大小 2,051,235 字节，PNG 签名 `89504e47` 正确。
  - 换街后 `seed` 由 7391 变为 5603，`block.seed` 与 URL 同步；默认首页恢复为 `seed=4821 / 22.7 / rain / noir / rain-noir`。

> 注：功能提交 `65d4f9a` 之后仅追加了文档/验证记录与 E2E 超时稳健性调整，应用代码与构建产物未再变动；后续 CI 运行记录见仓库 Actions 历史。

## 制作与 AI 协作说明

本项目由主模型（DeepSeek Flash）负责美术方向、契约、集成与验证；实现任务下发给子代理完成，所有子代理均使用 OpenAI 提供商模型，全程**未调用** `gpt-6.3-astra`。

| 任务 | 模型 | 档位 | 说明 |
|---|---|---|---|
| Rust/WASM 模拟核心 | `gpt-6.2-sol` | high | 高价值算法与模拟核心，选最强可用通用档 |
| 湿路面/反射/水体着色器 | `gpt-6.2-sol` | high | 复杂平面反射与 GLSL，高价值环节 |
| 代码评审（只读） | `gpt-6.2-sol` | high | 独立审查正确性与部署风险 |
| 场景建筑/天空/街具 | `gpt-6.1-sol` | high | 大体量视觉模块，需较好工程能力 |
| 霓虹招牌系统 | `gpt-6.1-sol` | high | Canvas 排版与交互反馈，审美相关 |
| 行人/雨雪/彩蛋 | `gpt-6.1-sol` | high | 多子系统动画模块 |
| HUD 界面 | `gpt-6.1-sol` | high | 编辑感 UI 与响应式细节 |
| QA 测试（WASM + E2E） | `gpt-6.1-sol` | high | 真实 WASM 与浏览器端到端验证 |
| 车流/信号灯/拖尾 | `gpt-6-sol` | medium | 中等复杂度视觉模块，性价比档 |
| 后处理 Bloom/完成通道 | `gpt-6-sol` | medium | 参数与管线集成，中等复杂度 |
| 构建/CI/Pages 脚手架 | `gpt-6-luna` | medium | 机械性配置与工作流 |
| 主题/预设/URL 状态 | `gpt-6-luna` | medium | 按规格转录数据与纯函数 |
| 文档（README/TODO/许可） | `gpt-6-luna` | medium | 文档整理与核对 |

说明：构建与状态两个任务最初尝试 `gpt-5.4-mini`，因当前 OpenAI（Codex/ChatGPT）账号目录不提供该模型而立即失败（未消耗 token），随即改用 `gpt-6-luna`；未发生额度耗尽。

## 已知限制与非目标

- 面向桌面浏览器；不提供移动端布局、触控优化或移动设备性能降级。
- 需要 WebGL2，实际帧率受 GPU、浏览器与驱动影响；软件渲染可能很慢。
- 场景范围固定为一个程序化街区，不是后端驱动或无限生成的城市。
- 无音频、账号、后端或数据库；随机事件低频且仅作氛围反馈，不构成玩法系统。
- 分享 URL 只保存种子、时间、天气和色板；不包括相机位置、FX 开关或自动循环状态。
- PNG 导出使用 WebGL `preserveDrawingBuffer`，可能增加显存占用或影响性能。
- WASM 生成物不纳入源码库，首次本地构建前必须运行 `npm run wasm`。
