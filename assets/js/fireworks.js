import * as THREE from 'three';
import { dotTexture, glowTexture } from './textures.js';

const vertexShader = /* glsl */`
  uniform float uSizeScale;

  attribute vec3 color;
  attribute float aLife;
  attribute float aSize;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;

    float life = clamp(aLife, 0.0, 1.0);
    gl_PointSize = clamp(aSize * uSizeScale / max(-mv.z, 0.1) * (0.35 + 0.65 * life), 0.0, 46.0);
    vColor = color;
    vAlpha = life;
  }
`;

const fragmentShader = /* glsl */`
  uniform sampler2D uTex;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float a = texture2D(uTex, gl_PointCoord).a;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a * vAlpha);
  }
`;

const MAX_PARTICLES = 2800;
const MAX_FLASHES = 4;

export class Fireworks {
  constructor(scene) {
    this.scene = scene;
    this.sizeScale = 2000;
    this.activeCount = 0;
    this.theme = null;
    this.time = 0;
    this.showActive = false;
    this.nextShowAt = 0;
    this.showIndex = 0;
    this.palette = [new THREE.Color('#ff7ad9'), new THREE.Color('#ffd9a0')];

    this.positions = new Float32Array(MAX_PARTICLES * 3);
    this.colors = new Float32Array(MAX_PARTICLES * 3);
    this.lives = new Float32Array(MAX_PARTICLES);
    this.sizes = new Float32Array(MAX_PARTICLES);
    this.velocities = new Float32Array(MAX_PARTICLES * 3);
    this.lifetimes = new Float32Array(MAX_PARTICLES);
    this.maxLifetimes = new Float32Array(MAX_PARTICLES);
    this.baseSizes = new Float32Array(MAX_PARTICLES);
    this.cursor = 0;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    geometry.setAttribute('aLife', new THREE.BufferAttribute(this.lives, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uSizeScale: { value: this.sizeScale },
        uTex: { value: dotTexture() },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    scene.add(this.points);

    this.geometry = geometry;

    this.flashes = [];
    for (let i = 0; i < MAX_FLASHES; i += 1) {
      const material = new THREE.SpriteMaterial({
        map: glowTexture(),
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const flash = new THREE.Sprite(material);
      flash.visible = false;
      flash.userData.life = 0;
      scene.add(flash);
      this.flashes.push(flash);
    }
    this.flashCursor = 0;
  }

  setProjection(heightPx, pixelRatio, fovDeg) {
    this.sizeScale = (heightPx * pixelRatio) / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg / 2)));
    this.material.uniforms.uSizeScale.value = this.sizeScale;
  }

  setTheme(theme) {
    this.palette = [
      new THREE.Color(theme.accent),
      new THREE.Color(theme.baubleB),
      new THREE.Color(theme.high),
      new THREE.Color('#ffffff'),
    ];
  }

  spawn(origin, { count = 150, speed = 4.4, size = 0.06, shape = 'sphere' } = {}) {
    const palette = this.palette;
    for (let n = 0; n < count; n += 1) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;
      const idx = i * 3;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      let dirX = Math.sin(phi) * Math.cos(theta);
      let dirY = Math.cos(phi);
      let dirZ = Math.sin(phi) * Math.sin(theta);
      if (shape === 'ring') {
        const ringAngle = Math.random() * Math.PI * 2;
        const tilt = (Math.random() - 0.5) * 0.18;
        dirX = Math.cos(ringAngle);
        dirY = Math.sin(ringAngle) * 0.9 + tilt;
        dirZ = Math.sin(ringAngle) * 0.14 + (Math.random() - 0.5) * 0.1;
      } else if (shape === 'willow') {
        dirX *= 0.65;
        dirY = Math.abs(dirY) * 0.7 + 0.55;
        dirZ *= 0.65;
      }
      const velocity = speed * (0.18 + Math.random() * 0.82);

      this.positions[idx] = origin.x + dirX * 0.04;
      this.positions[idx + 1] = origin.y + dirY * 0.04;
      this.positions[idx + 2] = origin.z + dirZ * 0.04;

      this.velocities[idx] = dirX * velocity;
      this.velocities[idx + 1] = dirY * velocity + 0.5;
      this.velocities[idx + 2] = dirZ * velocity;

      const color = palette[Math.floor(Math.random() * palette.length)];
      const brighten = 0.9 + Math.random() * 0.45;
      this.colors[idx] = Math.min(1, color.r * brighten);
      this.colors[idx + 1] = Math.min(1, color.g * brighten);
      this.colors[idx + 2] = Math.min(1, color.b * brighten);

      const life = 1.0 + Math.random() * 1.2;
      this.lifetimes[i] = life;
      this.maxLifetimes[i] = life;
      this.lives[i] = 1;
      this.baseSizes[i] = size * (0.5 + Math.random());
      this.sizes[i] = this.baseSizes[i];
    }

    this.geometry.attributes.color.needsUpdate = true;

    if (count >= 80) this.activateFlash(origin);
    this.activeCount = Math.min(MAX_PARTICLES, this.activeCount + count);
  }

  /** A gentle background show: far enough away to frame the tree. */
  startShow() {
    if (this.showActive) return;
    this.showActive = true;
    this.nextShowAt = this.time + 0.2;
    this.showIndex = 0;
  }

  stopShow() {
    this.showActive = false;
    this.nextShowAt = 0;
  }

  clear() {
    this.lives.fill(0);
    this.sizes.fill(0);
    this.activeCount = 0;
    this.geometry.attributes.aLife.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    for (const flash of this.flashes) {
      flash.visible = false;
      flash.userData.life = 0;
    }
  }

  spawnShowBurst() {
    const side = this.showIndex % 2 === 0 ? -1 : 1;
    const portrait = window.innerWidth / window.innerHeight < 0.8;
    const maxX = portrait ? 3.4 : 7.4;
    const origin = new THREE.Vector3(
      side * (maxX * 0.52 + Math.random() * maxX * 0.48),
      2.1 + Math.random() * 4.5,
      -1.4 - Math.random() * 4.2,
    );
    const big = this.showIndex % 4 === 2;
    const shape = this.showIndex % 3 === 0 ? 'ring' : this.showIndex % 5 === 4 ? 'willow' : 'sphere';
    this.spawn(origin, {
      count: big ? 230 : 145,
      speed: big ? 6.3 : 4.8,
      size: big ? 0.1 : 0.075,
      shape,
    });

    // Answer on the opposite side of the tree often enough to feel alive.
    if (big || this.showIndex % 2 === 1) {
      const echo = new THREE.Vector3(-origin.x * 0.88, origin.y + 1.4, origin.z - 0.8);
      this.spawn(echo, { count: 150, speed: 5.4, size: 0.085, shape: 'sphere' });
    }

    this.showIndex += 1;
    this.nextShowAt = this.time + 0.55 + Math.random() * 0.7;
  }

  activateFlash(origin) {
    const flash = this.flashes[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % MAX_FLASHES;
    flash.visible = true;
    flash.position.copy(origin);
    flash.scale.setScalar(1.1);
    flash.material.color.copy(this.palette[0]).lerp(new THREE.Color('#ffffff'), 0.35);
    flash.material.opacity = 0.4;
    flash.userData.life = 0.45;
  }

  update(dt) {
    this.time += dt;
    if (this.showActive && this.time >= this.nextShowAt) this.spawnShowBurst();

    const geometry = this.geometry;
    let alive = 0;

    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      if (this.lives[i] <= 0) continue;

      this.lives[i] -= dt / this.lifetimes[i];
      if (this.lives[i] <= 0) {
        this.lives[i] = 0;
        this.sizes[i] = 0;
        continue;
      }

      const idx = i * 3;
      this.positions[idx] += this.velocities[idx] * dt;
      this.positions[idx + 1] += this.velocities[idx + 1] * dt;
      this.positions[idx + 2] += this.velocities[idx + 2] * dt;

      this.velocities[idx + 1] -= 1.25 * dt;
      const drag = Math.exp(-0.55 * dt);
      this.velocities[idx] *= drag;
      this.velocities[idx + 1] *= drag;
      this.velocities[idx + 2] *= drag;

      this.sizes[i] = this.baseSizes[i] * (0.4 + 0.6 * this.lives[i]);
      alive += 1;
    }

    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.aLife.needsUpdate = true;
    geometry.attributes.aSize.needsUpdate = true;

    for (const flash of this.flashes) {
      if (!flash.visible) continue;
      flash.userData.life -= dt;
      if (flash.userData.life <= 0) {
        flash.visible = false;
        continue;
      }
      const progress = 1 - flash.userData.life / 0.45;
      flash.scale.setScalar(1.1 + progress * 2.2);
      flash.material.opacity = Math.max(0, 0.36 * (1 - progress));
    }

    this.activeCount = alive;

    // slow down color attribute uploads when idle
    if (alive > 0) {
      geometry.attributes.position.needsUpdate = true;
    }
  }
}
