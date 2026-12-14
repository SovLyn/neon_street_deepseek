import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Palette } from '../../types';

type ScalarToken = 'windows' | 'skyTop' | 'skyHorizon' | 'skyGround' | 'fog' | 'hemiSky' | 'hemiGround' | 'sun' | 'moon' | 'road' | 'sidewalk' | 'water' | 'silhouette';
export type Token = ScalarToken | `neon${number}` | `facade${number}`;
interface Swatch { current: THREE.Color; from: THREE.Color; to: THREE.Color }
interface Binding { color: THREE.Color; token: Token; gain: number }
const SCALARS: ScalarToken[] = ['windows', 'skyTop', 'skyHorizon', 'skyGround', 'fog', 'hemiSky', 'hemiGround', 'sun', 'moon', 'road', 'sidewalk', 'water', 'silhouette'];

/** Colors always interpolate in Three's linear working space, including HDR bindings. */
export class PaletteTween {
  private readonly swatches = new Map<Token, Swatch>();
  private readonly bindings: Binding[] = [];
  private elapsed = 0.55;
  constructor(palette: Palette) {
    for (const key of SCALARS) this.add(key, palette.scene[key]);
    palette.scene.neon.forEach((value, i) => this.add(`neon${i}`, value));
    palette.scene.facade.forEach((value, i) => this.add(`facade${i}`, value));
  }
  private add(key: Token, value: string): void {
    const current = new THREE.Color(value);
    this.swatches.set(key, { current, from: current.clone(), to: current.clone() });
  }
  color(key: Token): THREE.Color { return this.swatches.get(key)!.current; }
  bind(color: THREE.Color, token: Token, gain = 1): void {
    color.copy(this.color(token)).multiplyScalar(gain);
    this.bindings.push({ color, token, gain });
  }
  set(palette: Palette): void {
    this.elapsed = 0;
    for (const [key, swatch] of this.swatches) {
      swatch.from.copy(swatch.current);
      const value = key.startsWith('neon') ? palette.scene.neon[Number(key.slice(4))]
        : key.startsWith('facade') ? palette.scene.facade[Number(key.slice(6))]
        : palette.scene[key as ScalarToken];
      swatch.to.set(value);
    }
  }
  update(dt: number): void {
    if (this.elapsed >= 0.55) return;
    this.elapsed = Math.min(0.55, this.elapsed + Math.max(0, dt));
    const t = this.elapsed / 0.55;
    const ease = t * t * (3 - 2 * t);
    for (const swatch of this.swatches.values()) swatch.current.lerpColors(swatch.from, swatch.to, ease);
    for (const binding of this.bindings) binding.color.copy(this.color(binding.token)).multiplyScalar(binding.gain);
  }
}

export class MaterialBank {
  private readonly materials = new Map<string, THREE.Material>();
  constructor(readonly palette: PaletteTween) {}
  standard(token: Token, gain = 1, roughness = 0.85, metalness = 0.08): THREE.MeshStandardMaterial {
    const key = `standard/${token}/${gain}/${roughness}/${metalness}`;
    const existing = this.materials.get(key);
    if (existing instanceof THREE.MeshStandardMaterial) return existing;
    const material = new THREE.MeshStandardMaterial({ roughness, metalness });
    this.palette.bind(material.color, token, gain);
    this.materials.set(key, material);
    return material;
  }
  basic(token: Token, gain = 1, opacity = 1): THREE.MeshBasicMaterial {
    const key = `basic/${token}/${gain}/${opacity}`;
    const existing = this.materials.get(key);
    if (existing instanceof THREE.MeshBasicMaterial) return existing;
    const material = new THREE.MeshBasicMaterial({ toneMapped: false, transparent: opacity < 1, opacity, depthWrite: opacity === 1 });
    this.palette.bind(material.color, token, gain);
    this.materials.set(key, material);
    return material;
  }
}

/** Build-time only: one merged draw per material, not one per architectural detail. */
export class Batch {
  private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private readonly transform = new THREE.Object3D();
  constructor(private readonly parent: THREE.Object3D) {}
  add(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): void {
    this.transform.position.set(x, y, z);
    this.transform.rotation.set(rx, ry, rz);
    this.transform.updateMatrix();
    geometry.applyMatrix4(this.transform.matrix);
    if (geometry.index === null) {
      const count = geometry.getAttribute('position').count;
      const indices = new Uint32Array(count);
      for (let i = 0; i < count; i++) indices[i] = i;
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    }
    const list = this.parts.get(material);
    if (list) list.push(geometry); else this.parts.set(material, [geometry]);
  }
  box(material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, rx = 0, ry = 0, rz = 0): void {
    this.add(new THREE.BoxGeometry(w, h, d), material, x, y, z, rx, ry, rz);
  }
  cylinder(material: THREE.Material, x: number, y: number, z: number, top: number, bottom: number, height: number, segments = 8, rx = 0, ry = 0, rz = 0): void {
    this.add(new THREE.CylinderGeometry(top, bottom, height, segments), material, x, y, z, rx, ry, rz);
  }
  rod(material: THREE.Material, ax: number, ay: number, az: number, bx: number, by: number, bz: number, radius = 0.025): void {
    const a = new THREE.Vector3(ax, ay, az);
    const b = new THREE.Vector3(bx, by, bz);
    const direction = b.sub(a);
    const geometry = new THREE.CylinderGeometry(radius, radius, direction.length(), 6);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    geometry.applyQuaternion(quaternion);
    this.add(geometry, material, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  }
  flush(): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    for (const [material, parts] of this.parts) {
      const merged = mergeGeometries(parts, false);
      for (const part of parts) part.dispose();
      if (!merged) throw new Error('Architecture: incompatible geometry attributes');
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.parent.add(mesh);
      meshes.push(mesh);
    }
    this.parts.clear();
    return meshes;
  }
}

export function hash(seed: number, index: number): number {
  let h = Math.imul(seed ^ Math.imul(index + 1, 0x9e3779b9), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function radialTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Architecture requires a 2D canvas context');
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,0.85)');
  gradient.addColorStop(0.16, 'rgba(255,255,255,0.46)');
  gradient.addColorStop(0.48, 'rgba(255,255,255,0.10)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function disposeTree(group: THREE.Group, extraTextures: readonly THREE.Texture[] = []): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>(extraTextures);
  group.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line) {
      geometries.add(object.geometry);
      if (object instanceof THREE.InstancedMesh) object.dispose();
    }
    if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line || object instanceof THREE.Sprite) {
      const list = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) materials.add(material);
    }
    if (object instanceof THREE.Light) object.dispose();
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    if (material instanceof THREE.ShaderMaterial) {
      for (const uniform of Object.values(material.uniforms)) if (uniform.value instanceof THREE.Texture) textures.add(uniform.value);
    }
    material.dispose();
  }
  for (const geometry of geometries) geometry.dispose();
  for (const texture of textures) texture.dispose();
  group.removeFromParent();
  group.clear();
}
