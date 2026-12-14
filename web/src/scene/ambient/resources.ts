import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Palette } from '../../types';
import { WORLD } from '../../constants';

type ColorResolver = (palette: Palette, color: THREE.Color) => void;

/** Explicit ownership also covers shared resources on temporarily hidden actors. */
export class AmbientResources {
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];

  geometry<T extends THREE.BufferGeometry>(geometry: T): T {
    this.geometries.push(geometry);
    return geometry;
  }

  material<T extends THREE.Material>(material: T): T {
    this.materials.push(material);
    return material;
  }

  texture<T extends THREE.Texture>(texture: T): T {
    this.textures.push(texture);
    return texture;
  }

  merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
    const merged = mergeGeometries(parts, false);
    for (const part of parts) part.dispose();
    if (!merged) throw new Error('Ambient geometry attributes must match');
    return this.geometry(merged);
  }

  dispose(): void {
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    for (const texture of this.textures) texture.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.textures.length = 0;
  }
}

/** Exact 550 ms color tween; retarget from the currently displayed color. */
export class AmbientColors {
  private readonly bindings: {
    color: THREE.Color;
    start: THREE.Color;
    target: THREE.Color;
    resolve: ColorResolver;
  }[] = [];
  private elapsed = 0.55;

  constructor(private palette: Palette) {}

  bind(color: THREE.Color, resolve: ColorResolver): void {
    resolve(this.palette, color);
    this.bindings.push({ color, start: color.clone(), target: color.clone(), resolve });
  }

  setPalette(palette: Palette): void {
    this.palette = palette;
    this.elapsed = 0;
    for (const binding of this.bindings) {
      binding.start.copy(binding.color);
      binding.resolve(palette, binding.target);
    }
  }

  update(dt: number): void {
    if (this.elapsed >= 0.55) return;
    this.elapsed = Math.min(0.55, this.elapsed + Math.max(0, dt));
    const t = this.elapsed / 0.55;
    const ease = t * t * (3 - 2 * t);
    for (const binding of this.bindings) {
      binding.color.lerpColors(binding.start, binding.target, ease);
    }
  }
}

export function radialTexture(resources: AmbientResources): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Ambient procedural textures require Canvas 2D');
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.22, 'rgba(255,255,255,0.8)');
  gradient.addColorStop(0.6, 'rgba(255,255,255,0.22)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const texture = resources.texture(new THREE.CanvasTexture(canvas));
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function shadowResources(
  resources: AmbientResources,
  texture: THREE.Texture,
): { geometry: THREE.PlaneGeometry; material: THREE.MeshBasicMaterial } {
  return {
    geometry: resources.geometry(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
    material: resources.material(new THREE.MeshBasicMaterial({
      color: '#080B15', map: texture, transparent: true, opacity: 0.35,
      depthWrite: false, toneMapped: false,
    })),
  };
}

export function smoothstep(min: number, max: number, value: number): number {
  const t = THREE.MathUtils.clamp((value - min) / (max - min), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Short softened curbs, with road-height feet throughout the carriageway. */
export function groundHeight(z: number): number {
  const curb = WORLD.promenadeSouth.zMin;
  return WORLD.sidewalkNorth.topY * smoothstep(curb - 0.4, curb, Math.abs(z));
}

/** Construction-only cylinder between two points (never called by update). */
export function rod(
  from: THREE.Vector3,
  to: THREE.Vector3,
  radius: number,
  segments = 5,
): THREE.CylinderGeometry {
  const direction = new THREE.Vector3().subVectors(to, from);
  const geometry = new THREE.CylinderGeometry(radius, radius, direction.length(), segments);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0), direction.normalize(),
  ));
  geometry.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
  return geometry;
}
