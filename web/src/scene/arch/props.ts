import * as THREE from 'three';
import type { BlockPlan, FrameState } from '../../types';
import { WORLD } from '../../constants';
import { Batch, hash, MaterialBank } from './kit';

interface Vending { material: THREE.MeshBasicMaterial; poolMaterial: THREE.MeshBasicMaterial; role: number; phase: number }
interface Boat { group: THREE.Group; phase: number; yaw: number; rope: THREE.InstancedMesh; x: number; z: number }

function vendingTexture(seed: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 512;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Architecture requires a 2D canvas context');
  context.fillStyle = '#101a26'; context.fillRect(0, 0, 256, 512);
  context.fillStyle = '#f5f1dd'; context.fillRect(12, 10, 232, 72);
  context.fillStyle = '#192737'; context.font = 'bold 25px monospace';
  context.fillText('24 / DRINKS', 20, 55);
  const colors = ['#ff795d', '#ffe7a0', '#63d7d0', '#8eabd9', '#d7edaa'];
  for (let row = 0; row < 4; row++) {
    const y = 111 + row * 76;
    context.fillStyle = '#263542'; context.fillRect(15, y - 5, 184, 68);
    for (let col = 0; col < 5; col++) {
      const x = 22 + col * 34;
      context.fillStyle = colors[Math.floor(hash(seed, row * 5 + col) * colors.length)];
      context.fillRect(x, y + 10, 21, 39);
      context.fillStyle = '#e1e9e3'; context.fillRect(x + 2, y + 7, 17, 4);
      context.fillRect(x + 2, y + 26, 17, 7);
      context.fillStyle = '#8b9c9e'; context.fillRect(x + 2, y + 49, 17, 3);
    }
    context.fillStyle = '#bfc6c0'; context.fillRect(15, y + 58, 184, 3);
  }
  context.fillStyle = '#ffe5ad'; context.fillRect(213, 121, 25, 38);
  context.fillStyle = '#8acbc9';
  for (let i = 0; i < 5; i++) context.fillRect(217, 185 + i * 30, 16, 8);
  context.fillStyle = '#060e19'; context.fillRect(29, 437, 151, 39);
  context.fillStyle = '#647b87'; context.fillRect(29, 437, 151, 4);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function hullGeometry(): THREE.BufferGeometry {
  const outline = [[-2.15, 0], [-1.5, -0.77], [1.43, -0.77], [2.15, 0], [1.43, 0.77], [-1.5, 0.77]];
  const positions: number[] = [], uv: number[] = [];
  function vertex(x: number, y: number, z: number): void { positions.push(x, y, z); uv.push(x * 0.2 + 0.5, z * 0.5 + 0.5); }
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    vertex(a[0], 0.32, a[1]); vertex(a[0] * 0.75, -0.3, a[1] * 0.65); vertex(b[0], 0.32, b[1]);
    vertex(b[0], 0.32, b[1]); vertex(a[0] * 0.75, -0.3, a[1] * 0.65); vertex(b[0] * 0.75, -0.3, b[1] * 0.65);
    vertex(0, -0.3, 0); vertex(b[0] * 0.75, -0.3, b[1] * 0.65); vertex(a[0] * 0.75, -0.3, a[1] * 0.65);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

export function buildProps(group: THREE.Group, plan: BlockPlan, materials: MaterialBank, glow: THREE.Texture) {
  const vending: Vending[] = [];
  const boats: Boat[] = [];
  const dark = materials.standard('silhouette', 1.3, 0.52, 0.55);
  const concrete = materials.standard('sidewalk', 1.65, 0.65);
  const wood = materials.standard('windows', 0.14, 0.82, 0.02);
  for (const prop of plan.props) {
    const local = new THREE.Group();
    local.position.set(prop.x, 0.14, prop.z);
    local.rotation.y = prop.rotation;
    local.name = `Architecture / ${prop.kind} ${prop.id}`;
    group.add(local);
    const batch = new Batch(local);
    const paint = materials.standard(`neon${prop.role}`, 0.19);
    if (prop.kind === 'vending') {
      batch.box(dark, 0, 0.95, 0, 1, 1.9, 0.75);
      batch.box(paint, -0.46, 0.95, 0.39, 0.08, 1.87, 0.10);
      batch.box(paint, 0.46, 0.95, 0.39, 0.08, 1.87, 0.10);
      batch.box(paint, 0, 1.88, 0.39, 0.98, 0.06, 0.1);
      for (const sx of [-1, 1]) batch.box(dark, sx * 0.34, 0.03, 0, 0.12, 0.1, 0.52);
      const material = new THREE.MeshBasicMaterial({ map: vendingTexture(plan.seed + prop.id), toneMapped: false });
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 1.75), material);
      face.position.set(0, 0.98, 0.397);
      local.add(face);
      const poolMaterial = new THREE.MeshBasicMaterial({ map: glow, transparent: true, blending: THREE.AdditiveBlending, opacity: 0.12, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1 });
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.8), poolMaterial);
      pool.position.set(0, 0.012, 0.72);
      pool.rotation.x = -Math.PI / 2;
      local.add(pool);
      vending.push({ material, poolMaterial, role: prop.role, phase: hash(plan.seed, prop.id + 320) * 10 });
    } else if (prop.kind === 'bench') {
      for (let slat = 0; slat < 5; slat++) batch.box(wood, 0, 0.47, -0.27 + slat * 0.13, 2.2, 0.065, 0.105);
      for (let slat = 0; slat < 3; slat++) batch.box(wood, 0, 0.75 + slat * 0.15, 0.33, 2.2, 0.105, 0.065, -0.13);
      for (const sx of [-1, 1]) {
        batch.box(dark, sx * 0.79, 0.24, 0, 0.11, 0.48, 0.48);
        batch.box(dark, sx * 0.79, 0.69, 0.33, 0.07, 0.8, 0.07, -0.12);
        batch.box(dark, sx * 1.02, 0.66, 0.02, 0.06, 0.06, 0.62);
      }
    } else if (prop.kind === 'hydrant') {
      const red = materials.standard('neon0', 0.48, 0.62, 0.22);
      batch.cylinder(red, 0, 0.38, 0, 0.13, 0.16, 0.65, 8);
      batch.cylinder(dark, 0, 0.07, 0, 0.22, 0.24, 0.14, 8);
      batch.cylinder(red, 0, 0.74, 0, 0, 0.18, 0.18, 8);
      batch.cylinder(red, 0, 0.47, 0, 0.09, 0.09, 0.51, 8, 0, 0, Math.PI / 2);
      for (const sx of [-1, 1]) batch.cylinder(dark, sx * 0.27, 0.47, 0, 0.105, 0.105, 0.06, 8, 0, 0, Math.PI / 2);
    } else if (prop.kind === 'utility') {
      batch.box(dark, 0, 0.64, 0, 0.88, 1.28, 0.55);
      batch.box(concrete, 0, 1.3, 0, 0.96, 0.08, 0.62);
      batch.box(paint, 0.2, 0.83, 0.282, 0.11, 0.12, 0.012);
      batch.box(wood, -0.13, 0.81, 0.285, 0.15, 0.19, 0.012);
      batch.box(dark, 0.29, 0.65, 0.3, 0.04, 0.19, 0.03);
      for (let i = 0; i < 5; i++) batch.box(concrete, -0.1, 0.27 + i * 0.055, 0.283, 0.47, 0.017, 0.012);
    } else {
      batch.box(concrete, 0, 0.25, 0, 1.15, 0.5, 0.85);
      batch.box(dark, 0, 0.51, 0, 0.99, 0.035, 0.7);
      for (let i = 0; i < 5; i++) {
        const green = materials.standard('neon4', 0.13, 1, 0);
        const geometry = new THREE.IcosahedronGeometry(0.32 + hash(plan.seed, i + prop.id * 100) * 0.16, 0);
        batch.add(geometry, green, (hash(plan.seed, i + 240) - 0.5) * 0.65, 0.78 + hash(plan.seed, i + 260) * 0.23, (hash(plan.seed, i + 280) - 0.5) * 0.35);
      }
    }
    batch.flush();
  }

  const ropeMaterial = materials.standard('windows', 0.22, 1, 0);
  const ropeTransform = new THREE.Object3D();
  const ropeDirection = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (const boat of plan.boats) {
    const local = new THREE.Group();
    local.name = `Architecture / moored boat ${boat.id}`;
    local.position.set(boat.x, WORLD.canal.waterY, boat.z);
    local.rotation.y = boat.rotation;
    group.add(local);
    const batch = new Batch(local);
    const paint = materials.standard(`neon${(boat.kind + 2) % 5}`, 0.19);
    const hull = materials.standard('facade1', 1.55);
    hull.side = THREE.DoubleSide;
    batch.add(hullGeometry(), hull);
    batch.box(wood, 0, 0.18, 0, 3.0, 0.08, 1.18);
    for (const z of [-0.71, 0.71]) batch.box(paint, 0, 0.32, z, 2.9, 0.1, 0.1);
    for (const x of [-1.27, 0.05, 1.25]) batch.box(wood, x, 0.37, 0, 0.28, 0.07, 1.26);
    const canopyHeight = boat.kind === 1 ? 1.18 : 1.5;
    for (const x of [-0.88, 0.88]) {
      for (const z of [-0.64, 0.64]) batch.rod(dark, x, 0.34, z, x, canopyHeight - 0.12, z, 0.027);
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, canopyHeight - 0.12, -0.67), new THREE.Vector3(x, canopyHeight + 0.56, 0), new THREE.Vector3(x, canopyHeight - 0.12, 0.67));
      batch.add(new THREE.TubeGeometry(curve, 8, 0.025, 5, false), dark);
    }
    if (boat.kind !== 1) for (const side of [-1, 1]) batch.box(paint, 0, canopyHeight + 0.1, side * 0.34, 1.98, 0.055, 0.76, side * 0.29);
    batch.rod(dark, 1.37, 0.38, 0, 1.37, 1.28, 0, 0.026);
    batch.rod(dark, 1.37, 1.28, 0, 1.09, 1.28, 0, 0.026);
    batch.cylinder(materials.basic('windows', 2.1), 1.09, 1.03, 0, 0.11, 0.13, 0.3, 8);
    for (const y of [0.86, 1.2]) batch.cylinder(dark, 1.09, y, 0, 0.15, 0.15, 0.04, 8);
    // A little oar lends the open skiffs a readable, handmade silhouette.
    batch.rod(wood, -0.6, 0.46, 0.5, 1.0, 0.16, 1.17, 0.035);
    batch.box(wood, 1.1, 0.15, 1.2, 0.52, 0.055, 0.17, 0, -0.36);
    batch.flush();
    const glowMaterial = new THREE.SpriteMaterial({ map: glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.35, toneMapped: false });
    materials.palette.bind(glowMaterial.color, 'windows', 1.5);
    const lanternGlow = new THREE.Sprite(glowMaterial);
    lanternGlow.position.set(1.09, 1.03, 0);
    lanternGlow.scale.set(0.85, 0.85, 1);
    local.add(lanternGlow);
    const rope = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.013, 0.013, 1, 5), ropeMaterial, 12);
    rope.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    rope.frustumCulled = false;
    rope.count = 0;
    group.add(rope);
    boats.push({ group: local, phase: hash(plan.seed, boat.id + 1220) * Math.PI * 2, yaw: boat.rotation, rope, x: boat.x, z: boat.z });
  }
  return {
    update(time: number, frame: FrameState, surge: number): void {
      for (const machine of vending) {
        const flicker = 1 + 0.018 * Math.sin(time * 11 + machine.phase) + 0.008 * Math.sin(time * 31 + machine.phase);
        machine.material.color.copy(materials.palette.color(`neon${machine.role}`)).multiplyScalar((1.45 + surge * 0.28) * flicker);
        machine.poolMaterial.color.copy(materials.palette.color(`neon${machine.role}`)).multiplyScalar(1.2 + surge * 0.35);
        machine.poolMaterial.opacity = (0.075 + frame.night * 0.06) * flicker;
      }
      const weatherAmplitude = 0.7 + frame.wetness * 0.3 + frame.weather.rain * 0.22;
      for (const boat of boats) {
        const bob = Math.sin(time * 0.82 + boat.phase) * 0.035 * weatherAmplitude;
        boat.group.position.y = WORLD.canal.waterY + bob;
        boat.group.rotation.x = Math.sin(time * 0.67 + boat.phase) * 0.017 * weatherAmplitude;
        boat.group.rotation.z = Math.sin(time * 0.54 + boat.phase + 1) * 0.013 * weatherAmplitude;
        boat.group.rotation.y = boat.yaw + Math.sin(time * 0.32 + boat.phase) * 0.008;
        const yaw = boat.group.rotation.y;
        const attachX = boat.x + Math.cos(yaw) * 1.45 - Math.sin(yaw) * 0.65;
        const attachZ = boat.z - Math.sin(yaw) * 1.45 - Math.cos(yaw) * 0.65;
        let ax = boat.x + 1.45, ay = 0.49, az = 6.79;
        for (let i = 1; i <= 12; i++) {
          const t = i / 12;
          const bx = THREE.MathUtils.lerp(boat.x + 1.45, attachX, t);
          const by = THREE.MathUtils.lerp(0.49, WORLD.canal.waterY + 0.33 + bob, t) - Math.sin(t * Math.PI) * 0.14;
          const bz = THREE.MathUtils.lerp(6.79, attachZ, t);
          ropeDirection.set(bx - ax, by - ay, bz - az);
          const length = ropeDirection.length();
          ropeTransform.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
          ropeTransform.quaternion.setFromUnitVectors(up, ropeDirection.normalize());
          ropeTransform.scale.set(1, length, 1);
          ropeTransform.updateMatrix();
          boat.rope.setMatrixAt(i - 1, ropeTransform.matrix);
          ax = bx; ay = by; az = bz;
        }
        boat.rope.count = 12;
        boat.rope.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
