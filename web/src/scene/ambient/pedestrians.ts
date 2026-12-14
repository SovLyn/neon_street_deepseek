import * as THREE from 'three';
import type { PedFrame } from '../../types';
import { WORLD } from '../../constants';
import { AmbientColors, AmbientResources, groundHeight, rod } from './resources';

type Shadow = { geometry: THREE.BufferGeometry; material: THREE.MeshBasicMaterial };

interface Pedestrian {
  root: THREE.Group;
  figure: THREE.Group;
  body: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  canopy: THREE.Mesh;
}

export function createPedestrians(
  parent: THREE.Group,
  resources: AmbientResources,
  colors: AmbientColors,
  shadow: Shadow,
): { update(time: number, frames: PedFrame[]): void } {
  const bodyMaterial = resources.material(new THREE.MeshStandardMaterial({
    roughness: 0.75, metalness: 0.08, flatShading: true,
  }));
  colors.bind(bodyMaterial.color, (p, c) => { c.set(p.scene.silhouette); });
  const hardware = resources.material(new THREE.MeshStandardMaterial({
    roughness: 0.52, metalness: 0.35, flatShading: true,
  }));
  const tint = new THREE.Color();
  colors.bind(hardware.color, (p, c) => {
    c.set(p.scene.silhouette).lerp(tint.set(p.ui.ink), 0.035);
  });

  const bodies: THREE.BufferGeometry[] = [];
  for (let kind = 0; kind < 3; kind++) {
    const parts: THREE.BufferGeometry[] = [
      new THREE.SphereGeometry(0.16, 7, 5).scale(0.9, 1.05, 0.94).translate(0, 1.55, 0.015),
      new THREE.CylinderGeometry(0.07, 0.08, 0.14, 6).translate(0, 1.37, 0),
    ];
    if (kind === 0) {
      parts.push(new THREE.CylinderGeometry(0.225, 0.19, 0.61, 6).translate(0, 1.08, 0));
    } else if (kind === 1) {
      parts.push(new THREE.CylinderGeometry(0.215, 0.27, 0.79, 7).translate(0, 0.99, 0));
      parts.push(new THREE.BoxGeometry(0.13, 0.22, 0.24).translate(-0.25, 0.84, -0.025));
    } else {
      parts.push(new THREE.CylinderGeometry(0.205, 0.16, 0.48, 6).translate(0, 1.15, 0));
      parts.push(new THREE.CylinderGeometry(0.16, 0.29, 0.43, 7).translate(0, 0.77, 0));
    }
    bodies.push(resources.merge(parts));
  }
  const legGeometry = resources.merge([
    new THREE.BoxGeometry(0.105, 0.70, 0.12).translate(0, -0.35, 0),
    new THREE.BoxGeometry(0.12, 0.10, 0.22).translate(0, -0.72, 0.035),
  ]);
  const armGeometry = resources.geometry(
    new THREE.BoxGeometry(0.09, 0.53, 0.105).translate(0, -0.265, 0),
  );
  // The umbrella-side elbow stays bent, with a hand at the shaft rather than swinging through it.
  const holdingArmGeometry = resources.merge([
    rod(new THREE.Vector3(), new THREE.Vector3(0, -0.25, 0.02), 0.048),
    rod(new THREE.Vector3(0, -0.25, 0.02), new THREE.Vector3(-0.065, -0.22, 0.16), 0.042),
  ]);
  const canopyGeometry = resources.geometry(new THREE.ConeGeometry(0.62, 0.2, 8, 1, true));
  const frameParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    frameParts.push(rod(
      new THREE.Vector3(0, 0.103, 0),
      new THREE.Vector3(Math.sin(angle) * 0.62, -0.102, Math.cos(angle) * 0.62),
      0.006, 4,
    ));
  }
  frameParts.push(new THREE.CylinderGeometry(0.012, 0.012, 0.88, 5).translate(0, -0.34, 0));
  frameParts.push(new THREE.TorusGeometry(0.055, 0.012, 4, 7, Math.PI).rotateZ(Math.PI).translate(0.055, -0.78, 0));
  const frameGeometry = resources.merge(frameParts);

  const clearMaterial = resources.material(new THREE.MeshStandardMaterial({
    transparent: true, opacity: 0.34, roughness: 0.15, metalness: 0.15,
    side: THREE.DoubleSide, depthWrite: false, flatShading: true,
  }));
  clearMaterial.forceSinglePass = true;
  colors.bind(clearMaterial.color, (p, c) => {
    c.set(p.ui.ink).lerp(tint.set(p.scene.neon[1]), 0.23);
  });
  const darkMaterial = resources.material(new THREE.MeshStandardMaterial({
    transparent: true, opacity: 0.88, roughness: 0.72, metalness: 0.08,
    side: THREE.DoubleSide, depthWrite: false, flatShading: true,
  }));
  darkMaterial.forceSinglePass = true;
  colors.bind(darkMaterial.color, (p, c) => { c.set(p.scene.silhouette); });
  const accentMaterials: THREE.MeshStandardMaterial[] = [];
  for (let role = 0; role < 5; role++) {
    const material = resources.material(new THREE.MeshStandardMaterial({
      transparent: true, opacity: 0.7, roughness: 0.4, metalness: 0.1,
      side: THREE.DoubleSide, depthWrite: false, flatShading: true,
    }));
    material.forceSinglePass = true;
    colors.bind(material.color, (p, c) => { c.set(p.scene.neon[role]); });
    accentMaterials.push(material);
  }

  const pedestrians: Pedestrian[] = [];
  for (let id = 0; id < WORLD.pedestrians.count; id++) {
    const root = new THREE.Group();
    root.name = `ambient-ped-${id}`;
    root.visible = false;
    parent.add(root);
    const blob = new THREE.Mesh(shadow.geometry, shadow.material);
    blob.position.y = 0.012;
    blob.scale.set(0.85, 1, 0.65);
    root.add(blob);
    const figure = new THREE.Group();
    root.add(figure);
    const body = new THREE.Mesh(bodies[0], bodyMaterial);
    const leftLeg = new THREE.Mesh(legGeometry, bodyMaterial);
    const rightLeg = new THREE.Mesh(legGeometry, bodyMaterial);
    leftLeg.position.set(-0.105, 0.79, 0);
    rightLeg.position.set(0.105, 0.79, 0);
    const leftArm = new THREE.Mesh(armGeometry, bodyMaterial);
    const rightArm = new THREE.Mesh(holdingArmGeometry, bodyMaterial);
    leftArm.position.set(-0.245, 1.32, 0);
    rightArm.position.set(0.245, 1.32, 0);
    leftArm.rotation.z = -0.06;
    const umbrella = new THREE.Group();
    umbrella.position.set(0.18, 1.99, 0.13);
    umbrella.rotation.set(0.05, (id % 8) * 0.12, -0.09);
    const canopy = new THREE.Mesh(canopyGeometry, clearMaterial);
    umbrella.add(canopy, new THREE.Mesh(frameGeometry, hardware));
    figure.add(body, leftLeg, rightLeg, leftArm, rightArm, umbrella);
    pedestrians.push({ root, figure, body, leftLeg, rightLeg, leftArm, rightArm, canopy });
  }

  return {
    update(time, frames) {
      for (const pedestrian of pedestrians) pedestrian.root.visible = false;
      for (const frame of frames) {
        const pedestrian = pedestrians[frame.id];
        if (!pedestrian) continue;
        const kind = Math.abs(Math.trunc(frame.kind)) % 3;
        pedestrian.root.visible = true;
        pedestrian.root.position.set(frame.x,
          frame.state === 2 ? groundHeight(frame.z) : WORLD.sidewalkNorth.topY, frame.z);
        pedestrian.root.rotation.y = frame.yaw;
        pedestrian.body.geometry = bodies[kind];
        const height = kind === 1 ? 1.045 : kind === 2 ? 0.95 : 1;
        pedestrian.figure.scale.set(kind === 1 ? 1.07 : 1, height, 1);
        pedestrian.canopy.material = frame.umbrella === 0 ? clearMaterial
          : frame.umbrella === 1 ? darkMaterial : accentMaterials[frame.id % 5];
        const moving = frame.speed > 0.05 && frame.state !== 1;
        const strength = moving ? Math.min(1.2, frame.speed / 1.1) : 0;
        const phase = frame.id * 1.73 + time * (5.6 + Math.min(frame.speed, 1.5) * 2.1);
        const swing = Math.sin(phase) * 0.43 * strength;
        pedestrian.leftLeg.rotation.x = swing;
        pedestrian.rightLeg.rotation.x = -swing;
        pedestrian.leftArm.rotation.x = -swing * 0.7;
        pedestrian.rightArm.rotation.x = swing * 0.08;
        pedestrian.figure.position.y = Math.abs(Math.cos(phase)) * 0.025 * strength;
      }
    },
  };
}
