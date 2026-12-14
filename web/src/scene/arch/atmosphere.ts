import * as THREE from 'three';
import type { FrameState } from '../../types';
import { hash, PaletteTween } from './kit';

export function createAtmosphere(scene: THREE.Scene, group: THREE.Group, palette: PaletteTween, glow: THREE.Texture, seed: number) {
  const previousFog = scene.fog;
  const fog = new THREE.FogExp2(palette.color('fog'), 0.014);
  scene.fog = fog;
  const uniforms = {
    top: { value: palette.color('skyTop') }, horizon: { value: palette.color('skyHorizon') },
    ground: { value: palette.color('skyGround') }, sunlight: { value: palette.color('sun') },
    day: { value: 0 }, cloud: { value: 0.6 },
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(125, 40, 24), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDirection;
      void main() { vDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 top, horizon, ground, sunlight; uniform float day, cloud;
      varying vec3 vDirection;
      void main() {
        float h = normalize(vDirection).y;
        vec3 c = mix(ground, horizon, smoothstep(-0.18, 0.025, h));
        c = mix(c, top, smoothstep(0.015, 0.78, h));
        vec3 dayHaze = mix(sunlight, vec3(1.0), 0.38) * 0.82;
        vec3 daylight = mix(dayHaze, vec3(0.21, 0.38, 0.60), smoothstep(0.0, 0.38, h));
        c = mix(c, daylight, day * 0.84);
        float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(c, vec3(grey * 0.82, grey * 0.9, grey), cloud * 0.34);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sky.name = 'Architecture / gradient sky';
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  group.add(sky);

  const starPositions = new Float32Array(600 * 3);
  const starSizes = new Float32Array(600);
  for (let i = 0; i < 600; i++) {
    const yaw = hash(seed, i * 3) * Math.PI * 2;
    const elevation = 0.05 + hash(seed, i * 3 + 1) * 0.94;
    const r = Math.sqrt(1 - elevation * elevation) * 118;
    starPositions[i * 3] = Math.cos(yaw) * r;
    starPositions[i * 3 + 1] = elevation * 118;
    starPositions[i * 3 + 2] = Math.sin(yaw) * r;
    starSizes[i] = 0.65 + hash(seed, i * 3 + 2) * 1.25;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeometry.setAttribute('starSize', new THREE.BufferAttribute(starSizes, 1));
  const starMaterial = new THREE.ShaderMaterial({
    uniforms: { alpha: { value: 0 }, tint: { value: palette.color('moon') } },
    vertexShader: `attribute float starSize; varying float vBrightness;
      void main() { vBrightness = starSize * 0.45; gl_PointSize = starSize * 1.5;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float alpha; uniform vec3 tint; varying float vBrightness;
      void main() { float r = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(tint * 1.3, smoothstep(1.0, 0.05, r) * alpha * vBrightness);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  });
  const stars = new THREE.Points(starGeometry, starMaterial);
  stars.renderOrder = -98;
  stars.frustumCulled = false;
  group.add(stars);

  function celestial(token: 'sun' | 'moon', radius: number): { disc: THREE.Mesh; halo: THREE.Sprite; material: THREE.SpriteMaterial } {
    const material = new THREE.MeshBasicMaterial({ fog: false, toneMapped: false });
    palette.bind(material.color, token, token === 'sun' ? 2.3 : 1.5);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 32), material);
    disc.renderOrder = -96;
    const haloMaterial = new THREE.SpriteMaterial({ map: glow, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    palette.bind(haloMaterial.color, token, 1.4);
    const halo = new THREE.Sprite(haloMaterial);
    halo.scale.setScalar(radius * 8);
    halo.renderOrder = -97;
    group.add(disc, halo);
    return { disc, halo, material: haloMaterial };
  }
  const sun = celestial('sun', 2.1);
  const moon = celestial('moon', 1.65);
  const hemisphere = new THREE.HemisphereLight(0xffffff, 0xffffff, 1.1);
  palette.bind(hemisphere.color, 'hemiSky');
  palette.bind(hemisphere.groundColor, 'hemiGround');
  const key = new THREE.DirectionalLight(0xffffff, 0.5);
  key.castShadow = false;
  key.target.position.set(0, 0, -4);
  group.add(hemisphere, key, key.target);
  const origin = new THREE.Vector3(0, 0, 0);
  const liftedSky = new THREE.Color('#E9E4DC');
  const hemiScratch = new THREE.Color();

  return {
    update(_dt: number, _time: number, frame: FrameState): void {
      const weather = frame.weather;
      const night = THREE.MathUtils.clamp(frame.night, 0, 1);
      const cloud = Math.min(1, weather.mist * 0.72 + weather.rain * 0.93 + weather.snow * 0.8);
      const angle = (frame.hour - 6) / 24 * Math.PI * 2;
      const elevation = Math.sin(angle);
      const horizontal = Math.cos(angle) * 78;
      uniforms.day.value = 1 - night;
      uniforms.cloud.value = cloud;
      starMaterial.uniforms.alpha.value = night * (1 - cloud * 0.94) * 0.72;
      sun.disc.position.set(horizontal, elevation * 78, -85);
      moon.disc.position.set(-horizontal, -elevation * 78, -85);
      sun.disc.lookAt(origin);
      moon.disc.lookAt(origin);
      sun.halo.position.copy(sun.disc.position);
      moon.halo.position.copy(moon.disc.position);
      sun.disc.visible = sun.halo.visible = elevation > 0.015;
      moon.disc.visible = moon.halo.visible = elevation < -0.015;
      sun.material.opacity = (1 - cloud * 0.8) * 0.28;
      moon.material.opacity = (1 - cloud * 0.8) * night * 0.22;
      // Lift the palette ambient colours into usable light colours: the palette
      // tokens describe sky tint, while lambert shading needs a brighter illuminant.
      hemiScratch.copy(palette.color('hemiSky')).lerp(liftedSky, 0.5);
      hemisphere.color.copy(hemiScratch);
      hemisphere.groundColor.copy(palette.color('hemiGround')).lerp(palette.color('hemiSky'), 0.4);
      hemisphere.intensity = (4.6 * night + 2.1 * (1 - night)) * (1 - cloud * 0.14);
      const sunX = Math.cos(angle) * 40;
      const sunY = 14 + Math.max(0, elevation) * 55;
      key.position.set(sunX * (1 - night) - 14 * night, sunY * (1 - night) + 34 * night, 26);
      key.color.copy(palette.color('sun')).lerp(palette.color('moon'), night).lerp(liftedSky, 0.24);
      key.intensity = (2.15 * (1 - night) + 2.5 * night) * (1 - cloud * 0.32);
      fog.color.copy(palette.color('fog')).lerp(palette.color('skyHorizon'), (1 - night) * 0.28);
      fog.density = weather.clear * 0.008 + weather.mist * 0.017 + weather.rain * 0.013 + weather.snow * 0.015 + night * 0.0008;
    },
    release(): void { if (scene.fog === fog) scene.fog = previousFog; },
  };
}
