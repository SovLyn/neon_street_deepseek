import * as THREE from 'three';
import type { BlockPlan, FrameState } from '../../types';
import { WORLD } from '../../constants';
import { Batch, hash, MaterialBank } from './kit';

interface WindowSpec { x: number; y: number; w: number; h: number; threshold: number; cool: boolean }
export interface Antenna { material: THREE.MeshBasicMaterial; phase: number }

export function buildBuildings(group: THREE.Group, batch: Batch, plan: BlockPlan, materials: MaterialBank) {
  const windows: WindowSpec[] = [];
  const antennas: Antenna[] = [];
  const front = WORLD.buildings.frontZ;
  const darkMetal = materials.standard('silhouette', 1.3, 0.52, 0.55);
  const glass = materials.standard('moon', 0.035, 0.19, 0.4);
  const warmStore = materials.basic('windows', 1.26);
  const interior = materials.standard('windows', 0.21, 0.75);
  let escapeCount = 0;

  for (const building of plan.buildings) {
    const { x, width: w, height: h, depth: d, seed } = building;
    const centerZ = front - d / 2;
    const blade = plan.signs.find(sign => sign.buildingId === building.id && sign.kind === 'vertical');
    const canopyInset = blade ? 1.2 : 0;
    const canopyX = x + (blade ? (blade.x > x ? -1 : 1) * canopyInset / 2 : 0);
    const facade = materials.standard(`facade${building.facadeRole}`);
    const side = materials.standard(`facade${building.facadeRole}`, 0.65);
    const concrete = materials.standard(`facade${building.facadeRole}`, 1.55);
    const paint = materials.standard(`neon${building.trimRole}`, 0.19);
    batch.box(side, x, (h - 0.45) / 2, centerZ, w, h - 0.45, d);
    batch.box(facade, x, (h - 0.45) / 2, front + 0.015, w - 0.16, h - 0.45, 0.05);
    for (let row = 1; row <= building.floors; row++) {
      batch.box(side, x, WORLD.floor.ground + (row - 1) * WORLD.floor.upper, front + 0.055, w - 0.24, 0.075, 0.09);
    }
    batch.box(darkMetal, x, 0.3, front + 0.06, w, 0.32, 0.2);
    for (const sx of [-1, 1]) {
      batch.box(concrete, x + sx * (w / 2 - 0.16), (h - 0.45) / 2, front + 0.09, 0.24, h - 0.45, 0.22);
      batch.box(paint, x + sx * (w / 2 - 0.35), 2, front + 0.15, 0.07, 3.65, 0.08);
      batch.box(concrete, x + sx * (w / 2 - 0.11), h - 0.22, centerZ, 0.22, 0.44, d);
    }
    batch.box(concrete, x, h - 0.22, front - 0.09, w, 0.44, 0.28);
    batch.box(concrete, x, h - 0.22, front - d + 0.1, w, 0.44, 0.25);
    batch.box(concrete, x, h - 0.55, front + 0.13, w + 0.22, 0.18, 0.38);
    batch.box(concrete, x, WORLD.floor.ground + 0.03, front + 0.10, w, 0.18, 0.29);
    if (building.style === 0) {
      // Slim ribs and a stepped crown give the hero towers a distinct skyline.
      for (const sx of [-1, 1]) batch.box(paint, x + sx * (w / 2 - 0.54), h / 2 + 1.8, front + 0.075, 0.09, h - 4.1, 0.12);
      batch.box(side, x, h + 0.36, centerZ - 0.8, w * 0.6, 0.72, d * 0.48);
      batch.box(concrete, x, h + 0.75, centerZ - 0.8, w * 0.63, 0.1, d * 0.5);
    }

    // Shops are luminous interiors, towers have a quieter stone-framed lobby.
    const panels = building.style === 2 ? 2 : building.style === 0 ? 3 : Math.max(2, Math.floor(w / 1.7));
    const bay = (w - 0.95) / panels;
    for (let p = 0; p < panels; p++) {
      const px = x - (w - 0.95) / 2 + bay * (p + 0.5);
      const door = p === panels - 1;
      batch.box(darkMetal, px, 1.58, front + 0.08, bay - 0.06, 2.65, 0.18);
      batch.box(glass, px, 1.63, front + 0.18, bay - 0.19, 2.38, 0.035);
      if (!door) {
        batch.box(warmStore, px, 1.69, front + 0.205, bay - 0.32, 1.88, 0.018);
        // Dark interior silhouettes/shelves prevent flat, featureless lightboxes.
        batch.box(interior, px, 0.74, front + 0.23, bay - 0.30, 0.24, 0.045);
        batch.box(darkMetal, px, 1.25, front + 0.24, bay - 0.28, 0.055, 0.065);
        batch.box(darkMetal, px, 1.95, front + 0.24, bay - 0.28, 0.045, 0.065);
        for (let item = 0; item < 3; item++) batch.box(interior, px - bay * 0.25 + item * bay * 0.25, 1.44, front + 0.25, bay * 0.12, 0.32 + hash(seed, p * 5 + item) * 0.16, 0.05);
      } else {
        batch.box(interior, px, 2.5, front + 0.21, bay - 0.26, 0.17, 0.03);
        batch.box(darkMetal, px + bay * 0.2, 1.35, front + 0.24, 0.045, 0.38, 0.06);
        batch.box(concrete, px, 0.22, front + 0.39, bay - 0.05, 0.16, 0.65);
      }
      batch.box(darkMetal, px, 1.64, front + 0.26, 0.055, 2.37, 0.055);
      if (building.style === 2 && p === 0) {
        for (let slat = 0; slat < 15; slat++) batch.box(side, px, 0.6 + slat * 0.14, front + 0.29, bay - 0.19, 0.07, 0.055);
      }
    }
    if (building.style !== 0) {
      const canopyWidth = w - 0.35 - canopyInset;
      batch.box(paint, canopyX, 2.88, front + 0.5, canopyWidth, 0.12, 1.1, 0.18);
      batch.box(paint, canopyX, 2.73, front + 1.02, canopyWidth, 0.22, 0.065);
      for (const sx of [-1, 1]) batch.rod(darkMetal, canopyX + sx * (canopyWidth / 2 - 0.15), 2.4, front + 0.1, canopyX + sx * (canopyWidth / 2 - 0.15), 2.8, front + 0.95, 0.025);
    } else {
      batch.box(concrete, canopyX, 3.05, front + 0.56, w - 0.6 - canopyInset, 0.18, 1.25);
      batch.box(warmStore, canopyX, 2.93, front + 0.65, (w - canopyInset) * 0.5, 0.025, 0.42);
    }

    const cols = Math.max(2, building.windowCols);
    const spacing = (w - 1.3) / cols;
    const ww = Math.min(1.12, spacing * (building.style === 2 ? 0.55 : 0.65));
    const wh = building.style === 0 ? 1.75 : 1.5;
    for (let row = 0; row < building.floors - 1; row++) {
      const wy = WORLD.floor.ground + (row + 0.5) * WORLD.floor.upper;
      if (row > 0 && (building.style === 3 || row % 3 === 0)) batch.box(concrete, x, wy - WORLD.floor.upper / 2, front + 0.07, w - 0.25, 0.08, 0.14);
      for (let col = 0; col < cols; col++) {
        const wx = x - (w - 1.3) / 2 + spacing * (col + 0.5);
        const index = row * cols + col;
        windows.push({ x: wx, y: wy, w: ww, h: wh, threshold: hash(seed, index + 20), cool: hash(seed, index + 1000) < 0.09 });
        batch.box(darkMetal, wx, wy, front + 0.045, ww + 0.15, wh + 0.14, 0.10);
        batch.box(concrete, wx, wy - wh / 2 - 0.10, front + 0.15, ww + 0.25, 0.12, 0.32);
        batch.box(darkMetal, wx, wy, front + 0.13, 0.038, wh, 0.045);
        const nearBlade = blade !== undefined && Math.abs(blade.x - wx) < 1.0 && Math.abs(blade.y - wy) < blade.height / 2 + 0.8;
        if (building.style === 3 && (col + row) % 2 === 0 && !nearBlade) {
          const by = wy - wh / 2 - 0.19;
          batch.box(concrete, wx, by, front + 0.35, ww + 0.52, 0.13, 0.68);
          for (let bar = 0; bar < 3; bar++) batch.box(darkMetal, wx, by + 0.25 + bar * 0.23, front + 0.68, ww + 0.48, 0.035, 0.035);
          for (const sx of [-1, 1]) batch.box(darkMetal, wx + sx * (ww / 2 + 0.21), by + 0.45, front + 0.66, 0.035, 0.82, 0.035);
        } else if (hash(seed, index + 300) < 0.19 && !nearBlade) {
          batch.box(concrete, wx + 0.18, wy - wh / 2 - 0.3, front + 0.24, 0.68, 0.36, 0.43);
          for (let g = 0; g < 4; g++) batch.box(darkMetal, wx - 0.06 + g * 0.13, wy - wh / 2 - 0.3, front + 0.465, 0.035, 0.22, 0.02);
        }
      }
    }
    // Side-wall service windows are deliberately sparse and unlit.
    for (let row = 0; row < building.floors - 1; row++) {
      for (let col = 0; col < 3; col++) batch.box(glass, x + w / 2 + 0.005, 5.2 + row * 2.9, front - 1.9 - col * 2.5, 0.035, 1.28, 0.9);
    }
    const pipeX = x - w / 2 + 0.07;
    batch.cylinder(darkMetal, pipeX, h / 2, front + 0.24, 0.055, 0.055, h - 0.45, 6);
    for (let clamp = 1; clamp < h; clamp += 3.3) batch.box(concrete, pipeX, clamp, front + 0.24, 0.18, 0.05, 0.16);

    if (escapeCount < 2 && (building.style === 2 || building.style === 3)) {
      escapeCount++;
      const ex = x + (blade && blade.x > x ? -1 : 1) * (w / 2 - 0.72);
      const ez = front + 0.77;
      for (let level = 1; level < building.floors - 1; level++) {
        const y = 3.5 + level * 2.9;
        batch.box(darkMetal, ex, y, front + 0.42, 1.15, 0.08, 0.9);
        for (const sx of [-1, 1]) batch.box(darkMetal, ex + sx * 0.51, y + 0.45, ez, 0.03, 0.9, 0.03);
        batch.box(darkMetal, ex, y + 0.88, ez, 1.1, 0.035, 0.035);
        const lx = ex + (level % 2 === 0 ? -0.25 : 0.25);
        for (const sx of [-1, 1]) batch.box(darkMetal, lx + sx * 0.19, y + 1.45, ez + 0.15, 0.035, 2.9, 0.035);
        for (let rung = 0; rung < 10; rung++) batch.box(darkMetal, lx, y + rung * 0.29, ez + 0.15, 0.4, 0.027, 0.027);
      }
    }

    for (let i = 0; i < building.roofProps.length; i++) {
      const prop = building.roofProps[i];
      const px = x + prop.x, pz = centerZ + prop.z, s = prop.scale;
      const py = h - 0.4;
      if (prop.kind === 'tank') {
        batch.cylinder(paint, px, py + 1.55 * s, pz, 0.71 * s, 0.71 * s, 1.5 * s, 10);
        batch.cylinder(concrete, px, py + 2.42 * s, pz, 0, 0.83 * s, 0.32 * s, 10);
        for (const dz of [-0.44, 0.44]) for (const dx of [-0.44, 0.44]) batch.box(darkMetal, px + dx * s, py + 0.43 * s, pz + dz * s, 0.09 * s, 0.88 * s, 0.09 * s);
        for (const sy of [1.0, 2.15]) batch.cylinder(darkMetal, px, py + sy * s, pz, 0.73 * s, 0.73 * s, 0.065 * s, 10);
      } else if (prop.kind === 'ac') {
        batch.box(concrete, px, py + 0.43 * s, pz, 1.6 * s, 0.86 * s, 1.08 * s);
        batch.box(darkMetal, px, py + 0.87 * s, pz, 1.35 * s, 0.045 * s, 0.85 * s);
        for (let grille = 0; grille < 8; grille++) batch.box(darkMetal, px - 0.65 * s + grille * 0.18 * s, py + 0.44 * s, pz + 0.55 * s, 0.045 * s, 0.56 * s, 0.025 * s);
      } else if (prop.kind === 'antenna') {
        batch.cylinder(darkMetal, px, py + 1.65 * s, pz, 0.022 * s, 0.045 * s, 3.3 * s, 6);
        for (let bar = 0; bar < 3; bar++) batch.box(darkMetal, px, py + (2.0 + bar * 0.42) * s, pz, (1.65 - bar * 0.35) * s, 0.035 * s, 0.035 * s, 0, bar * 0.55);
        const tip = new THREE.MeshBasicMaterial({ color: '#ff554b', toneMapped: false });
        // Red navigation lights remain red across palettes; brightness is animated.
        const light = new THREE.Mesh(new THREE.SphereGeometry(0.065 * s, 6, 4), tip);
        light.position.set(px, py + 3.34 * s, pz);
        group.add(light);
        antennas.push({ material: tip, phase: hash(seed, i + 800) * Math.PI * 2 });
      } else {
        batch.cylinder(darkMetal, px, py + 0.4 * s, pz, 0.22 * s, 0.22 * s, 0.8 * s, 8);
        batch.cylinder(concrete, px, py + 0.83 * s, pz, 0.37 * s, 0.28 * s, 0.14 * s, 8);
      }
    }
  }

  const ordered = [...plan.buildings].sort((a, b) => a.x - b.x);
  for (let i = 1; i < ordered.length; i++) {
    const left = ordered[i - 1], right = ordered[i];
    const a = left.x + left.width / 2, b = right.x - right.width / 2;
    if (b - a <= 0.25) continue;
    const height = Math.min(left.height, right.height, 12);
    batch.box(materials.standard('silhouette', 0.75), (a + b) / 2, height / 2, -10.6, b - a, height, 0.15);
    batch.box(darkMetal, a + 0.02, height / 2, -8.8, 0.06, height, 3.4);
    batch.box(darkMetal, b - 0.02, height / 2, -8.8, 0.06, height, 3.4);
    batch.box(materials.basic(`neon${left.trimRole}`, 1.1), a + 0.1, 2.8, -10.48, 0.035, 4.5, 0.035);
  }

  const windowGeometry = new THREE.PlaneGeometry(1, 1);
  const dark = new THREE.InstancedMesh(windowGeometry, glass, windows.length);
  const warmMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
  const coolMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
  const lit = new THREE.InstancedMesh(windowGeometry, warmMaterial, windows.length);
  const cool = new THREE.InstancedMesh(windowGeometry, coolMaterial, windows.length);
  dark.name = 'Architecture / dark glazing';
  lit.name = 'Architecture / warm occupied windows';
  cool.name = 'Architecture / cool occupied windows';
  lit.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  cool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const matrices = new Float32Array(windows.length * 16);
  const transform = new THREE.Object3D();
  for (let i = 0; i < windows.length; i++) {
    const window = windows[i];
    transform.position.set(window.x, window.y, front + 0.105);
    transform.scale.set(window.w, window.h, 1);
    transform.updateMatrix();
    dark.setMatrixAt(i, transform.matrix);
    transform.position.z += 0.006;
    transform.updateMatrix();
    transform.matrix.toArray(matrices, i * 16);
  }
  // Updating compacted instances changes their distribution: never cache an obsolete bound.
  lit.frustumCulled = cool.frustumCulled = false;
  dark.computeBoundingSphere();
  lit.count = cool.count = 0;
  group.add(dark, lit, cool);
  const matrix = new THREE.Matrix4();
  let previousFraction = -1;
  let timer = 1;
  return {
    antennas,
    update(dt: number, time: number, frame: FrameState, surge: number): void {
      warmStore.color.copy(materials.palette.color('windows')).multiplyScalar(1.26 + surge * 0.2);
      warmMaterial.color.copy(materials.palette.color('windows')).multiplyScalar(1.24 + surge * 0.32);
      coolMaterial.color.copy(materials.palette.color('moon')).multiplyScalar(1.06 + surge * 0.22);
      timer += Math.max(0, dt);
      if (timer > 0.125 || Math.abs(frame.windowLit - previousFraction) > 0.01) {
        timer = 0;
        previousFraction = frame.windowLit;
        let warmCount = 0, coolCount = 0;
        for (let i = 0; i < windows.length; i++) {
          const window = windows[i];
          if (window.threshold >= frame.windowLit) continue;
          matrix.fromArray(matrices, i * 16);
          if (window.cool) cool.setMatrixAt(coolCount++, matrix); else lit.setMatrixAt(warmCount++, matrix);
        }
        lit.count = warmCount;
        cool.count = coolCount;
        lit.instanceMatrix.needsUpdate = cool.instanceMatrix.needsUpdate = true;
      }
      for (const antenna of antennas) {
        const pulse = Math.pow(Math.max(0, Math.sin(time * 2.5 + antenna.phase)), 12);
        antenna.material.color.setRGB(1, 0.055, 0.025).multiplyScalar((0.15 + pulse * 2.7) * (1 + surge * 0.3));
      }
    },
  };
}
