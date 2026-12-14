import * as THREE from 'three';
import type { ArchitectureHandle, BlockPlan, Palette } from '../types';
import { surgeLevel } from '../constants';
import { Batch, disposeTree, MaterialBank, PaletteTween, radialTexture } from './arch/kit';
import { createAtmosphere } from './arch/atmosphere';
import { buildBuildings } from './arch/buildings';
import { buildStreetscape } from './arch/streetscape';
import { buildLamps } from './arch/lamps';
import { buildProps } from './arch/props';

/** Static, procedural street architecture. No road, water, sign, traffic or FX ownership. */
export function createArchitecture(scene: THREE.Scene, plan: BlockPlan, initialPalette: Palette): ArchitectureHandle {
  const group = new THREE.Group();
  group.name = 'Architecture / NEON STREET BLOCK';
  const palette = new PaletteTween(initialPalette);
  const materials = new MaterialBank(palette);
  const glow = radialTexture();
  const batch = new Batch(group);
  const buildings = buildBuildings(group, batch, plan, materials);
  buildStreetscape(batch, plan, materials);
  const lamps = buildLamps(group, plan, materials, glow);
  const props = buildProps(group, plan, materials, glow);
  batch.flush();
  const atmosphere = createAtmosphere(scene, group, palette, glow, plan.seed);
  // A few drifting paper lanterns give the dark foreground water a pulse of warmth.
  const lanterns: Array<{ mesh: THREE.Group; baseX: number; baseZ: number; phase: number; drift: number }> = [];
  const lanternMat = materials.basic('windows', 2.0);
  const lanternCap = materials.basic('silhouette', 0.7);
  const lanternGlowMat = new THREE.SpriteMaterial({ map: glow, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  palette.bind(lanternGlowMat.color, 'windows', 1.55);
  const lanternDefs = [
    [-9.2, 11.8, 0.0, 0.42],
    [2.6, 16.2, 2.1, 0.36],
    [-15.0, 18.6, 4.4, 0.3],
  ] as const;
  for (const [lx, lz, phase, drift] of lanternDefs) {
    const holder = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.24, 6), lanternMat);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.045, 6), lanternCap);
    cap.position.y = 0.14;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.055, 6), lanternCap);
    base.position.y = -0.14;
    const halo = new THREE.Sprite(lanternGlowMat);
    halo.scale.set(1.55, 1.55, 1);
    holder.add(body, cap, base, halo);
    holder.position.set(lx, -0.48, lz);
    group.add(holder);
    lanterns.push({ mesh: holder, baseX: lx, baseZ: lz, phase, drift });
  }
  scene.add(group);
  let disposed = false;

  return {
    group,
    lampTargets: lamps.targets,
    update(dt, time, frame): void {
      if (disposed) return;
      palette.update(dt);
      const surge = surgeLevel(frame);
      atmosphere.update(dt, time, frame);
      buildings.update(dt, time, frame, surge);
      lamps.update(time, frame.night, surge);
      props.update(time, frame, surge);
      const lanternFade = 0.55 + 0.45 * frame.night;
      lanternGlowMat.opacity = 0.3 * lanternFade;
      lanternMat.color.copy(materials.palette.color('windows')).multiplyScalar((1.65 + surge * 0.35) * lanternFade);
      for (const lantern of lanterns) {
        lantern.mesh.position.set(
          lantern.baseX + Math.sin(time * 0.11 * lantern.drift + lantern.phase) * 0.85,
          -0.47 + Math.sin(time * 0.95 + lantern.phase) * 0.028,
          lantern.baseZ + Math.cos(time * 0.09 * lantern.drift + lantern.phase * 1.7) * 0.55,
        );
        lantern.mesh.rotation.y = time * 0.05 + lantern.phase;
        lantern.mesh.rotation.z = Math.sin(time * 0.8 + lantern.phase) * 0.045;
      }
    },
    setPalette(next): void { if (!disposed) palette.set(next); },
    setLampOn(id, on): void { if (!disposed) lamps.setOn(id, on); },
    lampIsOn(id): boolean { return !disposed && lamps.isOn(id); },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      atmosphere.release();
      lamps.targets.length = 0;
      disposeTree(group, [glow]);
    },
  };
}
