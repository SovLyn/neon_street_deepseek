import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD } from '../constants';
import type { CarFrame, FrameState, Palette, TrafficHandle } from '../types';

const HALF_PI = Math.PI / 2;
const WHEEL_RADIUS = 0.31;
const LENS_COLORS = ['#35FFA0', '#FFB52E', '#FF3B45'] as const;

interface Model {
  length: number;
  width: number;
  height: number;
  wheelX: number;
  roofStart: number;
  roofEnd: number;
}

const MODELS: readonly Model[] = [
  { length: 4.3, width: 1.78, height: 1.4, wheelX: 1.38, roofStart: -1.13, roofEnd: 0.94 },
  { length: 3.6, width: 1.72, height: 1.5, wheelX: 1.12, roofStart: -1.36, roofEnd: 0.72 },
  { length: 4.7, width: 1.86, height: 2.0, wheelX: 1.52, roofStart: -1.73, roofEnd: 1.40 },
  { length: 4.3, width: 1.78, height: 1.4, wheelX: 1.38, roofStart: -1.13, roofEnd: 0.94 },
];

interface CarVisual {
  group: THREE.Group;
  kind: number;
  role: number;
  body: THREE.MeshStandardMaterial;
  id: number;
  beam: THREE.MeshBasicMaterial;
  trails: THREE.MeshBasicMaterial;
  tail: THREE.MeshBasicMaterial;
  lampGlow: THREE.MeshBasicMaterial;
  tailGlow: THREE.MeshBasicMaterial;
  beamMesh: THREE.Mesh;
  trailMesh: THREE.Mesh;
  taxiLight?: THREE.MeshBasicMaterial;
  lastX: number;
  lastDir: number;
  wheelAngle: number;
}

function radialTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,0.96)');
  gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function beamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(18, 32, 3, 48, 32, 74);
  gradient.addColorStop(0, 'rgba(255,255,255,0.95)');
  gradient.addColorStop(0.33, 'rgba(255,255,255,0.40)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function trailTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createLinearGradient(0, 0, 128, 0);
  gradient.addColorStop(0, 'rgba(255,255,255,0)');
  gradient.addColorStop(0.55, 'rgba(255,255,255,0.2)');
  gradient.addColorStop(1, 'rgba(255,255,255,1)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 16);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function box(group: THREE.Group, geometry: THREE.BoxGeometry, material: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  group.add(mesh);
  return mesh;
}

function mergedBoxes(boxes: readonly (readonly [number, number, number, number, number, number])[]): THREE.BufferGeometry {
  const pieces: THREE.BufferGeometry[] = [];
  for (const [x, y, z, sx, sy, sz] of boxes) {
    const geo = new THREE.BoxGeometry(sx, sy, sz);
    geo.translate(x, y, z);
    pieces.push(geo);
  }
  const result = mergeGeometries(pieces)!;
  for (const piece of pieces) piece.dispose();
  return result;
}

function windowGeometry(model: Model): THREE.BufferGeometry {
  const { length: l, width: w, height: h, roofStart: a, roofEnd: b } = model;
  const shoulder = Math.min(h - 0.28, 0.90);
  const roof = h - 0.10;
  const side = new THREE.Shape();
  side.moveTo(-l / 2 + 0.33, shoulder + 0.035);
  side.lineTo(a + 0.15, roof - 0.055);
  side.lineTo(b - 0.18, roof - 0.055);
  side.lineTo(Math.min(l / 2 - 0.38, b + 0.42), shoulder + 0.035);
  side.closePath();
  const front = b - 0.11;
  const back = a + 0.11;
  const shapes: THREE.BufferGeometry[] = [];
  for (const z of [-w / 2 - 0.008, w / 2 + 0.008]) {
    const g = new THREE.ShapeGeometry(side);
    g.translate(0, 0, z);
    shapes.push(g);
  }
  // Narrow windshield and rear window strips across the roof, slightly clear of the body.
  const pane = new THREE.BoxGeometry(0.045, roof - shoulder - 0.12, w - 0.15);
  pane.translate(front + 0.22, (roof + shoulder) / 2, 0);
  shapes.push(pane);
  const rear = pane.clone();
  rear.translate(back - front - 0.42, 0, 0);
  shapes.push(rear);
  const geometry = mergeGeometries(shapes)!;
  for (const shape of shapes) shape.dispose();
  return geometry;
}

export function createTraffic(scene: THREE.Scene, initialPalette: Palette): TrafficHandle {
  const group = new THREE.Group();
  group.name = 'Traffic';
  scene.add(group);
  const cars = new THREE.Group();
  const signals = new THREE.Group();
  group.add(cars, signals);

  const disposables = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>();
  const own = <T extends THREE.BufferGeometry | THREE.Material | THREE.Texture>(value: T): T => {
    disposables.add(value);
    return value;
  };
  const radial = own(radialTexture());
  const beamMap = own(beamTexture());
  const trailMap = own(trailTexture());
  const white = new THREE.Color('#FFF2D2').multiplyScalar(1.75);
  const red = new THREE.Color('#FF2A3C').multiplyScalar(1.9);
  const windowMat = own(new THREE.MeshStandardMaterial({ color: '#0A0E16', roughness: 0.08, metalness: 0.7, side: THREE.DoubleSide }));
  const trimMat = own(new THREE.MeshStandardMaterial({ color: '#111723', roughness: 0.75, metalness: 0.28 }));
  const hubMat = own(new THREE.MeshStandardMaterial({ color: '#66717D', roughness: 0.49, metalness: 0.63 }));
  const tireMat = own(new THREE.MeshStandardMaterial({ color: '#0B0D12', roughness: 0.88 }));
  const shadowMat = own(new THREE.MeshBasicMaterial({ map: radial, color: '#090B13', transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
  const wheelGeo = own(new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.22, 12, 1));
  wheelGeo.rotateX(HALF_PI);
  const wheelInstances = new THREE.InstancedMesh(wheelGeo, tireMat, WORLD.car.maxCount * 4);
  wheelInstances.frustumCulled = false;
  cars.add(wheelInstances);
  const wheelPosition = new THREE.Vector3();
  const wheelRotation = new THREE.Quaternion();
  const yawRotation = new THREE.Quaternion();
  const spinRotation = new THREE.Quaternion();
  const wheelScale = new THREE.Vector3(1, 1, 1);
  const hiddenScale = new THREE.Vector3(0, 0, 0);
  const wheelMatrix = new THREE.Matrix4();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i < WORLD.car.maxCount * 4; i++) {
    wheelMatrix.compose(wheelPosition, wheelRotation, hiddenScale);
    wheelInstances.setMatrixAt(i, wheelMatrix);
  }
  wheelInstances.instanceMatrix.needsUpdate = true;
  const groundGeo = own(new THREE.PlaneGeometry(1, 1));
  groundGeo.rotateX(-HALF_PI);
  const sharedBox = own(new THREE.BoxGeometry(1, 1, 1));
  const templates = MODELS.map((model) => {
    const { length: l, width: w, height: h, roofStart: a, roofEnd: b } = model;
    const shoulder = Math.min(h - 0.28, 0.90);
    const profile = new THREE.Shape();
    profile.moveTo(-l / 2 + 0.17, 0.31);
    profile.lineTo(-l / 2, 0.48);
    profile.lineTo(-l / 2 + 0.12, shoulder - 0.08);
    profile.lineTo(a, shoulder);
    profile.lineTo(a + 0.22, h - 0.07);
    profile.lineTo(b - 0.19, h - 0.07);
    profile.lineTo(b + 0.40, shoulder);
    profile.lineTo(l / 2 - 0.12, shoulder - 0.07);
    profile.lineTo(l / 2, 0.49);
    profile.lineTo(l / 2 - 0.14, 0.31);
    profile.closePath();
    const body = own(new THREE.ExtrudeGeometry(profile, { depth: w - 0.08, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 1, curveSegments: 1 }));
    body.translate(0, 0, -w / 2 + 0.04);
    const windows = own(windowGeometry(model));
    const trim = own(mergedBoxes([
      [0, 0.37, 0, l + 0.01, 0.13, w + 0.02],
      [l / 2 + 0.005, 0.49, 0, 0.075, 0.16, w + 0.01],
      [-l / 2 - 0.005, 0.49, 0, 0.075, 0.16, w + 0.01],
    ]));
    const heads = own(mergedBoxes([-1, 1].map((side): [number, number, number, number, number, number] => [l / 2 + 0.047, 0.64, side * (w / 2 - 0.25), 0.08, 0.14, 0.32])));
    const tails = own(mergedBoxes([-1, 1].map((side): [number, number, number, number, number, number] => [-l / 2 - 0.047, 0.68, side * (w / 2 - 0.23), 0.075, 0.20, 0.24])));
    const hubs = own(mergedBoxes([-1, 1].flatMap((xSide) => [-1, 1].map((zSide): [number, number, number, number, number, number] => [xSide * model.wheelX, WHEEL_RADIUS, zSide * (w / 2 + 0.137), 0.12, 0.12, 0.018]))));
    const headGlows = own(mergedLampGlows(l / 2 + 0.10, 0.64, w / 2 - 0.25));
    const tailGlows = own(mergedLampGlows(-l / 2 - 0.11, 0.68, w / 2 - 0.23));
    return { body, windows, trim, heads, tails, hubs, headGlows, tailGlows };
  });

  const pool: (CarVisual | undefined)[] = new Array(WORLD.car.maxCount);
  const seen = new Uint8Array(WORLD.car.maxCount);
  const paletteColors = initialPalette.scene.carColors.map((hex) => new THREE.Color(hex));
  const paletteStart = paletteColors.map((color) => color.clone());
  const paletteGoal = paletteColors.map((color) => color.clone());
  let paletteElapsed = 0.55;
  const bodyMaterials: THREE.MeshStandardMaterial[][] = [[], [], [], []];
  const taxiMaterials: THREE.MeshBasicMaterial[] = [];
  const taxiStart = new THREE.Color(initialPalette.scene.windows);
  const taxiCurrent = taxiStart.clone();
  const taxiGoal = taxiStart.clone();

  function makeCar(id: number, kind: number, role: number): CarVisual {
    const model = MODELS[kind];
    const template = templates[kind];
    const car = new THREE.Group();
    car.name = `Car ${id}`;
    cars.add(car);
    const body = own(new THREE.MeshStandardMaterial({ color: paletteColors[role], metalness: 0.45, roughness: 0.32 }));
    bodyMaterials[role].push(body);
    car.add(new THREE.Mesh(template.body, body), new THREE.Mesh(template.windows, windowMat), new THREE.Mesh(template.trim, trimMat), new THREE.Mesh(template.hubs, hubMat));
    const headMat = own(new THREE.MeshBasicMaterial({ color: white, toneMapped: false }));
    const tail = own(new THREE.MeshBasicMaterial({ color: red, toneMapped: false }));
    car.add(new THREE.Mesh(template.heads, headMat), new THREE.Mesh(template.tails, tail));
    // FX live in the unbobbing root group so their flat quads remain on the road.
    const shadow = new THREE.Mesh(groundGeo, shadowMat);
    shadow.position.y = 0.021;
    shadow.scale.set(model.length + 0.8, model.width + 0.68, 1);
    car.add(shadow);
    const beam = own(new THREE.MeshBasicMaterial({ map: beamMap, color: '#FFE7B4', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    const beamMesh = new THREE.Mesh(groundGeo, beam);
    beamMesh.position.set(model.length / 2 + 2.48, 0.031, 0);
    beamMesh.scale.set(5.5, 2.4, 1);
    car.add(beamMesh);
    const trails = own(new THREE.MeshBasicMaterial({ map: trailMap, color: '#FF4735', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    const trailGeo = own(mergedTrailGeometry(model.width));
    const trailMesh = new THREE.Mesh(trailGeo, trails);
    trailMesh.position.set(-model.length / 2 - 0.92, 0.036, 0);
    car.add(trailMesh);
    const lampGlow = own(new THREE.MeshBasicMaterial({ map: radial, color: white, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    const tailGlow = own(new THREE.MeshBasicMaterial({ map: radial, color: red, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    car.add(new THREE.Mesh(template.headGlows, lampGlow), new THREE.Mesh(template.tailGlows, tailGlow));
    let taxiLight: THREE.MeshBasicMaterial | undefined;
    if (kind === 3) {
      taxiLight = own(new THREE.MeshBasicMaterial({ color: taxiCurrent.clone().multiplyScalar(1.8), toneMapped: false }));
      taxiMaterials.push(taxiLight);
      box(car, sharedBox, trimMat, -0.14, model.height + 0.025, 0, 0.72, 0.10, 0.34);
      box(car, sharedBox, taxiLight, -0.14, model.height + 0.17, 0, 0.65, 0.23, 0.29);
    }
    const result: CarVisual = { id, group: car, kind, role, body, beam, trails, tail, lampGlow, tailGlow, beamMesh, trailMesh, taxiLight, lastX: NaN, lastDir: 0, wheelAngle: 0 };
    pool[id] = result;
    return result;
  }

  function removeCar(car: CarVisual): void {
    cars.remove(car.group);
    bodyMaterials[car.role].splice(bodyMaterials[car.role].indexOf(car.body), 1);
    if (car.taxiLight) taxiMaterials.splice(taxiMaterials.indexOf(car.taxiLight), 1);
    // Shared template geometries and materials are disposed once by the factory; only
    // per-car resources are removed from the ownership set here.
    car.trailMesh.geometry.dispose();
    disposables.delete(car.trailMesh.geometry);
    for (const material of [car.body, car.beam, car.trails, car.tail, car.lampGlow, car.tailGlow, car.taxiLight]) {
      if (material) { material.dispose(); disposables.delete(material); }
    }
    // Headlight material is unique too.
    const head = car.group.children.find((child) => child instanceof THREE.Mesh && child.geometry === templates[car.kind].heads) as THREE.Mesh | undefined;
    if (head && head.material instanceof THREE.Material) { head.material.dispose(); disposables.delete(head.material); }
  }

  const poleMat = own(new THREE.MeshStandardMaterial({ color: '#222A35', metalness: 0.74, roughness: 0.39 }));
  const housingMat = own(new THREE.MeshStandardMaterial({ color: '#151B24', metalness: 0.58, roughness: 0.48 }));
  const inactive = LENS_COLORS.map((hex) => own(new THREE.MeshStandardMaterial({ color: new THREE.Color(hex).multiplyScalar(0.095), emissive: new THREE.Color(hex).multiplyScalar(0.025), metalness: 0.4, roughness: 0.24 })));
  const active = LENS_COLORS.map((hex) => own(new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(2.45), toneMapped: false })));
  const lenses: THREE.Mesh[][] = [];
  const signalGlows: THREE.Sprite[] = [];
  const pedLenses: THREE.Mesh[] = [];
  const signalGlowMats: THREE.SpriteMaterial[] = [];
  const lensGeo = own(new THREE.CylinderGeometry(0.19, 0.19, 0.03, 18));
  lensGeo.rotateZ(HALF_PI);
  const pedRed = own(new THREE.MeshBasicMaterial({ color: '#FF3B45', toneMapped: false }));
  const pedGreen = own(new THREE.MeshBasicMaterial({ color: '#35FFA0', toneMapped: false }));
  const pedOff = own(new THREE.MeshStandardMaterial({ color: '#16252A' }));
  for (const [x, facing] of [[WORLD.signal.positiveX, 1], [WORLD.signal.negativeX, -1]]) {
    const signal = new THREE.Group();
    signal.position.set(x, 0, WORLD.signal.z);
    signals.add(signal);
    box(signal, sharedBox, poleMat, 0, 3.15, 0, 0.19, 6.3, 0.19);
    box(signal, sharedBox, poleMat, 0, 0.13, 0, 0.48, 0.26, 0.48);
    box(signal, sharedBox, poleMat, 0, 6.08, 1.68, 0.11, 0.13, 3.42);
    box(signal, sharedBox, poleMat, 0, 5.82, 3.09, 0.07, 0.68, 0.07);
    box(signal, sharedBox, housingMat, 0, 5.68, 3.10, 0.42, 0.6, 1.86);
    const row: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const lens = new THREE.Mesh(lensGeo, inactive[i]);
      lens.position.set(facing * 0.22, 5.68, 3.10 + (i - 1) * 0.54 * facing);
      signal.add(lens);
      row.push(lens);
    }
    lenses.push(row);
    const glowMaterial = own(new THREE.SpriteMaterial({ map: radial, color: LENS_COLORS[2], transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    signalGlowMats.push(glowMaterial);
    const glow = new THREE.Sprite(glowMaterial);
    glow.position.set(facing * 0.27, 5.68, row[2].position.z);
    glow.scale.set(1.12, 1.12, 1);
    signal.add(glow);
    signalGlows.push(glow);
    box(signal, sharedBox, housingMat, facing * 0.11, 2.80, 0.05, 0.23, 0.53, 0.32);
    const pedestrian = new THREE.Mesh(sharedBox, pedOff);
    pedestrian.position.set(facing * 0.24, 2.80, 0.05);
    pedestrian.scale.set(0.025, 0.19, 0.19);
    signal.add(pedestrian);
    pedLenses.push(pedestrian);
  }
  let signalState = -1;
  let remain = -1;

  function update(dt: number, _time: number, frame: FrameState): void {
    if (paletteElapsed < 0.55) {
      paletteElapsed = Math.min(0.55, paletteElapsed + Math.max(0, dt));
      const t = paletteElapsed / 0.55;
      const eased = t * t * (3 - 2 * t);
      for (let role = 0; role < 4; role++) {
        paletteColors[role].copy(paletteStart[role]).lerp(paletteGoal[role], eased);
        for (const material of bodyMaterials[role]) material.color.copy(paletteColors[role]);
      }
      taxiCurrent.copy(taxiStart).lerp(taxiGoal, eased);
      for (const material of taxiMaterials) material.color.copy(taxiCurrent).multiplyScalar(1.8);
    }
    seen.fill(0);
    for (const data of frame.cars) {
      const { id, lane, kind, role } = data;
      if (!Number.isInteger(id) || id < 0 || id >= pool.length || !WORLD.lanes[lane] || !MODELS[kind] || !Number.isInteger(role) || role < 0 || role > 3) continue;
      seen[id] = 1;
      let visual = pool[id];
      if (visual && (visual.kind !== kind || visual.role !== role)) {
        removeCar(visual);
        visual = undefined;
      }
      if (!visual) visual = makeCar(id, kind, role);
      animateCar(visual, data, frame);
    }
    for (let i = 0; i < pool.length; i++) {
      const visual = pool[i];
      if (visual && !seen[i]) {
        visual.group.visible = false;
        for (let j = 0; j < 4; j++) {
          wheelMatrix.compose(wheelPosition, wheelRotation, hiddenScale);
          wheelInstances.setMatrixAt(i * 4 + j, wheelMatrix);
        }
      }
    }
    wheelInstances.instanceMatrix.needsUpdate = true;

    const state = Math.max(0, Math.min(2, Math.trunc(frame.signal)));
    if (signalState !== state) {
      signalState = state;
      for (let s = 0; s < lenses.length; s++) {
        for (let i = 0; i < 3; i++) lenses[s][i].material = i === state ? active[i] : inactive[i];
        signalGlows[s].position.z = lenses[s][state].position.z;
        signalGlowMats[s].color.set(LENS_COLORS[state]);
        pedLenses[s].material = state === 2 ? pedGreen : state === 0 ? pedRed : pedOff;
      }
    }
    // Smooth brightness envelope near phase changes, without blinking the traffic indication off.
    remain += (frame.signalRemain - remain) * Math.min(1, Math.max(0, dt) * 8);
    const pulse = state === 1 && remain < 0.8 ? 0.82 + 0.18 * Math.sin(remain * 18) : 1;
    for (const material of signalGlowMats) material.opacity = (0.46 + frame.night * 0.32) * pulse;
  }

  function animateCar(visual: CarVisual, data: CarFrame, frame: FrameState): void {
    const model = MODELS[visual.kind];
    const speed = Math.max(0, Math.min(9, data.speed));
    const braking = Math.max(0, Math.min(1, data.braking));
    visual.group.visible = true;
    visual.group.position.set(data.x, 0, WORLD.lanes[data.lane].z);
    visual.group.rotation.y = data.dir === -1 ? Math.PI : 0;
    if (visual.lastDir === data.dir && Number.isFinite(visual.lastX)) {
      const distance = Math.abs(data.x - visual.lastX);
      if (distance < 3) visual.wheelAngle -= distance / WHEEL_RADIUS * data.dir;
    }
    visual.lastX = data.x;
    visual.lastDir = data.dir;
    yawRotation.setFromAxisAngle(yAxis, data.dir === -1 ? Math.PI : 0);
    spinRotation.setFromAxisAngle(zAxis, visual.wheelAngle);
    wheelRotation.copy(yawRotation).multiply(spinRotation);
    for (let j = 0; j < 4; j++) {
      const xSide = j < 2 ? -1 : 1;
      const zSide = j % 2 === 0 ? -1 : 1;
      wheelPosition.set(data.x + data.dir * xSide * model.wheelX, WHEEL_RADIUS, WORLD.lanes[data.lane].z + data.dir * zSide * (model.width / 2 + 0.055));
      wheelMatrix.compose(wheelPosition, wheelRotation, wheelScale);
      wheelInstances.setMatrixAt(visual.id * 4 + j, wheelMatrix);
    }
    const nighttime = Math.max(0, Math.min(1, frame.night));
    const wet = Math.max(0, Math.min(1, frame.wetness));
    visual.beam.opacity = (0.3 + 0.7 * nighttime) * (0.7 + 0.5 * wet) * (0.16 + 0.2 * speed / 7);
    visual.lampGlow.opacity = 0.16 + 0.22 * nighttime;
    visual.tail.color.copy(red).multiplyScalar(0.78 + 0.9 * braking);
    visual.tailGlow.opacity = 0.3 + 0.2 * nighttime + 0.4 * braking;
    visual.tailGlow.color.copy(red).multiplyScalar(1 + 0.45 * braking);
    const length = 1.6 + 2.2 * speed / 7 + 0.8 * braking;
    visual.trailMesh.scale.x = length;
    visual.trailMesh.position.x = -model.length / 2 - length / 2;
    visual.trails.opacity = (0.12 + 0.4 * wet) * (0.3 + 0.7 * nighttime) * (0.5 + 0.5 * braking);
    visual.beamMesh.visible = speed > 0.1 || nighttime > 0.2;
  }

  function setPalette(palette: Palette): void {
    for (let i = 0; i < 4; i++) {
      paletteStart[i].copy(paletteColors[i]);
      paletteGoal[i].set(palette.scene.carColors[i]);
    }
    taxiStart.copy(taxiCurrent);
    taxiGoal.set(palette.scene.windows);
    paletteElapsed = 0;
  }

  function dispose(): void {
    scene.remove(group);
    wheelInstances.dispose();
    for (const resource of disposables) resource.dispose();
    disposables.clear();
  }

  return { group, update, setPalette, dispose };
}

function mergedLampGlows(x: number, y: number, z: number): THREE.BufferGeometry {
  const pieces: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const quad = new THREE.PlaneGeometry(0.46, 0.46);
    quad.rotateY(HALF_PI);
    quad.translate(x, y, side * z);
    pieces.push(quad);
  }
  const geometry = mergeGeometries(pieces)!;
  for (const piece of pieces) piece.dispose();
  return geometry;
}

function mergedTrailGeometry(width: number): THREE.BufferGeometry {
  const pieces: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const strip = new THREE.PlaneGeometry(1, 0.13);
    strip.rotateX(-HALF_PI);
    strip.translate(0, 0, side * (width / 2 - 0.23));
    pieces.push(strip);
  }
  const geometry = mergeGeometries(pieces)!;
  for (const piece of pieces) piece.dispose();
  return geometry;
}
