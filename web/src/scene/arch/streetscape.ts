import * as THREE from 'three';
import type { BlockPlan } from '../../types';
import { WORLD } from '../../constants';
import { Batch, hash, MaterialBank } from './kit';

export function buildStreetscape(batch: Batch, plan: BlockPlan, materials: MaterialBank): void {
  const sidewalk = materials.standard('sidewalk', 1, 0.56, 0.06);
  const curb = materials.standard('sidewalk', 1.65, 0.65);
  const dark = materials.standard('silhouette', 1.25, 0.48, 0.58);
  const seam = materials.standard('silhouette', 0.75);
  const stone = materials.standard('sidewalk', 0.72, 0.91);
  const ochre = materials.standard('windows', 0.25);
  const north = WORLD.sidewalkNorth, south = WORLD.promenadeSouth;
  const width = WORLD.road.xMax - WORLD.road.xMin;
  batch.box(sidewalk, 0, 0.07, (north.zMin + north.zMax) / 2, width, 0.14, north.zMax - north.zMin);
  batch.box(sidewalk, 0, 0.07, (south.zMin + south.zMax) / 2, width, 0.14, south.zMax - south.zMin);
  batch.box(curb, 0, 0.09, north.zMax - 0.09, width, 0.18, 0.18);
  batch.box(curb, 0, 0.09, south.zMin + 0.09, width, 0.18, 0.18);
  batch.box(ochre, 0, 0.144, -4.99, width, 0.008, 0.32);
  for (let x = -39.6; x <= 40; x += 2.2) {
    batch.box(seam, x, 0.143, -5.8, 0.018, 0.005, 2.18);
    batch.box(seam, x, 0.143, 5.9, 0.018, 0.005, 2.35);
    batch.box(seam, x, 0.19, -4.59, 0.016, 0.025, 0.04);
  }
  batch.box(seam, 0, 0.143, 5.85, width, 0.005, 0.014);
  batch.box(seam, 0, 0.143, -6.05, width, 0.005, 0.014);
  // Tactile ridges are shallow geometry, not luminous decoration.
  for (let x = -39.8; x < 40; x += 0.24) for (const z of [-5.07, -4.98, -4.89]) batch.box(ochre, x, 0.155, z, 0.10, 0.018, 0.035);
  batch.box(stone, 0, -0.88, 7.12, width, 2.04, 0.2);
  batch.box(curb, 0, 0.14, 7.04, width, 0.24, 0.34);
  for (const y of [-0.27, -0.9, -1.48]) batch.box(seam, 0, y, 7.231, width, 0.025, 0.024);
  batch.box(seam, 0, -0.65, 7.236, width, 0.18, 0.015);
  for (let x = -39.6; x < 40; x += 2.4) {
    batch.cylinder(dark, x, 0.76, 7.02, 0.032, 0.04, 1.18, 6);
    batch.box(dark, x, 0.26, 7.02, 0.15, 0.06, 0.17);
  }
  batch.rod(dark, -40, 1.33, 7.02, 40, 1.33, 7.02, 0.045);
  batch.rod(dark, -40, 0.78, 7.02, 40, 0.78, 7.02, 0.025);
  for (let i = 0; i < 6; i++) {
    const x = -25 + i * 9.3 + hash(plan.seed, i + 100) * 2;
    const paint = materials.basic(`neon${i % 5}`, 0.8, 0.23);
    batch.box(paint, x, -0.26, 7.25, 0.75 + hash(plan.seed, i + 200), 0.027, 0.012, 0, 0, 0.12);
    batch.box(paint, x + 0.28, -0.36, 7.252, 0.3, 0.018, 0.012, 0, 0, -0.17);
  }
  for (const boat of plan.boats) {
    const x = boat.x + 1.45;
    batch.cylinder(dark, x, 0.34, 6.79, 0.09, 0.14, 0.38, 8);
    batch.box(dark, x, 0.5, 6.79, 0.44, 0.08, 0.15);
    batch.box(dark, x, 0.17, 6.79, 0.3, 0.06, 0.3);
  }
  if (plan.boats.length) {
    const x = plan.boats[0].x - 1.9;
    for (const sx of [-0.3, 0.3]) batch.rod(dark, x + sx, -1.6, 7.45, x + sx, 0.58, 7.45, 0.035);
    for (let i = 0; i < 8; i++) batch.rod(dark, x - 0.3, -1.5 + i * 0.28, 7.45, x + 0.3, -1.5 + i * 0.28, 7.45, 0.026);
  }
  // Navigation/safety lights intentionally stay red instead of becoming theme accents.
  const redSafetyLight = new THREE.MeshBasicMaterial({ color: '#e0483d', toneMapped: false });
  redSafetyLight.color.multiplyScalar(1.4);
  // Tunnel-like end gateways conceal traffic appearing at |x|=41.5.
  for (const side of [-1, 1]) {
    const x = WORLD.gates.x * side;
    batch.box(dark, x, 9.8, 0, 3.6, 1.35, 12.2);
    batch.box(stone, x, 4.6, -5.63, 2.7, 9.2, 0.95);
    batch.box(stone, x, 4.6, 5.63, 2.7, 9.2, 0.95);
    for (const z of [-5.8, 5.8]) {
      batch.box(seam, x, 9.0, z, 3.9, 0.4, 0.2);
      batch.box(seam, x, 10.65, z, 4.1, 0.24, 0.3);
    }
    for (let i = 0; i < 6; i++) {
      const z = -4.7 + i * 1.9;
      batch.rod(seam, x - 1.7, 9.3, z, x + 1.7, 10.4, z, 0.07);
      batch.box(redSafetyLight, x - side * 1.84, 9.33, z, 0.025, 0.06, 0.09);
    }
  }

  // Two distant depth layers rather than a uniform wall of background towers.
  const silhouette = materials.standard('silhouette', 0.8);
  const farSilhouette = materials.standard('silhouette', 0.65);
  const distantWindow = materials.basic('windows', 0.72);
  for (let i = 0; i < 29; i++) {
    const x = -65 + i * 4.6;
    const width = 2.8 + hash(plan.seed, i + 300) * 2.5;
    const height = 7 + hash(plan.seed, i + 400) * 16;
    const z = -34 - hash(plan.seed, i + 500) * 12;
    const material = i % 2 ? silhouette : farSilhouette;
    batch.box(material, x, height / 2, z, width, height, 3.5);
    if (i % 3 === 0) batch.box(material, x, height + 0.8, z, width * 0.4, 1.6, 1.5);
    if (i % 5 === 0) batch.rod(dark, x, height, z, x, height + 3, z, 0.035);
    for (let floor = 0; floor < Math.floor(height / 2.3); floor++) {
      for (let col = 0; col < 3; col++) if (hash(plan.seed + i, floor * 3 + col) < 0.18) batch.box(distantWindow, x - width * 0.3 + col * width * 0.3, 2 + floor * 2.3, z + 1.76, 0.19, 0.28, 0.01);
    }
  }
}
