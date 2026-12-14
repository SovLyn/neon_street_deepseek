import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { FxSettings, Palette, PostHandle } from '../types';

// OutputPass has already applied ACES and the sRGB transfer function here.
// Keep this shader in display space: no second tone map or color conversion.
const finishShader = {
  name: 'FinishPass',
  uniforms: {
    tDiffuse: { value: null },
    resolution: { value: new THREE.Vector2(1, 1) },
    time: { value: 0 },
    chromatic: { value: 1 },
    grain: { value: 1 },
    vignette: { value: 0.31 },
    horizonTint: { value: new THREE.Color() },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 resolution;
    uniform float time;
    uniform float chromatic;
    uniform float grain;
    uniform float vignette;
    uniform vec3 horizonTint;
    varying vec2 vUv;

    float hash(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float aspect = resolution.x / max(resolution.y, 1.0);
      float radius2 = dot(centered * vec2(aspect, 1.0), centered * vec2(aspect, 1.0))
                    / (0.25 * (aspect * aspect + 1.0));
      float edge = smoothstep(0.08, 0.85, radius2);
      vec2 split = centered * (0.0012 * chromatic * radius2 * edge);
      vec3 color = vec3(
        texture2D(tDiffuse, clamp(vUv + split, 0.0, 1.0)).r,
        texture2D(tDiffuse, vUv).g,
        texture2D(tDiffuse, clamp(vUv - split, 0.0, 1.0)).b
      );

      // A restrained contrast lift, with horizon colour limited to dark pixels.
      color += 0.035 * (color - 0.5) * color * (1.0 - color);
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      float shadows = 1.0 - smoothstep(0.04, 0.38, luma);
      color = mix(color, horizonTint, 0.05 * shadows);

      color *= 1.0 - vignette * smoothstep(0.18, 0.96, radius2);

      // Hash at physical pixel scale, independently each frame; dt=0 freezes it.
      float noise = hash(vec3(floor(vUv * resolution), floor(time * 60.0))) - 0.5;
      float grainWeight = 0.55 + 0.45 * (1.0 - smoothstep(0.2, 0.9, luma));
      color += noise * (0.035 * grain * grainWeight);
      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    }
  `,
};

export function createPost(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  initialPalette: Palette,
): PostHandle {
  const size = renderer.getSize(new THREE.Vector2());
  const width = Math.max(1, Math.round(size.x));
  const height = Math.max(1, Math.round(size.y));
  const pixelRatio = renderer.getPixelRatio();
  const samples = Math.min(4, renderer.capabilities.maxSamples);
  const halfFloatSampleable = renderer.capabilities.isWebGL2
    && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
  const target = new THREE.WebGLRenderTarget(width, height, {
    type: halfFloatSampleable ? THREE.HalfFloatType : THREE.UnsignedByteType,
    samples,
  });
  target.texture.name = 'Post.HDR';

  const composer = new EffectComposer(renderer, target);
  const renderPass = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(width * pixelRatio, height * pixelRatio),
    initialPalette.bloom.strength,
    initialPalette.bloom.radius,
    initialPalette.bloom.threshold,
  );
  const output = new OutputPass();
  const finish = new ShaderPass(finishShader);
  composer.addPass(renderPass);
  composer.addPass(bloom);
  composer.addPass(output);
  composer.addPass(finish); // Composer marks the last enabled pass renderToScreen.

  const uniforms = finish.uniforms;
  const tint = uniforms.horizonTint.value as THREE.Color;
  const targetTint = new THREE.Color(initialPalette.scene.skyHorizon).convertLinearToSRGB();
  tint.copy(targetTint);
  const bloomTarget = { ...initialPalette.bloom };
  let cssWidth = width;
  let cssHeight = height;
  let lastPixelRatio = pixelRatio;
  let time = 0;

  function setSize(nextWidth: number, nextHeight: number): void {
    if (!Number.isFinite(nextWidth) || !Number.isFinite(nextHeight) || nextWidth <= 0 || nextHeight <= 0) return;
    const w = Math.max(1, Math.round(nextWidth));
    const h = Math.max(1, Math.round(nextHeight));
    const ratio = renderer.getPixelRatio();
    if (w === cssWidth && h === cssHeight && ratio === lastPixelRatio) return;
    cssWidth = w;
    cssHeight = h;
    if (ratio !== lastPixelRatio) {
      lastPixelRatio = ratio;
      composer.setPixelRatio(ratio);
    }
    composer.setSize(w, h); // Composer multiplies CSS dimensions by its pixel ratio.
    uniforms.resolution.value.set(
      Math.round(w * ratio),
      Math.round(h * ratio),
    );
  }

  // Custom-target constructor starts with the target dimensions as its logical
  // dimensions; normalize them immediately before the first frame on HiDPI.
  composer.setSize(width, height);
  uniforms.resolution.value.set(Math.round(width * pixelRatio), Math.round(height * pixelRatio));

  return {
    render(dt: number): void {
      const step = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.1)) : 0;
      time += step;
      uniforms.time.value = time;
      // 95% of a palette change completes in approximately 0.55 seconds.
      const blend = 1 - Math.exp(-step / 0.18);
      bloom.strength += (bloomTarget.strength - bloom.strength) * blend;
      bloom.radius += (bloomTarget.radius - bloom.radius) * blend;
      bloom.threshold += (bloomTarget.threshold - bloom.threshold) * blend;
      tint.lerp(targetTint, blend);
      composer.render(step);
    },
    setSize,
    setPalette(palette: Palette): void {
      bloomTarget.strength = palette.bloom.strength;
      bloomTarget.radius = palette.bloom.radius;
      bloomTarget.threshold = palette.bloom.threshold;
      targetTint.set(palette.scene.skyHorizon).convertLinearToSRGB();
    },
    setFx(fx: FxSettings): void {
      // A disabled effect is exactly zero on the next frame.
      uniforms.chromatic.value = fx.chromatic ? 1 : 0;
      uniforms.grain.value = fx.grain ? 1 : 0;
    },
    dispose(): void {
      finish.dispose();
      output.dispose();
      bloom.dispose();
      renderPass.dispose();
      composer.dispose();
    },
  };
}
