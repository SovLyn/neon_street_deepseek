import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surgeLevel, WORLD } from '../constants';
import type { BlockPlan, Palette, SignPlan, SignsHandle } from '../types';
import { createSignFace } from './signs/SignFace';

const PALETTE_DURATION = 0.55;
const GLITCH_DURATION = 0.9;
const BACKING_DEPTH = 0.14;

interface Glow {
  material: THREE.MeshBasicMaterial;
  gain: number;
}

interface SignRuntime {
  id: number;
  role: number;
  lightbox: boolean;
  panel: THREE.Group;
  glows: Glow[];
  phase: number;
  buzz: boolean;
  buzzPeriod: number;
  hover: number;
  glitchRemaining: number;
  glitchSerial: number;
}

/** Integer hash: repeatable electrical noise with no RNG state or frame allocations. */
function noise(id: number, sample: number): number {
  let value = (Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(sample + 1, 0x85ebca6b)) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

/** Procedural, two-sided blade signs and front-facing shop/rooftop signage. */
export function createSigns(scene: THREE.Scene, plan: BlockPlan, initialPalette: Palette): SignsHandle {
  const group = new THREE.Group();
  group.name = 'neon-signs';
  const targets: THREE.Object3D[] = [];
  const signs: SignRuntime[] = [];
  const byId = new Map<number, SignRuntime>();
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const canvases: HTMLCanvasElement[] = [];
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const plane = new THREE.PlaneGeometry(1, 1);
  geometries.add(cube);
  geometries.add(plane);
  const backingMaterial = new THREE.MeshStandardMaterial({
    color: '#0A0C12', roughness: 0.64, metalness: 0.42,
  });
  const steelMaterial = new THREE.MeshStandardMaterial({
    color: '#242B36', roughness: 0.57, metalness: 0.76,
  });
  materials.add(backingMaterial);
  materials.add(steelMaterial);

  const colors = initialPalette.scene.neon.map((hex) => new THREE.Color(hex));
  const fromColors = colors.map((color) => color.clone());
  const toColors = colors.map((color) => color.clone());
  const flashColor = new THREE.Color('#FFF2DC');
  let paletteElapsed = PALETTE_DURATION;
  let hovered: number | null = null;
  let disposed = false;

  // Temporary component geometries are merged at construction, then immediately freed.
  function box(
    parts: THREE.BufferGeometry[],
    width: number, height: number, depth: number,
    x: number, y: number, z: number,
  ): void {
    parts.push(cube.clone().scale(width, height, depth).translate(x, y, z));
  }

  function beam(
    parts: THREE.BufferGeometry[],
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    thickness: number,
  ): void {
    const direction = new THREE.Vector3(bx - ax, by - ay, bz - az);
    const length = direction.length();
    if (length < 0.001) return;
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.divideScalar(length));
    parts.push(cube.clone().scale(thickness, length, thickness).applyQuaternion(rotation)
      .translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2));
  }

  function mergedMesh(
    parent: THREE.Group, parts: THREE.BufferGeometry[], material: THREE.Material, name: string,
  ): void {
    if (parts.length === 0) return;
    const geometry = mergeGeometries(parts, false);
    for (const part of parts) part.dispose();
    if (!geometry) throw new Error(`Cannot merge signage geometry: ${name}`);
    geometries.add(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    parent.add(mesh);
  }

  function perimeter(parts: THREE.BufferGeometry[], width: number, height: number, z: number, thickness: number, depth: number): void {
    box(parts, width, thickness, depth, 0, height / 2 - thickness / 2, z);
    box(parts, width, thickness, depth, 0, -height / 2 + thickness / 2, z);
    box(parts, thickness, height - thickness * 2, depth, -width / 2 + thickness / 2, 0, z);
    box(parts, thickness, height - thickness * 2, depth, width / 2 - thickness / 2, 0, z);
  }

  function addMounts(sign: SignPlan, anchor: THREE.Group): void {
    const parts: THREE.BufferGeometry[] = [];
    if (sign.kind === 'rooftop') {
      const building = plan.buildings.find((candidate) => candidate.id === sign.buildingId);
      // The fallback preserves the contract's 1.55 m pedestal if a partial plan lacks its building.
      const roof = (building?.height ?? sign.y - sign.height / 2 - 1.55) - sign.y;
      const bottom = -sign.height / 2;
      const depth = -0.25;
      const count = sign.width >= 6.5 ? 3 : 2;
      const span = sign.width * 0.65;
      for (let i = 0; i < count; i += 1) {
        const x = -span / 2 + span * i / (count - 1);
        beam(parts, x, roof, depth, x, bottom + 0.2, depth, 0.085);
        beam(parts, x, roof + 0.04, depth - 0.9, x, bottom + 0.35, depth, 0.068);
        box(parts, 0.45, 0.1, 1.16, x, roof + 0.05, depth - 0.43);
        if (i > 0) {
          const previousX = -span / 2 + span * (i - 1) / (count - 1);
          beam(parts, previousX, roof + 0.18, depth, x, bottom - 0.05, depth, 0.048);
          beam(parts, x, roof + 0.18, depth - 0.035, previousX, bottom - 0.05, depth - 0.035, 0.048);
        }
      }
      box(parts, span + 0.35, 0.08, 0.1, 0, bottom - 0.08, depth);
      box(parts, span + 0.35, 0.065, 0.1, 0, roof + 0.18, depth);
    } else {
      const cos = Math.cos(sign.rotationY);
      const sin = Math.sin(sign.rotationY);
      const vertical = sign.kind === 'vertical';
      for (const side of [-1, 1]) {
        const x = vertical ? sign.width / 2 - 0.06 : side * sign.width * 0.33;
        const y = vertical ? side * sign.height * 0.28 : 0;
        const z = vertical ? 0 : -BACKING_DEPTH / 2;
        const worldX = sign.x + cos * x + sin * z;
        const worldZ = sign.z - sin * x + cos * z;
        if (worldZ <= WORLD.buildings.frontZ + 0.015) continue;
        const dx = worldX - sign.x;
        const dz = WORLD.buildings.frontZ - 0.035 - sign.z;
        const wallX = cos * dx - sin * dz;
        const wallZ = sin * dx + cos * dz;
        beam(parts, x, y, z, wallX, y, wallZ, 0.075);
        box(parts, 0.14, 0.26, 0.14, wallX, y, wallZ);
        if (vertical) beam(parts, x, y - 0.18, z, wallX, y + 0.16, wallZ, 0.04);
      }
    }
    mergedMesh(anchor, parts, steelMaterial, `sign-mount-${sign.id}`);
  }

  function target(mesh: THREE.Mesh, id: number): void {
    mesh.userData = { kind: 'sign', signId: id };
    targets.push(mesh);
  }

  for (const sign of plan.signs) {
    const anchor = new THREE.Group();
    anchor.name = `sign-${sign.id}-${sign.kind}`;
    anchor.position.set(sign.x, sign.y, sign.z);
    anchor.rotation.y = sign.rotationY;
    group.add(anchor);
    const panel = new THREE.Group();
    panel.name = `sign-panel-${sign.id}`;
    anchor.add(panel);
    const role = THREE.MathUtils.clamp(Math.trunc(sign.role), 0, 4);
    const lightbox = sign.style === 1;
    const depth = sign.kind === 'rooftop' ? 0.25 : BACKING_DEPTH;
    const backing = new THREE.Mesh(cube, backingMaterial);
    backing.name = `sign-backing-${sign.id}`;
    backing.scale.set(sign.width, sign.height, depth);
    panel.add(backing);
    target(backing, sign.id);

    const frameParts: THREE.BufferGeometry[] = [];
    perimeter(frameParts, sign.width + 0.035, sign.height + 0.035, 0, 0.035, depth + 0.035);
    // Four small metal fasteners, kept outside the text-safe area.
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        box(frameParts, 0.025, 0.025, 0.025,
          x * (sign.width / 2 - 0.045), y * (sign.height / 2 - 0.045), depth / 2 + 0.015);
      }
    }
    mergedMesh(panel, frameParts, steelMaterial, `sign-frame-${sign.id}`);
    addMounts(sign, anchor);

    const face = createSignFace(sign);
    textures.add(face.texture);
    canvases.push(face.canvas);
    const faceGain = lightbox ? 1.36 : 2.35;
    const faceMaterial = new THREE.MeshBasicMaterial({
      map: face.texture,
      color: colors[role].clone().multiplyScalar(faceGain),
      transparent: !lightbox,
      blending: lightbox ? THREE.NormalBlending : THREE.AdditiveBlending,
      depthWrite: lightbox,
      toneMapped: false,
      // Fog must not wash black lightbox glyphs into pale, illegible marks.
      fog: false,
    });
    materials.add(faceMaterial);
    const glows: Glow[] = [{ material: faceMaterial, gain: faceGain }];
    const faceCount = sign.kind === 'vertical' ? 2 : 1;
    const rimParts: THREE.BufferGeometry[] = [];
    for (let side = 0; side < faceCount; side += 1) {
      const direction = side === 0 ? 1 : -1;
      const faceMesh = new THREE.Mesh(plane, faceMaterial);
      faceMesh.name = `sign-face-${sign.id}-${side}`;
      faceMesh.scale.set(sign.width - 0.09, sign.height - 0.09, 1);
      faceMesh.position.z = direction * (depth / 2 + 0.012);
      faceMesh.rotation.y = side === 0 ? 0 : Math.PI;
      panel.add(faceMesh);
      target(faceMesh, sign.id);
      if (!lightbox) {
        perimeter(rimParts, sign.width - 0.09, sign.height - 0.09,
          direction * (depth / 2 + 0.027), 0.018, 0.018);
      }
    }
    if (!lightbox) {
      const rimMaterial = new THREE.MeshBasicMaterial({
        color: colors[role].clone().multiplyScalar(2.0), toneMapped: false, fog: false,
      });
      materials.add(rimMaterial);
      glows.push({ material: rimMaterial, gain: 2.0 });
      mergedMesh(panel, rimParts, rimMaterial, `sign-tubes-${sign.id}`);
    }
    const runtime: SignRuntime = {
      id: sign.id, role, lightbox, panel, glows,
      phase: noise(sign.id, 2) * Math.PI * 2,
      buzz: noise(sign.id, 3) < 0.25,
      buzzPeriod: 4 + noise(sign.id, 4) * 6,
      hover: 0, glitchRemaining: 0, glitchSerial: 0,
    };
    signs.push(runtime);
    byId.set(sign.id, runtime);
  }
  scene.add(group);

  function paint(sign: SignRuntime, brightness: number, whiteMix: number): void {
    for (const glow of sign.glows) {
      glow.material.color.copy(colors[sign.role]).lerp(flashColor, whiteMix)
        .multiplyScalar(glow.gain * brightness);
    }
  }

  return {
    group,
    targets,
    update(dt, time, frame): void {
      if (disposed) return;
      const step = Math.max(0, Math.min(0.25, dt));
      if (paletteElapsed < PALETTE_DURATION) {
        paletteElapsed = Math.min(PALETTE_DURATION, paletteElapsed + step);
        const progress = paletteElapsed / PALETTE_DURATION;
        const eased = progress * progress * (3 - 2 * progress);
        for (let role = 0; role < 5; role += 1) {
          colors[role].lerpColors(fromColors[role], toColors[role], eased);
        }
      }
      const surge = surgeLevel(frame);
      const hoverEase = 1 - Math.exp(-step * 12);
      for (const sign of signs) {
        sign.hover += ((hovered === sign.id ? 1 : 0) - sign.hover) * hoverEase;
        let idle = 1 + Math.sin(time * 1.37 + sign.phase) * (sign.lightbox ? 0.004 : 0.009);
        if (sign.lightbox) {
          idle += Math.sin(time * 47 + sign.phase) * 0.003;
        } else if (sign.buzz) {
          const shifted = time + sign.phase;
          const cycle = Math.floor(shifted / sign.buzzPeriod);
          const localTime = shifted - cycle * sign.buzzPeriod;
          const duration = 0.03 + noise(sign.id, cycle + 30) * 0.09;
          const buzzAt = 0.2 + noise(sign.id, 220) * 0.2;
          const progress = (localTime - buzzAt) / duration;
          if (progress >= 0 && progress <= 1) idle *= 1 - Math.sin(progress * Math.PI) * 0.23;
        }

        let electrical = 1;
        let whiteMix = Math.min(0.22, surge * 0.14);
        if (sign.glitchRemaining > 0) {
          sign.glitchRemaining = Math.max(0, sign.glitchRemaining - step);
          const elapsed = GLITCH_DURATION - sign.glitchRemaining;
          const envelope = Math.min(1, sign.glitchRemaining / 0.2);
          const sample = Math.floor(elapsed * 48) + sign.glitchSerial * 103;
          const random = noise(sign.id, sample);
          const level = elapsed < 0.065 ? 1.85 : random < 0.18 ? 0.08 : random < 0.4 ? 0.38 : random > 0.83 ? 1.8 : 1;
          electrical = 1 + (level - 1) * envelope;
          if (elapsed < 0.065 || random > 0.85) whiteMix = Math.max(whiteMix, 0.72 * envelope);
          sign.panel.position.set(
            (noise(sign.id + 31, sample) * 2 - 1) * 0.04 * envelope,
            (noise(sign.id + 71, sample) * 2 - 1) * 0.027 * envelope,
            (noise(sign.id + 97, sample) * 2 - 1) * 0.012 * envelope,
          );
          sign.panel.scale.x = 1 - (random > 0.87 ? 0.04 * envelope : 0);
        } else {
          sign.panel.position.set(0, 0, 0);
          sign.panel.scale.x = 1;
        }
        const brightness = frame.neon * idle * (1 + sign.hover * 0.23) * electrical + surge * 0.95;
        paint(sign, brightness, whiteMix);
      }
    },
    setPalette(palette): void {
      if (disposed) return;
      for (let role = 0; role < 5; role += 1) {
        fromColors[role].copy(colors[role]);
        toColors[role].set(palette.scene.neon[role]);
      }
      paletteElapsed = 0;
    },
    glitch(signId): void {
      if (disposed) return;
      const sign = byId.get(signId);
      if (!sign) return;
      sign.glitchRemaining = GLITCH_DURATION;
      sign.glitchSerial += 1;
      // Feedback is visible immediately, even before the next update tick.
      sign.panel.position.x = 0.032;
      paint(sign, 1.45, 0.65);
    },
    setHover(signId): void {
      hovered = signId;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      group.clear();
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      for (const texture of textures) texture.dispose();
      for (const canvas of canvases) { canvas.width = 1; canvas.height = 1; }
      geometries.clear();
      materials.clear();
      textures.clear();
      canvases.length = 0;
      targets.length = 0;
      signs.length = 0;
      byId.clear();
    },
  };
}
