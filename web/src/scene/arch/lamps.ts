import * as THREE from 'three';
import type { BlockPlan } from '../../types';
import { Batch, hash, MaterialBank } from './kit';

interface Lamp {
  id: number;
  on: boolean;
  bulb: THREE.Mesh;
  glow: THREE.Sprite;
  pool: THREE.Mesh;
  bulbMaterial: THREE.MeshBasicMaterial;
  glowMaterial: THREE.SpriteMaterial;
  poolMaterial: THREE.MeshBasicMaterial;
  light: THREE.PointLight | null;
  phase: number;
}

export function buildLamps(group: THREE.Group, plan: BlockPlan, materials: MaterialBank, texture: THREE.Texture) {
  const lamps = new Map<number, Lamp>();
  const targets: THREE.Object3D[] = [];
  const metal = materials.standard('silhouette', 1.3, 0.52, 0.55);
  const originY = 0.14;
  for (const planLamp of plan.lamps) {
    const { id, x, z, side } = planLamp;
    const local = new THREE.Group();
    local.name = `Architecture / lamp ${id}`;
    local.position.set(x, originY, z);
    group.add(local);
    const batch = new Batch(local);
    batch.cylinder(metal, 0, 2.6, 0, 0.052, 0.105, 5.2, 8);
    batch.cylinder(metal, 0, 0.12, 0, 0.15, 0.18, 0.24, 8);
    batch.cylinder(metal, 0, 0.42, 0, 0.115, 0.13, 0.32, 8);
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 5.06, 0), new THREE.Vector3(0, 6.05, side * 0.55), new THREE.Vector3(0, 5.08, side * 1.5));
    batch.add(new THREE.TubeGeometry(curve, 12, 0.052, 6, false), metal);
    batch.cylinder(metal, 0, 5.04, side * 1.5, 0.10, 0.33, 0.23, 10);
    for (const mesh of batch.flush()) {
      mesh.userData = { kind: 'lamp', lampId: id };
      targets.push(mesh);
    }
    const bulbMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 6), bulbMaterial);
    bulb.scale.y = 0.65;
    bulb.position.set(0, 4.94, side * 1.5);
    bulb.userData = { kind: 'lamp', lampId: id };
    targets.push(bulb);
    local.add(bulb);
    const glowMaterial = new THREE.SpriteMaterial({ map: texture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.55 });
    const glow = new THREE.Sprite(glowMaterial);
    glow.position.copy(bulb.position);
    glow.scale.set(1.25, 1.25, 1);
    local.add(glow);
    const poolMaterial = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 4.9), poolMaterial);
    // North bulbs hang over road; south bulbs hang over the raised promenade.
    pool.position.set(x, side === 1 ? 0.031 : 0.151, z + side * 1.5);
    pool.rotation.x = -Math.PI / 2;
    group.add(pool);
    let light: THREE.PointLight | null = null;
    if (side === 1 && (Math.abs(x + 6) < 0.01 || Math.abs(x - 13.5) < 0.01)) {
      light = new THREE.PointLight(0xffffff, 22, 17, 2);
      light.position.set(x, originY + 4.82, z + side * 1.5);
      light.castShadow = false;
      group.add(light);
    }
    lamps.set(id, { id, on: true, bulb, glow, pool, bulbMaterial, glowMaterial, poolMaterial, light, phase: hash(plan.seed, id + 900) * 8 });
  }
  let night = 1, surge = 0, time = 0;
  function apply(lamp: Lamp): void {
    const factor = (0.3 + 0.7 * night) * (1 + 0.018 * Math.sin(time * 7.3 + lamp.phase) + 0.008 * Math.sin(time * 19.1 + lamp.phase));
    lamp.bulbMaterial.color.copy(materials.palette.color('windows')).multiplyScalar(lamp.on ? 3.0 * factor * (1 + surge * 0.14) : 0.055);
    lamp.glowMaterial.color.copy(materials.palette.color('windows')).multiplyScalar(1.45);
    lamp.poolMaterial.color.copy(materials.palette.color('windows')).multiplyScalar(1.55 + surge * 0.35);
    lamp.glowMaterial.opacity = factor * 0.58;
    lamp.poolMaterial.opacity = factor * 0.3;
    lamp.glow.visible = lamp.pool.visible = lamp.on;
    if (lamp.light) {
      lamp.light.color.copy(materials.palette.color('windows'));
      lamp.light.intensity = lamp.on ? (12 + night * 26) * (1 + surge * 0.12) : 0;
    }
  }
  for (const lamp of lamps.values()) apply(lamp);
  return {
    targets,
    update(nextTime: number, nextNight: number, nextSurge: number): void {
      time = nextTime; night = nextNight; surge = nextSurge;
      for (const lamp of lamps.values()) apply(lamp);
    },
    setOn(id: number, on: boolean): void {
      const lamp = lamps.get(id);
      if (lamp) { lamp.on = on; apply(lamp); }
    },
    isOn(id: number): boolean { return lamps.get(id)?.on ?? false; },
  };
}
