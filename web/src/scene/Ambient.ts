import * as THREE from 'three';
import type { AmbientHandle, Palette } from '../types';
import { surgeLevel, WORLD } from '../constants';
import { AmbientColors, AmbientResources, radialTexture, shadowResources } from './ambient/resources';
import { createPedestrians } from './ambient/pedestrians';
import { createEvents } from './ambient/events';

/** Rust owns positions and event progress; this layer only builds and poses silhouettes. */
export function createAmbient(scene: THREE.Scene, initialPalette: Palette): AmbientHandle {
  const group = new THREE.Group();
  group.name = 'ambient';
  const resources = new AmbientResources();
  const colors = new AmbientColors(initialPalette);
  const texture = radialTexture(resources);
  const shadow = shadowResources(resources, texture);
  const pedestrians = createPedestrians(group, resources, colors, shadow);
  const events = createEvents(group, resources, colors, texture, shadow);

  const rainData = new Float32Array(WORLD.rain.count * 6);
  const rainLengths = new Float32Array(WORLD.rain.count);
  for (let index = 0; index < WORLD.rain.count; index++) {
    // An index hash, not a random per-frame length: streaks stay visually coherent.
    rainLengths[index] = 0.55 + (((index * 73 + 19) % 257) / 256) * 0.25;
  }
  const rainGeometry = resources.geometry(new THREE.BufferGeometry());
  const rainAttribute = new THREE.BufferAttribute(rainData, 3).setUsage(THREE.DynamicDrawUsage);
  rainGeometry.setAttribute('position', rainAttribute);
  rainGeometry.setDrawRange(0, 0);
  const rainMaterial = resources.material(new THREE.LineBasicMaterial({
    transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false,
  }));
  const tint = new THREE.Color();
  colors.bind(rainMaterial.color, (p, c) => {
    c.set(p.ui.ink).lerp(tint.set(p.scene.neon[1]), 0.28);
  });
  const rain = new THREE.LineSegments(rainGeometry, rainMaterial);
  rain.name = 'ambient-rain';
  rain.visible = false;
  // Buffers cover the camera's local weather volume; don't recalculate their bounds per frame.
  rain.frustumCulled = false;
  group.add(rain);

  const snowData = new Float32Array(WORLD.snow.count * 3);
  const snowGeometry = resources.geometry(new THREE.BufferGeometry());
  const snowAttribute = new THREE.BufferAttribute(snowData, 3).setUsage(THREE.DynamicDrawUsage);
  snowGeometry.setAttribute('position', snowAttribute);
  snowGeometry.setDrawRange(0, 0);
  const snowMaterial = resources.material(new THREE.PointsMaterial({
    map: texture, size: 0.18, sizeAttenuation: true,
    transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  colors.bind(snowMaterial.color, (p, c) => {
    c.set(p.ui.ink).lerp(tint.set(p.scene.moon), 0.12);
  });
  const snow = new THREE.Points(snowGeometry, snowMaterial);
  snow.name = 'ambient-snow';
  snow.visible = false;
  snow.frustumCulled = false;
  group.add(snow);
  scene.add(group);
  let disposed = false;

  return {
    group,
    update(dt, time, frame, rainPositions, snowPositions) {
      if (disposed) return;
      colors.update(dt);
      pedestrians.update(time, frame.peds);
      events.update(frame.event);
      const surge = surgeLevel(frame);
      const rainWeight = THREE.MathUtils.clamp(frame.weather.rain, 0, 1);
      const snowWeight = THREE.MathUtils.clamp(frame.weather.snow, 0, 1);
      rain.visible = rainWeight >= 0.01;
      snow.visible = snowWeight >= 0.01;
      rainMaterial.opacity = rainWeight * (0.32 + surge * 0.025);
      snowMaterial.opacity = snowWeight * 0.85;

      if (rain.visible) {
        const count = Math.min(WORLD.rain.count, Math.floor(rainPositions.length / 3));
        const bounds = WORLD.rain.bounds;
        for (let index = 0; index < count; index++) {
          const input = index * 3;
          const output = index * 6;
          const x = THREE.MathUtils.clamp(rainPositions[input], bounds.xMin, bounds.xMax);
          const y = THREE.MathUtils.clamp(rainPositions[input + 1], bounds.yMin, bounds.yMax);
          const z = THREE.MathUtils.clamp(rainPositions[input + 2], bounds.zMin, bounds.zMax);
          const length = rainLengths[index];
          rainData[output] = x;
          rainData[output + 1] = y;
          rainData[output + 2] = z;
          rainData[output + 3] = Math.max(bounds.xMin, x - 0.05 * length);
          rainData[output + 4] = Math.min(bounds.yMax, y + length);
          rainData[output + 5] = Math.min(bounds.zMax, z + 0.02 * length);
        }
        rainGeometry.setDrawRange(0, count * 2);
        rainAttribute.needsUpdate = true;
      }
      if (snow.visible) {
        const count = Math.min(WORLD.snow.count, Math.floor(snowPositions.length / 3));
        for (let index = 0; index < count * 3; index++) snowData[index] = snowPositions[index];
        snowGeometry.setDrawRange(0, count);
        snowAttribute.needsUpdate = true;
      }
    },
    setPalette(palette) {
      if (!disposed) colors.setPalette(palette);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      group.clear();
      resources.dispose();
    },
  };
}
