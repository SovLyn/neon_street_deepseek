import * as THREE from 'three';
import { WORLD } from '../constants';
import type { Palette, SurfacesHandle } from '../types';
import { ringFragment, ringVertex, roadFragment, surfaceVertex, waterFragment } from './shaders/surfaces';

const PALETTE_SECONDS = 0.55;
const RIPPLE_SECONDS = 1.4;
const PAINT_Y = 0.016;
const colorRoles = ['road', 'water', 'fog', 'hemiSky', 'sun', 'moon', 'ink', 'accent'] as const;

type SurfaceColors = Record<(typeof colorRoles)[number], THREE.Color>;

function makeColors(): SurfaceColors {
  return {
    road: new THREE.Color(), water: new THREE.Color(), fog: new THREE.Color(),
    hemiSky: new THREE.Color(), sun: new THREE.Color(), moon: new THREE.Color(),
    ink: new THREE.Color(), accent: new THREE.Color(),
  };
}

function readColors(colors: SurfaceColors, palette: Palette): void {
  colors.road.set(palette.scene.road);
  colors.water.set(palette.scene.water);
  colors.fog.set(palette.scene.fog);
  colors.hemiSky.set(palette.scene.hemiSky);
  colors.sun.set(palette.scene.sun);
  colors.moon.set(palette.scene.moon);
  colors.ink.set(palette.ui.ink);
  colors.accent.set(palette.ui.accent);
}

function createMarkings(group: THREE.Group) {
  type Strip = { x: number; z: number; length: number; width: number };
  const center: Strip[] = [];
  const white: Strip[] = [];
  const { xMin, xMax } = WORLD.road;
  const { xMin: crossingStart, xMax: crossingEnd } = WORLD.crosswalk;
  const { positiveX, negativeX } = WORLD.stopLine;
  const stopWidth = 0.35;
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const centerPaint = new THREE.MeshStandardMaterial({ roughness: 0.52, emissive: new THREE.Color('#B19B76'), emissiveIntensity: 0.32 });
  const whitePaint = new THREE.MeshStandardMaterial({ roughness: 0.52, emissive: new THREE.Color('#B3AA97'), emissiveIntensity: 0.34 });

  function line(strips: Strip[], start: number, end: number, z: number, width: number): void {
    strips.push({ x: (start + end) * 0.5, z, length: end - start, width });
  }

  for (const z of [-0.12, 0.12]) {
    line(center, xMin, crossingStart, z, 0.085);
    line(center, crossingEnd, xMax, z, 0.085);
  }
  for (const z of [-4.3, 4.3]) line(white, xMin, xMax, z, 0.105);
  white.push({ x: positiveX, z: 2.3, length: stopWidth, width: 4 });
  white.push({ x: negativeX, z: -2.3, length: stopWidth, width: 4 });
  for (const z of [-2.3, 2.3]) {
    const before = z > 0 ? positiveX - stopWidth * 0.5 : crossingStart;
    const after = z > 0 ? crossingEnd : negativeX + stopWidth * 0.5;
    // Restart the dash pattern at the junction on either side, clear of stop bars.
    for (let end = before - 0.45; end - 2.4 >= xMin; end -= 5.6) {
      line(white, end - 2.4, end, z, 0.11);
    }
    for (let start = after + 0.45; start + 2.4 <= xMax; start += 5.6) {
      line(white, start, start + 2.4, z, 0.11);
    }
  }
  for (let bar = 0; bar < 10; bar++) {
    line(white, crossingStart, crossingEnd, (bar - 4.5) * 0.86, 0.46);
  }

  const matrix = new THREE.Matrix4();
  function batch(strips: Strip[], material: THREE.MeshStandardMaterial, name: string): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, strips.length);
    mesh.name = name;
    for (let i = 0; i < strips.length; i++) {
      const strip = strips[i];
      matrix.makeScale(strip.length, 1, strip.width).setPosition(strip.x, PAINT_Y, strip.z);
      mesh.setMatrixAt(i, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
    return mesh;
  }
  const centers = batch(center, centerPaint, 'Surfaces / center paint');
  const whites = batch(white, whitePaint, 'Surfaces / lane paint and crosswalk');
  const centerCream = new THREE.Color('#B19B76');
  const whiteCream = new THREE.Color('#B3AA97');

  return {
    tint(ink: THREE.Color): void {
      centerPaint.color.lerpColors(centerCream, ink, 0.12);
      whitePaint.color.lerpColors(whiteCream, ink, 0.17);
      centerPaint.emissive.copy(centerPaint.color).multiplyScalar(0.32);
      whitePaint.emissive.copy(whitePaint.color).multiplyScalar(0.34);
    },
    wetness(wetness: number): void {
      centerPaint.roughness = whitePaint.roughness = 0.58 - 0.12 * wetness;
    },
    dispose(): void {
      centers.dispose();
      whites.dispose();
      geometry.dispose();
      centerPaint.dispose();
      whitePaint.dispose();
    },
  };
}

function createTarget(width: number, height: number, type: THREE.TextureDataType): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(width, height, {
    type,
    colorSpace: THREE.LinearSRGBColorSpace,
    depthBuffer: true,
    stencilBuffer: false,
    generateMipmaps: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  target.texture.name = 'Surfaces / shared linear reflection';
  return target;
}

export function createSurfaces(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  initialPalette: Palette,
): SurfacesHandle {
  const group = new THREE.Group();
  group.name = 'Surfaces';

  const colors = makeColors();
  readColors(colors, initialPalette);
  const fromColors = makeColors();
  const toColors = makeColors();
  let paletteElapsed = PALETTE_SECONDS;

  const halfFloat = renderer.capabilities.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_float')
    || renderer.extensions.has('EXT_color_buffer_half_float'));
  let target = createTarget(1, 1, halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType);
  let probeTarget = halfFloat;
  const reflectionMatrix = new THREE.Matrix4();
  const sharedUniforms = {
    uReflection: { value: target.texture },
    uReflectionMatrix: { value: reflectionMatrix },
    uReflectionReady: { value: 0 },
    uTime: { value: 0 },
    uNight: { value: 1 },
    uWetness: { value: 1 },
    uRain: { value: 1 },
    uHaze: { value: 0.85 },
    uFog: { value: colors.fog },
    uAmbient: { value: colors.hemiSky },
    uSunColor: { value: colors.sun },
    uMoonColor: { value: colors.moon },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
  };

  const roadMaterial = new THREE.ShaderMaterial({
    name: 'Wet asphalt',
    vertexShader: surfaceVertex,
    fragmentShader: roadFragment,
    uniforms: { ...sharedUniforms, uBase: { value: colors.road } },
  });
  const road = WORLD.road;
  const roadGeometry = new THREE.PlaneGeometry(road.xMax - road.xMin, road.zMax - road.zMin);
  const roadMesh = new THREE.Mesh(roadGeometry, roadMaterial);
  roadMesh.name = 'Surfaces / asphalt';
  roadMesh.rotation.x = -Math.PI / 2;
  roadMesh.position.set((road.xMin + road.xMax) / 2, 0, (road.zMin + road.zMax) / 2);
  group.add(roadMesh);
  const markings = createMarkings(group);
  markings.tint(colors.ink);

  const waves = WORLD.waves;
  const wavePixels = new Float32Array(waves.cols * waves.rows);
  const waveTexture = new THREE.DataTexture(wavePixels, waves.cols, waves.rows, THREE.RedFormat, THREE.FloatType);
  waveTexture.name = 'Surfaces / Rust wave heights';
  waveTexture.minFilter = waveTexture.magFilter = THREE.NearestFilter;
  waveTexture.wrapS = waveTexture.wrapT = THREE.ClampToEdgeWrapping;
  waveTexture.flipY = false;
  waveTexture.needsUpdate = true;
  const canal = WORLD.canal;
  const waterMaterial = new THREE.ShaderMaterial({
    name: 'Canal water',
    vertexShader: surfaceVertex,
    fragmentShader: waterFragment,
    uniforms: {
      ...sharedUniforms,
      uBase: { value: colors.water },
      uWaves: { value: waveTexture },
      uWaveBounds: { value: new THREE.Vector4(waves.xMin, waves.zMin, waves.xMax, waves.zMax) },
      uWaveSize: { value: new THREE.Vector2(waves.cols, waves.rows) },
      uQuayZ: { value: canal.zStart },
    },
  });
  const waterGeometry = new THREE.PlaneGeometry(canal.xMax - canal.xMin, canal.zEnd - canal.zStart);
  const waterMesh = new THREE.Mesh(waterGeometry, waterMaterial);
  waterMesh.name = 'Surfaces / canal';
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set((canal.xMin + canal.xMax) / 2, canal.waterY, (canal.zStart + canal.zEnd) / 2);
  waterMesh.userData = { kind: 'water' };
  group.add(waterMesh);

  const ringGeometry = new THREE.RingGeometry(0.9, 1, 48);
  const ringBounds = new THREE.Vector4(canal.xMin, canal.zStart, canal.xMax, canal.zEnd);
  const ripples = Array.from({ length: 6 }, () => {
    const opacity = { value: 0 };
    const material = new THREE.ShaderMaterial({
      name: 'Ripple accent',
      vertexShader: ringVertex,
      fragmentShader: ringFragment,
      uniforms: { uAccent: { value: colors.accent }, uOpacity: opacity, uCanal: { value: ringBounds } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(ringGeometry, material);
    mesh.name = 'Surfaces / ripple accent';
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    group.add(mesh);
    return { mesh, opacity, age: RIPPLE_SECONDS };
  });
  group.updateMatrixWorld(true);
  scene.add(group);

  const reflectedCamera = new THREE.PerspectiveCamera(camera.fov, camera.aspect, camera.near, camera.far);
  const planeNormal = new THREE.Vector3(0, 1, 0);
  const planeY = WORLD.reflectionPlaneY;
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  const clipPlane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const corner = new THREE.Vector4();
  const bufferSize = new THREE.Vector2();
  const bias = new THREE.Matrix4().set(
    0.5, 0, 0, 0.5,
    0, 0.5, 0, 0.5,
    0, 0, 0.5, 0.5,
    0, 0, 0, 1,
  );

  return {
    group,
    waterMesh,
    update(dt, time, frame, waveData): void {
      wavePixels.set(waveData);
      waveTexture.needsUpdate = true;
      sharedUniforms.uTime.value = time;
      sharedUniforms.uNight.value = frame.night;
      sharedUniforms.uWetness.value = frame.wetness;
      sharedUniforms.uRain.value = frame.weather.rain;
      sharedUniforms.uHaze.value = frame.weather.mist + 0.48 * frame.weather.rain + 0.62 * frame.weather.snow;
      const angle = (frame.hour - 6) * Math.PI / 12;
      const horizontal = Math.cos(angle) * 42;
      const elevation = 12 + Math.abs(Math.sin(angle)) * 62;
      // Match the scene key's sun/moon arc rather than lighting the road from the camera.
      sharedUniforms.uSunDir.value.set(horizontal, elevation, -12).normalize();
      sharedUniforms.uMoonDir.value.set(-horizontal, elevation, -12).normalize();
      markings.wetness(frame.wetness);

      if (paletteElapsed < PALETTE_SECONDS) {
        paletteElapsed = Math.min(PALETTE_SECONDS, paletteElapsed + dt);
        const t = paletteElapsed / PALETTE_SECONDS;
        const ease = t * t * (3 - 2 * t);
        for (let i = 0; i < colorRoles.length; i++) {
          const key = colorRoles[i];
          colors[key].lerpColors(fromColors[key], toColors[key], ease);
        }
        markings.tint(colors.ink);
      }
      for (let i = 0; i < ripples.length; i++) {
        const ring = ripples[i];
        if (!ring.mesh.visible) continue;
        ring.age += dt;
        const t = Math.min(1, ring.age / RIPPLE_SECONDS);
        ring.mesh.scale.setScalar(0.4 + 2.8 * (1 - (1 - t) * (1 - t)));
        ring.opacity.value = 0.62 * (1 - t) * (1 - t);
        ring.mesh.visible = t < 1;
      }
    },
    renderReflection(activeRenderer, activeScene, activeCamera): void {
      activeCamera.updateWorldMatrix(true, false);
      eye.setFromMatrixPosition(activeCamera.matrixWorld);
      activeRenderer.getDrawingBufferSize(bufferSize);
      if (eye.y <= planeY + 0.001 || bufferSize.x < 1 || bufferSize.y < 1) {
        sharedUniforms.uReflectionReady.value = 0;
        return;
      }
      const scale = Math.min(1280 / bufferSize.x, 720 / bufferSize.y,
        Math.max(0.5, 320 / bufferSize.x, 180 / bufferSize.y));
      const width = Math.max(1, Math.round(bufferSize.x * scale));
      const height = Math.max(1, Math.round(bufferSize.y * scale));
      if (width !== target.width || height !== target.height) {
        target.setSize(width, height);
        probeTarget = target.texture.type === THREE.HalfFloatType;
      }

      reflectedCamera.position.set(eye.x, 2 * planeY - eye.y, eye.z);
      look.setFromMatrixColumn(activeCamera.matrixWorld, 2).normalize().negate().reflect(planeNormal);
      reflectedCamera.up.setFromMatrixColumn(activeCamera.matrixWorld, 1).normalize().reflect(planeNormal);
      reflectedCamera.lookAt(look.add(reflectedCamera.position));
      reflectedCamera.fov = activeCamera.fov;
      reflectedCamera.aspect = activeCamera.aspect;
      reflectedCamera.near = activeCamera.near;
      reflectedCamera.far = activeCamera.far;
      reflectedCamera.layers.mask = activeCamera.layers.mask;
      reflectedCamera.updateMatrixWorld();
      const projection = reflectedCamera.projectionMatrix.copy(activeCamera.projectionMatrix);

      // World -> mirrored view -> clip -> projective texture. Oblique clipping
      // rewrites only the depth row; UV and homogeneous W retain this mapping.
      reflectionMatrix.copy(bias).multiply(projection).multiply(reflectedCamera.matrixWorldInverse);
      clipPlane.setComponents(0, 1, 0, -planeY).applyMatrix4(reflectedCamera.matrixWorldInverse);
      clip.set(clipPlane.normal.x, clipPlane.normal.y, clipPlane.normal.z, clipPlane.constant);
      const p = projection.elements;
      corner.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
      const divisor = clip.dot(corner);
      if (divisor > 0.0001) {
        // Lengyel's oblique near plane, as in three.js Reflector. A small depth
        // bias allows coplanar set dressing without exposing under-street faces.
        clip.multiplyScalar(2 / divisor);
        p[2] = clip.x;
        p[6] = clip.y;
        p[10] = clip.z + 1 - 0.00035;
        p[14] = clip.w;
      }
      reflectedCamera.projectionMatrixInverse.copy(projection).invert();

      const wasVisible = group.visible;
      const previousTarget = activeRenderer.getRenderTarget();
      const previousFace = activeRenderer.getActiveCubeFace();
      const previousMip = activeRenderer.getActiveMipmapLevel();
      const xrEnabled = activeRenderer.xr.enabled;
      const shadowAutoUpdate = activeRenderer.shadowMap.autoUpdate;
      const autoClear = activeRenderer.autoClear;
      group.visible = false;
      activeRenderer.xr.enabled = false;
      activeRenderer.shadowMap.autoUpdate = false;
      activeRenderer.autoClear = false;
      try {
        if (probeTarget) {
          let complete = false;
          try {
            activeRenderer.setRenderTarget(target);
            const gl = activeRenderer.getContext();
            complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
          } catch {
            // Some drivers advertise the extension but reject the attachment.
          }
          probeTarget = false;
          if (!complete) {
            activeRenderer.setRenderTarget(null);
            target.dispose();
            target = createTarget(width, height, THREE.UnsignedByteType);
            sharedUniforms.uReflection.value = target.texture;
            activeRenderer.setRenderTarget(target);
          }
        } else {
          activeRenderer.setRenderTarget(target);
        }
        activeRenderer.state.buffers.depth.setMask(true);
        activeRenderer.state.buffers.color.setMask(true);
        activeRenderer.clear(true, true, false);
        activeRenderer.render(activeScene, reflectedCamera);
        sharedUniforms.uReflectionReady.value = 1;
      } finally {
        group.visible = wasVisible;
        activeRenderer.xr.enabled = xrEnabled;
        activeRenderer.shadowMap.autoUpdate = shadowAutoUpdate;
        activeRenderer.autoClear = autoClear;
        activeRenderer.setRenderTarget(previousTarget, previousFace, previousMip);
      }
    },
    spawnRipple(x, z): void {
      let ring = ripples[0];
      for (let i = 1; i < ripples.length; i++) {
        if (ripples[i].age > ring.age) ring = ripples[i];
      }
      ring.age = 0;
      ring.opacity.value = 0.62;
      ring.mesh.position.set(x, canal.waterY + 0.01, z);
      ring.mesh.scale.setScalar(0.4);
      ring.mesh.visible = true;
    },
    setPalette(palette): void {
      for (const key of colorRoles) fromColors[key].copy(colors[key]);
      readColors(toColors, palette);
      paletteElapsed = 0;
    },
    dispose(): void {
      group.removeFromParent();
      roadGeometry.dispose();
      roadMaterial.dispose();
      markings.dispose();
      waterGeometry.dispose();
      waterMaterial.dispose();
      waveTexture.dispose();
      ringGeometry.dispose();
      for (const ring of ripples) ring.mesh.material.dispose();
      target.dispose();
    },
  };
}
