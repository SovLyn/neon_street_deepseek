import * as THREE from 'three';
import type { SimEvent } from '../../types';
import { WORLD } from '../../constants';
import { AmbientColors, AmbientResources, groundHeight, rod, smoothstep } from './resources';

type Shadow = { geometry: THREE.BufferGeometry; material: THREE.MeshBasicMaterial };

export function createEvents(
  parent: THREE.Group,
  resources: AmbientResources,
  colors: AmbientColors,
  texture: THREE.Texture,
  shadow: Shadow,
): { update(event: SimEvent | null): void } {
  const hullMaterial = resources.material(new THREE.MeshStandardMaterial({
    roughness: 0.42, metalness: 0.68, flatShading: true,
  }));
  const tint = new THREE.Color();
  colors.bind(hullMaterial.color, (p, c) => {
    c.set(p.scene.silhouette).lerp(tint.set(p.ui.ink), 0.09);
  });
  colors.bind(hullMaterial.emissive, (p, c) => { c.set(p.scene.neon[1]).multiplyScalar(0.045); });
  const domeMaterial = resources.material(new THREE.MeshStandardMaterial({
    transparent: true, opacity: 0.43, roughness: 0.15, metalness: 0.18,
    depthWrite: false, flatShading: true,
  }));
  colors.bind(domeMaterial.color, (p, c) => {
    c.set(p.ui.ink).lerp(tint.set(p.scene.neon[1]), 0.35);
  });
  colors.bind(domeMaterial.emissive, (p, c) => { c.set(p.scene.neon[1]).multiplyScalar(0.17); });
  const ufo = new THREE.Group();
  ufo.name = 'ambient-ufo';
  ufo.visible = false;
  parent.add(ufo);
  const hullGeometry = resources.merge([
    new THREE.SphereGeometry(1.5, 12, 6).scale(1, 0.19, 1),
    new THREE.TorusGeometry(1.30, 0.115, 4, 12).rotateX(Math.PI / 2),
    new THREE.ConeGeometry(0.7, 0.27, 10).rotateX(Math.PI).translate(0, -0.23, 0),
  ]);
  ufo.add(new THREE.Mesh(hullGeometry, hullMaterial));
  const dome = new THREE.Mesh(resources.geometry(
    new THREE.SphereGeometry(0.68, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2)
      .scale(1, 0.8, 1).translate(0, 0.20, 0),
  ), domeMaterial);
  ufo.add(dome);
  const lampGeometry = resources.geometry(new THREE.SphereGeometry(0.09, 6, 4));
  const lampMaterials: THREE.MeshBasicMaterial[] = [];
  for (let role = 0; role < 3; role++) {
    const material = resources.material(new THREE.MeshBasicMaterial({
      transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false,
    }));
    colors.bind(material.color, (p, c) => { c.set(p.scene.neon[role]).multiplyScalar(3.4); });
    lampMaterials.push(material);
  }
  for (let index = 0; index < 8; index++) {
    const lamp = new THREE.Mesh(lampGeometry, lampMaterials[index % 3]);
    const angle = index * Math.PI / 4;
    lamp.position.set(Math.sin(angle) * 1.31, -0.13, Math.cos(angle) * 1.31);
    ufo.add(lamp);
  }
  const glowMaterial = resources.material(new THREE.SpriteMaterial({
    map: texture, transparent: true, opacity: 0.15, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false,
  }));
  colors.bind(glowMaterial.color, (p, c) => { c.set(p.scene.neon[1]).multiplyScalar(1.5); });
  const glow = new THREE.Sprite(glowMaterial);
  // Sprite's default quad is three.js-global; own a clone so teardown never touches other modules.
  glow.geometry = resources.geometry(glow.geometry.clone());
  glow.scale.set(5.4, 2.0, 1);
  ufo.add(glow);

  const beamColor = new THREE.Color();
  colors.bind(beamColor, (p, c) => {
    c.set(p.ui.ink).lerp(tint.set(p.scene.neon[1]), 0.4);
  });
  const beamOpacity = { value: 0.15 };
  const beamMaterial = resources.material(new THREE.ShaderMaterial({
    uniforms: { tint: { value: beamColor }, opacity: beamOpacity },
    vertexShader: `
      varying float vHeight;
      void main() {
        vHeight = clamp((position.y + 14.0) / 14.0, 0.0, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 tint;
      uniform float opacity;
      varying float vHeight;
      void main() {
        // Vanish before the open base, avoiding a hard luminous triangle on the street.
        float fade = smoothstep(0.0, 0.28, vHeight) * pow(vHeight, 1.3);
        gl_FragColor = vec4(tint, opacity * fade);
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  beamMaterial.forceSinglePass = true;
  const beamPivot = new THREE.Group();
  beamPivot.position.y = -0.27;
  const beam = new THREE.Mesh(resources.geometry(
    new THREE.ConeGeometry(3.8, 14, 16, 1, true).translate(0, -7, 0),
  ), beamMaterial);
  beamPivot.add(beam);
  ufo.add(beamPivot);

  const cat = new THREE.Group();
  cat.name = 'ambient-cat';
  cat.visible = false;
  parent.add(cat);
  const catShadow = new THREE.Mesh(shadow.geometry, shadow.material);
  catShadow.position.y = 0.012;
  catShadow.scale.set(0.65, 1, 1.15);
  cat.add(catShadow);
  const catFigure = new THREE.Group();
  cat.add(catFigure);
  const catMaterial = resources.material(new THREE.MeshStandardMaterial({
    roughness: 0.64, metalness: 0.09, flatShading: true,
  }));
  colors.bind(catMaterial.color, (p, c) => { c.set(p.scene.silhouette); });
  const catGeometry = resources.merge([
    new THREE.SphereGeometry(1, 7, 5).scale(0.15, 0.15, 0.29).translate(0, 0.34, -0.04),
    new THREE.SphereGeometry(0.125, 7, 5).scale(1, 0.9, 1).translate(0, 0.45, 0.30),
    new THREE.ConeGeometry(0.066, 0.14, 3).rotateZ(-0.15).translate(-0.075, 0.57, 0.28),
    new THREE.ConeGeometry(0.066, 0.14, 3).rotateZ(0.15).translate(0.075, 0.57, 0.28),
  ]);
  catFigure.add(new THREE.Mesh(catGeometry, catMaterial));
  const eyeMaterial = resources.material(new THREE.MeshBasicMaterial({ toneMapped: false }));
  colors.bind(eyeMaterial.color, (p, c) => { c.set(p.ui.accent2).multiplyScalar(4); });
  const eyesGeometry = resources.merge([
    new THREE.SphereGeometry(0.022, 5, 4).translate(-0.06, 0.475, 0.405),
    new THREE.SphereGeometry(0.022, 5, 4).translate(0.06, 0.475, 0.405),
  ]);
  catFigure.add(new THREE.Mesh(eyesGeometry, eyeMaterial));
  const catLegGeometry = resources.geometry(
    new THREE.CylinderGeometry(0.029, 0.024, 0.24, 5).translate(0, -0.12, 0),
  );
  const catLegs: THREE.Mesh[] = [];
  for (let index = 0; index < 4; index++) {
    const leg = new THREE.Mesh(catLegGeometry, catMaterial);
    leg.position.set(index % 2 === 0 ? -0.11 : 0.11, 0.27, index < 2 ? 0.17 : -0.23);
    catFigure.add(leg);
    catLegs.push(leg);
  }
  const tailGeometry = resources.geometry(rod(
    new THREE.Vector3(), new THREE.Vector3(0, 0.055, -0.125), 0.025, 5,
  ));
  const tail: THREE.Group[] = [];
  let tailParent = catFigure;
  for (let index = 0; index < 4; index++) {
    const joint = new THREE.Group();
    joint.position.set(0, index === 0 ? 0.38 : 0.055, index === 0 ? -0.30 : -0.125);
    joint.add(new THREE.Mesh(tailGeometry, catMaterial));
    tailParent.add(joint);
    tail.push(joint);
    tailParent = joint;
  }
  const crossingXs = [3.4, -8.0, 11.2, -13.5];

  return {
    update(event) {
      ufo.visible = event?.kind === 'ufo' && event.progress < 1;
      cat.visible = event?.kind === 'cat' && event.progress < 1;
      if (!event) return;
      const p = THREE.MathUtils.clamp(event.progress, 0, 1);
      const variant = event.variant >>> 0;
      if (ufo.visible) {
        const seconds = p * WORLD.event.ufoDuration;
        const direction = variant % 2 === 0 ? 1 : -1;
        ufo.position.set(
          (-30 + 60 * p) * direction,
          14.6 + 2.1 * Math.sin(Math.PI * p) + 0.24 * Math.sin(seconds * 1.8),
          -2.2 + (variant % 3) * 2.2,
        );
        ufo.scale.setScalar(1.18 + 0.04 * Math.sin(seconds * 1.2));
        ufo.rotation.set(0.045 * Math.sin(seconds * 1.3), seconds * 0.18,
          -direction * 0.075 + 0.035 * Math.sin(seconds));
        // Counter-rotate the searchlight azimuth so the beam keeps sweeping toward the street.
        beamPivot.rotation.set(-0.38 + 0.12 * Math.sin(seconds * 0.8),
          -ufo.rotation.y, 0.10 * Math.sin(seconds * 0.9));
        const envelope = smoothstep(0, 0.07, p) * (1 - smoothstep(0.93, 1, p));
        beamOpacity.value = envelope * (0.15 + 0.035 * Math.sin(seconds * 1.7));
        glowMaterial.opacity = envelope * (0.13 + 0.025 * Math.sin(seconds * 2));
        domeMaterial.opacity = 0.42 + 0.055 * Math.sin(seconds * 1.5);
        for (let role = 0; role < lampMaterials.length; role++) {
          lampMaterials[role].opacity = 0.72 + 0.26 * Math.sin(seconds * 2.2 + role * 2.1);
        }
      }
      if (cat.visible) {
        cat.scale.setScalar(1.38);
        const seconds = p * WORLD.event.catDuration;
        const reverse = variant % 2 === 1;
        const travel = p + Math.sin(p * Math.PI * 2) * 0.025;
        const z = reverse ? -6.4 + 13.2 * travel : 6.8 - 13.2 * travel;
        cat.position.set(crossingXs[variant % 4], groundHeight(z), z);
        cat.rotation.y = reverse ? 0 : Math.PI;
        const gallop = seconds * 21;
        catFigure.position.y = 0.10 * Math.sin(Math.PI * p) + 0.055 * Math.abs(Math.sin(gallop));
        catFigure.rotation.x = 0.07 * Math.sin(gallop);
        for (let index = 0; index < catLegs.length; index++) {
          const phase = gallop + (index < 2 ? 0 : Math.PI * 0.8) + (index % 2) * 0.45;
          catLegs[index].rotation.x = Math.sin(phase) * 0.78;
        }
        for (let index = 0; index < tail.length; index++) {
          tail[index].rotation.x = 0.10 + 0.24 * Math.sin(gallop * 0.65 - index * 0.6);
          tail[index].rotation.y = 0.16 * Math.sin(gallop * 0.45 - index * 0.8);
        }
      }
    },
  };
}
