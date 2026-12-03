import * as THREE from 'three';
import { dotTexture } from './textures.js';

export class Snowfall {
  constructor(scene, { count = 800 } = {}) {
    this.count = count;
    this.time = 0;

    const position = new Float32Array(count * 3);
    this.speeds = new Float32Array(count);
    this.phases = new Float32Array(count);
    this.sway = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      position[i * 3] = (Math.random() - 0.5) * 19;
      position[i * 3 + 1] = -3 + Math.random() * 10.5;
      position[i * 3 + 2] = -6.5 + Math.random() * 10;
      this.speeds[i] = 0.22 + Math.random() * 0.55;
      this.phases[i] = Math.random() * Math.PI * 2;
      this.sway[i] = 0.15 + Math.random() * 0.4;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));

    const material = new THREE.PointsMaterial({
      size: 0.085,
      map: dotTexture(),
      color: 0xffeaf8,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });

    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.positions = geometry.attributes.position;
    scene.add(this.points);
  }

  update(dt) {
    this.time += dt;
    const time = this.time;
    const array = this.positions.array;

    for (let i = 0; i < this.count; i += 1) {
      const idx = i * 3;
      array[idx + 1] -= this.speeds[i] * dt;
      array[idx] += Math.sin(time * 0.55 + this.phases[i]) * this.sway[i] * dt;
      array[idx + 2] += Math.cos(time * 0.4 + this.phases[i]) * 0.08 * dt;

      if (array[idx + 1] < -3) {
        array[idx + 1] = 7.5;
        array[idx] = (Math.random() - 0.5) * 19;
        array[idx + 2] = -6.5 + Math.random() * 10;
      }
    }

    this.positions.needsUpdate = true;
  }
}
